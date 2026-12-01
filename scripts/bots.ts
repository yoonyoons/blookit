// 모의 학생: node scripts/bots.ts <방 코드> [인원=24] [주소]
// 서로 다른 속도로 풀고, 모든 요청을 두 번씩 보내며, 중복 반영이 있으면 오류로 센다.
import type { PlayState } from '../shared/types.ts'
import { seedSet } from '../server/seed.ts'
const [code, n = '24', base = 'http://localhost:4173'] = process.argv.slice(2)
const names = ['가람', '나래', '다온', '라온', '마루', '바다', '사랑', '아라', '자람', '찬솔', '하늘', '하람', '누리', '도담', '로운', '미르', '보람', '새봄', '온유', '지우', '초롱', '푸름', '해솔', '윤슬']
let errors = 0, dup = 0, requests = 0
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
async function call(path: string, token: string | null, body?: object): Promise<any> {
  requests++
  const r = await fetch(`${base}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  const d = await r.json()
  if (!r.ok) { errors++; console.log(path, d.error) }
  return d
}
async function bot(i: number) {
  const { token } = await call('join', null, { code, name: names[i] ?? `학생${i}` })
  if (!token) return
  const speed = 250 + i * 60
  for (;;) {
    const s: PlayState = await call('play', token)
    if (s.status === 'ended') return
    if (s.turn) {
      const t = s.turn
      const body = t.phase === 'question'
        ? (() => { const q = seedSet.questions.find(x => x.text === t.text)!; const right = q.options.indexOf(q.options[q.answer]); return ['answer', { turnId: t.id, choice: Math.random() < .75 ? right : Math.floor(Math.random() * t.options.length) }] as const })()
        : t.phase === 'feedback' ? ['next', { turnId: t.id }] as const
          : ['choose', { turnId: t.id, cardId: t.cards[Math.floor(Math.random() * 2)], targetId: s.players.find(p => p.id !== s.me.id)?.id }] as const
      const [a, b]: PlayState[] = await Promise.all([call(`play/${body[0]}`, token, body[1]), call(`play/${body[0]}`, token, body[1])])
      const c: PlayState = await call('play', token)
      if (a.me.answered !== b.me.answered || a.me.correct !== b.me.correct || (body[0] === 'answer' && c.me.answered !== s.me.answered + 1 && c.status === 'running') || (a.turn?.id !== b.turn?.id)) dup++
    }
    await wait(speed)
  }
}
await Promise.all(Array.from({ length: Number(n) }, (_, i) => bot(i)))
console.log({ 요청: requests, 오류: errors, 중복반영: dup })
