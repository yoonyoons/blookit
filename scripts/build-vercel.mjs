// dist와 서버를 Vercel Build Output 형식(.vercel/output)으로 묶는다.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

const out = '.vercel/output'
const fn = `${out}/functions/api.func`
rmSync(out, { recursive: true, force: true })
mkdirSync(fn, { recursive: true })
cpSync('dist', `${out}/static`, { recursive: true })
await build({
  configFile: false, logLevel: 'warn', publicDir: false,
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'server/vercel.ts', outDir: fn, emptyOutDir: false, target: 'node24', rollupOptions: { output: { format: 'es', entryFileNames: 'index.mjs' } } },
})
const json = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2))
json(`${fn}/.vc-config.json`, { runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, regions: ['icn1'], maxDuration: 15 })
json(`${out}/config.json`, {
  version: 3,
  routes: [
    { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/(.*)', headers: { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' }, continue: true },
    { src: '/api/(.*)', dest: '/api' },
    { handle: 'filesystem' },
    { src: '/assets/(.*)', status: 404 },
    { src: '/(.*)', dest: '/index.html' },
  ],
  crons: [{ path: '/api/cleanup', schedule: '0 19 * * *' }],
})
console.log('Vercel 출력 완료:', out)
