-- The backend sets the verified subject only for the current database transaction.
create function prep.actor() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('prep.actor_id', true), '')::uuid
$$;

drop policy backend_attempts on prep.attempts;
drop policy backend_mentor_usage on prep.mentor_usage;
create policy owned_attempt on prep.attempts to prep_runtime
  using (user_id = (select prep.actor())) with check (user_id = (select prep.actor()));
create policy owned_mentor_usage on prep.mentor_usage to prep_runtime
  using (user_id = (select prep.actor())) with check (user_id = (select prep.actor()));
create policy backend_profile_read on public.learner_profiles for select to prep_runtime
  using (user_id = (select prep.actor()));
create policy backend_profile_update on public.learner_profiles for update to prep_runtime
  using (user_id = (select prep.actor())) with check (user_id = (select prep.actor()));
grant select on prep_private.attempt_keys to prep_runtime;
create policy completed_own_keys on prep_private.attempt_keys for select to prep_runtime using (
  exists (select 1 from prep.attempts as a where a.id = attempt_id and a.completed_at is not null)
);

-- The database administrator is the only actor granted the role assignment operation.
create function prep.set_staff_role(target_user uuid, new_role text) returns void
language plpgsql set search_path = '' as $$
begin
  if new_role is null then
    delete from prep_private.staff_roles where user_id = target_user;
  else
    insert into prep_private.staff_roles (user_id, role) values (target_user, new_role)
    on conflict (user_id) do update set role = excluded.role, assigned_at = now();
  end if;
end
$$;

create function prep.staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from prep_private.staff_roles where user_id = prep.actor()
$$;

-- These private views expose only published presentation data to the API role.
create view prep.published_questions with (security_barrier = true) as
select distinct on (question_id) id, question_id, topic, prompt, options
from prep.question_revisions
where status = 'published' order by question_id, revision desc;

create view prep.published_mock_revisions with (security_barrier = true) as
select r.id, r.mock_id, r.revision, r.title, r.minutes, r.published_at,
  (select count(*)::integer from prep.mock_revision_questions as m where m.mock_revision_id = r.id) as question_count
from prep.mock_revisions as r where r.status = 'published';

create view prep.published_mock_questions with (security_barrier = true) as
select m.mock_revision_id, m.position, q.id, q.topic, q.prompt, q.options
from prep.mock_revision_questions as m
join prep.mock_revisions as r on r.id = m.mock_revision_id and r.status = 'published'
join prep.question_revisions as q on q.id = m.question_revision_id and q.status = 'published';

revoke all on prep.published_questions, prep.published_mock_revisions, prep.published_mock_questions
from public, anon, authenticated, service_role;
grant select on prep.published_questions, prep.published_mock_revisions, prep.published_mock_questions to prep_runtime;

create function prep_private.capture_attempt_keys(target_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  grading jsonb;
begin
  select a.questions into snapshot
  from prep.attempts as a
  where a.id = target_attempt and a.user_id = prep.actor() and a.completed_at is null
  for update;
  if snapshot is null then
    raise exception 'Open attempt required' using errcode = '42501';
  end if;
  select jsonb_agg(
    jsonb_build_object('id', q.id, 'topic', q.topic, 'prompt', q.prompt, 'options', q.options,
                       'correct', k.correct, 'explanation', k.explanation) order by item.position
  ) into grading
  from jsonb_array_elements(snapshot) with ordinality as item(question, position)
  join prep.question_revisions as q on q.id = (item.question ->> 'id')::uuid and q.status = 'published'
  join prep_private.answer_keys as k on k.question_revision_id = q.id;
  if grading is null or jsonb_array_length(grading) <> jsonb_array_length(snapshot) then
    raise exception 'Published questions required' using errcode = '23514';
  end if;
  insert into prep_private.attempt_keys (attempt_id, questions) values (target_attempt, grading);
end
$$;

create function prep.staff_questions()
returns table (id uuid, topic text, prompt text, options text[], correct smallint, explanation text,
               status text, revision integer, editable boolean, revisable boolean)
language sql stable security definer set search_path = '' as $$
  select q.id, q.topic, q.prompt, q.options, k.correct, k.explanation, q.status, q.revision,
    s.role = 'editor' and q.created_by = s.actor and q.status = 'draft',
    s.role = 'editor' and q.status = 'published' and not exists (
      select 1 from prep.question_revisions as newer where newer.question_id = q.question_id and newer.revision > q.revision
    )
  from prep.question_revisions as q
  join prep_private.answer_keys as k on k.question_revision_id = q.id
  cross join (select prep.staff_role() as role, prep.actor() as actor) as s
  where s.role is not null and (
    q.status = 'published' or (s.role = 'editor' and q.created_by = s.actor)
    or (s.role = 'reviewer' and q.status in ('in_review', 'reviewed'))
  )
  order by q.updated_at desc, q.id
$$;

create function prep.staff_mocks()
returns table (id uuid, title text, minutes integer, question_ids uuid[], status text,
               revision integer, editable boolean, revisable boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.title, r.minutes, array(
    select m.question_revision_id from prep.mock_revision_questions as m
    where m.mock_revision_id = r.id order by m.position
  ), r.status, r.revision,
    s.role = 'editor' and r.created_by = s.actor and r.status = 'draft',
    s.role = 'editor' and r.status = 'published' and not exists (
      select 1 from prep.mock_revisions as newer where newer.mock_id = r.mock_id and newer.revision > r.revision
    )
  from prep.mock_revisions as r
  cross join (select prep.staff_role() as role, prep.actor() as actor) as s
  where s.role is not null and (
    r.status = 'published' or (s.role = 'editor' and r.created_by = s.actor)
    or (s.role = 'reviewer' and r.status in ('in_review', 'reviewed'))
  )
  order by r.updated_at desc, r.id
$$;

create function prep.save_question(target uuid, new_topic text, new_prompt text, new_options text[],
  new_correct smallint, new_explanation text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := prep.actor();
  parent_id uuid;
  saved uuid;
begin
  if prep.staff_role() is distinct from 'editor' then
    raise exception 'Editor role required' using errcode = '42501';
  end if;
  if array_ndims(new_options) is distinct from 1 or cardinality(new_options) <> 4
    or (select count(distinct btrim(a)) from unnest(new_options) as item(a)
        where length(btrim(a)) between 1 and 250) <> 4 then
    raise exception 'Four distinct options required' using errcode = '23514';
  end if;
  if target is null then
    insert into prep.questions default values returning id into parent_id;
    insert into prep.question_revisions (question_id, revision, topic, prompt, options, created_by, updated_by)
    values (parent_id, 1, new_topic, new_prompt, new_options, actor_id, actor_id) returning id into saved;
  else
    update prep.question_revisions set topic = new_topic, prompt = new_prompt, options = new_options,
      updated_by = actor_id, updated_at = now()
    where id = target and created_by = actor_id and status = 'draft' returning id into saved;
    if not found then raise exception 'Editable draft required' using errcode = 'P0002'; end if;
  end if;
  insert into prep_private.answer_keys (question_revision_id, correct, explanation)
    values (saved, new_correct, new_explanation)
  on conflict (question_revision_id) do update set correct = excluded.correct, explanation = excluded.explanation;
  return saved;
end
$$;

create function prep.save_mock(target uuid, new_title text, new_minutes integer, new_questions uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := prep.actor();
  parent_id uuid;
  saved uuid;
begin
  if prep.staff_role() is distinct from 'editor' then
    raise exception 'Editor role required' using errcode = '42501';
  end if;
  if array_ndims(new_questions) is distinct from 1 or cardinality(new_questions) not between 1 and 100
    or (select count(distinct question_id) from prep.question_revisions
        where id = any(new_questions) and status = 'published') <> cardinality(new_questions) then
    raise exception 'Distinct published question revisions required' using errcode = '23514';
  end if;
  if target is null then
    insert into prep.mocks default values returning id into parent_id;
    insert into prep.mock_revisions (mock_id, revision, title, minutes, created_by, updated_by)
    values (parent_id, 1, new_title, new_minutes, actor_id, actor_id) returning id into saved;
  else
    update prep.mock_revisions set title = new_title, minutes = new_minutes, updated_by = actor_id, updated_at = now()
    where id = target and created_by = actor_id and status = 'draft' returning id into saved;
    if not found then raise exception 'Editable draft required' using errcode = 'P0002'; end if;
    delete from prep.mock_revision_questions where mock_revision_id = saved;
  end if;
  insert into prep.mock_revision_questions (mock_revision_id, position, question_revision_id)
  select saved, item.position, item.id from unnest(new_questions) with ordinality as item(id, position);
  return saved;
end
$$;

create function prep.revise(kind text, target uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := prep.actor();
  saved uuid;
  question prep.question_revisions%rowtype;
  mock prep.mock_revisions%rowtype;
begin
  if prep.staff_role() is distinct from 'editor' then
    raise exception 'Editor role required' using errcode = '42501';
  end if;
  if kind = 'question' then
    select q.* into question from prep.question_revisions as q join prep.questions as p on p.id = q.question_id
    where q.id = target and q.status = 'published' for update of p;
    if not found or exists (
      select 1 from prep.question_revisions where question_id = question.question_id and revision > question.revision
    ) then raise exception 'Latest published revision required' using errcode = 'P0002'; end if;
    insert into prep.question_revisions (question_id, revision, topic, prompt, options, created_by, updated_by)
    values (question.question_id, question.revision + 1, question.topic, question.prompt, question.options, actor_id, actor_id)
    returning id into saved;
    insert into prep_private.answer_keys
    select saved, correct, explanation from prep_private.answer_keys where question_revision_id = target;
  elsif kind = 'mock' then
    select r.* into mock from prep.mock_revisions as r join prep.mocks as p on p.id = r.mock_id
    where r.id = target and r.status = 'published' for update of p;
    if not found or exists (
      select 1 from prep.mock_revisions where mock_id = mock.mock_id and revision > mock.revision
    ) then raise exception 'Latest published revision required' using errcode = 'P0002'; end if;
    insert into prep.mock_revisions (mock_id, revision, title, minutes, created_by, updated_by)
    values (mock.mock_id, mock.revision + 1, mock.title, mock.minutes, actor_id, actor_id)
    returning id into saved;
    insert into prep.mock_revision_questions
    select saved, position, question_revision_id from prep.mock_revision_questions where mock_revision_id = target;
  else
    raise exception 'Unknown revision kind' using errcode = '22023';
  end if;
  return saved;
end
$$;

create function prep.move_revision(kind text, target uuid, action text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := prep.actor();
  required_role text;
  source_status text;
  destination text;
  changed integer;
  target_table text;
begin
  case action
    when 'submit' then required_role := 'editor'; source_status := 'draft'; destination := 'in_review';
    when 'return' then required_role := 'reviewer'; source_status := 'in_review'; destination := 'draft';
    when 'approve' then required_role := 'reviewer'; source_status := 'in_review'; destination := 'reviewed';
    when 'publish' then required_role := 'reviewer'; source_status := 'reviewed'; destination := 'published';
    else raise exception 'Unknown editorial action' using errcode = '22023';
  end case;
  if prep.staff_role() is distinct from required_role then
    raise exception 'Editorial role required' using errcode = '42501';
  end if;
  case kind
    when 'question' then target_table := 'question_revisions';
    when 'mock' then target_table := 'mock_revisions';
    else raise exception 'Unknown revision kind' using errcode = '22023';
  end case;
  execute format(
    'update prep.%I set status = $1, updated_by = $2, updated_at = now(),
      published_at = case when $1 = ''published'' then now() else null end
     where id = $3 and status = $4 and
       case when $5 = ''editor'' then created_by = $2 else created_by is distinct from $2 end',
    target_table
  ) using destination, actor_id, target, source_status, required_role;
  get diagnostics changed = row_count;
  if changed = 0 then raise exception 'Unavailable editorial transition' using errcode = 'P0002'; end if;
end
$$;

revoke all on function prep.actor(), prep.set_staff_role(uuid, text), prep.staff_role(),
  prep.staff_questions(), prep.staff_mocks(), prep.save_question(uuid, text, text, text[], smallint, text),
  prep.save_mock(uuid, text, integer, uuid[]), prep.revise(text, uuid), prep.move_revision(text, uuid, text),
  prep_private.capture_attempt_keys(uuid)
from public, anon, authenticated, service_role, prep_runtime;
grant execute on function prep.actor(), prep.staff_role(), prep.staff_questions(), prep.staff_mocks(),
  prep.save_question(uuid, text, text, text[], smallint, text), prep.save_mock(uuid, text, integer, uuid[]),
  prep.revise(text, uuid), prep.move_revision(text, uuid, text), prep_private.capture_attempt_keys(uuid) to prep_runtime;
