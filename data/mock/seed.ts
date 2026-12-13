import {
  MEDICINE_TYPES,
  type MockDatabase,
  type Distribution,
  type InventoryActivity,
} from "../../types/domain";
import { barangayNames, catalog } from "./catalog";
import { mockApplicantProfile } from "./applicant-profile";

const firstNames = [
  "Maria",
  "Jose",
  "Ana",
  "Juan",
  "Angelica",
  "Rafael",
  "Camille",
  "Paolo",
  "Isabel",
  "Miguel",
  "Bea",
  "Carlo",
  "Sofia",
  "Enzo",
  "Patricia",
  "Luis",
  "Andrea",
  "Marco",
  "Bianca",
  "Gabriel",
];
const lastNames = [
  "Dela Cruz",
  "Santos",
  "Reyes",
  "Bautista",
  "Garcia",
  "Mendoza",
  "Ramos",
  "Villanueva",
  "Navarro",
  "Flores",
  "Castillo",
  "Mercado",
];
const pad = (n: number) => String(n).padStart(4, "0");
const name = (i: number) =>
  `${firstNames[i % firstNames.length]} ${lastNames[Math.floor(i / firstNames.length) % lastNames.length]}`;
const date = (days: number, hours = 0) =>
  new Date(Date.UTC(2026, 4, 1, 1 + hours) + days * 86400000).toISOString();

/** Deterministic, entirely synthetic identities; stable IDs make relationships reproducible. */
export function createMockDatabase(): MockDatabase {
  const barangays = barangayNames.map((name, i) => ({
    id: `BRG-${pad(i + 1)}`,
    name,
  }));
  const users = Array.from({ length: 64 }, (_, i) => ({
    id: `USR-${pad(i + 1)}`,
    fullName: name(i + 120),
    email: `worker.${i + 1}@example.com`,
    role:
      i % 2 ? ("Cebu City Worker" as const) : ("City Health Worker" as const),
    status: i % 7 ? ("Active" as const) : ("Inactive" as const),
    registeredAt: date(i % 60),
  }));
  const applicants = Array.from({ length: 120 }, (_, i) => ({
    id: `PER-${pad(i + 1)}`,
    firstName: firstNames[i % firstNames.length],
    middleName: "",
    lastName: lastNames[Math.floor(i / firstNames.length) % lastNames.length],
    ...mockApplicantProfile(i, barangays[i % barangays.length].name),
    email: `recipient.${i + 1}@example.com`,
    barangayId: barangays[i % barangays.length].id,
    registeredAt: date(i % 20),
  }));
  const medicines = MEDICINE_TYPES.flatMap((type, group) =>
    catalog[type].names.map((name, i) => {
      const index = group * 16 + i;
      return {
        id: `MED-${pad(index + 1)}`,
        name,
        type,
        category: catalog[type].category,
        unit: catalog[type].unit,
        stock:
          index % 11 === 0
            ? 0
            : index % 5 === 0
              ? 12 + (index % 24)
              : 180 + index * 13,
        lowStockThreshold: 50,
        addedAt: date(0),
        updatedAt: date(0),
        outOfStockAt: null as string | null,
      };
    }),
  );
  const distributions: Distribution[] = Array.from({ length: 180 }, (_, i) => ({
    id: `DST-${pad(i + 1)}`,
    medicineId: medicines[i % medicines.length].id,
    applicantId: applicants[i % applicants.length].id,
    supplyNeeded: 5 + (i % 16),
    quantity: 5 + (i % 16),
    distributedAt: date(30 + i, i % 7),
    consumedAt: i < 164 ? date(33 + i, i % 7) : null,
    notes: "Fictional community health supply record.",
  }));
  const activities: InventoryActivity[] = [];
  for (const medicine of medicines) {
    const related = distributions.filter((d) => d.medicineId === medicine.id);
    let balance =
      medicine.stock + related.reduce((sum, row) => sum + row.quantity, 0);
    activities.push({
      id: `ACT-${pad(activities.length + 1)}`,
      medicineId: medicine.id,
      action: "Opening stock",
      delta: balance,
      balance,
      occurredAt: medicine.addedAt,
      note: "Synthetic opening balance",
    });
    for (const row of related) {
      balance -= row.quantity;
      activities.push({
        id: `ACT-${pad(activities.length + 1)}`,
        medicineId: medicine.id,
        action: "Distribution",
        delta: -row.quantity,
        balance,
        occurredAt: row.distributedAt,
        note: row.id,
      });
      medicine.updatedAt = row.distributedAt;
    }
    if (medicine.stock === 0) medicine.outOfStockAt = medicine.updatedAt;
  }
  return {
    version: 3,
    revision: 0,
    medicines,
    distributions,
    applicants,
    users,
    activities,
    barangays,
    medicineTypes: [...MEDICINE_TYPES],
    preferences: {
      displayName: "Department Administrator",
      email: "admin@example.com",
      defaultPageSize: "10",
      compactRows: false,
    },
  };
}
