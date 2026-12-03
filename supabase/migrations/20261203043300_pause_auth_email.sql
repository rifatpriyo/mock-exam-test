-- Staging opts into this hook while signup confirmation and password reset are paused.
create function prep_private.pause_auth_email(event jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '{"error":{"http_code":403,"message":"Authentication email is paused for this beta."}}'::jsonb;
$$;

revoke all on function prep_private.pause_auth_email(jsonb) from public, anon, authenticated, service_role;
grant usage on schema prep_private to supabase_auth_admin;
grant execute on function prep_private.pause_auth_email(jsonb) to supabase_auth_admin;
