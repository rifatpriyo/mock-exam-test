-- Copy the original grading for missed questions, including legacy snapshots whose
-- questions may predate the corresponding content revision.
create function prep_private.capture_retry_keys(target_attempt uuid, source_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare captured integer;
begin
  insert into prep_private.attempt_keys (attempt_id, questions)
  select target.id, matched.grading
  from prep.attempts target
  join prep.attempts source on source.id = source_attempt and source.user_id = prep.actor()
    and source.completed_at is not null
  join prep_private.attempt_keys keys on keys.attempt_id = source.id
  cross join lateral (
    select jsonb_agg(original.question order by chosen.position) as grading, count(*) as matched_count
    from jsonb_array_elements(target.questions) with ordinality chosen(question, position)
    join jsonb_array_elements(keys.questions) original(question)
      on original.question ->> 'id' = chosen.question ->> 'id'
    where (source.answers ->> (original.question ->> 'id')) is distinct from (original.question ->> 'correct')
  ) matched
  where target.id = target_attempt and target.user_id = prep.actor() and target.completed_at is null
    and target.kind = 'practice' and matched.matched_count > 0
    and matched.matched_count = jsonb_array_length(target.questions);
  get diagnostics captured = row_count;
  if captured <> 1 then raise exception 'Owned retry questions required' using errcode = '42501'; end if;
end
$$;

revoke all on function prep_private.capture_retry_keys(uuid, uuid) from public, anon, authenticated, service_role, prep_runtime;
grant execute on function prep_private.capture_retry_keys(uuid, uuid) to prep_runtime;
