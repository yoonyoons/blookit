import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { QuestionSet } from '../shared/types.ts'
import type { Room } from './engine.ts'
import { seedSet } from './seed.ts'

const dir = process.env.DATA_DIR ?? join(import.meta.dirname, '..', 'data')
const file = join(dir, 'store.json')
interface Data { pin: { salt: string; hash: string } | null; sets: QuestionSet[]; rooms: Room[] }
export const db: Data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { pin: null, sets: [seedSet], rooms: [] }
const prune = () => { db.rooms = db.rooms.filter(r => Date.now() - r.createdAt < 24 * 3600_000) }
prune()

export function flush() {
  prune()
  mkdirSync(dir, { recursive: true })
  const body = JSON.stringify(db)
  // 동기화 프로그램이 파일을 잡고 있으면 이름 바꾸기가 실패할 수 있어 직접 쓰기로 대신한다.
  try { writeFileSync(file + '.tmp', body); renameSync(file + '.tmp', file) } catch { writeFileSync(file, body) }
}
let timer: NodeJS.Timeout | null = null
export function save() {
  timer ??= setTimeout(() => { timer = null; try { flush() } catch (e) { console.error('저장 실패:', e) } }, 300)
}
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { flush(); process.exit(0) })
