import { z } from "zod";
import { GENDERS, type Barangay } from "../../types/domain";

const field = z.string().max(500);
export const extractedApplicant = z.object({
  first_name: field, middle_name: field, last_name: field, contact_number: field,
  barangay: field, complete_address: field, birthdate: field, gender: field,
});

export function registrationValues(document: z.infer<typeof extractedApplicant>, barangays: Barangay[]) {
  const cleanBarangay = (name: string) => name.trim().replace(/^(barangay|brgy\.?)\s+/i, "")
    .normalize("NFC").toLocaleLowerCase();
  const scannedName = cleanBarangay(document.barangay);
  const aliases: Record<string, string> = { quiot: "quiot pardo", hipodromo: "hippodromo" };
  const barangay = barangays.find(b => cleanBarangay(b.name) === scannedName)
    ?? barangays.find(b => cleanBarangay(b.name) === aliases[scannedName]);
  const gender = GENDERS.find(g => g.toLowerCase() === document.gender.trim().toLowerCase());
  const date = z.iso.date().safeParse(document.birthdate.trim());
  const phone = document.contact_number.replace(/[\s()-]/g, "");
  const values = {
    firstName: document.first_name, middleName: document.middle_name, lastName: document.last_name,
    contactNumber: /^(?:09|\+639)\d{9}$/.test(phone) ? phone : "", address: document.complete_address,
    birthdate: date.success ? date.data : "", gender: gender ?? "", barangayId: barangay?.id ?? "",
  };
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()])
    .filter(([, value]) => value));
}
