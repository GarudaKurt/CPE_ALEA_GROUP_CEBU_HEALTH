import type { Applicant } from "../types/domain";

type NameParts = Pick<Applicant, "firstName" | "middleName" | "lastName">;
export function applicantMiddleInitial(middleName?: string) {
  const initial = middleName?.trim().match(/\p{L}/u)?.[0];
  return initial ? `${initial.toUpperCase()}.` : "";
}

export function applicantFullName(person: NameParts) {
  return [person.firstName, person.middleName, person.lastName]
    .map((part) => part?.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join(" ");
}
