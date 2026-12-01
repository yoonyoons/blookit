import type { Prank } from './cards.ts'
export interface Question { id: string; text: string; options: string[]; answer: number; note: string }
export interface QuestionSet { id: string; title: string; questions: Question[] }
export type Status = 'lobby' | 'running' | 'ended'
export interface RankRow { id: string; name: string; bulbs: number; rank: number }
export interface TurnView { id: string; phase: 'question' | 'feedback' | 'cards'; text: string; options: string[]; choice: number | null; answer: number | null; note: string | null; earned: number; cards: string[] }
export interface PlayState {
  status: Status; code: string; title: string; now: number; endsAt: number | null
  me: { id: string; name: string; bulbs: number; rate: number; correct: number; answered: number; streak: number; rank: number; boosts: string[] }
  players: { id: string; name: string }[]
  turn: TurnView | null
  last: string | null
  prank: null | { id: string; kind: Prank; from: string }
}
export interface BoardState { status: Status; code: string; title: string; minutes: number; now: number; startedAt: number | null; endsAt: number | null; ranks: RankRow[]; /** 학생이 넣는 코드 */ entry: string; className: string }
export interface QuestionStat { id: string; text: string; options: string[]; answer: number; counts: number[]; total: number; correct: number; topWrong: number[] }
export interface ClassInfo { id: string; code: string; name: string }
export interface StudentRow { name: string; games: number; answered: number; correct: number; last: number }
export interface StudentGame { code: string; title: string; at: number; bulbs: number; answered: number; correct: number; items: { text: string; options: string[]; answer: number; choice: number }[] }
