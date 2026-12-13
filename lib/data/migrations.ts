import { z } from "zod";
import { mockApplicantProfile } from "../../data/mock/applicant-profile";
import { splitLegacyApplicantName } from "../applicant-name";
import { validateDatabase } from "./operations";

const oldPerson = z
  .object({
    id: z.string(),
    fullName: z.string(),
    email: z.string().optional(),
    barangayId: z.string(),
    registeredAt: z.string(),
  })
  .passthrough();
const legacyBase = z
  .object({
    revision: z.number().int().nonnegative(),
    barangays: z.array(z.object({ id: z.string(), name: z.string() })),
    distributions: z.array(z.record(z.string(), z.unknown())),
  })
  .passthrough();
const versionOne = legacyBase.extend({
  version: z.literal(1),
  recipients: z.array(oldPerson),
});
const versionTwo = legacyBase.extend({
  version: z.literal(2),
  applicants: z.array(oldPerson),
});

/** Keep IDs, transaction links, saved edits, and all legacy name words when upgrading. */
export function migrateDatabase(value: unknown) {
  const version = z.object({ version: z.number() }).parse(value).version;
  if (version === 3) return validateDatabase(value);
  if (version === 2) {
    const legacy = versionTwo.parse(value);
    return validateDatabase({
      ...legacy,
      version: 3,
      revision: legacy.revision + 1,
      applicants: legacy.applicants.map((person) => ({
        ...person,
        ...splitLegacyApplicantName(person.fullName),
      })),
    });
  }
  const legacy = versionOne.parse(value);
  return validateDatabase({
    ...legacy,
    version: 3,
    revision: legacy.revision + 1,
    applicants: legacy.recipients.map((person, index) => ({
      ...person,
      ...mockApplicantProfile(
        index,
        legacy.barangays.find((b) => b.id === person.barangayId)?.name ??
          "Demo barangay",
      ),
      ...splitLegacyApplicantName(person.fullName),
    })),
    distributions: legacy.distributions.map((row) => ({
      ...row,
      applicantId: row.recipientId,
    })),
  });
}
