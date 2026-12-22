import {
  DATABASE_VERSION,
  MEDICINE_TYPES,
  type MockDatabase,
} from "../../types/domain";
import { barangayNames } from "./catalog";
import { reconcileMedicines } from "../../lib/data/medicine-catalog";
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
export function createMockDatabase(now = new Date().toISOString()): MockDatabase {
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
  return {
    version: DATABASE_VERSION,
    revision: 0,
    ...reconcileMedicines([], now),
    distributions: [],
    applicants,
    users,
    activities: [],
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
