create schema prep_private;
revoke all on schema prep_private from public, anon, authenticated, service_role;
grant usage on schema prep_private to prep_runtime;

create table public.learner_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  created_at timestamptz not null default now()
);

create table public.topics (
  id text primary key,
  name text not null,
  sort_order smallint not null unique
);

insert into public.topics values ('bangla', 'বাংলা', 1), ('math', 'গণিত', 2), ('english', 'ইংরেজি', 3);

revoke all on public.learner_profiles, public.topics from public, anon, authenticated, service_role;
grant usage on schema public to prep_runtime;
grant select on public.topics to anon, authenticated, prep_runtime;
grant select, update (display_name) on public.learner_profiles to authenticated, prep_runtime;
alter table public.learner_profiles enable row level security;
alter table public.topics enable row level security;
create policy readable_topics on public.topics for select to anon, authenticated, prep_runtime using (true);
create policy own_profile_read on public.learner_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy own_profile_update on public.learner_profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function prep_private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.learner_profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end
$$;
revoke all on function prep_private.create_profile() from public, anon, authenticated, service_role, prep_runtime;
create trigger create_learner_profile after insert on auth.users
  for each row execute function prep_private.create_profile();
insert into public.learner_profiles (user_id) select id from auth.users;

create table prep_private.staff_roles (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('editor', 'reviewer')),
  assigned_at timestamptz not null default now()
);
-- Existing staff keep draft access. Reviewer authority requires an explicit assignment.
insert into prep_private.staff_roles (user_id, role)
select id, 'editor' from auth.users where raw_app_meta_data ->> 'role' = 'staff';

alter table prep.questions rename to legacy_questions;
alter table prep.mocks rename to legacy_mocks;

create table prep.questions (id uuid primary key default gen_random_uuid());
create table prep.mocks (id uuid primary key default gen_random_uuid());

create table prep.question_revisions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references prep.questions,
  revision integer not null check (revision > 0),
  topic text not null references public.topics,
  prompt text not null check (length(btrim(prompt)) between 1 and 700),
  options text[] not null check (cardinality(options) = 4),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'reviewed', 'published')),
  created_by uuid references auth.users on delete set null,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (question_id, revision),
  check ((status = 'published') = (published_at is not null))
);

create table prep_private.answer_keys (
  question_revision_id uuid primary key references prep.question_revisions,
  correct smallint not null check (correct between 0 and 3),
  explanation text not null check (length(btrim(explanation)) between 1 and 1400)
);

create table prep.mock_revisions (
  id uuid primary key default gen_random_uuid(),
  mock_id uuid not null references prep.mocks,
  revision integer not null check (revision > 0),
  title text not null check (length(btrim(title)) between 1 and 140),
  minutes integer not null check (minutes between 1 and 180),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'reviewed', 'published')),
  created_by uuid references auth.users on delete set null,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (mock_id, revision),
  check ((status = 'published') = (published_at is not null))
);

create table prep.mock_revision_questions (
  mock_revision_id uuid not null references prep.mock_revisions,
  position integer not null check (position between 1 and 100),
  question_revision_id uuid not null references prep.question_revisions,
  primary key (mock_revision_id, position),
  unique (mock_revision_id, question_revision_id)
);

create unique index one_unpublished_question_revision on prep.question_revisions (question_id) where status <> 'published';
create unique index one_unpublished_mock_revision on prep.mock_revisions (mock_id) where status <> 'published';
create index published_question_versions on prep.question_revisions (question_id, revision desc) where status = 'published';
create index published_mock_versions on prep.mock_revisions (mock_id, revision desc) where status = 'published';
create index mock_membership_by_question on prep.mock_revision_questions (question_revision_id);

insert into prep.questions select id from prep.legacy_questions;
insert into prep.question_revisions
  (id, question_id, revision, topic, prompt, options, status, created_by, updated_by, created_at, updated_at, published_at)
select id, id, 1, topic, prompt, options, status, created_by, updated_by, created_at, updated_at, published_at
from prep.legacy_questions;
insert into prep_private.answer_keys select id, correct, explanation from prep.legacy_questions;

insert into prep.mocks select id from prep.legacy_mocks;
insert into prep.mock_revisions
  (id, mock_id, revision, title, minutes, status, created_by, updated_by, created_at, updated_at, published_at)
select id, id, 1, title, minutes, status, created_by, updated_by, created_at, updated_at, published_at
from prep.legacy_mocks;
insert into prep.mock_revision_questions (mock_revision_id, position, question_revision_id)
select id, item.position, item.question_id from prep.legacy_mocks
cross join lateral unnest(question_ids) with ordinality as item(question_id, position);

alter table prep.attempts add column mock_revision_id uuid references prep.mock_revisions;
create index attempt_by_mock_revision on prep.attempts (mock_revision_id) where mock_revision_id is not null;
create table prep_private.attempt_keys (
  attempt_id uuid primary key references prep.attempts on delete cascade,
  questions jsonb not null check (jsonb_typeof(questions) = 'array')
);

-- Move existing grading snapshots without changing their question IDs, order, or results.
insert into prep_private.attempt_keys select id, questions from prep.attempts;
update prep.attempts as attempt set questions = coalesce((
  select jsonb_agg(question - 'correct' - 'explanation' order by position)
  from jsonb_array_elements(attempt.questions) with ordinality as item(question, position)
), '[]'::jsonb);

drop table prep.legacy_mocks, prep.legacy_questions;

alter table prep.questions enable row level security;
alter table prep.mocks enable row level security;
alter table prep.question_revisions enable row level security;
alter table prep.mock_revisions enable row level security;
alter table prep.mock_revision_questions enable row level security;
alter table prep_private.staff_roles enable row level security;
alter table prep_private.answer_keys enable row level security;
alter table prep_private.attempt_keys enable row level security;

revoke all on prep.questions, prep.mocks, prep.question_revisions, prep.mock_revisions, prep.mock_revision_questions,
  prep_private.staff_roles, prep_private.answer_keys, prep_private.attempt_keys
from public, anon, authenticated, service_role, prep_runtime;
