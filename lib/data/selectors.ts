import type { Distribution, MockDatabase } from "../../types/domain";
import { applicantFullName } from "../applicant-name";
export function distributionRows(db: MockDatabase) {
  return db.distributions.map((d: Distribution) => {
    const medicine = db.medicines.find((m) => m.id === d.medicineId)!;
    const person = db.applicants.find((p) => p.id === d.applicantId)!;
    const barangay = db.barangays.find((b) => b.id === person.barangayId)!;
    return {
      ...d,
      fullName: applicantFullName(person),
      personId: person.id,
      email: person.email,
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
