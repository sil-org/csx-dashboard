-- Dashboard database objects. Everything lives in its own schema: "dashboard".
-- Run this whole file once in the Supabase SQL editor.
-- Undo everything later with:  drop schema dashboard cascade;
--
-- AFTER running it: Supabase > Settings > API > "Exposed schemas" > add `dashboard`.
--
-- Assumptions (change below if wrong):
--  * "active license" = public.subscriptions.status = 'active'
--  * OU of a subscription = suite_keys.ou_code, falling back to suite_keys_current.ou_code
--  * "open ticket" = new / open / waiting / paused (stored per status; the app decides)

create schema if not exists dashboard;

---------------------------------------------------------------- tables
-- OU code -> organization / area, loaded from the sheet's SCO list.
create table if not exists dashboard.sco_ou (
  ou_code      text primary key,
  sco_type     text,            -- Direct / Local
  organization text,
  area         text             -- sheet's "SIL Area or Country"
);

-- Headline numbers from the sheet's "DashBoard" tab (long/narrow).
--   as_of  = date the block on the sheet says it is valid for
--   metric = what is measured, dim = breakdown label ('' if none)
create table if not exists dashboard.workspace_metric_daily (
  as_of     date    not null,
  metric    text    not null,
  dim       text    not null default '',
  value     numeric not null,
  loaded_at timestamptz not null default now(),
  primary key (as_of, metric, dim)
);
create index if not exists wmd_metric_idx on dashboard.workspace_metric_daily (metric, as_of);
-- metrics: accounts_personal, accounts_personal_by_type, accounts_other_by_type,
--   sensitive_domains, google_groups, accounts_by_login_type, accounts_by_ou (dim = ou_code),
--   storage_tb, inbound_daily, inbound_month_to_date, unsupported_os_users

create table if not exists dashboard.license_daily (
  as_of        date    not null,
  license_id   uuid    not null,
  license_name text    not null,
  ou_code      text    not null default '',   -- '' = suite key has no OU
  active_count integer not null,
  primary key (as_of, license_id, ou_code)
);
create index if not exists ld_day_idx on dashboard.license_daily (as_of);

create table if not exists dashboard.helpdesk_daily (
  as_of         date    not null,
  desk_slug     text    not null default '',
  requester_sco text    not null default '',  -- profiles.sco (an OU code), '' = unknown
  status        text    not null,
  ticket_count  integer not null,
  primary key (as_of, desk_slug, requester_sco, status)
);
create index if not exists hd_day_idx on dashboard.helpdesk_daily (as_of);

---------------------------------------------------------------- nightly snapshots
create or replace function dashboard.snapshot_licenses(p_day date default current_date)
returns void language plpgsql security definer set search_path = dashboard, public as $$
begin
  delete from dashboard.license_daily where as_of = p_day;
  insert into dashboard.license_daily (as_of, license_id, license_name, ou_code, active_count)
  select p_day, l.id, l.name, coalesce(sk.ou_code, skc.ou_code, ''), count(*)
  from public.subscriptions s
  join public.licenses l on l.id = s.license_id
  left join public.suite_keys sk on sk.suite_key = s.suite_key
  left join public.suite_keys_current skc on skc.suite_key = s.suite_key
  where s.status = 'active'
  group by l.id, l.name, coalesce(sk.ou_code, skc.ou_code, '');
end $$;

create or replace function dashboard.snapshot_helpdesk(p_day date default current_date)
returns void language plpgsql security definer set search_path = dashboard, public as $$
begin
  delete from dashboard.helpdesk_daily where as_of = p_day;
  insert into dashboard.helpdesk_daily (as_of, desk_slug, requester_sco, status, ticket_count)
  select p_day, coalesce(d.slug, ''), coalesce(p.sco, ''), t.status::text, count(*)
  from helpdesk.tickets t
  left join helpdesk.desks d on d.id = t.current_desk_id
  left join helpdesk.requesters r on r.id = t.requester_id
  left join public.profiles p on p.id = r.profile_id
  where t.deleted_at is null
  group by coalesce(d.slug, ''), coalesce(p.sco, ''), t.status::text;
end $$;

-- One-off license backfill from public.audit_log. Limits: uses each suite key's CURRENT OU;
-- cancelled/revoked subscriptions with no audit event are left out (end date unknown).
create or replace function dashboard.backfill_licenses(p_from date, p_to date default current_date)
returns void language plpgsql security definer set search_path = dashboard, public as $$
begin
  delete from dashboard.license_daily where as_of between p_from and p_to;
  insert into dashboard.license_daily (as_of, license_id, license_name, ou_code, active_count)
  with ev as (
    select subscription_id,
           min(created_at::date) filter (where action in ('activated','imported')) as first_on,
           max(created_at::date) filter (where action in ('revoked','cancelled'))  as last_off
    from public.audit_log where subscription_id is not null group by subscription_id
  ),
  iv as (
    select s.license_id,
           coalesce(sk.ou_code, skc.ou_code, '') as ou_code,
           coalesce(s.activated_at, ev.first_on, s.start_date) as start_d,
           case when s.status = 'active' then null else ev.last_off end as end_d
    from public.subscriptions s
    left join ev on ev.subscription_id = s.id
    left join public.suite_keys sk on sk.suite_key = s.suite_key
    left join public.suite_keys_current skc on skc.suite_key = s.suite_key
    where s.status = 'active'
       or (s.status in ('revoked','cancelled') and ev.last_off is not null)
  )
  select d::date, l.id, l.name, iv.ou_code, count(*)
  from generate_series(p_from, p_to, interval '1 day') d
  join iv on iv.start_d <= d::date and (iv.end_d is null or d::date < iv.end_d)
  join public.licenses l on l.id = iv.license_id
  group by d::date, l.id, l.name, iv.ou_code;
end $$;

---------------------------------------------------------------- read functions (used by the app)
-- Aggregated in the database so the browser never pages through raw rows.
-- p_ous = OU codes to filter on (null = everything, including unassigned).
create or replace function dashboard.license_series(p_from date, p_to date, p_ous text[] default null, p_top int default 8)
returns table(as_of date, license_name text, active_count bigint)
language sql stable as $$
  with latest as (select max(x.as_of) as d from dashboard.license_daily x where x.as_of <= p_to),
  top_l as (
    select x.license_id from dashboard.license_daily x, latest
    where x.as_of = latest.d and (p_ous is null or x.ou_code = any(p_ous))
    group by x.license_id order by sum(x.active_count) desc limit p_top)
  select x.as_of, x.license_name, sum(x.active_count)::bigint
  from dashboard.license_daily x
  where x.as_of between p_from and p_to
    and x.license_id in (select license_id from top_l)
    and (p_ous is null or x.ou_code = any(p_ous))
  group by x.as_of, x.license_name
  order by x.as_of;
$$;

create or replace function dashboard.license_latest(p_to date, p_ous text[] default null)
returns table(license_name text, active_count bigint)
language sql stable as $$
  select x.license_name, sum(x.active_count)::bigint
  from dashboard.license_daily x
  where x.as_of = (select max(y.as_of) from dashboard.license_daily y where y.as_of <= p_to)
    and (p_ous is null or x.ou_code = any(p_ous))
  group by x.license_name
  order by 2 desc;
$$;

create or replace function dashboard.helpdesk_series(p_from date, p_to date, p_ous text[] default null)
returns table(as_of date, status text, ticket_count bigint)
language sql stable as $$
  select x.as_of, x.status, sum(x.ticket_count)::bigint
  from dashboard.helpdesk_daily x
  where x.as_of between p_from and p_to
    and (p_ous is null or x.requester_sco = any(p_ous))
  group by x.as_of, x.status
  order by x.as_of;
$$;

create or replace function dashboard.helpdesk_by_desk(p_to date, p_ous text[] default null)
returns table(desk_slug text, status text, ticket_count bigint)
language sql stable as $$
  select x.desk_slug, x.status, sum(x.ticket_count)::bigint
  from dashboard.helpdesk_daily x
  where x.as_of = (select max(y.as_of) from dashboard.helpdesk_daily y where y.as_of <= p_to)
    and (p_ous is null or x.requester_sco = any(p_ous))
  group by x.desk_slug, x.status;
$$;

---------------------------------------------------------------- security: read-only, aggregates only
alter table dashboard.sco_ou                 enable row level security;
alter table dashboard.workspace_metric_daily enable row level security;
alter table dashboard.license_daily          enable row level security;
alter table dashboard.helpdesk_daily         enable row level security;

do $$ declare t text; begin
  foreach t in array array['sco_ou','workspace_metric_daily','license_daily','helpdesk_daily'] loop
    execute format('drop policy if exists "dashboard read" on dashboard.%I', t);
    execute format('create policy "dashboard read" on dashboard.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

grant usage on schema dashboard to anon, authenticated, service_role;
grant select on all tables in schema dashboard to anon, authenticated;
grant all    on all tables in schema dashboard to service_role;   -- used by the Apps Script loader

-- Writers: nobody over the API. Read functions: anyone with the anon key.
revoke execute on function dashboard.snapshot_licenses(date)       from public, anon, authenticated;
revoke execute on function dashboard.snapshot_helpdesk(date)       from public, anon, authenticated;
revoke execute on function dashboard.backfill_licenses(date, date) from public, anon, authenticated;
grant execute on function dashboard.license_series(date, date, text[], int) to anon, authenticated;
grant execute on function dashboard.license_latest(date, text[])            to anon, authenticated;
grant execute on function dashboard.helpdesk_series(date, date, text[])     to anon, authenticated;
grant execute on function dashboard.helpdesk_by_desk(date, text[])          to anon, authenticated;

---------------------------------------------------------------- run these AFTER the above (one at a time)
-- 1) backfill licenses from the start of the audit log:
--      select dashboard.backfill_licenses('2026-05-01', current_date);
-- 2) today's snapshots:
--      select dashboard.snapshot_licenses();
--      select dashboard.snapshot_helpdesk();
-- 3) nightly schedule (enable the pg_cron extension first: Database > Extensions). Time is UTC.
--      select cron.schedule('dashboard-nightly', '10 5 * * *',
--        $$ select dashboard.snapshot_licenses(); select dashboard.snapshot_helpdesk(); $$);
