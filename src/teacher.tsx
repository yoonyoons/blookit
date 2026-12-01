import { useEffect, useState } from 'react'
import type { BoardState, Question, QuestionSet, QuestionStat } from '../shared/types.ts'
import { CloseIcon, Link } from './art.tsx'
import { api, ApiError, clock, go, usePoll, useRemaining } from './lib.ts'
import { QuestionView } from './student.tsx'
import { LightTree } from './tree.tsx'

type Board = BoardState & { urls: string[] }

export function TeacherGate({ path }: { path: string }) {
  const [me, setMe] = useState<{ ready: boolean; teacher: boolean; local: boolean; cloud: boolean } | null>(null)
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const load = () => api<typeof me>('teacher/me').then(setMe, e => setErr(e.message))
  useEffect(() => { load() }, [])
  if (!me) return <main className="desk"><p className="desk-head">{err || '불러오는 중…'}</p></main>
  if (!me.teacher) {
    const setup = !me.ready
    const blocked = setup && !me.local
    return <main className="join dark"><div className="top"><Link to="/" className="plain">학생 입장 화면</Link></div><div className="art"><LightTree bulbs={600} /></div><form className="gate" onSubmit={async e => { e.preventDefault(); setErr(''); try { await api(setup ? 'teacher/setup' : 'teacher/login', { pin }); setPin(''); await load() } catch (x) { setErr((x as Error).message) } }}>
      <h1>{setup ? '교사 비밀번호 만들기' : '선생님 화면'}</h1>
      {blocked ? <p>{me.cloud ? 'Vercel 환경 변수 TEACHER_PIN에 8~64글자 비밀번호를 넣고 다시 배포해 주세요.' : '처음 비밀번호는 서버를 켠 컴퓨터에서 만들어 주세요.'}</p> : <>
        <label>비밀번호{setup ? ' (6글자 이상)' : ''}<input name="password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={pin} maxLength={64} onChange={e => setPin(e.target.value)} required /></label>
        <p className="err" role="alert">{err}</p><button className="primary">{setup ? '비밀번호 만들기' : '들어가기'}</button></>}
    </form></main>
  }
  const m = /^\/(teacher\/set|room|board)\/([^/]+)/.exec(path)
  if (m?.[1] === 'teacher/set') return <Editor id={m[2]} />
  if (m?.[1] === 'room') return <RoomPage code={m[2]} />
  if (m?.[1] === 'board') return <BoardPage code={m[2]} />
  return <Home onLogout={load} />
}

function Home({ onLogout }: { onLogout: () => void }) {
  const [sets, setSets] = useState<QuestionSet[]>([])
  const [rooms, setRooms] = useState<BoardState[]>([])
  const [minutes, setMinutes] = useState(7)
  const [err, setErr] = useState('')
  const load = () => Promise.all([api<QuestionSet[]>('sets'), api<BoardState[]>('rooms')]).then(([s, r]) => { setSets(s); setRooms(r) }, e => setErr(e.message))
  useEffect(() => { load() }, [])
  const open = async (setId: string) => { try { const r = await api<{ code: string }>('rooms', { setId, minutes }); go(`/room/${r.code}`) } catch (e) { setErr((e as Error).message) } }
  return <main className="desk">
    <header className="desk-head"><h1>수업 준비</h1><button className="plain" onClick={async () => { await api('teacher/logout', {}); onLogout() }}>로그아웃</button></header>
    <p className="err" role="alert">{err}</p>
    <section><div className="row"><h2>문제 세트</h2><fieldset className="minutes"><legend>한 판 시간</legend>{[3, 5, 7, 10].map(m => <label key={m} className={m === minutes ? 'on' : ''}><input type="radio" name="minutes" checked={m === minutes} onChange={() => setMinutes(m)} />{m}분</label>)}</fieldset></div>
      <ul className="list">{sets.map(s => <li key={s.id}><div><b>{s.title}</b><span>{s.questions.length}문항</span></div><div className="acts">
        <button className="plain" onClick={async () => { if (confirm(`‘${s.title}’ 세트를 삭제할까요? 되돌릴 수 없어요.`)) { await api(`sets/${s.id}/delete`, {}); load() } }}>삭제</button>
        <Link to={`/teacher/set/${s.id}`} className="btn">수정·미리보기</Link><button className="primary" onClick={() => open(s.id)}>방 열기</button></div></li>)}</ul>
      {sets.length ? null : <p>아직 세트가 없어요. 새 세트를 만들어 시작하세요.</p>}<Link to="/teacher/set/new" className="btn">새 세트 만들기</Link></section>
    {rooms.length ? <section><h2>최근 방 (24시간)</h2><ul className="list">{rooms.map(r => <li key={r.code}><div className="roomrow"><b className="code">{r.code}</b><span className={r.status === 'lobby' ? 'lobby-s' : r.status}>{{ lobby: '대기 중', running: '진행 중', ended: '끝남' }[r.status]}</span><span>{r.title}, {r.ranks.length}명</span></div><Link to={`/room/${r.code}`} className="btn">{r.status === 'ended' ? '결과 보기' : '방으로 가기'}</Link></li>)}</ul></section> : null}
  </main>
}

const blank = (): Question => ({ id: crypto.getRandomValues(new Uint32Array(1))[0].toString(16), text: '', options: ['', '', '', ''], answer: 0, note: '' })
function Editor({ id }: { id: string }) {
  const [set, setSet] = useState<QuestionSet | null>(id === 'new' ? { id, title: '', questions: [blank(), blank()] } : null)
  const [err, setErr] = useState('')
  const [dirty, setDirty] = useState(false)
  const [preview, setPreview] = useState<{ i: number; choice: number | null } | null>(null)
  useEffect(() => { if (id !== 'new') api<QuestionSet[]>('sets').then(a => { const s = a.find(x => x.id === id); if (s) setSet(s); else setErr('문제 세트를 찾지 못했어요.') }, e => setErr(e.message)) }, [id])
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [dirty])
  if (!set) return <main className="desk"><p className="desk-head">{err || '불러오는 중…'}</p></main>
  const edit = (s: QuestionSet) => { setSet(s); setDirty(true) }
  const upd = (i: number, f: Partial<Question>) => edit({ ...set, questions: set.questions.map((q, k) => k === i ? { ...q, ...f } : q) })
  const save = async () => {
    setErr('')
    try { await api(id === 'new' ? 'sets' : `sets/${id}`, { title: set.title, questions: set.questions }); go('/teacher') }
    catch (e) { setErr((e as Error).message) }
  }
  if (preview) { const q = set.questions[preview.i]; return <main className="play preview"><div className="work"><div className="preview-bar"><b>미리보기 {preview.i + 1} / {set.questions.length}</b><button className="btn" onClick={() => setPreview(null)}>편집으로 돌아가기</button></div>
    <QuestionView busy={false} turn={{ id: 'p', phase: preview.choice === null ? 'question' : 'feedback', text: q.text, options: q.options, choice: preview.choice, answer: q.answer, note: q.note, earned: 0, cards: [] }} onAnswer={choice => setPreview({ ...preview, choice })} onNext={() => setPreview({ i: (preview.i + 1) % set.questions.length, choice: null })} /></div></main> }
  return <main className="desk">
    <header className="desk-head"><h1>문제 세트 편집</h1><button className="plain" onClick={() => { if (!dirty || confirm('저장하지 않은 내용이 사라져요. 나갈까요?')) go('/teacher') }}>목록으로</button></header>
    <label className="field">세트 이름<input name="title" autoComplete="off" value={set.title} maxLength={40} onChange={e => edit({ ...set, title: e.target.value })} /></label>
    {set.questions.map((q, i) => <fieldset className="qedit" key={q.id}><legend>{i + 1}번 문항</legend>
      <label className="field">문제<textarea name={`q${i}`} rows={2} value={q.text} maxLength={200} onChange={e => upd(i, { text: e.target.value })} /></label>
      <p className="hint">보기를 2~4개 적고 정답에 표시하세요.</p>
      <div className="opts">{q.options.map((o, k) => <div className={`opt ${q.answer === k ? 'on' : ''}`} key={k}><input type="radio" name={`ans-${q.id}`} aria-label={`${k + 1}번 보기가 정답`} checked={q.answer === k} onChange={() => upd(i, { answer: k })} /><input name={`q${i}o${k}`} autoComplete="off" aria-label={`${k + 1}번 보기`} value={o} maxLength={80} onChange={e => upd(i, { options: q.options.map((x, n) => n === k ? e.target.value : x) })} />
        {q.answer === k ? <span className="opt-tag">정답</span> : null}<button className="plain" disabled={q.options.length <= 2} onClick={() => upd(i, { options: q.options.filter((_, n) => n !== k), answer: q.answer > k ? q.answer - 1 : q.answer === k ? 0 : q.answer })}>빼기</button></div>)}</div>
      {q.options.length < 4 ? <button className="plain" onClick={() => upd(i, { options: [...q.options, ''] })}>보기 추가</button> : null}
      <label className="field">한 줄 해설<input name={`q${i}note`} autoComplete="off" value={q.note} maxLength={160} onChange={e => upd(i, { note: e.target.value })} /></label>
      <button className="plain" disabled={set.questions.length <= 2} onClick={() => edit({ ...set, questions: set.questions.filter((_, n) => n !== i) })}>이 문항 삭제</button>
    </fieldset>)}
    <div className="savebar"><p className="err" role="alert">{err}</p><button className="btn" disabled={set.questions.length >= 60} onClick={() => edit({ ...set, questions: [...set.questions, blank()] })}>문항 추가</button><button className="btn" onClick={() => setPreview({ i: 0, choice: null })}>미리보기</button><button className="primary" onClick={save}>세트 저장</button></div>
  </main>
}

function useRoom(code: string) {
  const poll = usePoll<Board>(`rooms/${code}`, 1000)
  const [err, setErr] = useState('')
  const act = async (a: string, b: object = {}) => {
    if (a === 'end' && !confirm('지금 게임을 끝낼까요? 점수가 확정돼요.')) return
    try { setErr(''); poll.put(await api<Board>(`rooms/${code}/${a}`, b)) } catch (e) { setErr((e as Error).message) }
  }
  return { b: poll.data, error: poll.error as ApiError | null, err, act }
}

function RoomPage({ code }: { code: string }) {
  const { b, error, err, act } = useRoom(code)
  const left = useRemaining(b?.endsAt, b?.now)
  const [stats, setStats] = useState<QuestionStat[] | null>(null)
  const status = b?.status
  useEffect(() => {
    if (!status || status === 'lobby') return
    const f = () => api<QuestionStat[]>(`rooms/${code}/stats`).then(setStats, () => {})
    f()
    if (status === 'running') { const t = setInterval(f, 4000); return () => clearInterval(t) }
  }, [status, code])
  if (!b) return <main className="desk"><p className="desk-head">{error?.message ?? '불러오는 중…'}</p>{error ? <p><Link to="/teacher" className="btn">수업 준비로</Link></p> : null}</main>
  const sorted = stats?.toSorted((x, y) => (x.total ? x.correct / x.total : 2) - (y.total ? y.correct / y.total : 2))
  return <main className="desk">
    <header className="desk-head"><p>{b.title}, {b.minutes}분{b.status === 'running' ? `, 남은 시간 ${clock(left)}` : ''}</p><Link to="/teacher" className="plain">수업 준비로</Link></header>
    <div className="roomline"><h1 className="roomcode" aria-label={`방 ${b.code}`}>{b.code}</h1><div className="acts"><a className="btn" href={`/board/${code}`} target="_blank" rel="noreferrer">칠판 화면 열기</a>{b.status === 'lobby' ? <button className="primary" onClick={() => act('start')}>게임 시작</button> : b.status === 'running' ? <button className="danger" onClick={() => act('end')}>게임 끝내기</button> : null}</div></div><p className="err" role="alert">{err || error?.message}</p>
    {b.status === 'lobby' ? <section><h2>들어온 학생 {b.ranks.length}명</h2><ul className="chips">{b.ranks.map(p => <li key={p.id}>{p.name}<button aria-label={`${p.name} 내보내기`} onClick={() => act('kick', { id: p.id })}><CloseIcon /></button></li>)}</ul><p className="hint">별명이 알맞지 않으면 별명 옆 단추를 눌러 다시 입장하게 할 수 있어요.</p></section> : <>
      <section><h2>문항별 첫 시도 결과</h2><p className="hint">정답률이 낮은 문항부터 보여 줘요. 이 화면은 칠판에 띄우지 마세요.</p>
        <div>{sorted ? null : <p>불러오는 중…</p>}{sorted?.map(q => <article className="stat" key={q.id}><div><h3>{q.text}</h3><p className="pct">{q.total ? <><b>{Math.round(q.correct / q.total * 100)}%</b> 정답 ({q.total}명 중 {q.correct}명)</> : '응답 없음'}</p></div>
          <ol>{q.options.map((o, i) => <li key={i} className={i === q.answer ? 'ans' : ''}><span>{o}{i === q.answer ? ' (정답)' : q.topWrong.includes(i) ? ' (가장 많은 오답)' : ''}</span><span className="barline"><i style={{ width: `${q.total ? q.counts[i] / q.total * 100 : 0}%` }} /></span><b>{q.counts[i]}명</b></li>)}</ol></article>)}</div></section>
      <section><h2>순위</h2><ol className="ranklist">{b.ranks.map(p => <li key={p.id}><b>{p.rank}위</b><span>{p.name}</span><span>{p.bulbs.toLocaleString()}개</span></li>)}</ol></section></>}
  </main>
}

function BoardPage({ code }: { code: string }) {
  const { b, error, err, act } = useRoom(code)
  const left = useRemaining(b?.endsAt, b?.now)
  if (!b) return <main className="join dark"><div className="top" /><div className="gate">{error ? <><p>{error.message}</p><Link to="/teacher" className="primary">수업 준비로</Link></> : <p>불러오는 중…</p>}</div></main>
  const total = b.minutes * 60_000
  const origin = /^(localhost|127\.)/.test(location.hostname) ? b.urls[0] ?? location.origin : location.origin
  const podium = b.ranks.slice(0, 3)
  return <main className="board dark">
    {b.status === 'running' ? <div className="timebar"><i style={{ transform: `scaleX(${left / total})` }} /></div> : null}
    {b.status === 'lobby' ? <div className="lobby"><section className="entry"><p className="addr">{origin.replace(/^https?:\/\//, '')}</p><p className="lead">에 접속해 이 코드를 넣으세요</p><p className="bigcode">{b.code}</p><div className="grow"><LightTree bulbs={b.ranks.length * 15} /></div></section>
      <section className="lobby-names"><h1>{b.ranks.length}명이 모였어요</h1>{b.ranks.length ? <ul className={b.ranks.length > 24 ? 'n4' : b.ranks.length > 12 ? 'n3' : ''}>{b.ranks.map(p => <li key={p.id}><span>{p.name}</span></li>)}</ul> : <p>들어온 학생의 별명이 여기에 나타나요.</p>}</section></div>
      : <div className={`arena ${b.status}`}><section className="square"><p className={`bigtime ${b.status === 'running' && left <= 30_000 ? 'low' : ''}`} role="timer">{b.status === 'ended' ? '끝!' : clock(left)}</p>
        <div className="trees">{podium.map(p => <figure key={p.id}><div className="t"><LightTree bulbs={p.bulbs} foot /></div><figcaption><b>{p.rank}위</b>{p.name}</figcaption></figure>)}</div></section>
        <section className="ranking"><h1>{b.status === 'ended' ? '최종 순위' : '지금 순위'}</h1><ol className={b.ranks.length > 12 ? 'two' : ''} style={{ ['--rows' as string]: Math.max(8, Math.ceil(b.ranks.length / (b.ranks.length > 12 ? 2 : 1))) }}>{b.ranks.map(p => <li key={p.id} className={p.rank === 1 && p.bulbs > 0 ? 'first' : ''}><b>{p.rank}</b><span>{p.name}</span><i>{p.bulbs.toLocaleString()}</i></li>)}</ol></section></div>}
    <footer className="board-foot"><span>{b.title}</span><span className="err">{err || error?.message}</span>{b.status === 'lobby' ? <button className="primary" onClick={() => act('start')}>게임 시작</button> : b.status === 'running' ? <button className="btn" onClick={() => act('end')}>게임 끝내기</button> : null}</footer>
  </main>
}
