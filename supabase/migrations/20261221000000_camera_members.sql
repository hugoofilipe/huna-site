-- Camera members: who may watch /caparica, who invited them and who approved them.
-- Run once in the Supabase SQL editor (or with `supabase db push`).
-- Users never write these tables directly: every change goes through the
-- functions below, so nobody can approve themselves from the browser.

create table public.members (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 80),
  last_name text not null check (char_length(last_name) between 1 and 80),
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  is_admin boolean not null default false,
  invited_by uuid references public.members (id) on delete set null,
  invitation_id uuid,
  approved_by uuid references public.members (id) on delete set null,
  approved_at timestamptz,
  revoked_by uuid references public.members (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.member_invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  email text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  invited_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_by uuid references public.members (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz
);

alter table public.members
  add constraint members_invitation_id_fkey
  foreign key (invitation_id) references public.member_invitations (id) on delete set null;

create index members_invited_by_idx on public.members (invited_by);
create index members_approved_by_idx on public.members (approved_by);
create index member_invitations_invited_by_idx on public.member_invitations (invited_by);
create index member_invitations_email_idx on public.member_invitations (email);

-- Helpers used by the policies. They only reveal facts about the caller.
create function public.is_active_member () returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.members where id = auth.uid() and status = 'active')
$$;

create function public.is_member_admin () returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.members where id = auth.uid() and status = 'active' and is_admin)
$$;

alter table public.members enable row level security;
alter table public.member_invitations enable row level security;

revoke all on public.members, public.member_invitations from anon, authenticated;
grant select on public.members to authenticated;
-- The token hash stays hidden even from the person who created the invitation.
grant select (id, email, invited_by, created_at, expires_at, accepted_by, accepted_at, revoked_at)
  on public.member_invitations to authenticated;

create policy "Members read their own row; admins read all"
  on public.members for select to authenticated
  using (id = (select auth.uid()) or (select public.is_member_admin()));

create policy "Members read their invitations; admins read all"
  on public.member_invitations for select to authenticated
  using (invited_by = (select auth.uid()) or (select public.is_member_admin()));

-- Create or update the caller's profile after sign-in, and accept an invitation.
-- An accepted invitation from an active member grants access at once; without
-- one, the profile waits for an admin. A revoked member stays revoked.
create function public.register_member (p_first_name text, p_last_name text, p_invitation text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users%rowtype;
  v_first text := btrim(coalesce(p_first_name, ''));
  v_last text := btrim(coalesce(p_last_name, ''));
  v_member public.members%rowtype;
  v_invitation public.member_invitations%rowtype;
  v_result text := 'none';
begin
  if v_uid is null then
    raise exception using message = 'not_signed_in', errcode = '42501';
  end if;
  select * into v_user from auth.users where id = v_uid;
  if v_user.email is null or v_user.email_confirmed_at is null then
    raise exception using message = 'email_not_verified', errcode = '42501';
  end if;
  if char_length(v_first) not between 1 and 80 or char_length(v_last) not between 1 and 80 then
    raise exception using message = 'name_required', errcode = '22023';
  end if;

  insert into public.members (id, first_name, last_name, email)
  values (v_uid, v_first, v_last, lower(v_user.email))
  on conflict (id) do update
    set first_name = excluded.first_name,
        last_name = excluded.last_name,
        email = excluded.email,
        updated_at = now()
  returning * into v_member;

  if p_invitation is not null and btrim(p_invitation) <> '' and v_member.status = 'pending' then
    select i.* into v_invitation
    from public.member_invitations i
    join public.members inviter on inviter.id = i.invited_by and inviter.status = 'active'
    where i.token_hash = encode(sha256(convert_to(btrim(p_invitation), 'UTF8')), 'hex')
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now()
      and i.email = lower(v_user.email)
    for update of i;

    if found then
      update public.member_invitations
        set accepted_by = v_uid, accepted_at = now()
        where id = v_invitation.id;
      update public.members
        set status = 'active',
            invited_by = v_invitation.invited_by,
            invitation_id = v_invitation.id,
            approved_by = v_invitation.invited_by,
            approved_at = now(),
            updated_at = now()
        where id = v_uid
        returning * into v_member;
      v_result := 'accepted';
    else
      v_result := 'invalid';
    end if;
  end if;

  return jsonb_build_object('member', to_jsonb(v_member), 'invitation', v_result);
end;
$$;

-- An active member invites one email address. Returns the only copy of the
-- link token; the database keeps just its hash.
create function public.create_member_invitation (p_email text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_invitation public.member_invitations%rowtype;
begin
  if not public.is_active_member() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using message = 'invalid_email', errcode = '22023';
  end if;
  if exists (select 1 from public.members where email = v_email and status = 'active') then
    raise exception using message = 'already_member', errcode = '23505';
  end if;
  if not public.is_member_admin() and (
    select count(*) from public.member_invitations
    where invited_by = v_uid and created_at > now() - interval '1 day'
  ) >= 20 then
    raise exception using message = 'too_many_invitations', errcode = '54000';
  end if;

  insert into public.member_invitations (token_hash, email, invited_by)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_email, v_uid)
  returning * into v_invitation;

  return jsonb_build_object(
    'id', v_invitation.id,
    'email', v_invitation.email,
    'expires_at', v_invitation.expires_at,
    'token', v_token
  );
end;
$$;

create function public.revoke_member_invitation (p_invitation uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.member_invitations
    set revoked_at = now()
    where id = p_invitation
      and accepted_at is null
      and revoked_at is null
      and (invited_by = auth.uid() or public.is_member_admin());
  if not found then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
end;
$$;

-- Admins approve a pending request or restore a revoked member.
create function public.approve_member (p_member uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_member_admin() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  update public.members
    set status = 'active', approved_by = auth.uid(), approved_at = now(),
        revoked_by = null, revoked_at = null, updated_at = now()
    where id = p_member and status <> 'active';
end;
$$;

create function public.revoke_member (p_member uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_member_admin() or p_member = auth.uid() then
    raise exception using message = 'not_allowed', errcode = '42501';
  end if;
  update public.members
    set status = 'revoked', revoked_by = auth.uid(), revoked_at = now(), updated_at = now()
    where id = p_member and status <> 'revoked';
end;
$$;

revoke all on function
  public.is_active_member (),
  public.is_member_admin (),
  public.register_member (text, text, text),
  public.create_member_invitation (text),
  public.revoke_member_invitation (uuid),
  public.approve_member (uuid),
  public.revoke_member (uuid)
from public, anon;

grant execute on function
  public.is_active_member (),
  public.is_member_admin (),
  public.register_member (text, text, text),
  public.create_member_invitation (text),
  public.revoke_member_invitation (uuid),
  public.approve_member (uuid),
  public.revoke_member (uuid)
to authenticated;
