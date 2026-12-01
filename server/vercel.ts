import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createApi } from './app.ts'
import { pgBackend } from './store-pg.ts'

const sha = (s: string) => createHash('sha256').update(s).digest()
// 온라인에서는 비밀번호를 환경 변수로만 정하고 화면에서는 만들 수 없다.
const pin = process.env.TEACHER_PIN ?? ''
const ready = pin.length >= 8 && pin.length <= 64

let api: ReturnType<typeof createApi> | null = null
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = process.env.DATABASE_URL
  if (!url) {
    res.statusCode = 503
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: 'Vercel 환경 변수 DATABASE_URL을 넣어 주세요.' }))
    return
  }
  api ??= createApi({
    store: pgBackend(url), cloud: true, urls: () => [],
    pin: { ready: () => ready, check: v => ready && timingSafeEqual(sha(v), sha(pin)), canSetup: () => false },
    // Vercel이 덮어쓰는 헤더라 방문자가 꾸며 보낼 수 없다.
    ip: r => String(r.headers['x-real-ip'] ?? r.socket.remoteAddress ?? ''),
  })
  await api(req, res, new URL(req.url ?? '/', 'http://x').pathname)
}
