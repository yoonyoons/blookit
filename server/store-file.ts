import * as G from './engine.ts'
import { type Backend, DAY } from './backend.ts'
import { db, save } from './store.ts'

const sessions = new Map<string, number>()
const tries = new Map<string, { n: number; until: number }>()
function room(code: string) {
  const r = db.rooms.find(x => x.code === code && Date.now() - x.createdAt < DAY)
  if (!r) throw new G.GameError('방을 찾지 못했어요. 코드를 확인해 주세요.', 404)
  return r
}
function find(token: string) {
  for (const r of db.rooms) { const p = r.players.find(x => x.token === token); if (p) return { r, p } }
  throw new G.GameError('입장 정보가 없어요. 다시 들어와 주세요.', 401)
}
export const fileBackend: Backend = {
  async ensureTeacher() { /* 교실 서버는 교사가 한 명이다 */ },
  async sets() { return db.sets },
  async addSet(_, s) { db.sets.push(s); save() },
  async updateSet(_, s) { const i = db.sets.findIndex(x => x.id === s.id); if (i < 0) return false; db.sets[i] = s; save(); return true },
  async deleteSet(_, id) { const i = db.sets.findIndex(x => x.id === id); if (i < 0) return false; db.sets.splice(i, 1); save(); return true },
  async createRoom(_, set, minutes) {
    const r = G.createRoom(set, minutes, c => db.rooms.some(x => x.code === c), Date.now())
    db.rooms.push(r); save()
    return r.code
  },
  async boards() { return db.rooms.map(r => G.boardState(r, Date.now())).reverse() },
  async board(_, code) { return G.boardState(room(code), Date.now()) },
  async stats(_, code) { return G.stats(room(code)) },
  async mutateRoom(_, code, f) { const out = f(room(code), Date.now()); save(); return out },
  async mutateEntry(entry, f) { const out = f(room(entry), Date.now()); save(); return out },
  async mutatePlayer(token, f) { const { r, p } = find(token), now = Date.now(); f(r, p, now); save(); return G.playState(r, p, now) },
  async view(token) { const { r, p } = find(token); return G.playState(r, p, Date.now()) },
  async addSession(id, until) { sessions.set(id, until) },
  async session(id) { return (sessions.get(id) ?? 0) > Date.now() ? { owner: 'local', email: '' } : null },
  async deleteSession(id) { sessions.delete(id) },
  async hit(key) {
    const now = Date.now(), old = tries.get(key)
    const t = old && old.until > now ? old : { n: 0, until: now + 60_000 }
    t.n++; tries.set(key, t)
    return t.n
  },
  async hits(key) { const t = tries.get(key); return t && t.until > Date.now() ? t.n : 0 },
  async clearHits(key) { tries.delete(key) },
  async prune() { /* 파일 저장소는 저장할 때 정리한다 */ },
}
