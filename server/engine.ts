// 게임 규칙. 모든 함수는 동기식이라 한 요청의 점수 변경이 한 번에(트랜잭션처럼) 반영된다.
import { randomBytes, randomInt } from 'node:crypto'
import { CARD, CARDS, type Prank } from '../shared/cards.ts'
import type { BoardState, PlayState, Question, QuestionSet, QuestionStat, RankRow, Status } from '../shared/types.ts'

export class GameError extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}
export interface Turn { id: string; qid: string; phase: 'question' | 'feedback' | 'cards' | 'done'; choice: number | null; correct: boolean | null; earned: number; cards: string[]; picked: string | null; targetId: string | null; effectId: string | null; at: number | null }
export interface Player {
  id: string; token: string; name: string; bulbs: number; rate: number; correct: number; answered: number; streak: number
  queue: string[]; turn: Turn | null; last: string | null; wrong: string[]
  windmill: number; calendar: number; sled: boolean; lantern: number
  pranks: { id: string; kind: Prank; from: string; at: number }[]; prankedAt: number
}
export interface Room { code: string; title: string; questions: Question[]; status: Status; minutes: number; createdAt: number; startedAt: number | null; endsAt: number | null; players: Player[]; log: (Turn & { playerId: string })[]; entry?: string; className?: string }

const uid = (n = 8) => randomBytes(n).toString('hex')
export const PRANK_MS = 12_000
/** 한 학생이 장난을 다시 받기까지의 간격 */
export const PRANK_GAP = 20_000
export const MAX_PLAYERS = 40

export function shuffle<T>(a: readonly T[]): T[] {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) { const j = randomInt(i + 1); [r[i], r[j]] = [r[j], r[i]] }
  return r
}

export function validateSet(x: any): Omit<QuestionSet, 'id'> {
  const str = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : ''
  const title = str(x?.title, 40)
  if (!title) throw new GameError('문제 세트 이름을 적어 주세요.')
  if (!Array.isArray(x.questions) || x.questions.length < 2 || x.questions.length > 60) throw new GameError('문항은 2개부터 60개까지 넣을 수 있어요.')
  const questions = x.questions.map((q: any, i: number): Question => {
    const text = str(q?.text, 200)
    const options: string[] = Array.isArray(q?.options) ? q.options.map((o: unknown) => str(o, 80)) : []
    if (!text) throw new GameError(`${i + 1}번 문항의 문제를 적어 주세요.`)
    if (options.length < 2 || options.length > 4 || options.some(o => !o)) throw new GameError(`${i + 1}번 문항의 보기를 2~4개 모두 채워 주세요.`)
    if (new Set(options).size !== options.length) throw new GameError(`${i + 1}번 문항에 같은 보기가 있어요.`)
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= options.length) throw new GameError(`${i + 1}번 문항의 정답을 골라 주세요.`)
    return { id: uid(4), text, options, answer: q.answer, note: str(q.note, 160) }
  })
  return { title, questions }
}

export function validateClassName(v: unknown) {
  const name = typeof v === 'string' ? v.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim() : ''
  if (!name || [...name].length > 20) throw new GameError('반 이름은 1~20글자로 적어 주세요.')
  return name
}

export function createRoom(set: QuestionSet, minutes: number, taken: (c: string) => boolean, now: number): Room {
  if (![3, 5, 7, 10].includes(minutes)) throw new GameError('시간은 3, 5, 7, 10분 중에서 골라 주세요.')
  let code = ''
  do code = String(randomInt(10000, 100000)); while (taken(code))
  return { code, title: set.title, questions: structuredClone(set.questions), status: 'lobby', minutes, createdAt: now, startedAt: null, endsAt: null, players: [], log: [] }
}

export function tick(room: Room, now: number) {
  if (room.status === 'running' && now >= room.endsAt!) room.status = 'ended'
}

export function join(room: Room, rawName: unknown, now: number): Player {
  tick(room, now)
  if (room.status === 'ended') throw new GameError('이미 끝난 방이에요. 새 코드를 확인해 주세요.')
  const name = typeof rawName === 'string' ? rawName.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim() : ''
  if (!name || [...name].length > 8) throw new GameError('닉네임은 1~8글자로 적어 주세요.')
  if (room.players.some(p => p.name.toLowerCase() === name.toLowerCase())) throw new GameError('이미 있는 닉네임이에요. 다른 닉네임으로 바꿔 주세요.', 409)
  if (room.players.length >= MAX_PLAYERS) throw new GameError(`방이 가득 찼어요. (최대 ${MAX_PLAYERS}명)`)
  const p: Player = { id: uid(4), token: uid(24), name, bulbs: 0, rate: 3, correct: 0, answered: 0, streak: 0, queue: [], turn: null, last: null, wrong: [], windmill: 0, calendar: 0, sled: false, lantern: 0, pranks: [], prankedAt: 0 }
  room.players.push(p)
  if (room.status === 'running') newTurn(room, p)
  return p
}

export function start(room: Room, now: number) {
  if (room.status !== 'lobby') return
  if (!room.players.length) throw new GameError('학생이 한 명 이상 들어오면 시작할 수 있어요.')
  room.status = 'running'
  room.startedAt = now
  room.endsAt = now + room.minutes * 60_000
  for (const p of room.players) newTurn(room, p)
}

export function end(room: Room, now: number) {
  tick(room, now)
  if (room.status === 'running') room.endsAt = now
  room.status = 'ended'
}

export function kick(room: Room, id: unknown) {
  if (room.status !== 'lobby') throw new GameError('시작하기 전에만 내보낼 수 있어요.')
  room.players = room.players.filter(p => p.id !== id)
}

function newTurn(room: Room, p: Player) {
  if (!p.queue.length) {
    p.queue = shuffle(room.questions.map(q => q.id))
    if (p.turn && p.queue[0] === p.turn.qid && p.queue.length > 1) {
      const j = 1 + randomInt(p.queue.length - 1);
      [p.queue[0], p.queue[j]] = [p.queue[j], p.queue[0]]
    }
  }
  p.turn = { id: uid(6), qid: p.queue.shift()!, phase: 'question', choice: null, correct: null, earned: 0, cards: [], picked: null, targetId: null, effectId: null, at: null }
}

/** 지난 턴이나 마감 뒤의 요청이면 null. 호출한 쪽은 현재 상태만 다시 보낸다. */
function current(room: Room, p: Player, turnId: unknown, phase: Turn['phase'], now: number): Turn | null {
  tick(room, now)
  if (room.status !== 'running' || !p.turn || p.turn.id !== turnId || p.turn.phase !== phase) return null
  return p.turn
}

export function answer(room: Room, p: Player, turnId: unknown, choice: unknown, now: number) {
  const t = current(room, p, turnId, 'question', now)
  if (!t) return
  const q = room.questions.find(x => x.id === t.qid)!
  if (!Number.isInteger(choice) || (choice as number) < 0 || (choice as number) >= q.options.length) throw new GameError('보기를 다시 골라 주세요.')
  t.choice = choice as number
  t.correct = choice === q.answer
  t.at = now
  p.answered++
  p.last = null
  if (!t.correct) {
    t.phase = 'feedback'
    p.streak = 0
    p.sled = false
    if (!p.wrong.includes(q.id)) p.wrong.push(q.id)
  } else {
    p.correct++
    p.streak++
    let got = p.rate
    if (p.windmill > 0) { got += p.rate; p.windmill-- }
    if (p.calendar > 0) { got += 14; p.calendar-- }
    if (p.sled) { got += 50; p.sled = false }
    const k = p.wrong.indexOf(q.id)
    if (k >= 0) { got += 30 * p.lantern; p.wrong.splice(k, 1) }
    p.bulbs += got
    t.earned = got
    t.phase = 'cards'
    t.cards = shuffle(CARDS.filter(c => !c.target || room.players.length > 1).map(c => c.id)).slice(0, 2)
  }
  room.log.push({ ...t, playerId: p.id })
}

export function next(room: Room, p: Player, turnId: unknown, now: number) {
  if (current(room, p, turnId, 'feedback', now)) newTurn(room, p)
}

export function choose(room: Room, p: Player, turnId: unknown, cardId: unknown, targetId: unknown, now: number) {
  const t = current(room, p, turnId, 'cards', now)
  if (!t) return
  if (typeof cardId !== 'string' || !t.cards.includes(cardId)) throw new GameError('보이는 카드 두 장 중에서 골라 주세요.')
  const target = CARD[cardId].target ? room.players.find(x => x.id === targetId && x.id !== p.id) : undefined
  if (CARD[cardId].target && !target) throw new GameError('함께할 친구를 골라 주세요.')
  p.last = `${CARD[cardId].name}: ${applyCard(p, cardId, target, now)}`
  t.phase = 'done'
  t.picked = cardId
  t.targetId = target?.id ?? null
  t.effectId = uid(6)
  t.at = now
  const i = room.log.findIndex(l => l.id === t.id)
  if (i >= 0) room.log[i] = { ...t, playerId: p.id }
  newTurn(room, p)
}

export function applyCard(p: Player, id: string, o: Player | undefined, now: number): string {
  const gain = (n: number) => { p.bulbs += n; return `전구 +${n}` }
  switch (id) {
    case 'strand': return gain(12)
    case 'bellbox': return gain(28)
    case 'topstar': return gain(45)
    case 'album': return gain(4 * p.correct)
    case 'cord': p.rate += 2; return `정답당 ${p.rate}개`
    case 'socket': p.rate += 4; return `정답당 ${p.rate}개`
    case 'musicbox': p.rate += 7; return `정답당 ${p.rate}개`
    case 'windmill': p.windmill += 3; return `정답 ${p.windmill}번 동안 두 배`
    case 'calendar': p.calendar += 4; return `정답 ${p.calendar}번 동안 +14`
    case 'garland': return gain(8 * p.streak)
    case 'sled': p.sled = true; return '다음 문제에 전구 50개가 걸렸어요'
    case 'lantern': p.lantern++; return `복습 정답마다 +${30 * p.lantern}`
    case 'carol': o!.bulbs += 8; return `나 ${gain(25)}, ${o!.name} +8`
    case 'cookies': o!.bulbs += 5; return `나 ${gain(3 * o!.rate)}, ${o!.name} +5`
    case 'race': return gain(p.bulbs < o!.bulbs ? 42 : 16)
    case 'socks': case 'bells': case 'dark':
      if (now - o!.prankedAt < PRANK_GAP) return `${gain(18)}, ${o!.name}에게는 방금 장난이 갔어요`
      o!.prankedAt = now
      o!.pranks = [{ id: uid(4), kind: CARD[id].prank!, from: p.name, at: now }]
      return `${gain(18)}, ${o!.name}에게 장난을 보냈어요`
  }
  throw new GameError('없는 카드예요.')
}

export function clearPrank(p: Player, id: unknown) { p.pranks = p.pranks.filter(x => x.id !== id) }

export function ranks(room: Room): RankRow[] {
  const s = [...room.players].sort((a, b) => b.bulbs - a.bulbs || a.name.localeCompare(b.name, 'ko'))
  return s.map(p => ({ id: p.id, name: p.name, bulbs: p.bulbs, rank: 1 + s.findIndex(x => x.bulbs === p.bulbs) }))
}

export function boardState(room: Room, now: number): BoardState {
  tick(room, now)
  return { status: room.status, code: room.code, title: room.title, minutes: room.minutes, now, startedAt: room.startedAt, endsAt: room.endsAt, ranks: ranks(room), entry: room.entry ?? room.code, className: room.className ?? '' }
}

export function playState(room: Room, p: Player, now: number): PlayState {
  tick(room, now)
  p.pranks = p.pranks.filter(x => now - x.at < PRANK_MS)
  const boosts: string[] = []
  if (p.windmill) boosts.push(`풍차 ${p.windmill}번`)
  if (p.calendar) boosts.push(`달력 ${p.calendar}번`)
  if (p.sled) boosts.push('썰매 내기 중')
  if (p.lantern) boosts.push(`복습 등불 ${p.lantern}개`)
  let turn: PlayState['turn'] = null
  const t = p.turn
  if (room.status === 'running' && t && t.phase !== 'done') {
    const q = room.questions.find(x => x.id === t.qid)!
    const open = t.phase !== 'question'
    turn = { id: t.id, phase: t.phase, text: q.text, options: q.options, choice: t.choice, answer: open ? q.answer : null, note: open ? q.note : null, earned: t.earned, cards: t.cards }
  }
  const pr = room.status === 'running' ? p.pranks[0] : undefined
  return {
    status: room.status, code: room.code, title: room.title, now, endsAt: room.endsAt,
    me: { id: p.id, name: p.name, bulbs: p.bulbs, rate: p.rate, correct: p.correct, answered: p.answered, streak: p.streak, rank: ranks(room).find(r => r.id === p.id)!.rank, boosts },
    players: room.players.map(x => ({ id: x.id, name: x.name })),
    turn, last: p.last,
    prank: pr ? { id: pr.id, kind: pr.kind, from: pr.from } : null,
  }
}

/** 학생·문항별 첫 응답만 센다. */
export function stats(room: Room): QuestionStat[] {
  return room.questions.map(q => {
    const seen = new Set<string>()
    const counts = q.options.map(() => 0)
    for (const l of room.log) if (l.qid === q.id && !seen.has(l.playerId)) { seen.add(l.playerId); counts[l.choice!]++ }
    const wrongMax = Math.max(0, ...counts.filter((_, i) => i !== q.answer))
    return { id: q.id, text: q.text, options: q.options, answer: q.answer, counts, total: seen.size, correct: counts[q.answer], topWrong: wrongMax ? counts.flatMap((n, i) => i !== q.answer && n === wrongMax ? [i] : []) : [] }
  })
}
