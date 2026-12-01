-- 교사 Google 로그인, 반, 30일 학습 기록. 기존 표는 지우지 않고 열만 더한다.
create table twinkle.teachers (id text primary key, created_at timestamptz not null default now());
create table twinkle.classes (
  id uuid primary key default gen_random_uuid(),
  owner text not null references twinkle.teachers on delete cascade,
  code text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);
create index on twinkle.classes (owner);

alter table twinkle.sets add column owner text references twinkle.teachers on delete cascade;
create index on twinkle.sets (owner);
alter table twinkle.rooms add column class_id uuid references twinkle.classes on delete cascade;
create index on twinkle.rooms (class_id, created_at);
alter table twinkle.sessions add column owner text references twinkle.teachers on delete cascade, add column email text;
create index on twinkle.sessions (owner);

alter table twinkle.teachers enable row level security;
alter table twinkle.classes enable row level security;

-- role.sql을 이미 실행한 DB에서는 새 표의 권한도 이어 준다.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'twinkle_app') then
    grant select, insert, update, delete on twinkle.teachers, twinkle.classes to twinkle_app;
    create policy app on twinkle.teachers to twinkle_app using (true) with check (true);
    create policy app on twinkle.classes to twinkle_app using (true) with check (true);
  end if;
end $$;
