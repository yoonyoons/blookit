import { useEffect, useRef, useState } from 'react'
import type { BoardState, ClassInfo, StudentGame, StudentRow, Question, QuestionSet, QuestionStat } from '../shared/types.ts'
import { CloseIcon, Link } from './art.tsx'
import { api, ApiError, clock, go, usePoll, useRemaining } from './lib.ts'
import { QuestionView } from './student.tsx'
import { LightTree } from './tree.tsx'

type Board = BoardState & { urls: string[] }

interface Me { ready: boolean; teacher: boolean; local: boolean; cloud: boolean; clientId: string; email: string }

export function TeacherGate({ path }: { path: string }) {
  const [me, setMe] = useState<Me | null>(null)
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const load = () => api<Me>('teacher/me').then(setMe, e => setErr(e.message))
  useEffect(() => { load() }, [])
  if (!me) return <main className="desk"><p className="desk-head">{err || '불러오는 중…'}</p></main>
  if (!me.teacher && me.cloud) return <main className="join dark"><div className="top"><Link to="/" className="plain">학생 입장 화면</Link></div><div className="art"><LightTree bulbs={600} /></div><div className="gate">
    <h1>선생님 화면</h1>
    {me.ready ? <><p>Google 계정으로 가입하거나 로그인하면 바로 반을 만들고 게임을 열 수 있어요.</p><GoogleButton clientId={me.clientId} onError={setErr} onCredential={async credential => { setErr(''); try { await api('teacher/google', { credential }); await load() } catch (x) { setErr((x as Error).message) } }} /></> : <p>Vercel 환경 변수 GOOGLE_CLIENT_ID를 넣고 다시 배포해 주세요.</p>}
    <p className="err" role="alert">{err}</p></div></main>
  if (!me.teacher) {
    const setup = !me.ready
    const blocked = setup && !me.local
    return <main className="join dark"><div className="top"><Link to="/" className="plain">학생 입장 화면</Link></div><div className="art"><LightTree bulbs={600} /></div><form className="gate" onSubmit={async e => { e.preventDefault(); setErr(''); try { await api(setup ? 'teacher/setup' : 'teacher/login', { pin }); setPin(''); await load() } catch (x) { setErr((x as Error).message) } }}>
      <h1>{setup ? '교사 비밀번호 만들기' : '선생님 화면'}</h1>
      {blocked ? <p>처음 비밀번호는 서버를 켠 컴퓨터에서 만들어 주세요.</p> : <>
        <label>비밀번호{setup ? ' (6글자 이상)' : ''}<input name="password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={pin} maxLength={64} onChange={e => setPin(e.target.value)} required /></label>
        <p className="err" role="alert">{err}</p><button className="primary">{setup ? '비밀번호 만들기' : '들어가기'}</button></>}
    </form></main>
  }
  const m = /^\/(teacher\/set|room|board)\/([^/]+)/.exec(path)
  if (m?.[1] === 'teacher/set') return <Editor id={m[2]} />
  if (m?.[1] === 'room') return <RoomPage code={m[2]} />
  if (m?.[1] === 'board') return <BoardPage code={m[2]} />
  const k = /^\/teacher\/class\/([^/]+)/.exec(path)
  if (k && me.cloud) return <ClassPage key={k[1]} id={k[1]} />
  return <Home me={me} onLogout={load} />
}

interface Gsi { initialize(o: object): void; renderButton(el: HTMLElement, o: object): void; disableAutoSelect(): void }
const gsi = () => (window as unknown as { google?: { accounts: { id: Gsi } } }).google?.accounts.id
function GoogleButton({ clientId, onCredential, onError }: { clientId: string; onCredential: (c: string) => void; onError: (m: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const cb = useRef(onCredential)
  cb.current = onCredential
  useEffect(() => {
    let stop = false
    const draw = () => {
      if (stop || !box.current) return
      gsi()!.initialize({ client_id: clientId, callback: (r: { credential: string }) => cb.current(r.credential), auto_select: false })
      gsi()!.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', locale: 'ko', width: 280 })
    }
    if (gsi()) { draw(); return () => { stop = true } }
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = draw
    s.onerror = () => { if (!stop) onError('Google 로그인 단추를 불러오지 못했어요. 인터넷 연결이나 차단 설정을 확인해 주세요.') }
    document.head.append(s)
    return () => { stop = true }
  }, [clientId])
  return <div className="google" ref={box} />
}

function Home({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [sets, setSets] = useState<QuestionSet[]>([])
  const [rooms, setRooms] = useState<BoardState[]>([])
  const [minutes, setMinutes] = useState(7)
  const [classes, setClasses] = useState<ClassInfo[]>([])
  const [classId, setClassId] = useState('')
  const [newClass, setNewClass] = useState('')
  const [err, setErr] = useState('')
  const load = () => Promise.all([api<QuestionSet[]>('sets'), api<BoardState[]>('rooms'), me.cloud ? api<ClassInfo[]>('classes') : []]).then(([s, r, c]) => { setSets(s); setRooms(r); setClasses(c); setClassId(x => c.some(y => y.id === x) ? x : c[0]?.id ?? '') }, e => setErr(e.message))
  useEffect(() => { load() }, [])
  const open = async (setId: string) => { try { const r = await api<{ code: string }>('rooms', { setId, minutes, classId }); go(`/room/${r.code}`) } catch (e) { setErr((e as Error).message) } }
  return <main className="desk">
    <header className="desk-head"><h1>수업 준비</h1><div className="who"><span>{me.email}</span><button className="plain" onClick={async () => { await api('teacher/logout', {}); gsi()?.disableAutoSelect(); onLogout() }}>로그아웃</button></div></header>
    <p className="err" role="alert">{err}</p>
    {me.cloud ? <section><h2>우리 반</h2><p className="hint">반 코드는 바뀌지 않아요. 학생이 늘 같은 닉네임으로 들어오면 학습 기록이 30일 동안 이어져요.</p>
      <ul className="list">{classes.map(c => <li key={c.id}><div className="roomrow"><b className="code">{c.code}</b><span className="cname">{c.name}</span></div><Link to={`/teacher/class/${c.id}`} className="btn">학습 기록</Link></li>)}</ul>
      <form className="addclass" onSubmit={async e => { e.preventDefault(); setErr(''); try { const r = await api<{ id: string }>('classes', { name: newClass }); setNewClass(''); await load(); setClassId(r.id) } catch (x) { setErr((x as Error).message) } }}><input name="class" aria-label="새 반 이름" placeholder="새 반 이름 (예: 5학년 2반)" autoComplete="off" maxLength={20} value={newClass} onChange={e => setNewClass(e.target.value)} required /><button className={classes.length ? 'btn' : 'primary'}>반 만들기</button></form></section> : null}
    <section><div className="row"><h2>문제 세트</h2>{classes.length ? <label className="pickclass"><b>게임할 반</b><select name="classId" value={classId} onChange={e => setClassId(e.target.value)}>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label> : null}<fieldset className="minutes"><legend>한 판 시간</legend>{[3, 5, 7, 10].map(m => <label key={m} className={m === minutes ? 'on' : ''}><input type="radio" name="minutes" checked={m === minutes} onChange={() => setMinutes(m)} />{m}분</label>)}</fieldset></div>
      <ul className="list">{sets.map(s => <li key={s.id}><div><b>{s.title}</b><span>{s.questions.length}문항</span></div><div className="acts">
        <button className="plain" onClick={async () => { if (confirm(`‘${s.title}’ 세트를 삭제할까요? 되돌릴 수 없어요.`)) { await api(`sets/${s.id}/delete`, {}); load() } }}>삭제</button>
        <Link to={`/teacher/set/${s.id}`} className="btn">수정·미리보기</Link><button className="primary" disabled={me.cloud && !classId} onClick={() => open(s.id)}>방 열기</button></div></li>)}</ul>
      {sets.length ? null : <p>아직 세트가 없어요. 새 세트를 만들어 시작하세요.</p>}<Link to="/teacher/set/new" className="btn">새 세트 만들기</Link></section>
    {rooms.length ? <section><h2>최근 방 (24시간)</h2><ul className="list">{rooms.map(r => <li key={r.code}><div className="roomrow"><b className="code">{r.entry}</b><span className={r.status === 'lobby' ? 'lobby-s' : r.status}>{{ lobby: '대기 중', running: '진행 중', ended: '끝남' }[r.status]}</span><span>{r.className ? `${r.className}, ` : ''}{r.title}, {r.ranks.length}명</span></div><Link to={`/room/${r.code}`} className="btn">{r.status === 'ended' ? '결과 보기' : '방으로 가기'}</Link></li>)}</ul></section> : null}
  </main>
}

const day = (ms: number) => new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' }).format(ms)
const pct = (c: number, n: number) => n ? `${Math.round(c / n * 100)}%` : '-'
function ClassPage({ id }: { id: string }) {
  const [c, setC] = useState<(ClassInfo & { games: BoardState[]; students: StudentRow[] }) | null>(null)
  const [err, setErr] = useState('')
  const [who, setWho] = useState<string | null>(null)
  const [log, setLog] = useState<StudentGame[] | null>(null)
  const [name, setName] = useState<string | null>(null)
  const load = () => api<NonNullable<typeof c>>(`classes/${id}`).then(setC, e => setErr(e.message))
  useEffect(() => { load() }, [id])
  useEffect(() => {
    if (who === null) return
    let stop = false
    setLog(null); setErr('')
    api<StudentGame[]>(`classes/${id}/student`, { name: who }).then(x => { if (!stop) setLog(x) }, e => { if (!stop) setErr(e.message) })
    return () => { stop = true }
  }, [who, id])
  const run = async (f: () => Promise<unknown>) => { setErr(''); try { await f() } catch (e) { setErr((e as Error).message) } }
  if (!c) return <main className="desk"><p className="desk-head">{err || '불러오는 중…'}</p><p><Link to="/teacher" className="btn">수업 준비로</Link></p></main>
  if (who !== null) return <main className="desk">
    <header className="desk-head"><h1>{who}</h1><button className="plain" onClick={() => { setWho(null); setErr('') }}>{c.name} 기록으로</button></header>
    <p className="err" role="alert">{err}</p>
    {log ? log.length ? log.map(g => <section key={g.code}><h2>{g.title}</h2><p className="hint">{day(g.at)}, {g.answered}번 풀어 {g.correct}번 정답 ({pct(g.correct, g.answered)}), 전구 {g.bulbs.toLocaleString()}개</p>
      <ol className="answers">{g.items.map((q, i) => <li key={i} className={q.choice === q.answer ? 'ok' : 'no'}><b>{q.choice === q.answer ? '정답' : '오답'}</b><div><p>{q.text}</p><p className="hint">{q.choice === q.answer ? q.options[q.answer] : `고른 답 ${q.options[q.choice]}, 정답 ${q.options[q.answer]}`}</p></div></li>)}</ol></section>) : <p>남아 있는 기록이 없어요.</p> : err ? null : <p>불러오는 중…</p>}
    <section><h2>기록 지우기</h2><p className="hint">이 닉네임의 30일 기록을 모두 지워요. 되돌릴 수 없어요.</p><button className="danger" onClick={() => { if (confirm(`‘${who}’의 학습 기록을 모두 지울까요? 되돌릴 수 없어요.`)) run(async () => { await api(`classes/${id}/student-delete`, { name: who }); setWho(null); await load() }) }}>이 학생 기록 지우기</button></section>
  </main>
  return <main className="desk">
    <header className="desk-head">{name === null ? <h1>{c.name}</h1> : <form className="addclass" onSubmit={e => { e.preventDefault(); run(async () => { await api(`classes/${id}/rename`, { name }); setName(null); await load() }) }}><input name="class" aria-label="반 이름" autoComplete="off" autoFocus maxLength={20} value={name} onChange={e => setName(e.target.value)} required /><button className="primary">저장</button><button type="button" className="plain" onClick={() => setName(null)}>취소</button></form>}<div className="who">{name === null ? <button className="plain" onClick={() => setName(c.name)}>이름 바꾸기</button> : null}<Link to="/teacher" className="plain">수업 준비로</Link></div></header>
    <p className="classcode">반 코드 <b>{c.code}</b></p><p className="err" role="alert">{err}</p>
    <section><h2>학생별 기록</h2><p className="hint">최근 30일 동안 한 문제 이상 푼 닉네임이에요. 30일이 지난 게임은 자동으로 지워져요. 닉네임만으로 들어오므로 다른 학생이 쓴 기록이 섞일 수 있어요.</p>
      {c.students.length ? <div className="tablewrap"><table><thead><tr><th>닉네임</th><th>게임</th><th>푼 문제</th><th>정답률</th><th>마지막</th></tr></thead><tbody>{c.students.map(s => <tr key={s.name}><td><button className="plain" onClick={() => { setWho(s.name); scrollTo(0, 0) }}>{s.name}</button></td><td>{s.games}번</td><td>{s.answered}개</td><td>{pct(s.correct, s.answered)}</td><td>{day(s.last)}</td></tr>)}</tbody></table></div> : <p>아직 학습 기록이 없어요.</p>}</section>
    <section><h2>지난 게임</h2>{c.games.length ? <ul className="list">{c.games.map(g => <li key={g.code}><div><b>{g.title}</b><span>{day(g.startedAt!)}, {g.ranks.length}명</span></div><Link to={`/room/${g.code}`} className="btn">결과 보기</Link></li>)}</ul> : <p>아직 한 게임이 없어요.</p>}</section>
    <section><h2>반 삭제</h2><p className="hint">반 코드와 이 반의 모든 학습 기록이 사라져요. 되돌릴 수 없어요.</p><button className="danger" onClick={() => { if (confirm(`‘${c.name}’ 반과 모든 학습 기록을 지울까요? 되돌릴 수 없어요.`)) run(async () => { await api(`classes/${id}/delete`, {}); go('/teacher') }) }}>이 반 삭제</button></section>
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
    <header className="desk-head"><p>{b.className ? `${b.className}, ` : ''}{b.title}, {b.minutes}분{b.status === 'running' ? `, 남은 시간 ${clock(left)}` : ''}</p><Link to="/teacher" className="plain">수업 준비로</Link></header>
    <div className="roomline"><h1 className="roomcode" aria-label={`입장 코드 ${b.entry}`}>{b.entry}</h1><div className="acts"><a className="btn" href={`/board/${code}`} target="_blank" rel="noreferrer">칠판 화면 열기</a>{b.status === 'lobby' ? <button className="primary" onClick={() => act('start')}>게임 시작</button> : b.status === 'running' ? <button className="danger" onClick={() => act('end')}>게임 끝내기</button> : null}</div></div><p className="err" role="alert">{err || error?.message}</p>
    {b.status === 'lobby' ? <section><h2>들어온 학생 {b.ranks.length}명</h2><ul className="chips">{b.ranks.map(p => <li key={p.id}>{p.name}<button aria-label={`${p.name} 내보내기`} onClick={() => act('kick', { id: p.id })}><CloseIcon /></button></li>)}</ul><p className="hint">닉네임이 알맞지 않으면 닉네임 옆 단추를 눌러 다시 입장하게 할 수 있어요.</p></section> : <>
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
    {b.status === 'lobby' ? <div className="lobby"><section className="entry"><p className="addr">{origin.replace(/^https?:\/\//, '')}</p><p className="lead">에 접속해 이 {b.className ? '반 ' : ''}코드를 넣으세요</p><p className={`bigcode ${b.entry.length > 5 ? 'six' : ''}`}>{b.entry}</p><div className="grow"><LightTree bulbs={b.ranks.length * 15} /></div></section>
      <section className="lobby-names"><h1>{b.ranks.length}명이 모였어요</h1>{b.ranks.length ? <ul className={b.ranks.length > 24 ? 'n4' : b.ranks.length > 12 ? 'n3' : ''}>{b.ranks.map(p => <li key={p.id}><span>{p.name}</span></li>)}</ul> : <p>들어온 학생의 닉네임이 여기에 나타나요.</p>}</section></div>
      : <div className={`arena ${b.status}`}><section className="square"><p className={`bigtime ${b.status === 'running' && left <= 30_000 ? 'low' : ''}`} role="timer">{b.status === 'ended' ? '끝!' : clock(left)}</p>
        <div className="trees">{podium.map(p => <figure key={p.id}><div className="t"><LightTree bulbs={p.bulbs} foot /></div><figcaption><b>{p.rank}위</b>{p.name}</figcaption></figure>)}</div></section>
        <section className="ranking"><h1>{b.status === 'ended' ? '최종 순위' : '지금 순위'}</h1><ol className={b.ranks.length > 12 ? 'two' : ''} style={{ ['--rows' as string]: Math.max(8, Math.ceil(b.ranks.length / (b.ranks.length > 12 ? 2 : 1))) }}>{b.ranks.map(p => <li key={p.id} className={p.rank === 1 && p.bulbs > 0 ? 'first' : ''}><b>{p.rank}</b><span>{p.name}</span><i>{p.bulbs.toLocaleString()}</i></li>)}</ol></section></div>}
    <footer className="board-foot"><span>{b.title}</span><span className="err">{err || error?.message}</span>{b.status === 'lobby' ? <button className="primary" onClick={() => act('start')}>게임 시작</button> : b.status === 'running' ? <button className="btn" onClick={() => act('end')}>게임 끝내기</button> : null}</footer>
  </main>
}
