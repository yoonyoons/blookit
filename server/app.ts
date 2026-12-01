import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import type { Backend } from './backend.ts'
import * as G from './engine.ts'

export interface AppOptions {
  store: Backend
  cloud: boolean
  ip(req: IncomingMessage): string
  urls(): string[]
  pin: { ready(): boolean; check(pin: string): boolean; canSetup(req: IncomingMessage): boolean; setup?(pin: string): void }
}
const cookie = (r: IncomingMessage) => /(?:^|;\s*)tsid=([a-f0-9]+)/.exec(r.headers.cookie ?? '')?.[1] ?? ''
async function body(req: IncomingMessage): Promise<any> {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw new G.GameError('잘못된 요청이에요.', 415)
  const parts: Buffer[] = []
  let n = 0
  for await (const c of req) { n += c.length; if (n > 200_000) throw new G.GameError('내용이 너무 길어요.', 413); parts.push(c) }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}') ?? {} } catch { throw new G.GameError('잘못된 요청이에요.') }
}

export function createApi(o: AppOptions) {
  const { store } = o
  const isTeacher = async (r: IncomingMessage) => { const c = cookie(r); return c ? store.hasSession(c) : false }
  const needTeacher = async (r: IncomingMessage) => { if (!await isTeacher(r)) throw new G.GameError('교사 로그인이 필요해요.', 401) }

  async function teacherAuth(req: IncomingMessage, res: ServerResponse, action: string, b: any) {
    const pin = typeof b.pin === 'string' ? b.pin.slice(0, 64) : ''
    if (action === 'setup') {
      if (o.pin.ready()) throw new G.GameError('이미 비밀번호가 있어요.', 409)
      if (!o.pin.setup || !o.pin.canSetup(req)) throw new G.GameError(o.cloud ? 'Vercel 환경 변수 TEACHER_PIN을 8~64글자로 넣어 주세요.' : '처음 설정은 서버를 켠 컴퓨터에서 해 주세요.', 403)
      if (pin.length < 6) throw new G.GameError('비밀번호는 6글자 이상으로 정해 주세요.')
      o.pin.setup(pin)
    } else {
      const key = 'login:' + o.ip(req)
      // 먼저 세어야 동시에 여러 번 시도해도 제한을 넘지 못한다.
      if (await store.hit(key) > 5) throw new G.GameError('1분 뒤에 다시 시도해 주세요.', 429)
      if (!o.pin.ready() || !o.pin.check(pin)) throw new G.GameError('비밀번호가 맞지 않아요.', 401)
      await store.clearHits(key)
    }
    const id = randomBytes(24).toString('hex')
    await store.addSession(id, Date.now() + 12 * 3600_000)
    res.setHeader('Set-Cookie', `tsid=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${o.cloud ? '; Secure' : ''}`)
    return { ok: true }
  }

  async function route(req: IncomingMessage, res: ServerResponse, path: string): Promise<unknown> {
    const post = req.method === 'POST'
    const s = path.split('/').slice(2)
    const b = post ? await body(req) : {}

    if (s[0] === 'teacher') {
      if (s[1] === 'me') return { ready: o.pin.ready(), teacher: await isTeacher(req), local: o.pin.canSetup(req), cloud: o.cloud }
      if (post && (s[1] === 'setup' || s[1] === 'login')) return teacherAuth(req, res, s[1], b)
      if (post && s[1] === 'logout') { await store.deleteSession(cookie(req)); return { ok: true } }
    }
    if (s[0] === 'sets') {
      await needTeacher(req)
      if (!post) return store.sets()
      if (!s[1]) { const set = { id: randomBytes(5).toString('hex'), ...G.validateSet(b) }; await store.addSet(set); return set }
      const missing = () => new G.GameError('문제 세트를 찾지 못했어요.', 404)
      if (s[2] === 'delete') { if (!await store.deleteSet(s[1])) throw missing(); return { ok: true } }
      const set = { id: s[1], ...G.validateSet(b) }
      if (!await store.updateSet(set)) throw missing()
      return set
    }
    if (s[0] === 'rooms') {
      await needTeacher(req)
      if (!s[1]) {
        if (!post) return store.boards()
        const set = (await store.sets()).find(x => x.id === b.setId)
        if (!set) throw new G.GameError('문제 세트를 골라 주세요.')
        return { code: await store.createRoom(set, b.minutes) }
      }
      if (!post) return s[2] === 'stats' ? store.stats(s[1]) : { ...await store.board(s[1]), urls: o.urls() }
      const state = await store.mutateRoom(s[1], (r, now) => {
        if (s[2] === 'start') G.start(r, now)
        else if (s[2] === 'end') G.end(r, now)
        else if (s[2] === 'kick') G.kick(r, b.id)
        return G.boardState(r, now)
      })
      return { ...state, urls: o.urls() }
    }
    if (post && s[0] === 'join') {
      // 한 교실이 같은 IP를 쓰므로 틀린 코드만, 넉넉하게 센다.
      const key = 'join:' + o.ip(req)
      if (await store.hits(key) >= 60) throw new G.GameError('1분 뒤에 다시 시도해 주세요.', 429)
      try { return { token: (await store.mutateRoom(String(b.code ?? '').trim(), (r, now) => G.join(r, b.name, now))).token } }
      catch (e) { if (e instanceof G.GameError && e.status === 404) await store.hit(key); throw e }
    }
    if (s[0] === 'play') {
      const t = /^Bearer ([a-f0-9]{48})$/.exec(req.headers.authorization ?? '')?.[1]
      if (!t) throw new G.GameError('입장 정보가 없어요. 다시 들어와 주세요.', 401)
      if (!post) return store.view(t)
      return store.mutatePlayer(t, (r, p, now) => {
        if (s[1] === 'answer') G.answer(r, p, b.turnId, b.choice, now)
        else if (s[1] === 'next') G.next(r, p, b.turnId, now)
        else if (s[1] === 'choose') G.choose(r, p, b.turnId, b.cardId, b.targetId, now)
        else if (s[1] === 'prank') G.clearPrank(p, b.id)
      })
    }
    // 하루 한 번 예약 실행. 기한이 지난 기록만 지우므로 누가 불러도 결과가 같다.
    if (!post && s[0] === 'cleanup') { await store.prune(); return { ok: true } }
    throw new G.GameError('없는 주소예요.', 404)
  }

  return async (req: IncomingMessage, res: ServerResponse, path: string) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    try { res.end(JSON.stringify(await route(req, res, path))) } catch (e) {
      const known = e instanceof G.GameError
      if (!known) console.error(e)
      res.statusCode = known ? e.status : 500
      res.end(JSON.stringify({ error: known ? e.message : '서버에서 문제가 생겼어요. 다시 시도해 주세요.' }))
    }
  }
}
