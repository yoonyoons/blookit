import { useEffect, useRef, useState } from 'react'
import { CARD } from '../shared/cards.ts'
import type { PlayState, TurnView } from '../shared/types.ts'
import { CardIcon, Link } from './art.tsx'
import { api, ApiError, clock, getToken, go, setToken, usePoll, useRemaining } from './lib.ts'
import { PrankLayer } from './prank.tsx'
import { LightTree } from './tree.tsx'

const CLOUD = !!import.meta.env.VITE_CLOUD
const DIGITS = CLOUD ? 6 : 5
export function Join() {
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('code')?.replace(/\D/g, '').slice(0, DIGITS) ?? '')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function enter() {
    setBusy(true); setErr('')
    try { const r = await api<{ token: string }>('join', { code, name }); setToken(r.token); go('/play') }
    catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <main className="join dark">
      <div className="top"><Link to="/teacher" className="plain">선생님 화면</Link></div>
      <div className="art"><LightTree bulbs={600} intro /></div>
      <form className="gate" onSubmit={e => { e.preventDefault(); enter() }}>
        <h1>반짝 트리 광장</h1>
        <p>문제를 맞혀 전구를 모으고, 내 트리를 가장 밝게 켜 보세요.</p>
        <label>{CLOUD ? '반 코드' : '방 코드'}<input name="code" className="code-in" inputMode="numeric" autoComplete="off" placeholder={`숫자 ${DIGITS}자리`} value={code} maxLength={DIGITS} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required /></label>
        <label>닉네임<input name="nickname" autoComplete="off" spellCheck={false} placeholder="8글자까지" value={name} maxLength={8} onChange={e => setName(e.target.value)} required /></label>
        <p className="err" role="alert">{err}</p>
        <button className="primary" disabled={busy}>{busy ? '들어가는 중…' : '광장에 들어가기'}</button>
        {getToken() ? <Link to="/play" className="plain">하던 게임으로 돌아가기</Link> : null}
      </form>
    </main>
  )
}

/** 교사 미리보기에서도 쓰는 문제 화면 */
export function QuestionView({ turn, busy, onAnswer, onNext }: { turn: TurnView; busy: boolean; onAnswer: (i: number) => void; onNext: () => void }) {
  const fb = turn.phase === 'feedback'
  const [sent, setSent] = useState<number | null>(null)
  return (
    <section className="question">
      <h2 tabIndex={-1} className="qtext">{turn.text}</h2>
      <div className={`options n${turn.options.length}`}>
        {turn.options.map((o, i) => {
          const mark = fb ? (i === turn.answer ? 'is-right' : i === turn.choice ? 'is-wrong' : 'is-dim') : busy && sent === i ? 'is-sent' : ''
          return <button key={i} className={`option ${mark}`} disabled={busy || fb} onClick={() => { setSent(i); onAnswer(i) }}>
            <span className="num">{i + 1}</span>
            {fb && i === turn.answer ? <em>정답</em> : fb && i === turn.choice ? <em>내가 고른 답</em> : null}
            <span className="txt">{o}</span>
          </button>
        })}
      </div>
      {fb ? <div className="note" role="status"><p><b>정답은 {turn.answer! + 1}번, {turn.options[turn.answer!]}</b></p>{turn.note ? <p>{turn.note}</p> : null}<button className="primary" onClick={onNext} disabled={busy} autoFocus>다음 문제</button></div> : null}
    </section>
  )
}

// 카드에서 가장 크게 보이는 숫자. 규칙은 shared/cards.ts의 설명과 같아야 한다.
const FIGURE: Record<string, [string, string]> = {
  strand: ['+12', '지금'], bellbox: ['+28', '지금'], topstar: ['+45', '지금'], album: ['+4', '맞힌 문제마다'],
  cord: ['+2', '다음 정답부터 계속'], socket: ['+4', '다음 정답부터 계속'], musicbox: ['+7', '다음 정답부터 계속'], windmill: ['×2', '다음 정답 3번 동안'], calendar: ['+14', '다음 정답 4번 동안'],
  garland: ['+8', '연속 정답마다'], sled: ['+50', '다음 문제를 맞히면'], lantern: ['+30', '틀렸던 문제를 맞히면'],
  carol: ['+25', '친구는 +8'], cookies: ['×3', '친구의 정답당 전구'], race: ['+42', '친구보다 적을 때'],
  socks: ['+18', '친구에게 장난'], bells: ['+18', '친구에게 장난'], dark: ['+18', '친구에게 장난'],
}
function Cards({ s, busy, onChoose }: { s: PlayState; busy: boolean; onChoose: (c: string, t: string | null) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const t = s.turn!
  if (picked) return (
    <section className="targets">
      <h2>{CARD[picked].name}, 누구와 할까요?</h2>
      <div className="target-grid">{s.players.filter(p => p.id !== s.me.id).map(p => <button key={p.id} disabled={busy} onClick={() => onChoose(picked, p.id)}>{p.name}</button>)}</div>
      <button className="plain" onClick={() => setPicked(null)}>카드 다시 고르기</button>
    </section>
  )
  return (
    <section className="reward">
      <h2 role="status">정답! 전구 +{t.earned}</h2>
      <p>카드 한 장을 고르세요.</p>
      <div className="cards">{t.cards.map((id, i) => { const c = CARD[id]; return (
        <button key={id} className="gift" disabled={busy} onClick={() => c.target ? setPicked(id) : onChoose(id, null)}>
          <span className="gift-kind"><CardIcon id={id} />{i + 1}. {c.kind}</span><span className="figure"><b>{FIGURE[id][0]}</b>{FIGURE[id][1]}</span><strong>{c.name}</strong><span className="effect">{c.effect}</span>
          <small>{c.target ? '친구 한 명을 골라요' : '나에게 적용돼요'}</small>
        </button>) })}</div>
    </section>
  )
}

export function Play() {
  const { data: s, error, put } = usePoll<PlayState>('play', 1200)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const lock = useRef(false)
  const cleared = useRef('')
  const left = useRemaining(s?.endsAt, s?.now)
  const phaseKey = s?.turn ? s.turn.id + s.turn.phase : ''

  async function act(path: string, body: object) {
    if (lock.current) return
    lock.current = true; setBusy(true); setMsg('')
    try { put(await api<PlayState>(`play/${path}`, body)) } catch (e) { setMsg((e as Error).message) }
    finally { lock.current = false; setBusy(false) }
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]')) return
      const n = Number(e.key) - 1
      if (!(n >= 0 && n < 4)) return
      const b = document.querySelectorAll<HTMLButtonElement>('.play .option, .play .gift')[n]
      if (b && !b.disabled) b.click()
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  useEffect(() => { if (phaseKey.endsWith('question')) document.querySelector<HTMLElement>('.qtext')?.focus({ preventScroll: true }) }, [phaseKey])

  if (error?.status === 401 || !getToken()) return <main className="join dark"><div className="top" /><div className="art"><LightTree bulbs={0} /></div><div className="gate"><h1>입장 정보가 없어요</h1><p>방이 끝났거나 선생님이 닉네임을 바꾸도록 내보냈어요.</p><button className="primary" onClick={() => { setToken(null); go('/') }}>다시 들어가기</button></div></main>
  if (!s) return <main className="join dark"><div className="top" /><div className="gate"><p role="status">{error?.message ?? '광장으로 가는 중…'}</p></div></main>

  return (
    <main className="play">
      <aside className={`mine dark ${s.status === 'running' ? '' : 'big'}`}>
        <span className="me">{s.me.name}</span>
        {s.status === 'running' ? <span className={`time ${left <= 30_000 ? 'low' : ''}`} role="timer" aria-label="남은 시간">{clock(left)}</span> : null}
        <div className="mytree"><LightTree bulbs={s.me.bulbs} label={`전구 ${s.me.bulbs}개로 밝힌 내 트리`} /></div>
        <span className="count"><b>{s.me.bulbs.toLocaleString()}</b> 전구</span>
        {s.status === 'ended' ? null : <span className="rate">정답당 <b>{s.me.rate}개</b></span>}
      </aside>
      <div className="work">
      {s.status === 'running' && s.me.boosts.length ? <p className="boosts">{s.me.boosts.join(', ')}</p> : null}
      {msg || (error as ApiError | null)?.status === 0 ? <p className="err bar" role="alert">{msg || error!.message}</p> : null}
      {s.status === 'lobby' ? <section className="wait"><h1>들어왔어요!</h1><p>칠판에서 내 닉네임을 확인하고 시작을 기다려 주세요.</p><p className="names">{s.players.map(p => <span key={p.id} className={p.id === s.me.id ? 'is-me' : ''}>{p.name}</span>)}</p></section> : null}
      {s.status === 'ended' ? <section className="wait"><h1>{s.me.rank}위로 트리를 밝혔어요</h1><p className="final"><span><b>{s.me.bulbs.toLocaleString()}</b>모은 전구</span><span><b>{s.me.correct}</b>맞힌 문제</span><span><b>{s.me.answered}</b>푼 문제</span></p><button className="btn" onClick={() => { setToken(null); go('/') }}>새 방에 들어가기</button></section> : null}
      {s.turn && s.turn.phase !== 'cards' ? <>
        {s.last && s.turn.phase === 'question' ? <p className="last" role="status">{s.last}</p> : null}
        <QuestionView key={s.turn.id} turn={s.turn} busy={busy} onAnswer={i => act('answer', { turnId: s.turn!.id, choice: i })} onNext={() => act('next', { turnId: s.turn!.id })} />
      </> : null}
      {s.turn?.phase === 'cards' ? <Cards key={s.turn.id} s={s} busy={busy} onChoose={(cardId, targetId) => act('choose', { turnId: s.turn!.id, cardId, targetId })} /> : null}
      </div>
      {s.prank && s.prank.id !== cleared.current ? <PrankLayer key={s.prank.id} kind={s.prank.kind} from={s.prank.from} onClear={() => { const id = s.prank!.id; if (cleared.current === id) return; cleared.current = id; put({ ...s, prank: null }); api<PlayState>('play/prank', { id }).then(put, () => {}) }} /> : null}
    </main>
  )
}
