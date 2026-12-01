// 저장소가 지켜야 할 약속. 점수 규칙은 engine.ts에만 있고, 저장소는 불러오기·잠그기·저장하기만 맡는다.
import type { BoardState, PlayState, QuestionSet, QuestionStat } from '../shared/types.ts'
import type { Player, Room } from './engine.ts'

export interface Backend {
  sets(): Promise<QuestionSet[]>
  addSet(s: QuestionSet): Promise<void>
  /** 없는 세트면 false */
  updateSet(s: QuestionSet): Promise<boolean>
  deleteSet(id: string): Promise<boolean>
  createRoom(set: QuestionSet, minutes: number): Promise<string>
  boards(): Promise<BoardState[]>
  board(code: string): Promise<BoardState>
  stats(code: string): Promise<QuestionStat[]>
  /** 방 하나를 잠근 채 f를 실행하고 바뀐 내용을 한 번에 저장한다. */
  mutateRoom<T>(code: string, f: (r: Room, now: number) => T): Promise<T>
  mutatePlayer(token: string, f: (r: Room, p: Player, now: number) => void): Promise<PlayState>
  view(token: string): Promise<PlayState>
  addSession(id: string, until: number): Promise<void>
  hasSession(id: string): Promise<boolean>
  deleteSession(id: string): Promise<void>
  /** 1분 동안의 시도 횟수를 하나 올리고 돌려준다. */
  hit(key: string): Promise<number>
  hits(key: string): Promise<number>
  clearHits(key: string): Promise<void>
  prune(): Promise<void>
}
export const DAY = 24 * 3600_000
