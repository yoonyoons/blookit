import { createHash } from 'node:crypto'
import postgres from 'postgres'
import type { Question, QuestionSet, Status } from '../shared/types.ts'
import { type Backend, DAY } from './backend.ts'
import * as G from './engine.ts'

type Row = Record<string, any>
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const noRoom = () => new G.GameError('방을 찾지 못했어요. 코드를 확인해 주세요.', 404)
const noPlayer = () => new G.GameError('입장 정보가 없어요. 다시 들어와 주세요.', 401)

export function pgBackend(url: string): Backend & { close(): Promise<void> } {
  const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname)
  // 트랜잭션 풀러(6543)는 준비된 구문을 지원하지 않는다.
  const sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20, connect_timeout: 8, ssl: local ? false : 'require', onnotice: () => {} })
  type Sql = postgres.Sql | postgres.TransactionSql
  const json = (v: unknown) => sql.json(v as postgres.JSONValue)
  // 여러 함수가 떠 있어도 시각이 어긋나지 않게 DB 시계를 쓴다.
  const clock = () => sql`(extract(epoch from clock_timestamp()) * 1000)::float8`
  const fresh = () => sql`r.created_at > (extract(epoch from now()) * 1000) - ${DAY}::bigint`
  const light = () => sql`(select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'bulbs', x.bulbs) order by x.seq), '[]') from twinkle.players x where x.room_id = r.id)`
  const cols = () => sql`r.id, r.code, r.title, r.status, r.minutes, r.created_at, r.started_at, r.ends_at`

  // 문항은 방을 연 뒤 바뀌지 않으므로 한 번만 읽는다.
  const cache = new Map<string, Question[]>()
  async function questions(db: Sql, id: string) {
    let q = cache.get(id)
    if (!q) {
      const [x] = await db<Row[]>`select questions from twinkle.rooms where id = ${id}`
      if (!x) throw noRoom()
      q = x.questions as Question[]
      if (cache.size >= 50) cache.delete(cache.keys().next().value!)
      cache.set(id, q)
    }
    return q
  }
  const num = (v: unknown) => v === null ? null : Number(v)
  const toRoom = (x: Row, qs: Question[], players: G.Player[]): G.Room => ({ code: x.code, title: x.title, questions: qs, status: x.status as Status, minutes: x.minutes, createdAt: Number(x.created_at), startedAt: num(x.started_at), endsAt: num(x.ends_at), players, log: [] })

  /** 방 행을 잠가 같은 방의 변경을 한 줄로 세운다. */
  async function locked<T>(by: { code: string } | { token: string }, f: (r: G.Room, now: number) => T): Promise<T> {
    const out = await sql.begin(async tx => {
      const where = 'code' in by ? tx`r.code = ${by.code}` : tx`r.id = (select room_id from twinkle.players where token = ${by.token})`
      const [x] = await tx<Row[]>`select ${cols()} from twinkle.rooms r where ${where} and ${fresh()} for update`
      if (!x) throw 'code' in by ? noRoom() : noPlayer()
      const rows = await tx<Row[]>`select id, state from twinkle.players where room_id = ${x.id} order by seq`
      const r = toRoom(x, await questions(tx, x.id), rows.map(p => p.state as G.Player))
      if ('token' in by) {
        const tid = r.players.find(p => p.token === by.token)?.turn?.id
        if (tid) r.log = (await tx<Row[]>`select data from twinkle.answers where room_id = ${x.id} and turn_id = ${tid}`).map(l => l.data)
      }
      const before = new Map(r.players.map(p => [p.id, JSON.stringify(p)]))
      const logBefore = new Map(r.log.map(l => [l.id, JSON.stringify(l)]))
      const roomBefore = [r.status, r.startedAt, r.endsAt].join()
      // 시각은 잠금을 얻은 뒤에 잰다.
      const now = Math.floor((await tx<Row[]>`select ${clock()} as now`)[0].now)
      const value = f(r, now)

      if ([r.status, r.startedAt, r.endsAt].join() !== roomBefore) await tx`update twinkle.rooms set status = ${r.status}, started_at = ${r.startedAt}, ends_at = ${r.endsAt} where id = ${x.id}`
      const changed = r.players.filter(p => before.get(p.id) !== JSON.stringify(p))
      const gone = [...before.keys()].filter(id => !r.players.some(p => p.id === id))
      if (gone.length) await tx`delete from twinkle.players where room_id = ${x.id} and id in ${tx(gone)}`
      if (changed.length) await tx`
        insert into twinkle.players (room_id, id, token, name, bulbs, state)
        select ${x.id}::uuid, v->>'id', v->>'token', v->>'name', (v->>'bulbs')::int, v from jsonb_array_elements(${json(changed)}::jsonb) v
        on conflict (room_id, id) do update set bulbs = excluded.bulbs, state = excluded.state`
      for (const l of r.log) if (logBefore.get(l.id) !== JSON.stringify(l)) await tx`
        insert into twinkle.answers (room_id, turn_id, player_id, data) values (${x.id}, ${l.id}, ${l.playerId}, ${json(l)})
        on conflict (room_id, turn_id) do update set data = excluded.data`
      return { value }
    })
    return (out as { value: T }).value
  }
  async function prune() {
    const now = Date.now()
    await sql`delete from twinkle.rooms where created_at <= ${now - DAY}`
    await sql`delete from twinkle.sessions where until <= ${now}`
    await sql`delete from twinkle.tries where until <= ${now}`
  }

  return {
    async sets() { return (await sql<Row[]>`select id, title, questions from twinkle.sets order by seq`).map(x => ({ id: x.id, title: x.title, questions: x.questions }) as QuestionSet) },
    async addSet(s) { await sql`insert into twinkle.sets (id, title, questions) values (${s.id}, ${s.title}, ${json(s.questions)})` },
    async updateSet(s) { return (await sql`update twinkle.sets set title = ${s.title}, questions = ${json(s.questions)} where id = ${s.id}`).count > 0 },
    async deleteSet(id) { return (await sql`delete from twinkle.sets where id = ${id}`).count > 0 },
    async createRoom(set, minutes) {
      await prune()
      for (let i = 0; i < 5; i++) {
        const [{ codes, now }] = await sql<Row[]>`select coalesce(array_agg(code), '{}') as codes, ${clock()} as now from twinkle.rooms`
        const r = G.createRoom(set, minutes, c => codes.includes(c), Math.floor(now))
        const done = await sql`insert into twinkle.rooms (code, title, questions, status, minutes, created_at) values (${r.code}, ${r.title}, ${json(r.questions)}, ${r.status}, ${r.minutes}, ${r.createdAt}) on conflict (code) do nothing`
        if (done.count) return r.code
      }
      throw new Error('방 코드를 만들지 못함')
    },
    async boards() {
      const rows = await sql<Row[]>`select ${cols()}, ${light()} as ps, ${clock()} as now from twinkle.rooms r where ${fresh()} order by r.created_at desc`
      return rows.map(x => G.boardState(toRoom(x, [], x.ps), Math.floor(x.now)))
    },
    async board(code) {
      const [x] = await sql<Row[]>`select ${cols()}, ${light()} as ps, ${clock()} as now from twinkle.rooms r where r.code = ${code} and ${fresh()}`
      if (!x) throw noRoom()
      return G.boardState(toRoom(x, [], x.ps), Math.floor(x.now))
    },
    async stats(code) {
      const [x] = await sql<Row[]>`select ${cols()} from twinkle.rooms r where r.code = ${code} and ${fresh()}`
      if (!x) throw noRoom()
      const r = toRoom(x, await questions(sql, x.id), [])
      const log = await sql<Row[]>`select player_id, data->>'qid' as qid, (data->>'choice')::int as choice from twinkle.answers where room_id = ${x.id} order by seq`
      r.log = log.map(l => ({ playerId: l.player_id, qid: l.qid, choice: l.choice }) as G.Room['log'][number])
      return G.stats(r)
    },
    mutateRoom(code, f) { return locked({ code }, f) },
    mutatePlayer(token, f) {
      return locked({ token }, (r, now) => {
        const p = r.players.find(x => x.token === token)
        if (!p) throw noPlayer()
        f(r, p, now)
        return G.playState(r, p, now)
      })
    },
    async view(token) {
      const [x] = await sql<Row[]>`select ${cols()}, me.state, ${light()} as ps, ${clock()} as now from twinkle.players me join twinkle.rooms r on r.id = me.room_id where me.token = ${token} and ${fresh()}`
      if (!x) throw noPlayer()
      const me = x.state as G.Player
      const r = toRoom(x, await questions(sql, x.id), (x.ps as G.Player[]).map(p => p.id === me.id ? me : p))
      return G.playState(r, me, Math.floor(x.now))
    },
    async addSession(id, until) { await sql`insert into twinkle.sessions (id, until) values (${sha(id)}, ${until})` },
    async hasSession(id) { return (await sql`select 1 from twinkle.sessions where id = ${sha(id)} and until > ${Date.now()}`).length > 0 },
    async deleteSession(id) { await sql`delete from twinkle.sessions where id = ${sha(id)}` },
    async hit(key) {
      const now = Date.now()
      const [x] = await sql<Row[]>`insert into twinkle.tries as t (key, n, until) values (${sha(key)}, 1, ${now + 60_000})
        on conflict (key) do update set n = case when t.until > ${now} then t.n + 1 else 1 end, until = case when t.until > ${now} then t.until else excluded.until end returning n`
      return x.n
    },
    async hits(key) { const [x] = await sql<Row[]>`select n from twinkle.tries where key = ${sha(key)} and until > ${Date.now()}`; return x?.n ?? 0 },
    async clearHits(key) { await sql`delete from twinkle.tries where key = ${sha(key)}` },
    prune,
    close: () => sql.end(),
  }
}
