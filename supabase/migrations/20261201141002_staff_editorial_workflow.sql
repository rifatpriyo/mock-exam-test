insert into public.topics (id, name, sort_order) values ('reasoning', 'বিশ্লেষণী দক্ষতা', 4);

alter table prep.question_revisions
  add column difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  add column edit_token uuid not null default gen_random_uuid(),
  add column review_note text,
  add column published_by uuid;
alter table prep.mock_revisions
  add column edit_token uuid not null default gen_random_uuid(),
  add column review_note text,
  add column published_by uuid;

update prep.question_revisions set published_by = updated_by where status = 'published';
update prep.mock_revisions set published_by = updated_by where status = 'published';
create index question_publisher on prep.question_revisions (published_by) where published_by is not null;
create index mock_publisher on prep.mock_revisions (published_by) where published_by is not null;

create function prep.refresh_edit_token() returns trigger language plpgsql set search_path = '' as $$
begin
  new.edit_token := gen_random_uuid();
  return new;
end
$$;
create trigger question_edit_token before update on prep.question_revisions
  for each row execute function prep.refresh_edit_token();
create trigger mock_edit_token before update on prep.mock_revisions
  for each row execute function prep.refresh_edit_token();

create or replace function prep.staff_questions()
returns table (id uuid, topic text, prompt text, options text[], correct smallint, explanation text,
               status text, revision integer, editable boolean, revisable boolean)
language sql stable security definer set search_path = '' as $$
  select q.id, q.topic, q.prompt, q.options, k.correct, k.explanation, q.status, q.revision,
    s.role = 'editor' and q.status = 'draft',
    s.role = 'editor' and q.status = 'published' and not exists (
      select 1 from prep.question_revisions n where n.question_id = q.question_id and n.revision > q.revision
    )
  from prep.question_revisions q join prep_private.answer_keys k on k.question_revision_id = q.id
  cross join (select prep.staff_role() as role) s
  where s.role = 'editor' or (s.role = 'reviewer' and q.status <> 'draft')
  order by q.updated_at desc, q.id
$$;

create or replace function prep.staff_mocks()
returns table (id uuid, title text, minutes integer, question_ids uuid[], status text,
               revision integer, editable boolean, revisable boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.title, r.minutes, array(
    select m.question_revision_id from prep.mock_revision_questions m where m.mock_revision_id = r.id order by m.position
  ), r.status, r.revision, s.role = 'editor' and r.status = 'draft',
    s.role = 'editor' and r.status = 'published' and not exists (
      select 1 from prep.mock_revisions n where n.mock_id = r.mock_id and n.revision > r.revision
    )
  from prep.mock_revisions r cross join (select prep.staff_role() as role) s
  where s.role = 'editor' or (s.role = 'reviewer' and r.status <> 'draft')
  order by r.updated_at desc, r.id
$$;

create function prep.staff_revision_details()
returns table (kind text, id uuid, difficulty text, edit_token uuid, review_note text,
  publisher text, published_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select 'question', q.id, q.difficulty, q.edit_token, q.review_note, coalesce(u.email::text, q.published_by::text), q.published_at,
    q.updated_at
  from prep.staff_questions() s join prep.question_revisions q on q.id = s.id
  left join auth.users u on u.id = q.published_by
  union all
  select 'mock', m.id, null, m.edit_token, m.review_note, coalesce(u.email::text, m.published_by::text), m.published_at, m.updated_at
  from prep.staff_mocks() s join prep.mock_revisions m on m.id = s.id
  left join auth.users u on u.id = m.published_by
$$;

create function prep.lock_revision(kind text, target uuid, expected uuid) returns void
language plpgsql set search_path = '' as $$
declare actual uuid;
begin
  if kind = 'question' then
    select edit_token into actual from prep.question_revisions where id = target for update;
  elsif kind = 'mock' then
    select edit_token into actual from prep.mock_revisions where id = target for update;
  else
    raise exception 'Unknown revision kind' using errcode = '22023';
  end if;
  if actual is null or actual is distinct from expected then
    raise exception 'Revision changed since it was opened' using errcode = 'P0003';
  end if;
end
$$;

create function prep.write_question(target uuid, expected uuid, new_topic text, new_prompt text, new_options text[],
  new_correct smallint, new_explanation text, new_difficulty text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare saved uuid;
begin
  if prep.staff_role() is distinct from 'editor' then
    raise exception 'Editor role required' using errcode = '42501';
  end if;
  if target is null then
    saved := prep.save_question(null, new_topic, new_prompt, new_options, new_correct, new_explanation);
    update prep.question_revisions set difficulty = new_difficulty where id = saved;
  else
    perform prep.lock_revision('question', target, expected);
    if array_ndims(new_options) is distinct from 1 or cardinality(new_options) <> 4
      or (select count(distinct btrim(a)) from unnest(new_options) item(a)
          where length(btrim(a)) between 1 and 250) <> 4 then
      raise exception 'Four distinct options required' using errcode = '23514';
    end if;
    update prep.question_revisions set topic = new_topic, prompt = new_prompt, options = new_options,
      difficulty = new_difficulty, updated_by = prep.actor(), updated_at = now()
    where id = target and status = 'draft' returning id into saved;
    if not found then raise exception 'Editable draft required' using errcode = 'P0002'; end if;
    update prep_private.answer_keys set correct = new_correct, explanation = new_explanation
    where question_revision_id = saved;
  end if;
  return saved;
end
$$;

create function prep.write_mock(target uuid, expected uuid, new_title text, new_minutes integer, new_questions uuid[]) returns uuid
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
    or (select count(distinct question_id) from prep.question_revisions where id = any(new_questions)) <> cardinality(new_questions) then
    raise exception 'Select distinct visible question revisions' using errcode = '23514';
  end if;
  if target is null then
    insert into prep.mocks default values returning id into parent_id;
    insert into prep.mock_revisions (mock_id, revision, title, minutes, created_by, updated_by)
    values (parent_id, 1, new_title, new_minutes, actor_id, actor_id) returning id into saved;
  else
    perform prep.lock_revision('mock', target, expected);
    update prep.mock_revisions set title = new_title, minutes = new_minutes, updated_by = actor_id, updated_at = now()
    where id = target and status = 'draft' returning id into saved;
    if not found then raise exception 'Editable draft required' using errcode = 'P0002'; end if;
    delete from prep.mock_revision_questions where mock_revision_id = saved;
  end if;
  insert into prep.mock_revision_questions (mock_revision_id, position, question_revision_id)
  select saved, item.position, item.id from unnest(new_questions) with ordinality as item(id, position);
  return saved;
end
$$;

create function prep.transition_revision(kind text, target uuid, expected uuid, action text, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  if prep.staff_role() is distinct from (case when action = 'submit' then 'editor' else 'reviewer' end) then
    raise exception 'Editorial role required' using errcode = '42501';
  end if;
  perform prep.lock_revision(kind, target, expected);
  if action = 'return' and coalesce(length(btrim(note)), 0) not between 1 and 1000 then
    raise exception 'Return note required' using errcode = '22023';
  end if;
  if kind = 'mock' and action in ('submit', 'approve', 'publish') and exists (
    select 1 from prep.mock_revision_questions m join prep.question_revisions q on q.id = m.question_revision_id
    where m.mock_revision_id = target and (q.status = 'draft' or (action in ('approve', 'publish') and q.status <> 'published'))
  ) then
    raise exception 'Member question revisions are not ready' using errcode = 'P0004';
  end if;
  if action = 'submit' then
    if kind = 'question' then
      update prep.question_revisions set status = 'in_review', updated_by = prep.actor(), updated_at = now()
      where id = target and status = 'draft';
    else
      update prep.mock_revisions set status = 'in_review', updated_by = prep.actor(), updated_at = now()
      where id = target and status = 'draft';
    end if;
    get diagnostics changed = row_count;
    if changed = 0 then raise exception 'Draft required' using errcode = 'P0002'; end if;
    return;
  end if;
  perform prep.move_revision(kind, target, action);
  if kind = 'question' then
    update prep.question_revisions set
      review_note = case when action = 'return' then btrim(note) else review_note end,
      published_by = case when action = 'publish' then prep.actor() else published_by end
    where id = target;
  else
    update prep.mock_revisions set
      review_note = case when action = 'return' then btrim(note) else review_note end,
      published_by = case when action = 'publish' then prep.actor() else published_by end
    where id = target;
  end if;
end
$$;

create function prep.create_correction(kind text, target uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare saved uuid;
begin
  saved := prep.revise(kind, target);
  if kind = 'question' then
    update prep.question_revisions set difficulty = (select difficulty from prep.question_revisions where id = target)
    where id = saved;
  end if;
  return saved;
end
$$;

revoke execute on function prep.save_question(uuid,text,text,text[],smallint,text), prep.save_mock(uuid,text,integer,uuid[]),
  prep.revise(text,uuid), prep.move_revision(text,uuid,text) from prep_runtime;
revoke all on function prep.refresh_edit_token(), prep.lock_revision(text,uuid,uuid), prep.staff_revision_details(),
  prep.write_question(uuid,uuid,text,text,text[],smallint,text,text), prep.write_mock(uuid,uuid,text,integer,uuid[]),
  prep.transition_revision(text,uuid,uuid,text,text), prep.create_correction(text,uuid)
from public, anon, authenticated, service_role, prep_runtime;
grant execute on function prep.staff_revision_details(), prep.write_question(uuid,uuid,text,text,text[],smallint,text,text),
  prep.write_mock(uuid,uuid,text,integer,uuid[]), prep.transition_revision(text,uuid,uuid,text,text),
  prep.create_correction(text,uuid) to prep_runtime;
