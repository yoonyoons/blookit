import { createHash, randomBytes, randomInt } from 'node:crypto'
import postgres from 'postgres'
import type { BoardState, Question, QuestionSet, Status } from '../shared/types.ts'
import { type Backend, DAY, KEEP } from './backend.ts'
import * as G from './engine.ts'
import { seedSet } from './seed.ts'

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
  const fresh = (ms = DAY) => sql`r.created_at > (extract(epoch from now()) * 1000) - ${ms}::bigint`
  const mine = (owner: string) => sql`r.class_id in (select id from twinkle.classes where owner = ${owner})`
  const learned = (owner: string, id: string) => sql`r.class_id = (select id from twinkle.classes where id::text = ${id} and owner = ${owner}) and ${fresh(KEEP)} and (p.state->>'answered')::int > 0`
  const light = () => sql`(select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'bulbs', x.bulbs) order by x.seq), '[]') from twinkle.players x where x.room_id = r.id)`
  const cols = () => sql`r.id, r.code, r.title, r.status, r.minutes, r.created_at, r.started_at, r.ends_at, (select code from twinkle.classes where id = r.class_id) as entry, (select name from twinkle.classes where id = r.class_id) as class_name`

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
  const toRoom = (x: Row, qs: Question[], players: G.Player[]): G.Room => ({ code: x.code, title: x.title, questions: qs, status: x.status as Status, minutes: x.minutes, createdAt: Number(x.created_at), startedAt: num(x.started_at), endsAt: num(x.ends_at), players, log: [], entry: x.entry ?? undefined, className: x.class_name ?? undefined })

  /** 방 행을 잠가 같은 방의 변경을 한 줄로 세운다. */
  async function locked<T>(by: { owner: string; code: string } | { entry: string } | { token: string }, f: (r: G.Room, now: number) => T): Promise<T> {
    const out = await sql.begin(async tx => {
      const where = 'code' in by ? tx`r.code = ${by.code} and ${mine(by.owner)}`
        : 'entry' in by ? tx`r.class_id = (select id from twinkle.classes where code = ${by.entry}) and (r.status = 'lobby' or (r.status = 'running' and r.ends_at > ${clock()}))`
        : tx`r.id = (select room_id from twinkle.players where token = ${by.token})`
      const [x] = await tx<Row[]>`select ${cols()} from twinkle.rooms r where ${where} and ${fresh()} order by r.created_at desc limit 1 for update of r`
      if (!x && 'entry' in by && (await tx`select 1 from twinkle.classes where code = ${by.entry}`).length) throw new G.GameError('아직 열린 게임이 없어요. 선생님이 방을 열면 다시 들어와 주세요.', 409)
      if (!x) throw 'token' in by ? noPlayer() : 'entry' in by ? new G.GameError('반을 찾지 못했어요. 코드를 확인해 주세요.', 404) : noRoom()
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
  async function list(where: postgres.PendingQuery<any>): Promise<BoardState[]> {
    const rows = await sql<Row[]>`select ${cols()}, ${light()} as ps, ${clock()} as now from twinkle.rooms r where ${where} order by r.created_at desc`
    return rows.map(x => G.boardState(toRoom(x, [], x.ps), Math.floor(x.now)))
  }
  async function prune() {
    const now = Date.now()
    await sql`delete from twinkle.rooms where created_at <= ${now - KEEP} or (class_id is null and created_at <= ${now - DAY})`
    await sql`delete from twinkle.sessions where until <= ${now}`
    await sql`delete from twinkle.tries where until <= ${now}`
  }

  return {
    async ensureTeacher(owner) {
      await sql.begin(async tx => {
        const made = await tx`insert into twinkle.teachers (id) values (${owner}) on conflict do nothing`
        if (made.count) await tx`insert into twinkle.sets (id, owner, title, questions) values (${randomBytes(5).toString('hex')}, ${owner}, ${seedSet.title}, ${json(seedSet.questions)})`
      })
    },
    classes: {
      async list(owner) { return (await sql<Row[]>`select id, code, name from twinkle.classes where owner = ${owner} order by created_at`).map(x => ({ id: x.id, code: x.code, name: x.name })) },
      async add(owner, name) {
        const [{ n }] = await sql<Row[]>`select count(*)::int as n from twinkle.classes where owner = ${owner}`
        if (n >= 20) throw new G.GameError('반은 20개까지 만들 수 있어요.')
        for (let i = 0; i < 5; i++) {
          const [x] = await sql<Row[]>`insert into twinkle.classes (owner, code, name) values (${owner}, ${String(randomInt(100000, 1000000))}, ${name}) on conflict (code) do nothing returning id`
          if (x) return x.id as string
        }
        throw new Error('반 코드를 만들지 못함')
      },
      async rename(owner, id, name) { return (await sql`update twinkle.classes set name = ${name} where owner = ${owner} and id::text = ${id}`).count > 0 },
      async delete(owner, id) { return (await sql`delete from twinkle.classes where owner = ${owner} and id::text = ${id}`).count > 0 },
      async games(owner, id) { return list(sql`r.class_id::text = ${id} and ${mine(owner)} and ${fresh(KEEP)} and r.started_at is not null`) },
      async students(owner, id) {
        const rows = await sql<Row[]>`select (array_agg(p.name order by r.created_at desc))[1] as name, count(*)::int as games, sum((p.state->>'answered')::int)::int as answered, sum((p.state->>'correct')::int)::int as correct, max(r.started_at) as last
          from twinkle.players p join twinkle.rooms r on r.id = p.room_id where ${learned(owner, id)} group by lower(p.name) order by 1`
        return rows.map(x => ({ name: x.name, games: x.games, answered: x.answered, correct: x.correct, last: Number(x.last) }))
      },
      async student(owner, id, name) {
        const rows = await sql<Row[]>`select r.id, r.code, r.title, r.started_at, r.questions, p.bulbs, p.state->'answered' as answered, p.state->'correct' as correct,
            (select coalesce(jsonb_agg(jsonb_build_object('qid', a.data->'qid', 'choice', a.data->'choice') order by a.seq), '[]') from twinkle.answers a where a.room_id = r.id and a.player_id = p.id) as log
          from twinkle.players p join twinkle.rooms r on r.id = p.room_id where ${learned(owner, id)} and lower(p.name) = lower(${name}) order by r.created_at desc`
        return rows.map(x => ({
          code: x.code, title: x.title, at: Number(x.started_at), bulbs: x.bulbs, answered: x.answered, correct: x.correct,
          items: (x.log as { qid: string; choice: number }[]).flatMap(l => { const q = (x.questions as Question[]).find(y => y.id === l.qid); return q ? [{ text: q.text, options: q.options, answer: q.answer, choice: l.choice }] : [] }),
        }))
      },
      async deleteStudent(owner, id, name) {
        return (await sql.begin(async tx => {
          // 진행 중인 게임이 지운 학생을 다시 저장하지 못하게 방부터 잠근다.
          const rooms = (await tx<Row[]>`select r.id from twinkle.rooms r where r.class_id::text = ${id} and ${mine(owner)} order by r.id for update of r`).map(x => x.id as string)
          if (!rooms.length) return 0
          await tx`delete from twinkle.answers a using twinkle.players p where p.room_id = a.room_id and p.id = a.player_id and p.room_id in ${tx(rooms)} and lower(p.name) = lower(${name})`
          return (await tx`delete from twinkle.players where room_id in ${tx(rooms)} and lower(name) = lower(${name})`).count
        })) > 0
      },
    },
    async sets(owner) { return (await sql<Row[]>`select id, title, questions from twinkle.sets where owner = ${owner} order by seq`).map(x => ({ id: x.id, title: x.title, questions: x.questions }) as QuestionSet) },
    async addSet(owner, s) { await sql`insert into twinkle.sets (id, owner, title, questions) values (${s.id}, ${owner}, ${s.title}, ${json(s.questions)})` },
    async updateSet(owner, s) { return (await sql`update twinkle.sets set title = ${s.title}, questions = ${json(s.questions)} where id = ${s.id} and owner = ${owner}`).count > 0 },
    async deleteSet(owner, id) { return (await sql`delete from twinkle.sets where id = ${id} and owner = ${owner}`).count > 0 },
    async createRoom(owner, set, minutes, classId) {
      await prune()
      return await sql.begin(async tx => {
        // 반 행을 잠가 한 반에 게임이 두 개 열리지 않게 한다.
        const [c] = await tx<Row[]>`select id from twinkle.classes where owner = ${owner} and id::text = ${String(classId ?? '')} for update`
        if (!c) throw new G.GameError('반을 골라 주세요.')
        const [{ n }] = await tx<Row[]>`select count(*)::int as n from twinkle.rooms r where ${mine(owner)} and ${fresh()}`
        if (n >= 100) throw new G.GameError('하루에 방을 100개까지 열 수 있어요. 내일 다시 열어 주세요.', 429)
        const [{ now }] = await tx<Row[]>`select ${clock()} as now`
        await tx`update twinkle.rooms set status = 'ended' where class_id = ${c.id} and (status = 'lobby' or (status = 'running' and ends_at <= ${Math.floor(now)}))`
        if ((await tx`select 1 from twinkle.rooms where class_id = ${c.id} and status = 'running'`).length) throw new G.GameError('이 반에서 진행 중인 게임이 있어요. 먼저 끝내 주세요.', 409)
        for (let i = 0; i < 5; i++) {
          const [{ codes }] = await tx<Row[]>`select coalesce(array_agg(code), '{}') as codes from twinkle.rooms`
          const r = G.createRoom(set, minutes, x => codes.includes(x), Math.floor(now))
          const done = await tx`insert into twinkle.rooms (class_id, code, title, questions, status, minutes, created_at) values (${c.id}, ${r.code}, ${r.title}, ${json(r.questions)}, ${r.status}, ${r.minutes}, ${r.createdAt}) on conflict (code) do nothing`
          if (done.count) return r.code
        }
        throw new Error('방 코드를 만들지 못함')
      })
    },
    boards(owner) { return list(sql`${mine(owner)} and ${fresh()}`) },
    async board(owner, code) {
      const [b] = await list(sql`r.code = ${code} and ${mine(owner)} and ${fresh(KEEP)}`)
      if (!b) throw noRoom()
      return b
    },
    async stats(owner, code) {
      const [x] = await sql<Row[]>`select ${cols()} from twinkle.rooms r where r.code = ${code} and ${mine(owner)} and ${fresh(KEEP)}`
      if (!x) throw noRoom()
      const r = toRoom(x, await questions(sql, x.id), [])
      const log = await sql<Row[]>`select player_id, data->>'qid' as qid, (data->>'choice')::int as choice from twinkle.answers where room_id = ${x.id} order by seq`
      r.log = log.map(l => ({ playerId: l.player_id, qid: l.qid, choice: l.choice }) as G.Room['log'][number])
      return G.stats(r)
    },
    mutateRoom(owner, code, f) { return locked({ owner, code }, f) },
    mutateEntry(entry, f) { return locked({ entry }, f) },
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
    async addSession(id, until, s) { await sql`insert into twinkle.sessions (id, until, owner, email) values (${sha(id)}, ${until}, ${s.owner}, ${s.email})` },
    async session(id) { const [x] = await sql<Row[]>`select owner, email from twinkle.sessions where id = ${sha(id)} and until > ${Date.now()} and owner is not null`; return x ? { owner: x.owner, email: x.email ?? '' } : null },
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
