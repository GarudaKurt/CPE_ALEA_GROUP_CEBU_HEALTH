export const MEDICINE_TYPES = [
  "Tablet",
  "Capsule",
  "Syrup",
  "Suspension",
  "Cream",
  "Drops",
  "Injection",
  "Unspecified",
] as const;
export type MedicineType = (typeof MEDICINE_TYPES)[number];
export const USER_ROLES = ["City Health Worker", "Cebu City Worker"] as const;
export type UserRole = (typeof USER_ROLES)[number];
export type StockStatus = "Available" | "Low Stock" | "Out of Stock";
export interface Barangay {
  id: string;
  name: string;
}
export interface Medicine {
  id: string;
  name: string;
  type: MedicineType;
  category: string;
  unit: string;
  stock: number;
  lowStockThreshold: number;
  addedAt: string;
  updatedAt: string;
  outOfStockAt: string | null;
}
export type CatalogMedicine = Pick<Medicine, "id" | "name" | "type" | "unit" | "category">;
export const GENDERS = [
  "Female",
  "Male",
  "Other",
  "Prefer not to say",
] as const;
export type Gender = (typeof GENDERS)[number];
export interface Applicant {
  id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  /** Older free-text names may need their split reviewed on the next edit. */
  nameNeedsReview?: boolean;
  email?: string;
  contactNumber: string;
  birthdate: string;
  gender: Gender;
  address: string;
  barangayId: string;
  registeredAt: string;
}
export interface Distribution {
  id: string;
  medicineId: string;
  applicantId: string;
  supplyNeeded: number;
  quantity: number;
  distributedAt: string;
  consumedAt: string | null;
  notes: string;
}
export interface RegisteredUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: "Active" | "Inactive";
  registeredAt: string;
}
export interface InventoryActivity {
  id: string;
  medicineId: string;
  action:
    | "Opening stock"
    | "Distribution"
    | "Stock adjustment"
    | "Medicine updated"
    | "Distribution reversal";
  delta: number;
  balance: number;
  occurredAt: string;
  note: string;
}
export interface Preferences {
  displayName: string;
  email: string;
  defaultPageSize: "10" | "20" | "30" | "50" | "all";
  compactRows: boolean;
}
export const DATABASE_VERSION = 5;
export interface MockDatabase {
  version: typeof DATABASE_VERSION;
  medicineCatalog: CatalogMedicine[];
  revision: number;
  medicines: Medicine[];
  archivedMedicines: Medicine[];
  distributions: Distribution[];
  applicants: Applicant[];
  users: RegisteredUser[];
  activities: InventoryActivity[];
  barangays: Barangay[];
  medicineTypes: MedicineType[];
  preferences: Preferences;
}
export type MedicineInput = Pick<
  Medicine,
  "name" | "type" | "category" | "unit" | "lowStockThreshold"
> & { stock: number };
export type ApplicantInput = Pick<
  Applicant,
  | "firstName"
  | "middleName"
  | "lastName"
  | "contactNumber"
  | "birthdate"
  | "gender"
  | "barangayId"
  | "address"
>;
export type UserInput = Pick<
  RegisteredUser,
  "fullName" | "email" | "role" | "status"
>;
export type DistributionInput = Omit<Distribution, "id">;
export type Command =
  | { kind: "receive-medicine"; input: { medicineId: string; quantity: number; lowStockThreshold: number } }
  | { kind: "save-medicine"; id: string; input: MedicineInput }
  | { kind: "stock"; id: string; delta: number; note: string }
  | { kind: "delete-medicine"; id: string }
  | { kind: "save-applicant"; id?: string; input: ApplicantInput }
  | { kind: "save-distribution"; id?: string; input: DistributionInput }
  | { kind: "delete-distribution"; id: string }
  | { kind: "save-user"; id?: string; input: UserInput }
  | { kind: "delete-user"; id: string }
  | { kind: "preferences"; input: Preferences };
