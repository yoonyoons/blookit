// 저장소가 지켜야 할 약속. 점수 규칙은 engine.ts에만 있고, 저장소는 불러오기·잠그기·저장하기만 맡는다.
// owner는 교사 한 명을 뜻한다. 다른 교사의 자료는 없는 것처럼 다룬다.
import type { BoardState, ClassInfo, PlayState, QuestionSet, QuestionStat, StudentGame, StudentRow } from '../shared/types.ts'
import type { Player, Room } from './engine.ts'

export interface Session { owner: string; email: string }
export interface ClassStore {
  list(owner: string): Promise<ClassInfo[]>
  add(owner: string, name: string): Promise<string>
  rename(owner: string, id: string, name: string): Promise<boolean>
  delete(owner: string, id: string): Promise<boolean>
  games(owner: string, id: string): Promise<BoardState[]>
  students(owner: string, id: string): Promise<StudentRow[]>
  student(owner: string, id: string, name: string): Promise<StudentGame[]>
  /** 닉네임의 참여와 답을 모두 지운다. */
  deleteStudent(owner: string, id: string, name: string): Promise<boolean>
}
export interface Backend {
  /** 온라인에서만 쓴다. */
  classes?: ClassStore
  /** 처음 온 교사면 기본 세트를 만들어 준다. */
  ensureTeacher(owner: string): Promise<void>
  sets(owner: string): Promise<QuestionSet[]>
  addSet(owner: string, s: QuestionSet): Promise<void>
  /** 없는 세트면 false */
  updateSet(owner: string, s: QuestionSet): Promise<boolean>
  deleteSet(owner: string, id: string): Promise<boolean>
  createRoom(owner: string, set: QuestionSet, minutes: number, classId: unknown): Promise<string>
  boards(owner: string): Promise<BoardState[]>
  board(owner: string, code: string): Promise<BoardState>
  stats(owner: string, code: string): Promise<QuestionStat[]>
  /** 방 하나를 잠근 채 f를 실행하고 바뀐 내용을 한 번에 저장한다. */
  mutateRoom<T>(owner: string, code: string, f: (r: Room, now: number) => T): Promise<T>
  /** 학생이 넣은 코드로 지금 들어갈 방을 찾아 잠근다. */
  mutateEntry<T>(entry: string, f: (r: Room, now: number) => T): Promise<T>
  mutatePlayer(token: string, f: (r: Room, p: Player, now: number) => void): Promise<PlayState>
  view(token: string): Promise<PlayState>
  addSession(id: string, until: number, s: Session): Promise<void>
  session(id: string): Promise<Session | null>
  deleteSession(id: string): Promise<void>
  /** 1분 동안의 시도 횟수를 하나 올리고 돌려준다. */
  hit(key: string): Promise<number>
  hits(key: string): Promise<number>
  clearHits(key: string): Promise<void>
  prune(): Promise<void>
}
/** 학생이 방에 접속할 수 있는 기간 */
export const DAY = 24 * 3600_000
/** 온라인 학습 기록을 남기는 기간 */
export const KEEP = 30 * DAY
