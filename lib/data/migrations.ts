import { z } from "zod";
import { mockApplicantProfile } from "../../data/mock/applicant-profile";
import { validateDatabase } from "./operations";

const legacySchema = z
  .object({
    version: z.literal(1),
    revision: z.number().int().nonnegative(),
    barangays: z.array(z.object({ id: z.string(), name: z.string() })),
    recipients: z.array(
      z.object({
        id: z.string(),
        fullName: z.string(),
        email: z.string().optional(),
        barangayId: z.string(),
        registeredAt: z.string(),
      }),
    ),
    distributions: z.array(z.record(z.string(), z.unknown())),
  })
  .passthrough();

/** Enrich fictional legacy profiles without replacing saved records, IDs, or transactions. */
export function migrateDatabase(value: unknown) {
  if (
    typeof value === "object" &&
    value !== null &&
    "version" in value &&
    value.version === 2
  )
    return validateDatabase(value);
  const legacy = legacySchema.parse(value);
  return validateDatabase({
    ...legacy,
    version: 2,
    revision: legacy.revision + 1,
    applicants: legacy.recipients.map((person, index) => ({
      ...person,
      ...mockApplicantProfile(
        index,
        legacy.barangays.find((b) => b.id === person.barangayId)?.name ??
          "Demo barangay",
      ),
    })),
    distributions: legacy.distributions.map((row) => ({
      ...row,
      applicantId: row.recipientId,
    })),
  });
}
