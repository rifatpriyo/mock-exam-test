-- The API server owns this schema. Supabase Auth is the only public Supabase surface it uses.
create schema prep;
revoke all on schema prep from public, anon, authenticated, service_role;

do $$
begin
  if not exists (select from pg_roles where rolname = 'prep_runtime') then
    create role prep_runtime nologin;
  end if;
end
$$;
grant usage on schema prep to prep_runtime;

create table prep.questions (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('bangla', 'math', 'english')),
  prompt text not null check (length(btrim(prompt)) between 1 and 700),
  options text[] not null check (cardinality(options) = 4),
  correct smallint not null check (correct between 0 and 3),
  explanation text not null check (length(btrim(explanation)) between 1 and 1400),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'reviewed', 'published')),
  created_by uuid references auth.users on delete set null,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  check ((status = 'published') = (published_at is not null))
);

create table prep.mocks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 140),
  minutes integer not null check (minutes between 1 and 180),
  question_ids uuid[] not null check (cardinality(question_ids) between 1 and 100),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'reviewed', 'published')),
  created_by uuid references auth.users on delete set null,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  check ((status = 'published') = (published_at is not null))
);

create table prep.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('practice', 'mock')),
  title text not null,
  questions jsonb not null check (jsonb_typeof(questions) = 'array'),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  started_at timestamptz not null default clock_timestamp(),
  deadline timestamptz,
  completed_at timestamptz,
  check ((kind = 'mock') = (deadline is not null))
);

create table prep.mentor_usage (
  user_id uuid not null references auth.users on delete cascade,
  hour timestamptz not null,
  requests smallint not null check (requests between 1 and 10),
  primary key (user_id, hour)
);

create index published_questions_by_topic on prep.questions (topic) where status = 'published';
create index published_mocks_by_date on prep.mocks (published_at desc) where status = 'published';
create unique index one_open_attempt_per_learner on prep.attempts (user_id) where completed_at is null;
create index completed_attempts_by_learner on prep.attempts (user_id, completed_at desc) where completed_at is not null;

revoke all on all tables in schema prep from public, anon, authenticated, service_role;
grant select, insert, update on all tables in schema prep to prep_runtime;

alter table prep.questions enable row level security;
alter table prep.mocks enable row level security;
alter table prep.attempts enable row level security;
alter table prep.mentor_usage enable row level security;

create policy backend_questions on prep.questions to prep_runtime using (true) with check (true);
create policy backend_mocks on prep.mocks to prep_runtime using (true) with check (true);
create policy backend_attempts on prep.attempts to prep_runtime using (true) with check (true);
create policy backend_mentor_usage on prep.mentor_usage to prep_runtime using (true) with check (true);
