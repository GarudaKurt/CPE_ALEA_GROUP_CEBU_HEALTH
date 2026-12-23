-- With auto-confirm enabled, a submitted email address is not proof of
-- ownership of an existing personnel identity. Only provision a fresh row.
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
      on conflict(email) do nothing;
  else
    update public.personnel set email=lower(new.email) where auth_id=new.id;
  end if;
  if found then update public.workspace_revision set revision=revision+1 where singleton; end if;
  return new;
end $$;
create or replace trigger cebu_staff_confirmed after insert or update of email_confirmed_at,email on auth.users
  for each row execute function cebu_private.sync_confirmed_staff();
