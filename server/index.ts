// 교실 컴퓨터에서 켜는 서버. 온라인 배포는 server/vercel.ts가 맡는다.
import { createServer, type IncomingMessage } from 'node:http'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { extname, join as pj, sep } from 'node:path'
import { createApi } from './app.ts'
import { fileBackend } from './store-file.ts'
import { db, save } from './store.ts'

const PORT = Number(process.env.PORT ?? 4173)
const DIST = pj(import.meta.dirname, '..', 'dist')
const isLocal = (r: IncomingMessage) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(r.socket.remoteAddress ?? '')
const hash = (pin: string, salt: string) => scryptSync(pin, salt, 32)
const lan = () => Object.values(networkInterfaces()).flat().filter(l => l?.family === 'IPv4' && !l.internal).map(l => `http://${l!.address}:${PORT}`)

const api = createApi({
  store: fileBackend, cloud: false, urls: lan, ip: r => r.socket.remoteAddress ?? '',
  auth: {
    kind: 'pin', ready: () => !!db.pin,
    canSetup: isLocal,
    check: pin => !!db.pin && timingSafeEqual(hash(pin, db.pin.salt), Buffer.from(db.pin.hash, 'hex')),
    setup(pin) { const salt = randomBytes(16).toString('hex'); db.pin = { salt, hash: hash(pin, salt).toString('hex') }; save() },
  },
})
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' }

createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0]
  if (path.startsWith('/api/')) return void await api(req, res, path)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  let f = DIST
  try { f = pj(DIST, decodeURIComponent(path)) } catch { /* 잘못된 주소는 첫 화면으로 */ }
  if (!f.startsWith(DIST + sep) || f.includes('\0') || !existsSync(f) || !statSync(f).isFile()) f = pj(DIST, 'index.html')
  if (!existsSync(f)) { res.statusCode = 503; res.end('run "npm run build" first'); return }
  res.setHeader('Content-Type', MIME[extname(f)] ?? 'application/octet-stream')
  res.setHeader('Cache-Control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
  createReadStream(f).pipe(res)
}).listen(PORT, () => {
  console.log(`반짝 트리 광장  http://localhost:${PORT}`)
  for (const u of lan()) console.log(`학생 접속 주소  ${u}`)
})
