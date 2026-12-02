-- Run AFTER db/dashboard.sql. Switches the dashboard from "anyone with the anon key"
-- to "signed-in users on the viewer allowlist".
-- Undo: re-create the old policies from dashboard.sql (to anon, authenticated using (true)).

create table if not exists dashboard.viewers (
  email    text primary key,
  added_at timestamptz not null default now()
);
-- RLS on with no policies = nobody can read/write this table over the API.
alter table dashboard.viewers enable row level security;

-- True when the signed-in user's email (from their SSO token) is on the allowlist.
create or replace function dashboard.is_viewer()
returns boolean language sql stable security definer
set search_path = dashboard, public as $$
  select exists (
    select 1 from dashboard.viewers v
    where lower(v.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke execute on function dashboard.is_viewer() from public, anon;
grant  execute on function dashboard.is_viewer() to authenticated;

-- Replace the open read policies with viewer-only ones.
do $$ declare t text; begin
  foreach t in array array['sco_ou','workspace_metric_daily','license_daily','helpdesk_daily'] loop
    execute format('drop policy if exists "dashboard read" on dashboard.%I', t);
    execute format('drop policy if exists "viewers read"   on dashboard.%I', t);
    execute format('create policy "viewers read" on dashboard.%I for select to authenticated using (dashboard.is_viewer())', t);
  end loop;
end $$;

-- The anon key can no longer read anything here.
revoke select on all tables in schema dashboard from anon;
revoke execute on function dashboard.license_series(date, date, text[], int) from anon;
revoke execute on function dashboard.license_latest(date, text[])            from anon;
revoke execute on function dashboard.helpdesk_series(date, date, text[])     from anon;
revoke execute on function dashboard.helpdesk_by_desk(date, text[])          from anon;

-- Add yourself and others (do this in the SQL editor; don't commit real emails to the repo):
--   insert into dashboard.viewers (email) values ('someone@example.org');
-- Remove:  delete from dashboard.viewers where email = 'someone@example.org';
