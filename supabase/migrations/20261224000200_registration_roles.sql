-- An earlier password-only deployment installed a second AFTER INSERT trigger.
-- It inserted the city-worker profile before the enrollment trigger ran.
drop trigger if exists cebu_password_staff on auth.users;

create or replace function cebu_private.require_registration_permit() returns trigger
language plpgsql security definer set search_path='' as $$
declare selected_role public.staff_role;
begin
  update cebu_private.registration_permits set auth_id=new.id
    where ticket=(new.raw_user_meta_data->>'registration_ticket')::uuid
      and auth_id is null and expires_at>now() and email=lower(new.email)
    returning role into selected_role;
  if not found then raise exception 'Registration must start in the department application.'; end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'registration_ticket';
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('registration_role', selected_role);
  return new;
end $$;

create or replace function cebu_private.sync_confirmed_staff() returns trigger
language plpgsql security definer set search_path='' as $$
declare enrollment cebu_private.registration_permits;
begin
  if new.email_confirmed_at is null or new.email is null then return new; end if;
  if tg_op='UPDATE' and old.email_confirmed_at is not null and old.email is not distinct from new.email then return new; end if;
  delete from cebu_private.registration_permits where auth_id=new.id and email=lower(new.email)
    returning * into enrollment;
  if found then
    insert into public.personnel(auth_id,email,"fullName",role,status)
      values(new.id,enrollment.email,enrollment.full_name,enrollment.role,'Active')
      on conflict(email) do nothing;
    if not found then
      -- Reserved, unlinked addresses still require independent identity checks.
      -- A conflicting role on this new Auth identity must abort the signup.
      if exists(select 1 from public.personnel where auth_id=new.id and role<>enrollment.role) then
        raise exception 'Personnel role does not match the registration permit.';
      end if;
      return new;
    end if;
  else
    update public.personnel set email=lower(new.email) where auth_id=new.id;
  end if;
  if found then update public.workspace_revision set revision=revision+1 where singleton; end if;
  return new;
end $$;

create or replace trigger cebu_registration_permit before insert on auth.users
  for each row execute function cebu_private.require_registration_permit();
create or replace trigger cebu_staff_confirmed after insert or update of email_confirmed_at,email on auth.users
  for each row execute function cebu_private.sync_confirmed_staff();
revoke all on function cebu_private.require_registration_permit(), cebu_private.sync_confirmed_staff()
  from public, anon, authenticated;
