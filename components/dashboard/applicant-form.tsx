"use client";
import type { Applicant } from "@/types/domain";
import { GENDERS } from "@/types/domain";
import { applicantSchema } from "@/lib/data/schemas";
import { dateKey } from "@/lib/format";
import { FormSheet, type FormField } from "./form-sheet";
import { useData } from "./data-provider";
import { ScanApplicantForm } from "./scan-applicant-form";

export function ApplicantForm({
  applicant,
  onClose,
  onSaved,
}: {
  applicant?: Applicant;
  onClose: () => void;
  onSaved?: (person: Applicant) => void;
}) {
  const { db, saveApplicant } = useData();
  if (!db) return null;
  const fields: FormField[] = [
    {
      name: "firstName",
      label: "First Name",
      required: true,
      autoComplete: "given-name",
    },
    {
      name: "middleName",
      label: "Middle Name (Optional)",
      autoComplete: "additional-name",
    },
    {
      name: "lastName",
      label: "Last Name",
      required: true,
      autoComplete: "family-name",
    },
    {
      name: "contactNumber",
      label: "Contact number",
      type: "tel",
      required: true,
      hint: "Use 09 followed by 9 digits, or the +639 format.",
    },
    {
      name: "birthdate",
      label: "Birthdate",
      type: "date",
      required: true,
      min: "1900-01-01",
      max: dateKey(new Date().toISOString()),
    },
    {
      name: "gender",
      label: "Gender",
      type: "select",
      required: true,
      options: GENDERS.map((value) => ({ value, label: value })),
    },
    {
      name: "barangayId",
      label: "Barangay",
      type: "searchable-select",
      required: true,
      options: db.barangays.map((b) => ({ value: b.id, label: b.name })),
    },
    {
      name: "address",
      label: "Complete address",
      type: "textarea",
      required: true,
    },
  ];
  return (
    <FormSheet
      title={applicant ? "Edit applicant" : "Register New Applicant"}
      sectionHeading="Personal Information"
      fieldsClassName="applicant-personal-fields"
      beforeFields={
        applicant?.nameNeedsReview ? (
          <p className="legacy-name-note" role="note">
            This applicant was registered with a single full-name field. Every
            name word has been kept; please review the first, middle, and last
            names before saving.
          </p>
        ) : undefined
      }
      description={
        applicant
          ? `${applicant.id} · Update the applicant profile. Previous transactions remain linked to this Person ID.`
          : "Fields marked * are required."
      }
      fields={fields}
      footerAction={applicant ? undefined : (applyValues, disabled) => (
        <ScanApplicantForm barangays={db.barangays} onApply={applyValues} disabled={disabled} />
      )}
      defaults={
        applicant
          ? { ...applicant }
          : {
              firstName: "",
              middleName: "",
              lastName: "",
              contactNumber: "",
              birthdate: "",
              gender: "",
              barangayId: "",
              address: "",
            }
      }
      schema={applicantSchema}
      onSave={async (values) => {
        const saved = await saveApplicant(
          applicantSchema.parse(values),
          applicant?.id,
        );
        onSaved?.(saved);
      }}
      onClose={onClose}
      submitLabel={applicant ? "Save applicant" : "Register applicant"}
      successMessage={applicant ? "Applicant updated" : "Applicant registered"}
    />
  );
}
