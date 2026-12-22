-- Department records use the existing public medicine and barangay identifiers.
create schema cebu_private;
revoke all on schema cebu_private from public, anon, authenticated;
create type public.staff_role as enum ('City Health Worker','Cebu City Worker');
create type public.medicine_form as enum ('Tablet','Capsule','Syrup','Suspension','Cream','Drops','Injection','Unspecified');
create table public.personnel (
 id uuid primary key default gen_random_uuid(),
 auth_id uuid unique references auth.users(id) on delete cascade,
 "fullName" text not null check (length(trim("fullName")) between 2 and 100),
 email text not null unique check (email=lower(trim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 role public.staff_role not null, status text not null default 'Inactive' check(status in ('Active','Inactive')),
 is_admin boolean not null default false, "registeredAt" timestamptz not null default now()
);
create table public.preferences (
 owner uuid primary key references public.personnel on delete cascade,
 "displayName" text not null check(length(trim("displayName")) between 2 and 100),
 email text not null check(email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 "defaultPageSize" text not null check("defaultPageSize" in ('10','20','30','50','all')), "compactRows" boolean not null
);
create table public.barangays (id text primary key, name text unique not null);
create table public.medicines (
 id text primary key, name text not null check(length(trim(name)) between 2 and 150),
 type public.medicine_form not null, unit text not null check(length(trim(unit)) between 1 and 30),
 category text not null check(length(trim(category)) between 2 and 80),
 stock integer not null default 0 check(stock between 0 and 10000000),
 "lowStockThreshold" integer not null default 50 check("lowStockThreshold" between 1 and 1000000),
 "addedAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
 "outOfStockAt" timestamptz default now(), listed boolean not null default true,
 check ((stock=0)=("outOfStockAt" is not null))
);
create unique index medicines_identity on public.medicines(lower(trim(name)));
create table public.applicants (
 id text primary key default ('PER-' || gen_random_uuid()),
 "firstName" text not null check(length(trim("firstName")) between 1 and 80),
 "middleName" text not null default '' check(length("middleName")<=80),
 "lastName" text not null check(length(trim("lastName")) between 1 and 80),
 "contactNumber" text not null unique check("contactNumber" ~ '^09[0-9]{9}$'),
 birthdate date not null check(birthdate between date '1900-01-01' and (now() at time zone 'Asia/Manila')::date),
 gender text not null check(gender in ('Female','Male','Other','Prefer not to say')),
 address text not null check(length(trim(address)) between 10 and 300),
 "barangayId" text not null references public.barangays, "registeredAt" timestamptz not null default now()
);
create unique index applicants_identity on public.applicants
 (lower(regexp_replace("firstName" || ' ' || "middleName" || ' ' || "lastName",'[[:space:]]+',' ','g')), birthdate);
create index applicants_area_date on public.applicants("barangayId","registeredAt");
create table public.distributions (
 id text primary key default ('DST-' || gen_random_uuid()),
 "medicineId" text not null references public.medicines, "applicantId" text not null references public.applicants,
 "supplyNeeded" integer not null check("supplyNeeded" between 1 and 1000000),
 quantity integer not null check(quantity between 1 and "supplyNeeded"),
 "distributedAt" timestamptz not null check("distributedAt" <= now()),
 "consumedAt" timestamptz check("consumedAt" between "distributedAt" and now()),
 notes text not null default '' check(length(notes)<=500)
);
create index distribution_person_history on public.distributions("applicantId","distributedAt" desc);
create index distribution_medicine_history on public.distributions("medicineId","distributedAt" desc);
create index distribution_report_date on public.distributions("distributedAt" desc);
create table public.inventory_activity (
 sequence bigint generated always as identity primary key,
 id text not null unique default ('ACT-' || gen_random_uuid()),
 "medicineId" text not null references public.medicines,
 action text not null check(action in ('Opening stock','Distribution','Stock adjustment','Medicine updated','Distribution reversal')),
 delta integer not null, balance integer not null check(balance between 0 and 10000000),
 "occurredAt" timestamptz not null default clock_timestamp(), note text not null,
 actor uuid references public.personnel on delete restrict
);
create index activity_medicine_history on public.inventory_activity("medicineId",sequence desc);
create table public.workspace_revision (
 singleton boolean primary key default true check(singleton), revision bigint not null default 0
);
insert into public.workspace_revision default values;

-- Link personnel only after Auth verifies ownership of the email address.
create function cebu_private.sync_confirmed_staff() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.email_confirmed_at is null or new.email is null then return new; end if;
 if tg_op='UPDATE' and old.email_confirmed_at is not null and old.email is not distinct from new.email then return new; end if;
 update public.personnel set email=lower(new.email) where auth_id=new.id;
 if not found then
   insert into public.personnel(auth_id,email,"fullName",role)
   values (new.id, lower(new.email), case when length(trim(new.raw_user_meta_data->>'fullName'))>=2 then left(trim(new.raw_user_meta_data->>'fullName'),100) else 'Department worker' end,
     case when new.raw_user_meta_data->>'role'='City Health Worker' then 'City Health Worker'::public.staff_role else 'Cebu City Worker'::public.staff_role end)
   on conflict(email) do update set auth_id=excluded.auth_id where public.personnel.auth_id is null;
 end if;
 update public.workspace_revision set revision=revision+1 where singleton;
 return new;
end $$;
create trigger cebu_staff_confirmed after insert or update of email_confirmed_at,email on auth.users
 for each row execute function cebu_private.sync_confirmed_staff();
-- Existing confirmed accounts start inactive as well.
insert into public.personnel(auth_id,email,"fullName",role)
 select id,lower(email),case when length(trim(raw_user_meta_data->>'fullName'))>=2 then left(trim(raw_user_meta_data->>'fullName'),100) else 'Department worker' end,
 'Cebu City Worker' from auth.users where email_confirmed_at is not null and email is not null;

create function cebu_private.allowed(scope text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.personnel where auth_id=(select auth.uid()) and status='Active'
 and (scope='staff' or is_admin or (scope='health' and role='City Health Worker')))
$$;
grant usage on schema cebu_private to authenticated;
revoke all on all functions in schema cebu_private from public,anon,authenticated;
grant execute on function cebu_private.allowed(text) to authenticated;
do $$
declare t text;
begin
 foreach t in array array['personnel','preferences','barangays','medicines','applicants','distributions','inventory_activity','workspace_revision'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public, anon, authenticated',t);
   execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
create policy personnel_read on public.personnel for select to authenticated using(auth_id=(select auth.uid()) or (select cebu_private.allowed('admin')));
create policy own_preferences on public.preferences for select to authenticated using
 ((select cebu_private.allowed('staff')) and owner=(select id from public.personnel where auth_id=(select auth.uid())));
create policy medicines_read on public.medicines for select to authenticated using ((select cebu_private.allowed('staff')));
create policy barangays_read on public.barangays for select to authenticated using ((select cebu_private.allowed('health')));
create policy applicants_read on public.applicants for select to authenticated using ((select cebu_private.allowed('health')));
create policy distributions_read on public.distributions for select to authenticated using ((select cebu_private.allowed('health')));
create policy activity_read on public.inventory_activity for select to authenticated using ((select cebu_private.allowed('health')));
create policy revision_read on public.workspace_revision for select to authenticated using ((select cebu_private.allowed('staff')));
