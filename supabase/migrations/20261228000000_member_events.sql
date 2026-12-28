-- How active members use /caparica: visits, time on each camera or forecast
-- section and stream failures. Run after 20261227000000_member_details.sql.
-- The browser never touches the table: it writes through record_member_event
-- and only active admins read, through the report functions. Events are kept
-- for a rolling 12 months.

create table public.member_events (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members (id) on delete cascade,
  kind text not null check (kind in ('page_view', 'section_open', 'section_time', 'stream_error')),
  -- A camera or forecast anchor, or ':weather' (which no anchor can be) for
  -- the forecast above the list.
  section_key text check (section_key ~ '^(:weather|[A-Za-z0-9_-]+)$' and char_length(section_key) <= 200),
  duration_ms integer check (duration_ms between 1 and 60000),
  device text not null check (device in ('mobile', 'tablet', 'desktop')),
  created_at timestamptz not null default now(),

  constraint member_events_section_check check ((kind = 'page_view') = (section_key is null)),
  constraint member_events_duration_check check ((kind = 'section_time') = (duration_ms is not null))
);

-- Time windows and cleanup; one member's events.
create index member_events_created_at_idx on public.member_events (created_at);
create index member_events_member_idx on public.member_events (member_id, created_at);

-- No policies: not even admins read the table from the browser.
alter table public.member_events enable row level security;
revoke all on public.member_events from anon, authenticated;
revoke all on sequence public.member_events_id_seq from anon, authenticated;

-- A batch of the caller's own events: all are stored or none.
create function public.record_member_event (p_events jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_event jsonb;
  v_kind text;
  v_section text;
begin
  if not public.is_active_member() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  if jsonb_typeof(p_events) is distinct from 'array' then
    raise exception using message = 'invalid_events', errcode = '22023';
  end if;
  if jsonb_array_length(p_events) not between 1 and 50 then
    raise exception using message = 'invalid_events', errcode = '22023';
  end if;

  for v_event in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(v_event) <> 'object' then
      raise exception using message = 'invalid_events', errcode = '22023';
    end if;
    v_kind := v_event ->> 'kind';
    v_section := v_event ->> 'section';
    if exists (select 1 from jsonb_object_keys(v_event) as k (name) where k.name not in ('kind', 'section', 'duration_ms', 'device'))
      or coalesce(v_kind not in ('page_view', 'section_open', 'section_time', 'stream_error'), true)
      or coalesce(v_event ->> 'device' not in ('mobile', 'tablet', 'desktop'), true)
    then
      raise exception using message = 'invalid_events', errcode = '22023';
    end if;

    if v_kind = 'page_view' then
      if v_event ? 'section' then
        raise exception using message = 'invalid_events', errcode = '22023';
      end if;
    elsif jsonb_typeof(v_event -> 'section') is distinct from 'string'
      or not (
        (v_section = ':weather' and v_kind <> 'stream_error')
        or exists (select 1 from public.cameras where anchor = v_section)
      )
    then
      raise exception using message = 'invalid_events', errcode = '22023';
    end if;

    if v_kind = 'section_time' then
      -- Checked in steps, so that the cast only ever sees a short integer.
      if jsonb_typeof(v_event -> 'duration_ms') is distinct from 'number'
        or (v_event ->> 'duration_ms') !~ '^[0-9]{1,5}$'
      then
        raise exception using message = 'invalid_events', errcode = '22023';
      end if;
      if (v_event ->> 'duration_ms')::integer not between 1 and 60000 then
        raise exception using message = 'invalid_events', errcode = '22023';
      end if;
    elsif v_event ? 'duration_ms' then
      raise exception using message = 'invalid_events', errcode = '22023';
    end if;
  end loop;

  -- At most 300 events a minute per member. The lock makes concurrent batches
  -- of one member count each other.
  perform pg_advisory_xact_lock(hashtextextended('record_member_event:' || v_uid::text, 0));
  if (
    select count(*) from public.member_events
    where member_id = v_uid and created_at > now() - interval '1 minute'
  ) + jsonb_array_length(p_events) > 300 then
    raise exception using message = 'too_many_events', errcode = '54000';
  end if;

  insert into public.member_events (member_id, kind, section_key, duration_ms, device)
  select v_uid, value ->> 'kind', value ->> 'section', (value ->> 'duration_ms')::integer, value ->> 'device'
  from jsonb_array_elements(p_events);
end;
$$;

-- Page views and the latest one, per member, for the member table.
create function public.member_activity_summary ()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_member_admin() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
    from (
      select member_id, count(*) as page_views, max(created_at) as last_visit
      from public.member_events
      where kind = 'page_view' and created_at > now() - interval '12 months'
      group by member_id
    ) s
  );
end;
$$;

-- Totals for the last p_days calendar days in Lisbon, today included.
create function public.member_stats (p_days integer default 30)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_from timestamptz;
  v_result jsonb;
begin
  if not public.is_member_admin() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  if coalesce(p_days not between 1 and 366, true) then
    raise exception using message = 'invalid_period', errcode = '22023';
  end if;
  v_from := (date_trunc('day', now() at time zone 'Europe/Lisbon') - make_interval(days => p_days - 1))
    at time zone 'Europe/Lisbon';

  with events as (
    select member_id, kind, section_key, duration_ms, created_at at time zone 'Europe/Lisbon' as local_time
    from public.member_events
    where created_at >= v_from and created_at > now() - interval '12 months'
  ),
  sections as (
    select
      e.section_key as key,
      c.title,
      coalesce(sum(e.duration_ms), 0) as time_ms,
      count(*) filter (where e.kind = 'section_open') as opens,
      count(*) filter (where e.kind = 'stream_error') as errors
    from events e
    left join public.cameras c on c.anchor = e.section_key
    where e.section_key is not null
    group by e.section_key, c.title
  ),
  hours as (
    select extract(hour from local_time)::integer as hour, count(*) as opens
    from events
    where kind = 'section_open'
    group by 1
  ),
  days as (
    select local_time::date as day, count(distinct member_id) as members
    from events
    where kind = 'page_view'
    group by 1
  )
  select jsonb_build_object(
    'sections', (select coalesce(jsonb_agg(to_jsonb(s) order by s.time_ms desc, s.opens desc, s.errors desc, s.key), '[]'::jsonb) from sections s),
    'hours', (select coalesce(jsonb_agg(to_jsonb(h) order by h.hour), '[]'::jsonb) from hours h),
    'days', (select coalesce(jsonb_agg(to_jsonb(d) order by d.day desc), '[]'::jsonb) from days d)
  ) into v_result;

  return v_result;
end;
$$;

-- Reports already ignore events older than 12 months; this deletes them every
-- night, whether or not anyone visits the site.
create function public.purge_member_events ()
returns void
language sql set search_path = ''
as $$
  delete from public.member_events where created_at <= now() - interval '12 months';
$$;

revoke all on function
  public.record_member_event (jsonb),
  public.member_activity_summary (),
  public.member_stats (integer),
  public.purge_member_events ()
from public, anon;

revoke all on function public.purge_member_events () from authenticated;

grant execute on function
  public.record_member_event (jsonb),
  public.member_activity_summary (),
  public.member_stats (integer)
to authenticated;

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('purge-member-events', '17 3 * * *', 'select public.purge_member_events()');
