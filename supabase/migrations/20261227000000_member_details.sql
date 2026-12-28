-- Details a pending person may give so an admin can decide on the request.
-- Run after 20261221000000_camera_members.sql.
-- An admin can ask for them by email; the person can also answer unasked.
-- As with members, every change goes through the functions below.

create table public.member_details (
  member_id uuid primary key references public.members (id) on delete cascade,

  -- request_started_at blocks a second email while one is being sent;
  -- requested_at is set only once the email has gone out.
  request_started_at timestamptz,
  requested_at timestamptz,
  requested_by uuid references public.members (id) on delete set null,

  instagram text check (instagram ~ '^[a-z0-9._]{1,30}$'),
  phone text check (phone ~ '^\+?[0-9]{7,15}$'),
  source text check (source in ('friend_family', 'instagram', 'google', 'beach', 'surf_school_shop', 'other')),
  source_other text check (char_length(source_other) between 1 and 100),
  referred_by text check (char_length(referred_by) between 1 and 100),
  caparica_relation text check (caparica_relation in ('lives_nearby', 'regular', 'occasional', 'works_there', 'not_yet')),
  purposes text[] check (purposes <@ array['surf', 'bodyboard', 'kite_windsurf', 'fishing', 'beach_walk', 'work', 'other']),
  purpose_other text check (char_length(purpose_other) between 1 and 100),
  notes text check (char_length(notes) between 1 and 1000),

  answered_at timestamptz,
  answers_updated_at timestamptz,

  -- The required answers may be missing only while nobody has answered.
  constraint member_details_required_check check (
    answered_at is null
    or (source is not null and caparica_relation is not null and coalesce(cardinality(purposes), 0) > 0)
  ),
  constraint member_details_answered_check check ((answered_at is null) = (answers_updated_at is null)),
  constraint member_details_source_other_match_check check (
    coalesce(source = 'other', false) = (source_other is not null)
  ),
  constraint member_details_purpose_other_match_check check (
    coalesce('other' = any (purposes), false) = (purpose_other is not null)
  )
);

create index member_details_requested_by_idx on public.member_details (requested_by);

alter table public.member_details enable row level security;
revoke all on public.member_details from anon, authenticated;
grant select on public.member_details to authenticated;

create policy "Members read their own details; admins read all"
  on public.member_details for select to authenticated
  using (member_id = (select auth.uid()) or (select public.is_member_admin()));

-- The caller's own answers, only while the request is pending. The table
-- constraints validate them. The functions here lock the member row first, so
-- an answer cannot slip in while an admin is deciding.
create function public.save_member_details (
  p_source text,
  p_caparica_relation text,
  p_purposes text[],
  p_source_other text default null,
  p_purpose_other text default null,
  p_referred_by text default null,
  p_instagram text default null,
  p_phone text default null,
  p_notes text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_purposes text[];
  v_instagram text := lower(regexp_replace(coalesce(p_instagram, ''), '^\s+|\s+$', '', 'g'));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\s', '', 'g');
  v_details public.member_details%rowtype;
begin
  if v_uid is null then
    raise exception using message = 'not_signed_in', errcode = '42501';
  end if;
  select status into v_status from public.members where id = v_uid for update;
  if v_status is distinct from 'pending' then
    raise exception using message = 'not_pending', errcode = '55000';
  end if;

  select array_agg(distinct purpose order by purpose) into v_purposes from unnest(p_purposes) as purpose;

  -- Accept a profile link or @name.
  v_instagram := regexp_replace(v_instagram, '^(https?://)?((www|m)\.)?instagram\.com/', '');
  v_instagram := regexp_replace(v_instagram, '[/?#].*$', '');
  v_instagram := regexp_replace(v_instagram, '^@', '');

  v_phone := regexp_replace(v_phone, '^00', '+');
  if v_phone ~ '^[0-9]{9}$' then
    v_phone := '+351' || v_phone;
  end if;

  insert into public.member_details as d (
    member_id, source, source_other, caparica_relation, purposes, purpose_other,
    referred_by, instagram, phone, notes, answered_at, answers_updated_at
  )
  values (
    v_uid,
    p_source,
    case when p_source = 'other' then nullif(regexp_replace(p_source_other, '^\s+|\s+$', '', 'g'), '') end,
    p_caparica_relation,
    v_purposes,
    case when 'other' = any (v_purposes) then nullif(regexp_replace(p_purpose_other, '^\s+|\s+$', '', 'g'), '') end,
    nullif(regexp_replace(p_referred_by, '^\s+|\s+$', '', 'g'), ''),
    nullif(v_instagram, ''),
    nullif(v_phone, ''),
    nullif(regexp_replace(p_notes, '^\s+|\s+$', '', 'g'), ''),
    now(),
    now()
  )
  on conflict (member_id) do update
    set source = excluded.source,
        source_other = excluded.source_other,
        caparica_relation = excluded.caparica_relation,
        purposes = excluded.purposes,
        purpose_other = excluded.purpose_other,
        referred_by = excluded.referred_by,
        instagram = excluded.instagram,
        phone = excluded.phone,
        notes = excluded.notes,
        answered_at = coalesce(d.answered_at, excluded.answered_at),
        answers_updated_at = excluded.answers_updated_at
  returning * into v_details;

  return to_jsonb(v_details);
exception
  when check_violation then
    raise exception using message = 'invalid_details', errcode = '22023';
end;
$$;

-- An admin is about to email a pending person. Nothing is recorded as sent
-- yet: if sending fails, the block ends by itself after 2 minutes.
create function public.begin_member_info_request (p_member uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_member public.members%rowtype;
  v_details public.member_details%rowtype;
begin
  if not public.is_member_admin() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  select * into v_member from public.members where id = p_member for update;
  if v_member.status is distinct from 'pending' then
    raise exception using message = 'not_pending', errcode = '55000';
  end if;
  select * into v_details from public.member_details where member_id = p_member;
  if v_details.requested_at > now() - interval '24 hours' then
    raise exception using message = 'already_requested', errcode = '55000';
  end if;
  if v_details.request_started_at > now() - interval '2 minutes' then
    raise exception using message = 'request_in_progress', errcode = '55000';
  end if;

  insert into public.member_details (member_id, request_started_at)
  values (p_member, now())
  on conflict (member_id) do update set request_started_at = excluded.request_started_at
  returning * into v_details;

  return jsonb_build_object(
    'first_name', v_member.first_name,
    'email', v_member.email,
    'started_at', v_details.request_started_at
  );
end;
$$;

-- The email went out: the 24 hours start now. Does nothing if the person was
-- refused meanwhile (no row) or a later attempt has taken over.
create function public.confirm_member_info_request (p_member uuid, p_started_at timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_member_admin() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  update public.member_details
    set requested_at = now(), requested_by = auth.uid()
    where member_id = p_member
      and request_started_at = p_started_at
      and (requested_at is null or requested_at < p_started_at);
end;
$$;

-- Refusing a pending request also deletes the person's details. Removing an
-- active member keeps them.
create or replace function public.revoke_member (p_member uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
begin
  if not public.is_member_admin() or p_member = auth.uid() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  select status into v_status from public.members where id = p_member for update;
  update public.members
    set status = 'revoked', revoked_by = auth.uid(), revoked_at = now(), updated_at = now()
    where id = p_member and status <> 'revoked';
  if v_status = 'pending' then
    delete from public.member_details where member_id = p_member;
  end if;
end;
$$;

revoke all on function
  public.save_member_details (text, text, text[], text, text, text, text, text, text),
  public.begin_member_info_request (uuid),
  public.confirm_member_info_request (uuid, timestamptz)
from public, anon;

grant execute on function
  public.save_member_details (text, text, text[], text, text, text, text, text, text),
  public.begin_member_info_request (uuid),
  public.confirm_member_info_request (uuid, timestamptz)
to authenticated;
