import type { IncomingMessage, ServerResponse } from 'node:http'
import { createApi } from './app.ts'
import { verifyGoogle } from './google.ts'
import { pgBackend } from './store-pg.ts'

const clientId = (process.env.GOOGLE_CLIENT_ID ?? '').trim()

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
    auth: { kind: 'google', clientId, ready: !!clientId, verify: t => verifyGoogle(t, clientId) },
    // Vercel이 덮어쓰는 헤더라 방문자가 꾸며 보낼 수 없다.
    ip: r => String(r.headers['x-real-ip'] ?? r.socket.remoteAddress ?? ''),
  })
  await api(req, res, new URL(req.url ?? '/', 'http://x').pathname)
}
