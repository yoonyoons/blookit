import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Prank } from '../shared/cards.ts'

const mix = <T,>(a: T[]) => a.map(v => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map(x => x[1])
const MARK = ['M12 24h26M12 34h26M12 44h26', 'M20 24h.1M31 31h.1M20 38h.1M31 46h.1', 'm25 23 3 6 6 1-5 5 1 7-5-4-6 4 2-7-5-5 6-1z', 'M18 18v32M25 18v32M32 18v32M12 25h26M12 34h26M12 43h26']
const PATTERN = ['줄무늬', '물방울', '별무늬', '체크']

/** 깜짝 장난. 풀면 바로, 못 풀어도 6초 뒤에 닫힌다. 모두 키보드로도 풀 수 있다. */
export function PrankLayer({ kind, from, onClear }: { kind: Prank; from: string; onClear: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const done = useRef(onClear)
  done.current = onClear
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    const t = setTimeout(() => done.current(), 6000)
    return () => { clearTimeout(t); d.close() }
  }, [])
  const clear = () => done.current()
  return (
    <dialog ref={ref} className={`prank prank-${kind}`} onCancel={e => { e.preventDefault(); clear() }} aria-labelledby="prank-title">
      <p id="prank-title"><b>{from}</b>의 깜짝 장난!</p>
      {kind === 'socks' ? <Socks done={clear} /> : kind === 'bells' ? <Bells done={clear} /> : <Dark done={clear} />}
    </dialog>
  )
}

function Socks({ done }: { done: () => void }) {
  const [items] = useState(() => { const pair = Math.floor(Math.random() * 4); return mix([0, 1, 2, 3, pair]) })
  const [first, setFirst] = useState<number | null>(null)
  const pick = (i: number) => {
    if (first === null) setFirst(i)
    else if (first !== i && items[first] === items[i]) done()
    else setFirst(first === i ? null : i)
  }
  return <>
    <h2>무늬가 같은 양말 두 짝을 누르세요</h2>
    <div className="prank-row">{items.map((v, i) => (
      <button key={i} className={`sock sock-${v}`} aria-pressed={first === i} onClick={() => pick(i)}>
        <svg viewBox="0 0 60 80" aria-hidden="true"><path d="M12 4h26v40l14 14c6 12-10 22-20 13L12 54z" /><path className="cuff" d="M12 4h26v12H12z" /><path className="mark" d={MARK[v]} /></svg>{PATTERN[v]}
      </button>))}</div>
  </>
}

function Bells({ done }: { done: () => void }) {
  const [items] = useState(() => mix([1, 2, 3, 4]))
  const [n, setN] = useState(1)
  return <>
    <h2>1부터 4까지 순서대로 울리세요</h2>
    <div className="prank-row">{items.map(v => (
      <button key={v} className="bell" disabled={v < n} onClick={() => { if (v !== n) setN(1); else if (v === 4) done(); else setN(n + 1) }}>{v}</button>))}</div>
  </>
}

function Dark({ done }: { done: () => void }) {
  const [pos] = useState(() => ({ left: `${15 + Math.random() * 65}%`, top: `${38 + Math.random() * 42}%` }))
  const box = useRef<HTMLDivElement>(null)
  const move = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    box.current!.style.setProperty('--x', `${e.clientX - r.left}px`)
    box.current!.style.setProperty('--y', `${e.clientY - r.top}px`)
  }
  return <>
    <h2>손전등을 움직여 스위치를 찾으세요</h2>
    <div ref={box} className="dark-box" onPointerMove={move} onPointerDown={move}>
      <button className="switch" style={pos} onClick={done} aria-label="불 켜기">켜기</button><div className="dark-veil" />
    </div>
  </>
}
