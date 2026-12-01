import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from '../server/engine.ts'
import { CARDS } from '../shared/cards.ts'
import { seedSet } from '../server/seed.ts'

const T0 = 1_000_000
function mk(n = 2, set = seedSet) {
  const r = G.createRoom(set, 7, () => false, T0)
  for (let i = 0; i < n; i++) G.join(r, `학생${i}`, T0)
  G.start(r, T0)
  return r
}
const q = (r: G.Room, p: G.Player) => r.questions.find(x => x.id === p.turn!.qid)!
const right = (r: G.Room, p: G.Player) => q(r, p).answer
const wrong = (r: G.Room, p: G.Player) => (right(r, p) + 1) % q(r, p).options.length
const ok = (r: G.Room, p: G.Player) => G.answer(r, p, p.turn!.id, right(r, p), T0)
const pick0 = (r: G.Room, p: G.Player) => G.choose(r, p, p.turn!.id, p.turn!.cards[0], null, T0)

test('계획서 예시: 28개 즉시와 +7은 네 번 뒤 같아진다', () => {
  const [a, b] = mk().players
  a.bulbs = b.bulbs = 30
  G.applyCard(a, 'bellbox', undefined, T0)
  G.applyCard(b, 'musicbox', undefined, T0)
  assert.equal(a.bulbs, 58)
  assert.equal(b.rate, 10)
  assert.equal(a.bulbs + 4 * a.rate, b.bulbs + 4 * b.rate)
})

test('카드 18종의 수치와 대상', () => {
  const run = (id: string, f: (p: G.Player) => void = () => {}) => {
    const [p, o] = mk().players
    p.bulbs = 10; o.bulbs = 100; f(p)
    G.applyCard(p, id, o, T0)
    return [p, o] as const
  }
  const bulbs: Record<string, number> = { strand: 22, bellbox: 38, topstar: 55, carol: 35, cookies: 19, race: 52, socks: 28, bells: 28, dark: 28 }
  for (const [id, n] of Object.entries(bulbs)) assert.equal(run(id)[0].bulbs, n, id)
  assert.equal(run('album', p => { p.correct = 5 })[0].bulbs, 30)
  assert.equal(run('garland', p => { p.streak = 3 })[0].bulbs, 34)
  for (const [id, n] of [['cord', 5], ['socket', 7], ['musicbox', 10]] as const) assert.equal(run(id)[0].rate, n)
  assert.equal(run('windmill')[0].windmill, 3)
  assert.equal(run('calendar')[0].calendar, 4)
  assert.equal(run('sled')[0].sled, true)
  assert.equal(run('lantern')[0].lantern, 1)
  assert.equal(run('carol')[1].bulbs, 108)
  assert.equal(run('cookies')[1].bulbs, 105)
  assert.equal(run('race', p => { p.bulbs = 100 })[0].bulbs, 116)
  for (const id of ['socks', 'bells', 'dark']) { const o = run(id)[1]; assert.equal(o.bulbs, 100); assert.equal(o.pranks[0].kind, id) }
  assert.equal(CARDS.length, 18)
  for (const c of CARDS) assert.ok(run(c.id))
})

test('장난은 한 학생에게 20초에 한 번만 간다', () => {
  const [p, o] = mk().players
  G.applyCard(p, 'socks', o, T0); G.clearPrank(o, o.pranks[0].id)
  G.applyCard(p, 'bells', o, T0 + 19_999)
  assert.equal(o.pranks.length, 0)
  assert.equal(p.bulbs, 36)
  G.applyCard(p, 'bells', o, T0 + 20_000)
  assert.equal(o.pranks.length, 1)
})

test('지속 효과는 정해진 횟수만 적용된다', () => {
  const r = mk(1), p = r.players[0]
  p.windmill = 1; p.calendar = 1; p.sled = true
  ok(r, p)
  assert.equal(p.bulbs, 3 + 3 + 14 + 50)
  assert.deepEqual([p.windmill, p.calendar, p.sled], [0, 0, false])
})

test('복습 등불은 틀렸던 문제를 맞힐 때만 적용된다', () => {
  const r = mk(1), p = r.players[0]
  p.lantern = 1; p.wrong = [p.turn!.qid]
  ok(r, p)
  assert.equal(p.bulbs, 33)
  assert.deepEqual(p.wrong, [])
})

test('오답은 카드·감점이 없고 정답과 해설을 보여 준다', () => {
  const r = mk(), p = r.players[0]
  p.bulbs = 9
  G.answer(r, p, p.turn!.id, wrong(r, p), T0)
  const s = G.playState(r, p, T0)
  assert.equal(s.turn!.phase, 'feedback')
  assert.deepEqual(s.turn!.cards, [])
  assert.equal(p.bulbs, 9)
  assert.notEqual(s.turn!.answer, null)
  const id = p.turn!.id
  G.next(r, p, id, T0)
  const now = p.turn!.id
  G.next(r, p, id, T0)
  assert.equal(p.turn!.id, now)
})

test('제출 전에는 정답을 보내지 않는다', () => {
  const r = mk(), s = G.playState(r, r.players[0], T0)
  assert.equal(s.turn!.answer, null)
  assert.equal(s.turn!.note, null)
  assert.ok(!JSON.stringify(s).includes(r.players[0].token))
})

test('같은 답안·카드 요청을 다시 보내도 한 번만 반영된다', () => {
  const r = mk(), p = r.players[0], id = p.turn!.id, a = right(r, p)
  G.answer(r, p, id, a, T0)
  const cards = [...p.turn!.cards]
  G.answer(r, p, id, a, T0)
  assert.equal(p.bulbs, 3)
  assert.deepEqual(p.turn!.cards, cards)
  assert.equal(r.log.length, 1)
  p.turn!.cards = ['topstar', 'strand']
  for (const c of ['topstar', 'topstar', 'strand']) G.choose(r, p, id, c, null, T0)
  assert.equal(p.bulbs, 48)
  assert.equal(r.log[0].picked, 'topstar')
  assert.ok(r.log[0].effectId)
})

test('후보에 없는 카드와 잘못된 상대는 거절한다', () => {
  const r = mk(), p = r.players[0]
  ok(r, p)
  p.turn!.cards = ['carol', 'strand']
  assert.throws(() => G.choose(r, p, p.turn!.id, 'topstar', null, T0))
  assert.throws(() => G.choose(r, p, p.turn!.id, 'carol', p.id, T0))
  assert.equal(p.bulbs, 3)
})

test('혼자이면 친구 카드가 나오지 않고 두 카드는 서로 다르다', () => {
  const r = mk(1), p = r.players[0]
  for (let i = 0; i < 300; i++) {
    ok(r, p)
    const [a, b] = p.turn!.cards
    assert.notEqual(a, b)
    for (const c of [a, b]) assert.equal(CARDS.find(x => x.id === c)!.target, false)
    pick0(r, p)
  }
})

test('한 바퀴에 모든 문항이 나오고 경계에서도 연달아 나오지 않는다', () => {
  const r = mk(1), p = r.players[0], seen: string[] = []
  for (let i = 0; i < 500; i++) { seen.push(p.turn!.qid); ok(r, p); pick0(r, p) }
  for (let i = 1; i < 500; i++) assert.notEqual(seen[i], seen[i - 1])
  for (let i = 0; i < 500; i += 10) assert.equal(new Set(seen.slice(i, i + 10)).size, 10)
})

test('마감 직전 정답은 남고 이후 요청은 점수를 바꾸지 못한다', () => {
  const r = mk(), [p, o] = r.players, end = r.endsAt!
  G.answer(r, p, p.turn!.id, right(r, p), end - 1)
  assert.equal(p.bulbs, 3)
  G.choose(r, p, p.turn!.id, p.turn!.cards[0], o.id, end)
  assert.equal(p.bulbs, 3)
  assert.equal(r.status, 'ended')
  assert.equal(G.playState(r, p, end).turn, null)
  G.answer(r, o, o.turn!.id, right(r, o), end + 5)
  assert.equal(o.bulbs, 0)
  assert.throws(() => G.join(r, '늦은이', end + 9))
})

test('동점은 공동 순위, 다음 순위는 건너뛴다', () => {
  const r = mk(4);
  [50, 50, 20, 0].forEach((n, i) => { r.players[i].bulbs = n })
  assert.deepEqual(G.ranks(r).map(x => x.rank), [1, 1, 3, 4])
})

test('통계는 학생·문항별 첫 응답만 센다', () => {
  const r = mk(1, { id: 'x', title: 't', questions: seedSet.questions.slice(0, 2) }), p = r.players[0], first = p.turn!.qid
  G.answer(r, p, p.turn!.id, wrong(r, p), T0)
  G.next(r, p, p.turn!.id, T0)
  for (let i = 0; i < 4; i++) { ok(r, p); pick0(r, p) }
  const s = G.stats(r).find(x => x.id === first)!
  assert.deepEqual([s.total, s.correct, s.topWrong.length], [1, 0, 1])
  assert.deepEqual(G.stats(mk(1)).map(x => x.total), Array(10).fill(0))
})

test('별명 중복과 길이를 검사한다', () => {
  const r = G.createRoom(seedSet, 3, () => false, T0)
  G.join(r, 'Abc', T0)
  for (const n of [' aBC ', '  ', '아홉글자가넘는별명']) assert.throws(() => G.join(r, n, T0))
})

test('방을 연 뒤 세트를 고쳐도 진행 중 문항은 그대로다', () => {
  const set = structuredClone(seedSet), r = G.createRoom(set, 3, () => false, T0)
  set.questions[0].text = '바뀜'
  assert.notEqual(r.questions[0].text, '바뀜')
})

test('세트 내용을 검사한다', () => {
  assert.throws(() => G.validateSet({ title: 'a', questions: [] }))
  const good = { text: 'q', options: ['1', '2'], answer: 0 }
  assert.throws(() => G.validateSet({ title: 'a', questions: [{ ...good, options: ['1', '1'] }, good] }))
  assert.throws(() => G.validateSet({ title: 'a', questions: [{ ...good, answer: 2 }, good] }))
  assert.equal(G.validateSet(seedSet).questions.length, 10)
})
