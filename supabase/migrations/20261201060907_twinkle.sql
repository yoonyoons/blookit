-- 반짝 트리 광장. 다른 앱과 섞이지 않도록 twinkle 스키마만 만든다.
create schema twinkle;

create table twinkle.sets (
  id text primary key,
  seq bigint generated always as identity,
  title text not null,
  questions jsonb not null
);
create table twinkle.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  questions jsonb not null,
  status text not null check (status in ('lobby', 'running', 'ended')),
  minutes int not null,
  created_at bigint not null,
  started_at bigint,
  ends_at bigint
);
create table twinkle.players (
  room_id uuid not null references twinkle.rooms on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  token text not null unique,
  name text not null,
  bulbs int not null,
  state jsonb not null,
  primary key (room_id, id)
);
create table twinkle.answers (
  room_id uuid not null references twinkle.rooms on delete cascade,
  turn_id text not null,
  seq bigint generated always as identity,
  player_id text not null,
  data jsonb not null,
  primary key (room_id, turn_id)
);
create table twinkle.sessions (id text primary key, until bigint not null);
create table twinkle.tries (key text primary key, n int not null, until bigint not null);

-- 브라우저용 역할(anon, authenticated)에는 아무 권한도 주지 않는다.
revoke all on schema twinkle from public;
alter table twinkle.sets enable row level security;
alter table twinkle.rooms enable row level security;
alter table twinkle.players enable row level security;
alter table twinkle.answers enable row level security;
alter table twinkle.sessions enable row level security;
alter table twinkle.tries enable row level security;

insert into twinkle.sets (id, title, questions) values ('sample', '겨울맞이 섞어 풀기', '[{"text":"7 × 8은 얼마일까요?","options":["54","56","63","48"],"answer":1,"note":"7을 여덟 번 더하면 56입니다.","id":"seed0"},{"text":"삼각형의 세 각의 크기를 모두 더하면?","options":["90°","180°","270°","360°"],"answer":1,"note":"어떤 삼각형이든 세 각의 합은 180°입니다.","id":"seed1"},{"text":"물이 얼기 시작하는 온도는?","options":["0℃","10℃","50℃","100℃"],"answer":0,"note":"보통의 기압에서 물은 0℃에서 업니다.","id":"seed2"},{"text":"우리나라에서 낮이 가장 짧은 절기는?","options":["춘분","하지","추분","동지"],"answer":3,"note":"동지는 12월 21일 무렵으로 밤이 가장 깁니다.","id":"seed3"},{"text":"훈민정음을 만든 조선의 임금은?","options":["태조","세종","정조","영조"],"answer":1,"note":"세종은 1443년에 훈민정음을 만들었습니다.","id":"seed4"},{"text":"맞춤법이 바른 문장은?","options":["눈이 안 와요.","눈이 않 와요."],"answer":0,"note":"‘안’은 ‘아니’의 준말입니다.","id":"seed5"},{"text":"1시간 30분은 몇 분일까요?","options":["60분","80분","90분","130분"],"answer":2,"note":"1시간은 60분이므로 60 + 30 = 90분입니다.","id":"seed6"},{"text":"스스로 빛을 내는 천체는?","options":["달","지구","태양","금성"],"answer":2,"note":"달과 행성은 태양빛을 반사해 밝게 보입니다.","id":"seed7"},{"text":"울릉도가 있는 바다는?","options":["동해","서해","남해"],"answer":0,"note":"울릉도와 독도는 동해에 있습니다.","id":"seed8"},{"text":"겨울에도 잎이 푸른 나무는?","options":["은행나무","단풍나무","소나무","벚나무"],"answer":2,"note":"소나무는 사철 푸른 상록수입니다.","id":"seed9"}]');
