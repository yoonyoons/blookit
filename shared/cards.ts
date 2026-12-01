export type Kind = '바로 받기' | '꾸준히 벌기' | '도전' | '함께하기' | '깜짝 장난'
export type Prank = 'socks' | 'bells' | 'dark'
export interface Card { id: string; name: string; kind: Kind; effect: string; target: boolean; prank?: Prank }
const c = (id: string, name: string, kind: Kind, effect: string, target = false, prank?: Prank): Card => ({ id, name, kind, effect, target, ...(prank ? { prank } : {}) })

/** 카드 18종. 수치를 바꾸면 engine.ts의 applyCard와 테스트도 함께 바꾼다. */
export const CARDS: Card[] = [
  c('strand', '전구 한 줄', '바로 받기', '지금 전구 12개를 받아요.'),
  c('bellbox', '은방울 상자', '바로 받기', '지금 전구 28개를 받아요.'),
  c('topstar', '꼭대기 별', '바로 받기', '지금 전구 45개를 받아요.'),
  c('album', '추억 장식', '바로 받기', '지금까지 맞힌 문제 하나마다 전구 4개를 받아요.'),
  c('cord', '연장 코드', '꾸준히 벌기', '다음 정답부터 전구를 2개씩 더 받아요.'),
  c('socket', '멀티탭', '꾸준히 벌기', '다음 정답부터 전구를 4개씩 더 받아요.'),
  c('musicbox', '태엽 오르골', '꾸준히 벌기', '다음 정답부터 전구를 7개씩 더 받아요.'),
  c('windmill', '눈바람 풍차', '꾸준히 벌기', '다음 정답 3번 동안 기본 전구를 두 배로 받아요.'),
  c('calendar', '대림절 달력', '꾸준히 벌기', '다음 정답 4번 동안 전구를 14개씩 더 받아요.'),
  c('garland', '트리 잇기', '도전', '지금 연속 정답 하나마다 전구 8개를 받아요.'),
  c('sled', '썰매 내기', '도전', '바로 다음 문제를 맞히면 전구 50개, 틀리면 0개예요.'),
  c('lantern', '복습 등불', '도전', '틀렸던 문제를 다시 맞힐 때마다 전구 30개를 더 받아요.'),
  c('carol', '둘이 캐럴', '함께하기', '나는 전구 25개, 친구는 전구 8개를 받아요.', true),
  c('cookies', '쿠키 나눔', '함께하기', '친구는 전구 5개, 나는 친구의 정답당 전구 3배를 받아요.', true),
  c('race', '눈썰매 경주', '함께하기', '친구보다 전구가 적으면 42개, 같거나 많으면 16개를 받아요.', true),
  c('socks', '짝짝이 양말', '깜짝 장난', '나는 전구 18개, 친구는 양말 짝을 찾아요. (한 친구에게 20초에 한 번)', true, 'socks'),
  c('bells', '엉킨 종소리', '깜짝 장난', '나는 전구 18개, 친구는 종을 순서대로 울려요. (한 친구에게 20초에 한 번)', true, 'bells'),
  c('dark', '동네 정전', '깜짝 장난', '나는 전구 18개, 친구는 스위치를 찾아요. (한 친구에게 20초에 한 번)', true, 'dark'),
]
export const CARD = Object.fromEntries(CARDS.map(x => [x.id, x])) as Record<string, Card>
