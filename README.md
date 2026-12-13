# Cebu City Health Department workspace

Front-end Inventory and User Management demonstration using Next.js App Router, Tailwind CSS 4, official shadcn/ui components, TanStack Table 8, React Hook Form, and Zod. Authentication screens remain presentation only. Open **Explore the demo workspace** on the login screen to enter the dashboard.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000/dashboard. Routes:

| Route                       | Purpose                                                        |
| --------------------------- | -------------------------------------------------------------- |
| `/login`, `/create-account` | Authentication UI under `app/(auth)/`                          |
| `/dashboard`                | Calculated summaries and ten recent stock activities           |
| `/dashboard/inventory`      | Catalog, stock adjustments, and complete activity ledger       |
| `/dashboard/distribution`   | Applicant selection, medicine distribution, and consumption    |
| `/dashboard/reports`        | Inventory and distribution reports with filtering and printing |
| `/dashboard/users`          | User registration, edits, status changes, and deletion         |
| `/dashboard/settings`       | Profile label, table preferences, and demo reset               |

## Mock datasets

`data/mock/seed.ts` deterministically generates 112 medicines, 180 distributions, 64 users, 120 applicants, 292 inventory activities, 25 barangays, and seven dosage forms. The medicine catalog lives in `data/mock/catalog.ts`. Personal records are fictional and emails use `example.com`. Public barangay names were checked against the [PSA Cebu City PSGC directory](https://psa.gov.ph/classification/psgc/barangays/0730600000). No patient or government employee data is included.

The seven medicine types are Tablet, Capsule, Syrup, Suspension, Cream, Drops, and Injection. Quantities are stock units, never treatment or dosing guidance. All transaction displays and date filters use Asia/Manila (UTC+8). Seed history spans May–November 2026.

## Architecture and integration

- `types/domain.ts`: reusable entity interfaces, role/type unions, and mutation commands.
- `lib/data/schemas.ts`: form and stored-data validation with Zod.
- `lib/data/operations.ts`: atomic stock/distribution commands, integrity checks, and calculated summaries.
- `lib/data/selectors.ts`: joins medicine, applicant, and barangay records for display.
- `lib/data/repository.ts`: the `DataRepository` persistence interface and `LocalRepository` implementation.
- `components/dashboard/data-provider.tsx`: shared state; accepts an injected repository for future API integration.
- `components/dashboard/shared.tsx`: consistent TanStack/shadcn tables, filters, pagination, and confirmations.
- `components/dashboard/form-sheet.tsx`: reusable React Hook Form + Zod editor with dirty-state protection.
- `components/ui/`: official shadcn/ui source installed through the CLI and themed with sage tokens.

To integrate a backend, implement `DataRepository` and supply it to `DataProvider`. For server-owned inventory transactions, move `applyCommand` rules into atomic API/database transactions and return the updated snapshot. No UI page stores its own independent records. Authentication and authorization must be added separately before deployment with real data.

## Persistence and stock behavior

Records are persisted under `cebu-health-demo-v1` in localStorage. A successful save updates shared state only after persistence succeeds. Revision checks reject stale writes from another tab; reload before retrying. Invalid saved data shows recovery actions instead of silently discarding local edits. Settings → Reset demo data restores the initial datasets with confirmation.

Stock status is derived: zero is Out of Stock, positive stock at or below the medicine's threshold is Low Stock, and stock above the threshold is Available. Distribution creation deducts stock. Editing reverses the previous quantity and applies the corrected quantity atomically. Deletion returns stock and preserves reversal entries. Negative stock, duplicate emails, invalid dates, and dangling relationships are rejected. Medicines with distribution history cannot be deleted. Newly created IDs use UUIDs and cannot be reused after deletion.

Reports print **all** matching rows in the table's current search and sort order, independent of pagination. Current inventory reports represent a snapshot filtered by the last update time. Use Print preview, then Print report to open the browser's print dialog. Browser printer settings control output and any browser-added headers/footers.

## Checks

```bash
npm run lint
npm run test:mock
npm run build
```

The mock tests check dataset counts, references, dates, ledger balances, stock transitions, atomic distribution corrections, duplicate accounts, deletion, pagination, reload persistence, stale writes, corruption detection, and reset.

## Applicant management

`/dashboard/applicants` manages medicine recipients independently from personnel accounts in User Management. The 120 seeded applicants have synthetic contact numbers, birthdates, genders, and sample addresses. Registration and editing check normalized contact numbers and full name + birthdate combinations for duplicates. Full applicant profiles and medicine history are available in a Sheet.

Distribution starts with full name, Person ID, or contact search. Selecting an applicant reveals read-only personal details and the medicine form. If no match exists, registration opens within the same workflow; cancel returns to the search, and successful registration selects the new applicant automatically. Switching between applicant search and the medicine form preserves unsaved medicine field values.

The mock database is now version 3. Applicants store required `firstName` and `lastName` fields and an optional `middleName`; `lib/applicant-name.ts` composes their complete name for tables, applicant search, profile details, distribution records, and printed reports. No separate applicant `fullName` is stored, so edits cannot leave a stale display name. Personnel accounts retain their existing name model.

`lib/data/migrations.ts` upgrades saved versions 1 and 2 in place, retaining Person IDs, every legacy name word, email metadata, registration dates, stock edits, personnel accounts, and distribution relationships. Older free-text names are conservatively split into the first word and remaining surname words, leaving the middle name blank. Ambiguous and single-word names are flagged for review on edit rather than guessing or losing information. All new registrations and edits require first and last names. The existing localStorage key remains unchanged; migration runs once without resetting saved data.

This project currently has no backend API or SQL database. The shared TypeScript models, Zod validation, mutation service, and versioned mock storage are the integration contract. An API repository can replace localStorage through `DataRepository` without changing these components.

### Scan Form workstation setup

Open **Register New Applicant → Scan Form** to select a scanner or upload one applicant’s form as JPG, JPEG, or PNG. Recognition fills readable fields in the current draft. Check spelling, the selected gender, and the birthdate before choosing **Register applicant**. The workflow accepts up to 20 MB per image.

- **Image uploads** use local Ollama when available, with browser handwriting recognition as a fallback. The bundled English PP-OCRv5 model reads individual cells using ONNX Runtime Web. Keep the ruled table upright and all borders visible. Blank or uncertain checkboxes and invalid phone numbers or dates are omitted. Review every extracted value against the original, especially names and digits. Model and dictionary attribution: [PaddleOCR ONNX conversion](https://huggingface.co/monkt/paddleocr-onnx/tree/2642e188dee4f840ba5a52a18d0f9365f116f610/english).
- **Optional whole-document recognition** uses local Ollama at `http://127.0.0.1:11434`. Install Ollama, run `ollama pull qwen2.5vl:3b`, and start Ollama with the application's exact origin in `OLLAMA_ORIGINS`. The browser sends the image to Ollama's structured vision API. Images are held in memory for the scan. An ambiguous checkbox, unreadable date or unmatched barangay should be reviewed manually. [Ollama vision](https://docs.ollama.com/capabilities/vision) · [Structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- **Direct scanner acquisition** requires a separately supplied workstation bridge and a USB or Wi-Fi scanner visible to its driver (for example, Windows WIA or TWAIN). The frontend contract uses `GET http://127.0.0.1:17654/scanners` returning an array of `{ "id": "...", "name": "..." }`, and `POST /scans` with a JSON body containing `scannerId`, returning JPEG or PNG bytes. Bind the bridge to loopback, validate the requesting origin, and support CORS preflight for the application's exact origin. The browser may request local-network access. The bridge is pending workstation integration. File upload works independently of the bridge. On Windows, use Canon IJ Scan Utility or Windows Scan to acquire the document and then upload it. A printer queue alone does not expose a scanner to the browser.
