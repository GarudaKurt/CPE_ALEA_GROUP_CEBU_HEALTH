import type { Command, MockDatabase, StockStatus } from "../../types/domain";
import {
  databaseSchema,
  distributionSchema,
  medicineSchema,
  medicineReceiptSchema,
  preferencesSchema,
  applicantSchema,
  stockSchema,
  userSchema,
} from "./schemas";
import { historicalMedicines, medicineNameKey, resolveCatalog } from "./medicine-catalog";
import { normalizeApplicantSearch } from "./applicants";
import { applicantFullName } from "../applicant-name";
import { medicineCatalog } from "../../data/medicine-catalog";

export function stockStatus(stock: number, threshold: number): StockStatus {
  return stock === 0
    ? "Out of Stock"
    : stock <= threshold
      ? "Low Stock"
      : "Available";
}
export function summary(db: MockDatabase) {
  return {
    types: new Set(db.medicines.map((m) => m.type).filter(type => type !== "Unspecified")).size,
    stock: db.medicines.reduce((s, m) => s + m.stock, 0),
    low: db.medicines.filter(
      (m) => stockStatus(m.stock, m.lowStockThreshold) === "Low Stock",
    ).length,
    out: db.medicines.filter((m) => m.stock === 0).length,
    users: db.users.length,
    distributed: db.distributions.reduce((s, d) => s + d.quantity, 0),
  };
}
function requireRecord<T extends { id: string }>(records: T[], id: string): T {
  const record = records.find((r) => r.id === id);
  if (!record)
    throw new Error("This record no longer exists. Refresh and try again.");
  return record;
}
function nextId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** Pure atomic transactions. Replace the repository transport without changing these UI commands. */
export function applyCommand(
  source: MockDatabase,
  command: Command,
  now = new Date().toISOString(),
): MockDatabase {
  const db = structuredClone(source);
  function changeStock(
    id: string,
    delta: number,
    action: MockDatabase["activities"][number]["action"],
    note: string,
  ) {
    const medicine = requireRecord(historicalMedicines(db), id);
    const balance = medicine.stock + delta;
    if (!Number.isSafeInteger(balance) || balance < 0 || balance > 10000000)
      throw new Error(
        `Insufficient or invalid stock for ${medicine.name}. Available: ${medicine.stock}.`,
      );
    medicine.stock = balance;
    medicine.updatedAt = now;
    medicine.outOfStockAt =
      balance === 0 ? (medicine.outOfStockAt ?? now) : null;
    db.activities.push({
      id: nextId("ACT"),
      medicineId: id,
      action,
      delta,
      balance,
      occurredAt: now,
      note,
    });
  }
  switch (command.kind) {
    case "receive-medicine": {
      const input = medicineReceiptSchema.parse(command.input);
      const entry = db.medicineCatalog.find(m => m.id === input.medicineId);
      if (!entry) throw new Error("Select a medicine from the catalog.");
      const existing = db.medicines.find(m => m.id === entry.id);
      if (!existing) {
        if (historicalMedicines(db).some(m => m.id === entry.id) ||
            db.medicines.some(m => medicineNameKey(m.name) === medicineNameKey(entry.name)))
          throw new Error("The catalog conflicts with an inventory record. Review the medicine before adding stock.");
        db.medicines.push({
          ...entry, stock: 0, lowStockThreshold: input.lowStockThreshold,
          addedAt: now, updatedAt: now, outOfStockAt: null,
        });
      } else {
        if (medicineNameKey(existing.name) !== medicineNameKey(entry.name))
          throw new Error("The selected medicine has changed. Reload before adding stock.");
        existing.lowStockThreshold = input.lowStockThreshold;
      }
      changeStock(entry.id, input.quantity, existing ? "Stock adjustment" : "Opening stock", "Stock received");
      break;
    }
    case "save-medicine": {
      const input = medicineSchema.parse(command.input);
      if (
        db.medicines.some(
          (m) =>
            m.id !== command.id &&
            medicineNameKey(m.name) === medicineNameKey(input.name) &&
            (m.type === input.type || m.type === "Unspecified" || input.type === "Unspecified"),
        )
      )
        throw new Error("This medicine and type already exist.");
      const medicine = requireRecord(db.medicines, command.id);
      Object.assign(medicine, {
        name: input.name, type: input.type, category: input.category,
        unit: input.unit, lowStockThreshold: input.lowStockThreshold,
      });
      db.medicineCatalog = resolveCatalog(db.medicines, db.archivedMedicines, db.medicineCatalog);
      changeStock(medicine.id, 0, "Medicine updated", "Medicine details edited");
      break;
    }
    case "stock": {
      requireRecord(db.medicines, command.id);
      const input = stockSchema.parse(command);
      changeStock(command.id, input.delta, "Stock adjustment", input.note);
      break;
    }
    case "delete-medicine": {
      requireRecord(db.medicines, command.id);
      if (db.distributions.some((d) => d.medicineId === command.id))
        throw new Error(
          "This medicine has distribution records and cannot be deleted.",
        );
      db.medicines = db.medicines.filter((m) => m.id !== command.id);
      db.activities = db.activities.filter((a) => a.medicineId !== command.id);
      break;
    }
    case "save-applicant": {
      const input = applicantSchema.parse(command.input);
      requireRecord(db.barangays, input.barangayId);
      const duplicate = db.applicants.find(
        (p) =>
          p.id !== command.id &&
          (p.contactNumber === input.contactNumber ||
            (normalizeApplicantSearch(applicantFullName(p)) ===
              normalizeApplicantSearch(applicantFullName(input)) &&
              p.birthdate === input.birthdate)),
      );
      if (duplicate)
        throw new Error(
          `Applicant ${duplicate.id} already has this contact number or full name and birthdate. View or edit the existing applicant instead.`,
        );
      if (command.id) {
        const applicant = requireRecord(db.applicants, command.id);
        Object.assign(applicant, input, { nameNeedsReview: false });
      } else
        db.applicants.push({
          ...input,
          nameNeedsReview: false,
          id: nextId("PER"),
          registeredAt: now,
        });
      break;
    }
    case "save-distribution": {
      const input = distributionSchema.parse(command.input);
      const applicant = requireRecord(db.applicants, input.applicantId);
      const previous = command.id ? requireRecord(db.distributions, command.id) : undefined;
      const medicine = requireRecord(previous?.medicineId === input.medicineId
        ? historicalMedicines(db) : db.medicines, input.medicineId);
      if (input.distributedAt < medicine.addedAt)
        throw new Error("Distribution cannot predate medicine registration.");
      if (input.distributedAt < applicant.registeredAt)
        throw new Error("Distribution cannot predate applicant registration.");
      if (previous) {
        changeStock(
          previous.medicineId,
          previous.quantity,
          "Distribution reversal",
          `Correction of ${previous.id}`,
        );
        changeStock(
          input.medicineId,
          -input.quantity,
          "Distribution",
          previous.id,
        );
        Object.assign(previous, input);
      } else {
        const id = nextId("DST");
        changeStock(input.medicineId, -input.quantity, "Distribution", id);
        db.distributions.push({ ...input, id });
      }
      break;
    }
    case "delete-distribution": {
      const previous = requireRecord(db.distributions, command.id);
      changeStock(
        previous.medicineId,
        previous.quantity,
        "Distribution reversal",
        `Deleted ${previous.id}`,
      );
      db.distributions = db.distributions.filter((d) => d.id !== command.id);
      break;
    }
    case "save-user": {
      const input = userSchema.parse(command.input);
      if (db.users.some((u) => u.id !== command.id && u.email === input.email))
        throw new Error("A user already uses this email.");
      if (command.id) Object.assign(requireRecord(db.users, command.id), input);
      else db.users.push({ ...input, id: nextId("USR"), registeredAt: now });
      break;
    }
    case "delete-user":
      requireRecord(db.users, command.id);
      db.users = db.users.filter((u) => u.id !== command.id);
      break;
    case "preferences":
      db.preferences = preferencesSchema.parse(command.input);
      break;
  }
  db.revision++;
  return db;
}

export function validateDatabase(value: unknown): MockDatabase {
  const db = databaseSchema.parse(value);
  const medicines = historicalMedicines(db);
  const names = new Set(db.medicineCatalog.map(entry => entry.name));
  if (db.medicineCatalog.length !== medicineCatalog.length || medicineCatalog.some(m => !names.has(m.name)))
    throw new Error("Saved medicine catalog does not match the approved list.");
  for (const rows of [
    medicines,
    db.medicineCatalog,
    db.distributions,
    db.applicants,
    db.users,
    db.activities,
    db.barangays,
  ]) {
    if (new Set(rows.map((r) => r.id)).size !== rows.length)
      throw new Error("Duplicate IDs in saved data.");
  }
  for (const recipient of db.applicants)
    requireRecord(db.barangays, recipient.barangayId);
  const contacts = new Set<string>();
  const identities = new Set<string>();
  for (const applicant of db.applicants) {
    const identity = `${normalizeApplicantSearch(applicantFullName(applicant))}|${applicant.birthdate}`;
    if (contacts.has(applicant.contactNumber) || identities.has(identity))
      throw new Error("Duplicate applicants in saved data.");
    contacts.add(applicant.contactNumber);
    identities.add(identity);
  }
  for (const row of db.distributions) {
    const medicine = requireRecord(medicines, row.medicineId);
    const person = requireRecord(db.applicants, row.applicantId);
    if (
      row.distributedAt < medicine.addedAt ||
      row.distributedAt < person.registeredAt
    )
      throw new Error("Saved distribution dates are inconsistent.");
  }
  for (const activity of db.activities)
    requireRecord(medicines, activity.medicineId);
  for (const medicine of medicines) {
    const events = db.activities.filter((a) => a.medicineId === medicine.id);
    let balance = 0;
    for (const event of events) {
      balance += event.delta;
      if (balance < 0 || event.balance !== balance)
        throw new Error("Saved stock ledger is inconsistent.");
    }
    if (balance !== medicine.stock)
      throw new Error("Saved stock ledger is inconsistent.");
    if ((medicine.stock === 0) !== Boolean(medicine.outOfStockAt))
      throw new Error("Saved stock status is inconsistent.");
  }
  return db;
}
