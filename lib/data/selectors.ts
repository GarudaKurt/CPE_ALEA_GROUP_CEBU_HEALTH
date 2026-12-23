import type { Distribution, StockStatus } from "../../types/domain";
import { applicantFullName } from "../applicant-name";
import type { Workspace } from "../supabase/workspace";

export function historicalMedicines(db: Workspace) {
  return [...db.medicines, ...db.archivedMedicines];
}

export function stockStatus(stock: number, threshold: number): StockStatus {
  return stock === 0
    ? "Out of Stock"
    : stock <= threshold
      ? "Low Stock"
      : "Available";
}
export function summary(db: Workspace) {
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

export function distributionRows(db: Workspace) {
  const medicines = historicalMedicines(db);
  return db.distributions.map((d: Distribution) => {
    const medicine = medicines.find((m) => m.id === d.medicineId)!;
    const person = (db.applicants.find(p => p.id === d.applicantId)
      ?? db.archivedApplicants.find(p => p.id === d.applicantId))!;
    const barangay = db.barangays.find((b) => b.id === person.barangayId)!;
    return {
      ...d,
      fullName: applicantFullName(person),
      personId: person.id,
      contactNumber: person.contactNumber,
      barangayId: barangay.id,
      barangay: barangay.name,
      medicineName: medicine.name,
      type: medicine.type,
      unit: medicine.unit,
      status: d.consumedAt ? "Consumed" : "Pending",
    };
  });
}
export type DistributionRow = ReturnType<typeof distributionRows>[number];
