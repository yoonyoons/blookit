-- Supabase SQL Editor에서 한 번 실행한다. 이 파일에는 실제 비밀번호를 저장하지 않는다.
-- 이 역할은 twinkle 스키마의 권한만 받으므로 drawing-racing의 race 테이블을 직접 읽거나 바꿀 수 없다.
-- 바로 아래 줄의 따옴표 속 값을 영문·숫자 24자 이상으로 바꾼 뒤 실행한다. (@ : / 같은 기호는 접속 주소에서 깨진다)
create role twinkle_app login noinherit password 'CHANGE_ME';
grant usage on schema twinkle to twinkle_app;
grant select, insert, update, delete on all tables in schema twinkle to twinkle_app;
create policy app on twinkle.sets to twinkle_app using (true) with check (true);
create policy app on twinkle.rooms to twinkle_app using (true) with check (true);
create policy app on twinkle.players to twinkle_app using (true) with check (true);
create policy app on twinkle.answers to twinkle_app using (true) with check (true);
create policy app on twinkle.sessions to twinkle_app using (true) with check (true);
create policy app on twinkle.tries to twinkle_app using (true) with check (true);
create policy app on twinkle.teachers to twinkle_app using (true) with check (true);
create policy app on twinkle.classes to twinkle_app using (true) with check (true);
