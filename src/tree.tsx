import { useEffect, useRef } from 'react'

/** 전구 한 개가 빛 한 점이다. 600개를 넘으면 꼭대기 별까지 켜진다. */
export const FULL = 600

interface Spot { s: number; cos: number; sin: number; color: number }
// 앞에서부터 몇 개를 켜도 원뿔 전체에 고르게 퍼지도록 자리를 정한다.
const SPOTS: Spot[] = Array.from({ length: FULL }, (_, i) => {
  const s = Math.sqrt(.004 + .996 * ((.5 + i * .7548776662466927) % 1)), a = ((.5 + i * .5698402909980532) % 1) * Math.PI * 2
  return { s, cos: Math.cos(a), sin: Math.sin(a), color: i % 7 === 3 ? 2 : i % 3 === 0 ? 1 : 0 }
})
const RGB = ['255,178,46', '255,236,196', '255,84,64']
let sprites: HTMLCanvasElement[] | null = null
function glows() {
  return sprites ??= RGB.map(c => {
    const k = document.createElement('canvas')
    k.width = k.height = 64
    const g = k.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.1, `rgba(${c},.95)`); r.addColorStop(.28, `rgba(${c},.28)`); r.addColorStop(1, `rgba(${c},0)`)
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
    return k
  })
}

function draw(cv: HTMLCanvasElement, n: number, from: number, ms: number, span: number, foot: boolean) {
  const g = cv.getContext('2d')!, dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight
  if (!w || !h) return true
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.globalCompositeOperation = 'source-over'
  g.clearRect(0, 0, w, h)
  const H = Math.min(h * .86, w * 1.28), R = H * .36, cx = w / 2, top = foot ? h - H * 1.02 : (h - H) / 2 + H * .02
  const at = (p: Spot) => [cx + p.s * R * p.cos, top + p.s * H * .9 + p.s * R * .22 * p.sin] as const
  const dim = Math.max(1, H / 260)
  g.fillStyle = '#9fb8aa'
  for (let i = 0; i < FULL; i += H < 160 ? 6 : 1) { const [x, y] = at(SPOTS[i]); g.globalAlpha = .52 + .34 * SPOTS[i].sin; g.fillRect(x - dim / 2, y - dim / 2, dim, dim) }
  g.globalCompositeOperation = 'lighter'
  // 적을 때는 한 점이 크고, 많아지면 작아진다.
  const base = Math.max(4, H * .075 * Math.max(.62, 1.75 - .42 * Math.log10(n + 1)))
  let busy = false
  for (let i = 0; i < n; i++) {
    const p = SPOTS[i]
    let k = 1
    if (i >= from) {
      const age = (ms - (i - from) / Math.max(1, n - from) * span) / 700
      if (age < 1) busy = true
      if (age <= 0) continue
      if (age < 1) k = 1 + 1.6 * (1 - age) ** 3
    }
    const [x, y] = at(p), front = (p.sin + 1) / 2, d = base * (.6 + .55 * front) * k
    g.globalAlpha = .5 + .5 * front
    g.drawImage(glows()[p.color], x - d / 2, y - d / 2, d, d)
  }
  if (n >= FULL && !busy) { g.globalAlpha = 1; for (const [a, b] of [[H * .2, H * .035], [H * .035, H * .24], [H * .11, H * .11]]) g.drawImage(glows()[1], cx - a / 2, top - b / 2, a, b) }
  return !busy
}

/** 어두운 바탕 위에서만 쓴다. intro면 처음 나타날 때 한 번 차례로 켜지고, foot이면 밑동을 바닥에 맞춘다. */
export function LightTree({ bulbs, label, intro = false, foot = false }: { bulbs: number; label?: string; intro?: boolean; foot?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const shown = useRef<number | null>(null)
  const n = Math.max(0, Math.min(FULL, Math.floor(bulbs)))
  useEffect(() => {
    const cv = ref.current!
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const from = still ? n : Math.min(n, shown.current ?? (intro ? 0 : n))
    const span = Math.min(2000, (n - from) * 60)
    shown.current = n
    let raf = 0
    const t0 = performance.now()
    let rest = from === n
    const tick = (t: number) => { rest = draw(cv, n, from, t - t0, span, foot); if (!rest) raf = requestAnimationFrame(tick) }
    if (rest) draw(cv, n, n, 0, 0, foot)
    else raf = requestAnimationFrame(tick)
    const ro = new ResizeObserver(() => { if (rest) draw(cv, n, n, 0, 0, foot) })
    ro.observe(cv)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [n, intro, foot])
  return <canvas ref={ref} className="lights" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}
