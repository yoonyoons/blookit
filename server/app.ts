import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import type { Backend, ClassStore, Session } from './backend.ts'
import type { GoogleUser } from './google.ts'
import * as G from './engine.ts'

export interface AppOptions {
  store: Backend
  cloud: boolean
  ip(req: IncomingMessage): string
  urls(): string[]
  auth:
    | { kind: 'pin'; ready(): boolean; check(pin: string): boolean; canSetup(req: IncomingMessage): boolean; setup(pin: string): void }
    | { kind: 'google'; clientId: string; ready: boolean; verify(token: string): Promise<GoogleUser | null>; allowed(email: string): boolean }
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
  const { auth } = o
  async function session(r: IncomingMessage): Promise<Session | null> {
    const c = cookie(r)
    const s = c ? await store.session(c) : null
    // 허용 목록에서 빠진 교사는 로그인이 남아 있어도 바로 막는다.
    return s && (auth.kind === 'pin' || auth.allowed(s.email)) ? s : null
  }
  async function needTeacher(r: IncomingMessage) {
    const s = await session(r)
    if (!s) throw new G.GameError('교사 로그인이 필요해요.', 401)
    return s.owner
  }

  async function login(req: IncomingMessage, res: ServerResponse, action: string, b: any) {
    const key = 'login:' + o.ip(req)
    let who: Session = { owner: 'local', email: '' }
    if (auth.kind === 'google') {
      if (action !== 'google') throw new G.GameError('Google 계정으로 로그인해 주세요.', 409)
      if (!auth.ready) throw new G.GameError('Vercel 환경 변수 GOOGLE_CLIENT_ID와 TEACHER_EMAILS를 넣어 주세요.', 503)
      if (await store.hit(key) > 30) throw new G.GameError('1분 뒤에 다시 시도해 주세요.', 429)
      const u = typeof b.credential === 'string' && b.credential.length < 8192 ? await auth.verify(b.credential) : null
      if (!u) throw new G.GameError('Google 로그인을 확인하지 못했어요. 다시 시도해 주세요.', 401)
      if (!auth.allowed(u.email)) throw new G.GameError(`${u.email}은 선생님 목록에 없어요. 관리자에게 등록을 부탁하세요.`, 403)
      who = { owner: u.sub, email: u.email }
      await store.ensureTeacher(who.owner)
    } else {
      const pin = typeof b.pin === 'string' ? b.pin.slice(0, 64) : ''
      if (action === 'setup') {
        if (auth.ready()) throw new G.GameError('이미 비밀번호가 있어요.', 409)
        if (!auth.canSetup(req)) throw new G.GameError('처음 설정은 서버를 켠 컴퓨터에서 해 주세요.', 403)
        if (pin.length < 6) throw new G.GameError('비밀번호는 6글자 이상으로 정해 주세요.')
        auth.setup(pin)
      } else if (action === 'login') {
        // 먼저 세어야 동시에 여러 번 시도해도 제한을 넘지 못한다.
        if (await store.hit(key) > 5) throw new G.GameError('1분 뒤에 다시 시도해 주세요.', 429)
        if (!auth.ready() || !auth.check(pin)) throw new G.GameError('비밀번호가 맞지 않아요.', 401)
        await store.clearHits(key)
      } else throw new G.GameError('없는 주소예요.', 404)
    }
    const id = randomBytes(24).toString('hex')
    await store.addSession(id, Date.now() + 12 * 3600_000, who)
    res.setHeader('Set-Cookie', `tsid=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${o.cloud ? '; Secure' : ''}`)
    return { ok: true }
  }

  async function classes(c: ClassStore, owner: string, post: boolean, s: string[], b: any) {
    const missing = () => new G.GameError('반을 찾지 못했어요.', 404)
    if (!s[1]) return post ? { id: await c.add(owner, G.validateClassName(b.name)) } : c.list(owner)
    const info = (await c.list(owner)).find(x => x.id === s[1])
    if (!info) throw missing()
    if (!post) return s[2] ? Promise.reject(new G.GameError('없는 주소예요.', 404)) : { ...info, games: await c.games(owner, info.id), students: await c.students(owner, info.id) }
    if (s[2] === 'rename') { if (!await c.rename(owner, info.id, G.validateClassName(b.name))) throw missing(); return { ok: true } }
    if (s[2] === 'delete') { if (!await c.delete(owner, info.id)) throw missing(); return { ok: true } }
    const name = typeof b.name === 'string' ? b.name : ''
    // 닉네임이 주소나 접속 기록에 남지 않게 본문으로 받는다.
    if (s[2] === 'student') return c.student(owner, info.id, name)
    if (s[2] === 'student-delete') { if (!await c.deleteStudent(owner, info.id, name)) throw new G.GameError('기록을 찾지 못했어요.', 404); return { ok: true } }
    throw new G.GameError('없는 주소예요.', 404)
  }

  async function route(req: IncomingMessage, res: ServerResponse, path: string): Promise<unknown> {
    const post = req.method === 'POST'
    const s = path.split('/').slice(2)
    const b = post ? await body(req) : {}

    if (s[0] === 'teacher') {
      if (s[1] === 'me') {
        const me = await session(req)
        return { teacher: !!me, email: me?.email ?? '', cloud: o.cloud, ...(auth.kind === 'google' ? { ready: auth.ready, local: false, clientId: auth.clientId } : { ready: auth.ready(), local: auth.canSetup(req), clientId: '' }) }
      }
      if (post && ['setup', 'login', 'google'].includes(s[1])) return login(req, res, s[1], b)
      if (post && s[1] === 'logout') { await store.deleteSession(cookie(req)); return { ok: true } }
    }
    if (s[0] === 'classes' && store.classes) return classes(store.classes, await needTeacher(req), post, s, b)
    if (s[0] === 'sets') {
      const me = await needTeacher(req)
      if (!post) return store.sets(me)
      if (!s[1]) { const set = { id: randomBytes(5).toString('hex'), ...G.validateSet(b) }; await store.addSet(me, set); return set }
      const missing = () => new G.GameError('문제 세트를 찾지 못했어요.', 404)
      if (s[2] === 'delete') { if (!await store.deleteSet(me, s[1])) throw missing(); return { ok: true } }
      const set = { id: s[1], ...G.validateSet(b) }
      if (!await store.updateSet(me, set)) throw missing()
      return set
    }
    if (s[0] === 'rooms') {
      const me = await needTeacher(req)
      if (!s[1]) {
        if (!post) return store.boards(me)
        const set = (await store.sets(me)).find(x => x.id === b.setId)
        if (!set) throw new G.GameError('문제 세트를 골라 주세요.')
        return { code: await store.createRoom(me, set, b.minutes, b.classId) }
      }
      if (!post) return s[2] === 'stats' ? store.stats(me, s[1]) : { ...await store.board(me, s[1]), urls: o.urls() }
      const state = await store.mutateRoom(me, s[1], (r, now) => {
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
      try { return { token: (await store.mutateEntry(String(b.code ?? '').trim(), (r, now) => G.join(r, b.name, now))).token } }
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
