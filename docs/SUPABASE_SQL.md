# Supabase setup and SQL reference

## Apply the migrations

The dashboard reads and writes department records through Supabase. Each environment needs its own database, Auth settings and browser key. The project reference supplied for this workspace is `ghjrwpjqldpsurmwvckt`.

1. Review the migrations below against the target database. For an existing deployment, take a backup and compare its schema and migration history first. Resolve any conflicting table names or reference IDs before applying the changes.
2. Keep the existing Auth settings while applying migrations. Apply both staff registration migrations before deploying the registration endpoint.
3. Install the Supabase CLI and authenticate with a project account authorized to run migrations. From the repository root, run the following commands. Review the dry run before pushing.

   ```sh
   npx supabase login
   npx supabase link --project-ref ghjrwpjqldpsurmwvckt
   npx supabase migration list --remote
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   npx supabase migration list --remote
   ```

   With CLI v3.1 or newer, check that the target line names the hosted project. After the push, all repository timestamps should appear in the Remote column. [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-db-push)

4. In **Authentication → Sign In / Providers**, enable the **Email** provider and **Allow new users to sign up**. **Confirm email** governs public Auth signup. The permit-validated staff endpoint explicitly confirms each new account and works with either setting. Set the provider's minimum password length to at least 8 characters. Under **URL Configuration**, set the Site URL to `https://cebuhealthtrack.vercel.app` and allow `https://cebuhealthtrack.vercel.app/reset-password` for password recovery. Configure SMTP for recovery emails. The local CLI project already disables confirmation. Hosted Auth settings are configured separately. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration) · [Password security](https://supabase.com/docs/guides/auth/password-security)

5. Set these values in local `.env.local` and the matching Vercel environment, then deploy the updated app. The two `NEXT_PUBLIC_` values configure the browser client. Keep the department registration key and Supabase server credential in the Next.js server environment.

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://ghjrwpjqldpsurmwvckt.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<project publishable key or legacy anon key>
   REGISTRATION_SECRET_KEY=<department registration key>
   SUPABASE_SECRET_KEY=<project secret key or legacy service_role key>
   ```

6. To set up the first administrator, register through Create Account. A trusted project owner must independently verify the operator's identity and Auth UUID before granting elevated access. Substitute both verified values and check that exactly one row is returned.

   ```sql
   update public.personnel
   set is_admin = true, status = 'Active'
   where auth_id = '<verified-auth-user-uuid>'::uuid
     and email = '<verified-lowercase-email>'
   returning id, email, role, status, is_admin;
   ```

## Registration and access

The existing form collects full name, email, password, password confirmation, Secret Key and role. The server checks the department key, rate-limits attempts and issues a single-use registration ticket for the submitted email, name and role. The server passes the password and permit to Supabase Auth using its server-only admin client. The application does not store or log the password. The database consumes the short-lived ticket and stores the personnel details. Supabase uses email and password as the sign-in credentials.

A successful registration returns HTTP 201 after Auth creates the confirmed account. The browser signs in through the regular password client, persists the session and opens the dashboard. If sign-in is interrupted after creation, use the Login page. Previously registered accounts awaiting confirmation can use their original confirmation email. Duplicate registration does not change an existing account or password. The form never grants administrator status. A pre-existing personnel row cannot be claimed by typing its email. For a pre-entered, unlinked personnel record, a trusted project owner can independently verify identity and link the Auth UUID. Existing linked accounts retain their assigned roles and status. Recovery emails still use a single-use link opened in the browser that requested it. [Supabase Auth account creation](https://supabase.com/docs/reference/javascript/auth-admin-createuser)

If the registration endpoint returns 503, check the Next.js server logs for `[registration]`. Verify the server environment variables and that the restricted `registration_attempt` function exists in the configured project.

If both registration choices produce Cebu City Worker profiles, apply the registration roles migration below. It removes the earlier `cebu_password_staff` trigger, which could insert a default profile before the permit was processed. For new accounts, Auth app metadata records `registration_role` from the validated permit. The current role in `public.personnel` controls access and can subsequently be changed by an administrator. Existing misassigned profiles need an individual role correction in User Management after checking the intended assignment.

## Executable schema and migration order

| File | What it installs |
| --- | --- |
| [Department schema](../supabase/migrations/20261222000100_department.sql) | Tables, enums, constraints, indexes, email-confirmation trigger, grants and SELECT policies |
| [Workspace workflows](../supabase/migrations/20261222000200_workflows.sql) | Atomic write operations, stock ledger and authorized workspace reads |
| [Initial reference data](../supabase/migrations/20261222000300_reference_data.sql) | Approved 12-medicine catalog, original medicine IDs and initial 25 barangay IDs |
| [Complete barangay directory](../supabase/migrations/20261222000400_complete_cebu_barangays.sql) | Adds 55 names, renames BRG-0014 to Hippodromo and BRG-0025 to Quiot Pardo. Existing applicant foreign keys keep their values. |
| [Keyed registration](../supabase/migrations/20261223000100_keyed_registration.sql) | One-use staff enrollment permits, rate limits and restricted registration RPC. |
| [Immediate staff sign-in](../supabase/migrations/20261223000300_immediate_staff_signup.sql) | Preserves the role and name on each permitted signup and protects pre-existing personnel identities with auto-confirm enabled. |
| [Inventory management](../supabase/migrations/20261224000100_inventory_management.sql) | Audited stock movements, reversible inventory archiving and role-scoped inventory reads. Apply before deploying the updated inventory page. |
| [Registration roles](../supabase/migrations/20261224000200_registration_roles.sql) | Removes the obsolete city-worker provisioning trigger and records the permit-authorized role for new registrations. |
| [Applicant Management access](../supabase/migrations/20261224000300_applicant_management_access.sql) | Grants active city workers applicant CRUD and individual medicine histories. Archives applicants referenced by distributions. |

Apply pending migrations in timestamp order. Initial stock is zero. Receipts establish actual quantities. Multi Vita and Metformin Hydrochloride have no assumed dosage. The runtime uses the database directory for applicant forms, filters, distribution history and reports.

### Table reference

Column names containing uppercase letters are quoted in PostgreSQL. All timestamps use `timestamptz`. Birthdate uses `date`.

| Table | Columns, relationships and constraints |
| --- | --- |
| `auth.users` | Supabase Auth owns credentials, email verification and sessions. Its UUID identifies a login. |
| `personnel` | UUID `id` PK, optional unique `auth_id` FK to Auth, `fullName`, unique normalized `email`, `role` enum, Active/Inactive `status`, boolean `is_admin`, `registeredAt`. |
| `preferences` | `owner` UUID PK/FK to personnel, `displayName`, contact `email`, `defaultPageSize` (10/20/30/50/all), boolean `compactRows`. One row per operator. |
| `barangays` | Stable text `id` PK and unique text `name`. The reference migrations seed all 80 supplied names. |
| `medicines` | Catalog text `id` PK, unique normalized `name`, enum `type`, `unit`, `category`, integer `stock` and `lowStockThreshold`, `addedAt`, `updatedAt`, nullable `outOfStockAt`, boolean `listed`. Stock and out-of-stock timestamp must agree. |
| `applicants` | Generated `PER-` ID, `firstName`, optional `middleName`, `lastName`, unique normalized `contactNumber`, `birthdate`, `gender`, `address`, `barangayId` FK, `registeredAt`. Normalized complete name and birthdate also identify duplicates. |
| `distributions` | Generated `DST-` ID, `applicantId` and `medicineId` FKs, integer `supplyNeeded` and `quantity`, `distributedAt`, optional `consumedAt`, `notes`. Quantity must fit the request and available stock. Consumption follows distribution. |
| `inventory_activity` | Identity `sequence` PK, unique `ACT-` ID, medicine FK, `action`, signed integer `delta`, resulting `balance`, `occurredAt`, `note`, personnel `actor` FK and `actorName` at posting. The previous stock is `balance - delta`. Historical names are backfilled from the linked personnel record when available. |
| `workspace_revision` | Single boolean PK `singleton` and bigint `revision`. Serializes writes and detects stale data across tabs or operators. |

Indexes cover normalized medicine names, normalized applicant identity, applicant barangay/registration date, distribution history by person and medicine, report dates and the stock ledger by medicine and sequence. Personnel email and Auth ID each have a unique index.

## Permissions and operations

| Account | Data and actions |
| --- | --- |
| Signed out | Public auth screens. No department data. |
| Inactive or missing personnel | No operational workspace. |
| Active Cebu City Worker | Inventory overview, inventory browsing, applicant management including individual medicine history, and personal preferences. |
| Active City Health Worker | Inventory, receipts and adjustments, applicant registration/history, medicine distributions and operational reports. |
| Active administrator | All worker operations plus creating, updating, activating and removing personnel access. |

RLS applies to every application table. The authenticated role can select permitted rows. The private authorization helper uses the session's Auth UUID. Workers can read their own personnel row. Only administrators can read the complete roster. [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

The browser calls `public.workspace_snapshot()` to obtain a single consistent, role-filtered result. It submits the returned revision to `public.workspace_command(command jsonb, expected_revision bigint)`. This function checks the caller, action, permissions, catalog references and current revision inside the transaction. Stock changes and ledger entries commit together. Privileged functions have a fixed search path and explicit execute grants. The private schema is outside the Data API's exposed schemas. [Supabase database functions](https://supabase.com/docs/guides/database/functions)

| Workflow | Command or data source |
| --- | --- |
| Add stock from catalog, edit metadata, adjust stock, archive listing | Active health workers and administrators use `receive-medicine`, `save-medicine`, `stock` and `delete-medicine`. Archiving keeps the balance, distributions and ledger. Receiving stock restores the same ID. Existing distributions can be corrected or reversed while archived. New distributions require an active listing. |
| Register, edit, search, filter, view or delete applicants | Both worker roles and administrators use `save-applicant`, `delete-applicant` and the authorized snapshot. Deletion archives applicants with distributions and removes unreferenced rows. Only active applicants appear in registration and new distribution searches. City workers can read a single active applicant’s medicine history through `applicant_medicine_history(person_id)`. |
| Create, correct, record consumption or remove distribution | `save-distribution`, `delete-distribution`. Corrections reverse the prior stock movement and apply the replacement atomically. |
| Reports and overview | Calculated from the authorized snapshot, including print filters and totals. |
| Register, edit or deactivate personnel | `save-user`, `delete-user`. Deactivate staff referenced by audit history. Removing personnel access and deleting an Auth identity are separate administrative operations. |
| Settings | `preferences` updates the signed-in user's display and table settings. Login email changes require verified Auth handling. |

After a revision conflict, reload and review the latest values before submitting again. If the network drops during a save, verify the record or ledger before retrying. The current UI loads a whole authorized workspace and paginates in the browser. Measure payload size and latency as records grow. Server-side filtered queries and per-record versions are the next scaling step.

## Verification and release checklist

- [ ] Run `npm ci`, `npm run lint`, `npm run test:db`, `node --test scripts/scan-form.test.cjs` and `npm run build`.
- [ ] Start the disposable local Supabase stack with Docker and apply all migrations. Run the app on port 3000 against that local project with a local Supabase server key and a disposable department key. Set `LOCAL_SUPABASE_PUBLIC_KEY` to its publishable or anon key and `LOCAL_TEST_REGISTRATION_KEY` to the disposable department key, then run `node scripts/supabase-local.mjs`. The script exercises immediate signup, duplicates, invalid credentials, login, refresh, email recovery and logout. Its fictional test worker uses the role authorized by the registration form.
- [ ] Review the migration list and apply to staging. Verify the catalog, barangay labels and RLS settings with the SQL below.
- [ ] Confirm the email sender and redirect destinations on the deployed domain. Create an account and verify that the dashboard opens immediately. Sign out, sign in again, test a duplicate signup and recover the password.
- [ ] With a health worker, receive stock, register a fictional applicant, issue medicine, correct the quantity, record consumption and print a filtered report. Verify the stock ledger and applicant history. Exercise the physical scanner on a configured workstation.
- [ ] Verify a city worker can manage applicants, read an individual applicant’s medicine history, browse inventory and save preferences. Verify that stock and distribution writes are denied. Deactivate the test user and verify the next workspace read is denied.
- [ ] Confirm the first production administrator, backup/restore procedure and assigned personnel before releasing access.

```sql
select count(*) as barangays, count(distinct name) as distinct_names from public.barangays;
select id, name from public.barangays where id in ('BRG-0014','BRG-0025');
select count(*) as catalog_items from public.medicines;
select schemaname, tablename, rowsecurity from pg_tables
where schemaname = 'public' order by tablename;
```

If a previous seed run reported a duplicate primary key such as BRG-0001, use the updated reference data and complete barangay directory scripts in their listed order. They skip matching records, preserve stock and applicant references, and stop for a conflicting ID/name mapping. Compare the conflicting record with the department directory before changing it.

Expected on a fresh installation: 80 unique barangay names, 12 medicine records and RLS enabled for every application table.

## Handling missing or legacy features

For a workflow without a database contract, document the affected screen, intended role, required relationships, validation and acceptance test before exposing a new action. Add a versioned migration and permission tests with the feature. Unknown workspace commands fail explicitly. The system starts with reference data only. A real legacy import requires a reviewed ID mapping, duplicate reconciliation, opening balances and transaction totals from the department. Existing browser demo records stay on their original workstation. Scanner acquisition, handwritten OCR and print rendering remain workstation operations.
