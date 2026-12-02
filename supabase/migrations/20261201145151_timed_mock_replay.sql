alter table prep.attempts
  add column answer_versions jsonb not null default '{}'::jsonb check (jsonb_typeof(answer_versions) = 'object'),
  add column final_result jsonb check (final_result is null or (completed_at is not null and jsonb_typeof(final_result) = 'object'));

create table prep_private.answer_operations (
  attempt_id uuid not null references prep.attempts on delete cascade,
  operation_id uuid not null,
  question_id uuid not null,
  choice smallint not null check (choice between 0 and 3),
  expected_version uuid,
  outcome text not null check (outcome in ('accepted', 'stale', 'late', 'closed')),
  received_at timestamptz not null,
  primary key (attempt_id, operation_id)
);
alter table prep_private.answer_operations enable row level security;
revoke all on prep_private.answer_operations from public, anon, authenticated, service_role;
grant select, insert on prep_private.answer_operations to prep_runtime;
create policy owned_answer_operations on prep_private.answer_operations to prep_runtime
  using (exists (select 1 from prep.attempts a where a.id = attempt_id and a.kind = 'mock'))
  with check (exists (select 1 from prep.attempts a where a.id = attempt_id and a.kind = 'mock'));
