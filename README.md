# 반짝 트리 광장

문제를 맞혀 전구를 모으고 내 크리스마스 트리를 밝히는 교실 퀴즈 게임입니다.

## 교실 컴퓨터에서 실행 (Node.js 24 이상)

1. 처음 한 번 `npm install`
2. `npm start`
3. 서버를 켠 컴퓨터에서 `http://localhost:4173/teacher`를 열어 교사 비밀번호를 만듭니다.
4. 세트를 골라 방을 열고 **칠판 화면 열기**를 누릅니다.
5. 학생은 칠판에 뜬 주소로 접속해 방 코드와 별명을 넣습니다.

학생 기기와 서버 컴퓨터가 같은 네트워크에 있고 서로 통신할 수 있어야 합니다. Windows 방화벽이 물으면 Node.js의 개인 네트워크 접근을 허용하세요.

## 확인 도구

- `npm test`: 규칙·채점·마감·통계 테스트
- `npm run bots -- <방 코드> 24`: 모의 학생. 기본 문제 세트로 연 방에서만 씁니다.

교실 서버의 데이터는 `data/store.json`에 저장됩니다. 방 기록은 24시간 뒤 삭제됩니다. 교사 비밀번호를 잊으면 서버를 끄고 이 파일의 `pin` 값을 `null`로 바꾸세요.

카드 이름, 그림, 화면은 자체 제작했습니다. 글꼴은 Wanted Sans(SIL OFL)입니다.

## 온라인 배포 (Vercel + Supabase)

DB는 Supabase `drawing-racing` 프로젝트의 `twinkle` 스키마를 씁니다. 스키마는 `supabase/migrations`에 있고 이미 적용되어 있습니다.

1. Supabase SQL Editor에서 `supabase/role.sql`의 비밀번호만 바꿔 한 번 실행합니다. 바꾼 파일은 커밋하지 않습니다.
2. Supabase의 **Connect → Transaction pooler** 주소(포트 6543)를 복사해 사용자 이름의 `postgres`를 `twinkle_app`으로, 비밀번호를 1번 값으로 바꿉니다. 사용자 이름 뒤의 `.프로젝트ID`는 그대로 둡니다.
3. GitHub 저장소를 Vercel에 연결하고 환경 변수 두 개를 넣은 뒤 배포합니다.
   - `DATABASE_URL`: 2번 주소
   - `TEACHER_PIN`: 교사 비밀번호 (8~64글자, 12글자 이상 권장)

빌드 설정은 `vercel.json`에 있으므로 Vercel 화면에서 바꾸지 않습니다. 환경 변수를 바꾸면 다시 배포해야 적용됩니다.
온라인 방은 24시간 뒤 접속이 막히고, 하루 한 번 도는 정리 작업이나 새 방을 열 때 DB에서 지워집니다.
