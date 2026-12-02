create table prep_private.mentor_events (
  id bigint generated always as identity primary key,
  recorded_at timestamptz not null default clock_timestamp(),
  model text not null check (length(model) between 1 and 80),
  reported_model text check (length(reported_model) between 1 and 80),
  fingerprint text check (length(fingerprint) between 1 and 80),
  prompt_version text not null check (length(prompt_version) between 1 and 80),
  latency_ms integer not null check (latency_ms >= 0),
  outcome text not null check (outcome in ('answer', 'clarification')),
  fallback_reason text check (fallback_reason in ('unconfigured', 'rate_limit', 'timeout', 'provider_error',
    'invalid_response', 'reference_mismatch', 'contradiction'))
);
alter table prep_private.mentor_events enable row level security;
revoke all on prep_private.mentor_events from public, anon, authenticated, service_role;
grant insert on prep_private.mentor_events to prep_runtime;
create policy backend_write_mentor_events on prep_private.mentor_events for insert to prep_runtime with check (true);
