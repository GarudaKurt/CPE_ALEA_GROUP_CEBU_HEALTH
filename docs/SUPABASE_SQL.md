# Supabase setup and SQL reference

## Apply the migrations

The dashboard reads and writes department records through Supabase. Each environment needs its own database, Auth settings and browser key. The project reference supplied for this workspace is `ghjrwpjqldpsurmwvckt`.

1. Review the four migrations below against the target database. For an existing deployment, take a backup and compare its schema and migration history first. Resolve any conflicting table names or reference IDs before applying the changes.
2. In Supabase Authentication, enable the email/password provider and **Confirm email**. Set the Site URL to the application's HTTPS origin. For the supplied deployment, allow the exact redirect URLs `https://cebuhealthtrack.vercel.app/login` and `https://cebuhealthtrack.vercel.app/reset-password`. Configure and test a production SMTP sender. Add the two localhost callbacks only to the development project. Confirmation and recovery links use PKCE and should be opened in the browser that started the request. [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords)
3. Install the Supabase CLI and authenticate with a project account authorized to run migrations. From the repository root, run the following commands. Review the dry run before pushing.

   ```sh
   npx supabase login
   npx supabase link --project-ref ghjrwpjqldpsurmwvckt
   npx supabase migration list --remote
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   npx supabase migration list --remote
   ```

   With CLI v3.1 or newer, check that the target line names the hosted project. After the push, all four repository timestamps should appear in the Remote column. [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-db-push)

4. Set the following browser-safe variables in local `.env.local` and in the matching Vercel environment. Rebuild the application after changing them. Check that the production deployment contains the backend integration from commit `30bb49d`. The client also accepts the project's legacy anon key as the publishable key value. Keep privileged project credentials in the deployment operator's secret store.

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://ghjrwpjqldpsurmwvckt.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<project publishable key>
   ```

5. Register the first administrator through Create Account and confirm the email. A trusted project owner must verify the operator's identity and run the following in the project's SQL Editor. Substitute both values from the verified account and verify that exactly one row is returned.

   ```sql
   update public.personnel
   set is_admin = true, status = 'Active'
   where auth_id = '<verified-auth-user-uuid>'::uuid
     and email = '<verified-lowercase-email>'
   returning id, email, role, status, is_admin;
   ```

6. Sign in as the administrator and activate authorized personnel under User Management. A preapproved personnel record links when the matching email address is confirmed. For an existing pending record, edit its status. Department roles are checked in PostgreSQL on each request. Only a trusted project owner can grant administrator privileges.

## Executable schema and migration order

| File | What it installs |
| --- | --- |
| [Department schema](../supabase/migrations/20261222000100_department.sql) | Tables, enums, constraints, indexes, email-confirmation trigger, grants and SELECT policies |
| [Workspace workflows](../supabase/migrations/20261222000200_workflows.sql) | Atomic write operations, stock ledger and authorized workspace reads |
| [Initial reference data](../supabase/migrations/20261222000300_reference_data.sql) | Approved 12-medicine catalog, original medicine IDs and initial 25 barangay IDs |
| [Complete barangay directory](../supabase/migrations/20261222000400_complete_cebu_barangays.sql) | Adds 55 names, renames BRG-0014 to Hippodromo and BRG-0025 to Quiot Pardo. Existing applicant foreign keys keep their values. |

Apply pending migrations in timestamp order. Initial stock is zero. Receipts establish actual quantities. Multi Vita and Metformin Hydrochloride have no assumed dosage. The runtime uses the database directory for applicant forms, filters, distribution history and reports.

### Table reference

Column names containing uppercase letters are quoted in PostgreSQL. All timestamps use `timestamptz`. Birthdate uses `date`.

| Table | Columns, relationships and constraints |
| --- | --- |
| `auth.users` | Supabase Auth owns credentials, email verification and sessions. Its UUID identifies a login. |
| `personnel` | UUID `id` PK, optional unique `auth_id` FK to Auth, `fullName`, unique normalized `email`, `role` enum, Active/Inactive `status`, boolean `is_admin`, `registeredAt`. |
| `preferences` | `owner` UUID PK/FK to personnel, `displayName`, contact `email`, `defaultPageSize` (10/20/30/50/all), boolean `compactRows`. One row per operator. |
| `barangays` | Stable text `id` PK and unique text `name`. The four migrations together seed all 80 supplied names. |
| `medicines` | Catalog text `id` PK, unique normalized `name`, enum `type`, `unit`, `category`, integer `stock` and `lowStockThreshold`, `addedAt`, `updatedAt`, nullable `outOfStockAt`, boolean `listed`. Stock and out-of-stock timestamp must agree. |
| `applicants` | Generated `PER-` ID, `firstName`, optional `middleName`, `lastName`, unique normalized `contactNumber`, `birthdate`, `gender`, `address`, `barangayId` FK, `registeredAt`. Normalized complete name and birthdate also identify duplicates. |
| `distributions` | Generated `DST-` ID, `applicantId` and `medicineId` FKs, integer `supplyNeeded` and `quantity`, `distributedAt`, optional `consumedAt`, `notes`. Quantity must fit the request and available stock. Consumption follows distribution. |
| `inventory_activity` | Identity `sequence` PK, unique `ACT-` ID, medicine FK, `action`, signed integer `delta`, resulting `balance`, `occurredAt`, `note`, personnel `actor` FK. Keeps adjustments and reversals ordered. |
| `workspace_revision` | Single boolean PK `singleton` and bigint `revision`. Serializes writes and detects stale data across tabs or operators. |

Indexes cover normalized medicine names, normalized applicant identity, applicant barangay/registration date, distribution history by person and medicine, report dates and the stock ledger by medicine and sequence. Personnel email and Auth ID each have a unique index.

## Permissions and operations

| Account | Data and actions |
| --- | --- |
| Signed out | Public auth screens. No department data. |
| Confirmed, pending or inactive | May sign in and see approval status. No operational workspace. |
| Active Cebu City Worker | Inventory overview, inventory browsing and personal preferences. |
| Active City Health Worker | Inventory, receipts and adjustments, applicant registration/history, medicine distributions and operational reports. |
| Active administrator | All worker operations plus creating, updating, activating and removing personnel access. |

RLS applies to every application table. The authenticated role can select permitted rows. The private authorization helper uses the session's Auth UUID. The email-confirmation trigger accepts a requested role for an inactive registration. Changing user metadata cannot activate or promote an account. A worker can read their own personnel row. Only administrators can read the complete roster. Keeping email confirmation enabled is essential when preapproving personnel by email. [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

The browser calls `public.workspace_snapshot()` to obtain a single consistent, role-filtered result. It submits the returned revision to `public.workspace_command(command jsonb, expected_revision bigint)`. This function checks the caller, action, permissions, catalog references and current revision inside the transaction. Stock changes and ledger entries commit together. Privileged functions have a fixed search path and explicit execute grants. The private schema is outside the Data API's exposed schemas. [Supabase database functions](https://supabase.com/docs/guides/database/functions)

| Workflow | Command or data source |
| --- | --- |
| Add stock from catalog, edit metadata, adjust stock, remove listing | `receive-medicine`, `save-medicine`, `stock`, `delete-medicine`. A medicine with distributions cannot be removed. Receiving an archived medicine reuses its ID. |
| Register, edit, search, filter or view applicants | `save-applicant` and the authorized snapshot. Scan Form fills a draft on the workstation. The manual save uses the same registration command. |
| Create, correct, record consumption or remove distribution | `save-distribution`, `delete-distribution`. Corrections reverse the prior stock movement and apply the replacement atomically. |
| Reports and overview | Calculated from the authorized snapshot, including print filters and totals. |
| Register, edit or deactivate personnel | `save-user`, `delete-user`. Deactivate staff referenced by audit history. Removing personnel access and deleting an Auth identity are separate administrative operations. |
| Settings | `preferences` updates the signed-in user's display and table settings. Login email changes require verified Auth handling. |

After a revision conflict, reload and review the latest values before submitting again. If the network drops during a save, verify the record or ledger before retrying. The current UI loads a whole authorized workspace and paginates in the browser. Measure payload size and latency as records grow. Server-side filtered queries and per-record versions are the next scaling step.

## Verification and release checklist

- [ ] Run `npm ci`, `npm run lint`, `npm run test:db`, `node --test scripts/scan-form.test.cjs` and `npm run build`.
- [ ] For local Auth and HTTP integration tests, start the local Supabase CLI stack with Docker. Set `LOCAL_SUPABASE_PUBLIC_KEY` to its public key and run `node scripts/supabase-local.mjs`. The script creates a fictional user and a stock receipt in the disposable CLI project. It exercises confirmation, login, refresh, recovery, logout and PostgREST.
- [ ] Review the migration list and apply to staging. Verify the catalog, barangay labels and RLS settings with the SQL below.
- [ ] Confirm the email sender and redirect destinations on the deployed domain. Sign up, confirm, approve, sign in, recover a password and sign out.
- [ ] With a health worker, receive stock, register a fictional applicant, issue medicine, correct the quantity, record consumption and print a filtered report. Verify the stock ledger and applicant history. Exercise the physical scanner on a configured workstation.
- [ ] Verify a city worker can read inventory, cannot access applicant records or write stock, and can save personal preferences. Deactivate the test user and verify the next workspace read is denied.
- [ ] Confirm the first production administrator, backup/restore procedure and assigned personnel before releasing access.

```sql
select count(*) as barangays, count(distinct name) as distinct_names from public.barangays;
select id, name from public.barangays where id in ('BRG-0014','BRG-0025');
select count(*) as catalog_items from public.medicines;
select schemaname, tablename, rowsecurity from pg_tables
where schemaname = 'public' order by tablename;
```

Expected on a fresh installation: 80 unique barangay names, 12 medicine records and RLS enabled for every application table.

## Handling missing or legacy features

For a workflow without a database contract, document the affected screen, intended role, required relationships, validation and acceptance test before exposing a new action. Add a versioned migration and permission tests with the feature. Unknown workspace commands fail explicitly. The system starts with reference data only. A real legacy import requires a reviewed ID mapping, duplicate reconciliation, opening balances and transaction totals from the department. Existing browser demo records stay on their original workstation. Scanner acquisition, handwritten OCR and print rendering remain workstation operations.
