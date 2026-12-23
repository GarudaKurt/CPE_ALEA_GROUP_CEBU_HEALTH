-- A registration permit authorizes one email and role. Auth consumes it during
-- INSERT, in the same transaction that creates the account. Confirmation can
-- happen later without relying on editable user metadata.
create table if not exists cebu_private.registration_permits (
  ticket uuid primary key default gen_random_uuid(),
  email text not null, full_name text not null, role public.staff_role not null,
  expires_at timestamptz not null default now() + interval '5 minutes',
  auth_id uuid unique references auth.users(id) on delete cascade deferrable initially deferred
);
create index if not exists registration_permits_expiration on cebu_private.registration_permits(expires_at) where auth_id is null;

create table if not exists cebu_private.registration_limits (
  bucket text primary key, window_start timestamptz not null, attempts integer not null
);
revoke all on cebu_private.registration_permits, cebu_private.registration_limits from public, anon, authenticated;

create or replace function public.registration_attempt(client_bucket text, key_valid boolean,
  staff_email text, staff_name text, staff_role public.staff_role) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  period timestamptz := date_bin(interval '15 minutes', statement_timestamp(), timestamptz '2000-01-01 00:00 UTC');
  bucket_name text;
  issued uuid;
begin
  if client_bucket is null or client_bucket !~ '^[a-f0-9]{64}$' then raise exception 'Invalid client bucket'; end if;
  delete from cebu_private.registration_limits where window_start < period;
  foreach bucket_name in array array[client_bucket, 'department'] loop
    insert into cebu_private.registration_limits as lim (bucket,window_start,attempts) values (bucket_name,period,1)
    on conflict(bucket) do update set attempts = lim.attempts + 1
    where lim.attempts < case when bucket_name='department' then 100 else 5 end;
    if not found then
      return jsonb_build_object('status','limited','retryAfter',
        greatest(1,ceil(extract(epoch from (period + interval '15 minutes' - statement_timestamp())))));
    end if;
  end loop;
  if key_valid is not true then return jsonb_build_object('status','invalid'); end if;
  delete from cebu_private.registration_permits where auth_id is null and expires_at <= now();
  insert into cebu_private.registration_permits(email,full_name,role)
    values(lower(trim(staff_email)),trim(staff_name),staff_role) returning ticket into issued;
  return jsonb_build_object('status','authorized','ticket',issued);
end $$;
revoke all on function public.registration_attempt(text,boolean,text,text,public.staff_role) from public, anon, authenticated;
grant execute on function public.registration_attempt(text,boolean,text,text,public.staff_role) to service_role;

create or replace function cebu_private.require_registration_permit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update cebu_private.registration_permits set auth_id = new.id
  where ticket = (new.raw_user_meta_data->>'registration_ticket')::uuid
    and auth_id is null and expires_at > now() and email = lower(new.email);
  if not found then raise exception 'Registration must start in the department application.'; end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'registration_ticket';
  return new;
end $$;
revoke all on function cebu_private.require_registration_permit() from public, anon, authenticated;
create or replace trigger cebu_registration_permit before insert on auth.users
  for each row execute function cebu_private.require_registration_permit();

create or replace function cebu_private.sync_confirmed_staff() returns trigger
language plpgsql security definer set search_path='' as $$
declare enrollment cebu_private.registration_permits;
begin
  if new.email_confirmed_at is null or new.email is null then return new; end if;
  if tg_op='UPDATE' and old.email_confirmed_at is not null and old.email is not distinct from new.email then return new; end if;
  delete from cebu_private.registration_permits where auth_id=new.id and email=lower(new.email) returning * into enrollment;
  if found then
    insert into public.personnel(auth_id,email,"fullName",role,status)
      values(new.id,enrollment.email,enrollment.full_name,enrollment.role,'Active')
      on conflict(email) do update set auth_id=excluded.auth_id where public.personnel.auth_id is null;
  else
    -- Existing linked personnel keep their role and activation status on email change.
    update public.personnel set email=lower(new.email) where auth_id=new.id;
  end if;
  if found then update public.workspace_revision set revision=revision+1 where singleton; end if;
  return new;
end $$;
