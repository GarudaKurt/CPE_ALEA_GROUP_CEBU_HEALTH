alter table public.applicants add column if not exists archived boolean not null default false;

create or replace function cebu_private.allowed(scope text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.personnel where auth_id=(select auth.uid()) and status='Active'
   and (scope='staff' or is_admin or (scope='health' and role='City Health Worker')
        or (scope='applicants' and role in ('City Health Worker','Cebu City Worker'))))
$$;

alter policy barangays_read on public.barangays to authenticated using ((select cebu_private.allowed('applicants')));
alter policy applicants_read on public.applicants to authenticated using (
  (select cebu_private.allowed('applicants')) and (not archived or (select cebu_private.allowed('health')))
);

-- Expose the fields used by the applicant detail sheet for one person.
-- Distribution records, operational notes and stock commands keep their existing restrictions.
create or replace function public.applicant_medicine_history(person_id text)
returns table ("medicineName" text, type public.medicine_form, unit text, quantity integer,
               "distributedAt" timestamptz, "consumedAt" timestamptz)
language sql stable security definer set search_path='' as $$
 select m.name,m.type,m.unit,d.quantity,d."distributedAt",d."consumedAt"
 from public.distributions d join public.medicines m on m.id=d."medicineId"
 join public.applicants a on a.id=d."applicantId"
 where a.id=person_id and (select cebu_private.allowed('applicants'))
   and (not a.archived or (select cebu_private.allowed('health')))
 order by d."distributedAt" desc,d.id
$$;
revoke all on function public.applicant_medicine_history(text) from public,anon,authenticated;
grant execute on function public.applicant_medicine_history(text) to authenticated;

create or replace function public.workspace_command(command jsonb, expected_revision bigint) returns text
language plpgsql security definer set search_path='' as $$
declare
 kind text := command->>'kind'; data jsonb := command->'input'; target text := command->>'id';
 staff public.personnel; prior public.distributions;
 rev bigint; qty integer; at_time timestamptz; account public.personnel;
begin
 -- One optimistic version matches the existing whole-workspace editing model.
 select revision into strict rev from public.workspace_revision where singleton for update;
 select * into staff from public.personnel where auth_id=auth.uid() and status='Active';
 if staff.id is null then raise exception 'Active department access required.' using errcode='42501'; end if;
 if expected_revision is distinct from rev then raise exception 'Workspace changed. Refresh and retry.' using errcode='40001'; end if;
 if kind in ('save-user','delete-user') and not staff.is_admin then raise exception 'Administrator access required.' using errcode='42501'; end if;
 if kind in ('save-applicant','delete-applicant') and not cebu_private.allowed('applicants') then raise exception 'Applicant management access required.' using errcode='42501'; end if;
 if kind not in ('preferences','save-applicant','delete-applicant') and not staff.is_admin and staff.role <> 'City Health Worker' then raise exception 'Health worker access required.' using errcode='42501'; end if;
 case kind
 when 'receive-medicine' then
   target := data->>'medicineId'; qty := (data->>'quantity')::integer;
   if qty is null or qty not between 1 and 10000000 then raise exception 'Enter a positive whole quantity.'; end if;
   update public.medicines set listed=true,"lowStockThreshold"=(data->>'lowStockThreshold')::integer where id=target;
   if not found then raise exception 'Select an existing catalog medicine.'; end if;
   perform cebu_private.change_stock(target,qty,'Stock adjustment','Stock received',staff.id);
 when 'stock' then
   qty := (command->>'delta')::integer;
   if qty is null or qty=0 or coalesce(length(trim(command->>'note')),0) not between 3 and 300 then raise exception 'Enter a nonzero adjustment and a reason.'; end if;
   perform 1 from public.medicines where listed and id=target;
   if not found then raise exception 'Inventory item unavailable.'; end if;
   perform cebu_private.change_stock(target,qty,'Stock adjustment',trim(command->>'note'),staff.id);
 when 'save-medicine' then
   update public.medicines set type=(data->>'type')::public.medicine_form,unit=trim(data->>'unit'),
   category=trim(data->>'category'),"lowStockThreshold"=(data->>'lowStockThreshold')::integer
   where id=target and listed and name=data->>'name';
   if not found then raise exception 'Select the existing catalog medicine.'; end if;
   perform cebu_private.change_stock(target,0,'Medicine updated','Medicine details edited',staff.id);
 when 'delete-medicine' then
   update public.medicines set listed=false where listed and id=target;
   if not found then raise exception 'Inventory item unavailable.'; end if;
   perform cebu_private.change_stock(target,0,'Medicine updated','Inventory listing archived',staff.id);
 when 'save-applicant' then
   if target is null then
     insert into public.applicants("firstName","middleName","lastName","contactNumber",birthdate,gender,address,"barangayId")
     values(trim(data->>'firstName'),trim(coalesce(data->>'middleName','')),trim(data->>'lastName'),
       data->>'contactNumber',(data->>'birthdate')::date,data->>'gender',trim(data->>'address'),data->>'barangayId') returning id into target;
   else
     update public.applicants set "firstName"=trim(data->>'firstName'),"middleName"=trim(coalesce(data->>'middleName','')),
       "lastName"=trim(data->>'lastName'),"contactNumber"=data->>'contactNumber',birthdate=(data->>'birthdate')::date,
       gender=data->>'gender',address=trim(data->>'address'),"barangayId"=data->>'barangayId' where id=target and not archived;
     if not found then raise exception 'Applicant unavailable.'; end if;
   end if;
 when 'delete-applicant' then
   if exists(select 1 from public.distributions where "applicantId"=target) then
     update public.applicants set archived=true where id=target and not archived;
   else
     delete from public.applicants where id=target and not archived;
   end if;
   if not found then raise exception 'Applicant unavailable.'; end if;
 when 'save-distribution' then
   at_time := (data->>'distributedAt')::timestamptz;
   if target is not null then
     select * into strict prior from public.distributions where id=target;
   end if;
   qty := (data->>'quantity')::integer;
   -- The form selects local time to the minute. Registration in that same minute is valid.
   if not exists(select 1 from public.applicants where id=data->>'applicantId' and (not archived or id=prior."applicantId") and date_trunc('minute',"registeredAt")<=at_time)
      or not exists(select 1 from public.medicines where id=data->>'medicineId' and date_trunc('minute',"addedAt")<=at_time
         and (listed or (id=prior."medicineId" and qty<=prior.quantity)))
   then raise exception 'Check registration dates, applicant and medicine.'; end if;
   if target is null then
     insert into public.distributions("medicineId","applicantId","supplyNeeded",quantity,"distributedAt","consumedAt",notes)
     values(data->>'medicineId',data->>'applicantId',(data->>'supplyNeeded')::integer,qty,at_time,
       (data->>'consumedAt')::timestamptz,coalesce(data->>'notes','')) returning id into target;
   else
     perform cebu_private.change_stock(prior."medicineId",prior.quantity,'Distribution reversal',target,staff.id);
     update public.distributions set "medicineId"=data->>'medicineId',"applicantId"=data->>'applicantId',
       "supplyNeeded"=(data->>'supplyNeeded')::integer,quantity=qty,"distributedAt"=at_time,
       "consumedAt"=(data->>'consumedAt')::timestamptz,notes=coalesce(data->>'notes','') where id=target;
   end if;
   perform cebu_private.change_stock(data->>'medicineId',-qty,'Distribution',target,staff.id);
 when 'delete-distribution' then
   delete from public.distributions where id=target returning * into strict prior;
   perform cebu_private.change_stock(prior."medicineId",prior.quantity,'Distribution reversal',target,staff.id);
 when 'save-user' then
   if target is null then
     insert into public.personnel(auth_id,"fullName",email,role,status)
     values((select id from auth.users where lower(email)=lower(trim(data->>'email')) and email_confirmed_at is not null),trim(data->>'fullName'),lower(trim(data->>'email')),(data->>'role')::public.staff_role,data->>'status') returning id into target;
   else
     select * into strict account from public.personnel where id=target::uuid;
     if account.is_admin then raise exception 'Administrator accounts are managed by the project owner.'; end if;
     if account.auth_id is not null and account.email<>lower(trim(data->>'email')) then raise exception 'Linked emails must be verified through Supabase Auth.'; end if;
     update public.personnel set "fullName"=trim(data->>'fullName'),email=lower(trim(data->>'email')),
       role=(data->>'role')::public.staff_role,status=data->>'status' where id=account.id;
   end if;
 when 'delete-user' then
   delete from public.personnel where id=target::uuid and not is_admin;
   if not found then raise exception 'Personnel record unavailable or protected.'; end if;
 when 'preferences' then
   insert into public.preferences(owner,"displayName",email,"defaultPageSize","compactRows")
   values(staff.id,trim(data->>'displayName'),lower(trim(data->>'email')),data->>'defaultPageSize',(data->>'compactRows')::boolean)
   on conflict(owner) do update set "displayName"=excluded."displayName",email=excluded.email,
   "defaultPageSize"=excluded."defaultPageSize","compactRows"=excluded."compactRows";
   target := staff.id::text;
 else raise exception 'Unsupported workspace operation.';
 end case;
 update public.workspace_revision set revision=revision+1 where singleton;
 return target;
end $$;

create or replace function public.workspace_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
   'permissions',jsonb_build_object('admin',p.is_admin,'applicants',cebu_private.allowed('applicants'),'health',p.is_admin or p.role='City Health Worker'),
   'version',5,'revision',(select revision from public.workspace_revision),
   'medicineCatalog',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'type',type,'category',category,'unit',unit) order by name),'[]') from public.medicines),
   'medicines',(select coalesce(jsonb_agg(to_jsonb(m)-'listed' order by m.name),'[]') from public.medicines m where listed),
   'archivedMedicines',(select coalesce(jsonb_agg(to_jsonb(m)-'listed'),'[]') from public.medicines m where not listed),
   'medicineTypes',to_jsonb(enum_range(null::public.medicine_form)),
   'barangays',(select coalesce(jsonb_agg(b order by name),'[]') from public.barangays b),
   'applicants',(select coalesce(jsonb_agg(a order by "registeredAt",id),'[]') from public.applicants a where not archived),
   'archivedApplicants',(select coalesce(jsonb_agg(a order by id),'[]') from public.applicants a where archived),
   'distributions',(select coalesce(jsonb_agg(d order by "distributedAt",id),'[]') from public.distributions d),
   'activities',(select coalesce(jsonb_agg(to_jsonb(a)-'sequence'-'actor' order by sequence),'[]') from public.inventory_activity a),
   'users',(select coalesce(jsonb_agg(to_jsonb(s)-'auth_id'-'is_admin' order by "fullName"),'[]') from public.personnel s),
   'preferences',coalesce((select to_jsonb(pref)-'owner' from public.preferences pref where owner=p.id),
     jsonb_build_object('displayName',p."fullName",'email',p.email,'defaultPageSize','10','compactRows',false))
 ) from public.personnel p where p.auth_id=auth.uid() and p.status='Active'
$$;
