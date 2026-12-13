import type { Applicant } from "../../types/domain";
import { applicantFullName } from "../applicant-name";

export function normalizeApplicantSearch(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
export function searchApplicants(applicants: Applicant[], query: string) {
  const key = normalizeApplicantSearch(query);
  if (!key) return [];
  const phone = key.replace(/^63(?=9)/, "0");
  return applicants.filter(
    (person) =>
      normalizeApplicantSearch(applicantFullName(person)).includes(key) ||
      normalizeApplicantSearch(
        `${person.firstName} ${person.lastName}`,
      ).includes(key) ||
      normalizeApplicantSearch(person.id).includes(key) ||
      person.contactNumber.includes(phone),
  );
}
