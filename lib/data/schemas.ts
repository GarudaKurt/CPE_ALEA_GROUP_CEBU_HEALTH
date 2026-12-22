import { z } from "zod";
import { DATABASE_VERSION, GENDERS, MEDICINE_TYPES, USER_ROLES } from "../../types/domain";
import { dateKey } from "../format";

const fullName = z.string().trim().min(2, "Enter a full name.").max(100);
const email = z.email("Enter a valid email address.").toLowerCase();
export const medicineSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the medicine name.")
    .max(150),
  type: z.enum(MEDICINE_TYPES),
  category: z.string().trim().min(2, "Enter a medicine category.").max(80),
  unit: z.string().trim().min(1, "Enter the stock unit.").max(30),
  stock: z
    .number({ error: "Enter a valid stock quantity." })
    .int("Use whole units.")
    .min(0, "Stock cannot be negative.")
    .max(10000000),
  lowStockThreshold: z
    .number({ error: "Enter a valid threshold." })
    .int("Use whole units.")
    .min(1, "The threshold must be at least one unit.")
    .max(1000000),
});
export const medicineReceiptSchema = z.strictObject({
  medicineId: z.string().min(1, "Select a medicine."),
  quantity: medicineSchema.shape.stock.min(1, "Enter at least one unit to add."),
  lowStockThreshold: medicineSchema.shape.lowStockThreshold,
});
export const userSchema = z.object({
  fullName,
  email,
  role: z.enum(USER_ROLES),
  status: z.enum(["Active", "Inactive"]),
});
export const applicantSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "Enter a first name.")
    .max(80, "Use no more than 80 characters.")
    .transform((value) => value.replace(/\s+/g, " ")),
  middleName: z
    .string()
    .trim()
    .max(80, "Use no more than 80 characters.")
    .transform((value) => value.replace(/\s+/g, " "))
    .optional()
    .default(""),
  lastName: z
    .string()
    .trim()
    .min(1, "Enter a last name.")
    .max(80, "Use no more than 80 characters.")
    .transform((value) => value.replace(/\s+/g, " ")),
  contactNumber: z
    .string()
    .trim()
    .transform((value) => value.replace(/[\s()-]/g, "").replace(/^\+63/, "0"))
    .pipe(
      z
        .string()
        .regex(
          /^09\d{9}$/,
          "Enter an 11-digit mobile number starting with 09, or +639 followed by 9 digits.",
        ),
    ),
  birthdate: z.iso
    .date({ error: "Choose a valid birthdate." })
    .refine(
      (value) =>
        value >= "1900-01-01" && value <= dateKey(new Date().toISOString()),
      "Birthdate must be between January 1, 1900 and today.",
    ),
  gender: z.enum(GENDERS, { error: "Select a gender." }),
  barangayId: z.string().min(1, "Select a barangay."),
  address: z
    .string()
    .trim()
    .min(10, "Enter a complete address (at least 10 characters).")
    .max(300),
});
export const stockSchema = z.object({
  delta: z
    .number({ error: "Enter a valid quantity change." })
    .int("Use whole units.")
    .min(-10000000)
    .max(10000000)
    .refine((v) => v !== 0, "Enter a nonzero change."),
  note: z.string().trim().min(3, "Explain the stock adjustment.").max(300),
});
export const distributionSchema = z
  .object({
    medicineId: z.string().min(1, "Select a medicine."),
    applicantId: z.string().min(1, "Select a registered applicant."),
    supplyNeeded: z
      .number({ error: "Enter the supply needed." })
      .int("Use whole units.")
      .min(1, "Supply needed must be at least one unit.")
      .max(1000000),
    quantity: z
      .number({ error: "Enter the distributed quantity." })
      .int("Use whole units.")
      .min(1, "Distribute at least one unit.")
      .max(1000000),
    distributedAt: z.iso.datetime({
      error: "Enter a valid distribution date and time.",
    }),
    consumedAt: z.iso.datetime().nullable(),
    notes: z.string().trim().max(500),
  })
  .superRefine((v, ctx) => {
    if (v.quantity > v.supplyNeeded)
      ctx.addIssue({
        code: "custom",
        path: ["quantity"],
        message: "Quantity cannot exceed supply needed.",
      });
    if (Date.parse(v.distributedAt) > Date.now())
      ctx.addIssue({
        code: "custom",
        path: ["distributedAt"],
        message: "Distribution cannot be in the future.",
      });
    if (
      v.consumedAt &&
      (v.consumedAt < v.distributedAt || Date.parse(v.consumedAt) > Date.now())
    )
      ctx.addIssue({
        code: "custom",
        path: ["consumedAt"],
        message:
          "Consumption must follow distribution and cannot be in the future.",
      });
  });
export const preferencesSchema = z.object({
  displayName: fullName,
  email,
  defaultPageSize: z.enum(["10", "20", "30", "50", "all"]),
  compactRows: z.boolean(),
});

const storedMedicine = medicineSchema.extend({
  id: z.string(),
  addedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  outOfStockAt: z.iso.datetime().nullable(),
});
export const databaseSchema = z.object({
  version: z.literal(DATABASE_VERSION),
  medicineCatalog: z.array(storedMedicine.pick({ id: true, name: true, type: true, category: true, unit: true })),
  revision: z.number().int().nonnegative(),
  medicines: z.array(storedMedicine),
  archivedMedicines: z.array(storedMedicine),
  users: z.array(
    userSchema.extend({ id: z.string(), registeredAt: z.iso.datetime() }),
  ),
  applicants: z.array(
    applicantSchema
      .extend({
        // Preserve single-word legacy names until the user supplies a required last name.
        firstName: z.string().trim().min(1).max(200),
        lastName: z.string().trim().max(200),
        nameNeedsReview: z.boolean().optional(),
        id: z.string(),
        email: email.optional(),
        registeredAt: z.iso.datetime(),
      })
      .superRefine((person, ctx) => {
        if (!person.lastName && !person.nameNeedsReview)
          ctx.addIssue({
            code: "custom",
            path: ["lastName"],
            message: "A last name is required.",
          });
      }),
  ),
  distributions: z.array(distributionSchema.safeExtend({ id: z.string() })),
  activities: z.array(
    z.object({
      id: z.string(),
      medicineId: z.string(),
      action: z.enum([
        "Opening stock",
        "Distribution",
        "Stock adjustment",
        "Medicine updated",
        "Distribution reversal",
      ]),
      delta: z.number().int(),
      balance: z.number().int().nonnegative(),
      occurredAt: z.iso.datetime(),
      note: z.string(),
    }),
  ),
  barangays: z.array(z.object({ id: z.string(), name: z.string() })),
  medicineTypes: z.array(z.enum(MEDICINE_TYPES)),
  preferences: preferencesSchema,
});
