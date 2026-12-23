"use client";
import { useState } from "react";
import { ArrowRight, Search, UserPlus, UserRoundCheck } from "lucide-react";
import type { Distribution } from "@/types/domain";
import { searchApplicants } from "@/lib/data/applicants";
import { distributionSchema } from "@/lib/data/schemas";
import { useData } from "./data-provider";
import { FormSheet, type FormField } from "./form-sheet";
import { ApplicantForm } from "./applicant-form";
import { ApplicantHistory, ApplicantInformation } from "./applicant-details";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { applicantFullName } from "@/lib/applicant-name";

export function DistributionWorkflow({
  record,
  onClose,
}: {
  record?: Distribution;
  onClose: () => void;
}) {
  const { db, execute } = useData();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(record?.applicantId ?? "");
  const [registering, setRegistering] = useState(false);
  const [registrationTime, setRegistrationTime] = useState<string | null>(null);
  const [startedAt] = useState(() => new Date().toISOString());
  if (!db) return null;
  const selected = db.applicants.find(person => person.id === selectedId)
    ?? (selectedId === record?.applicantId ? db.archivedApplicants.find(person => person.id === selectedId) : undefined);
  const matches = searchApplicants(db.applicants, query);
  const previousMedicine = record && db.archivedMedicines.find(m => m.id === record.medicineId);
  const medicineChoices = previousMedicine ? [...db.medicines, previousMedicine] : db.medicines;
  const fields: FormField[] = selected
    ? [
        {
          name: "medicineId",
          label: "Medicine",
          type: "searchable-select",
          required: true,
          options: medicineChoices.map((m) => ({
            value: m.id,
            label: `${m.name} · ${m.type} · ${m.stock} ${m.unit} available`,
          })),
        },
        {
          name: "supplyNeeded",
          label: "Supply needed (units)",
          type: "number",
          required: true,
        },
        {
          name: "quantity",
          label: "Quantity distributed (units)",
          type: "number",
          required: true,
        },
        {
          name: "distributedAt",
          label: "Distributed at (Philippine time)",
          type: "datetime",
          required: true,
        },
        {
          name: "consumedAt",
          label: "Consumed at (Philippine time)",
          type: "datetime",
          hint: "Leave blank until consumption is recorded.",
        },
        { name: "notes", label: "Notes", type: "textarea" },
      ]
    : [];
  return (
    <>
      <FormSheet
        title={
          record
            ? `Edit medicine distribution · ${record.id}`
            : "Record Medicine Distribution"
        }
        description={
          selected
            ? "Confirm the selected applicant and enter the medicine supply details. Saving updates stock automatically."
            : "Find a registered applicant to continue. You can search by full name, Person ID, or contact number."
        }
        open={!registering}
        defaults={
          record
            ? { ...record }
            : {
                applicantId: "",
                medicineId: "",
                supplyNeeded: "",
                quantity: "",
                distributedAt: startedAt,
                consumedAt: null,
                notes: "",
              }
        }
        linkedValues={{
          applicantId: selectedId,
          ...(registrationTime ? { distributedAt: registrationTime } : {}),
        }}
        fields={fields}
        schema={distributionSchema}
        showSubmit={Boolean(selected)}
        submitLabel={record ? "Save distribution" : "Record distribution"}
        successMessage={
          record ? "Distribution updated" : "Medicine distribution recorded"
        }
        onSave={async (values) => {
          await execute({
            kind: "save-distribution",
            id: record?.id,
            input: distributionSchema.parse(values),
          });
        }}
        onClose={onClose}
        beforeFields={
          selected ? (
            <div className="selected-applicant">
              <div className="selected-applicant-heading">
                <h3>
                  <UserRoundCheck size={18} />
                  Selected applicant
                </h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedId("");
                    setRegistrationTime(null);
                  }}
                >
                  Change applicant
                </Button>
              </div>
              <ApplicantInformation applicant={selected} />
              <details className="applicant-history-disclosure">
                <summary>Review previous medicine transactions</summary>
                <ApplicantHistory applicantId={selected.id} />
              </details>
              <h3 className="form-section-heading">Medicine distribution</h3>
            </div>
          ) : (
            <div className="applicant-search">
              <Label htmlFor="distribution-applicant-search">
                Find a registered applicant
              </Label>
              <div className="search-input">
                <Search size={17} />
                <Input
                  id="distribution-applicant-search"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  placeholder="Full name, Person ID, or contact number"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  autoComplete="off"
                />
              </div>
              {!query.trim() ? (
                <p className="field-hint">
                  Start typing to find an applicant. Personal information will
                  appear after selection.
                </p>
              ) : matches.length ? (
                <>
                  <p className="field-hint" role="status">
                    {matches.length} matching applicants
                    {matches.length > 20
                      ? " · Showing the first 20. Refine your search to find a specific person."
                      : ""}
                  </p>
                  <div className="applicant-search-results">
                    {matches.slice(0, 20).map((person) => (
                      <Button
                        key={person.id}
                        type="button"
                        variant="ghost"
                        className="applicant-search-result"
                        onClick={() => {
                          setSelectedId(person.id);
                          setRegistrationTime(null);
                        }}
                      >
                        <span>
                          <strong>{applicantFullName(person)}</strong>
                          <small>
                            {person.id} · {person.contactNumber}
                          </small>
                          <small>
                            {person.birthdate} · {person.gender} ·{" "}
                            {
                              db.barangays.find(
                                (b) => b.id === person.barangayId,
                              )?.name
                            }
                          </small>
                        </span>
                        <ArrowRight size={17} />
                      </Button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="applicant-search-empty" role="status">
                  <UserPlus />
                  <h3>No applicant records found</h3>
                  <p>
                    Check the name or contact number, or register this applicant
                    before recording medicine supplies.
                  </p>
                  <Button type="button" onClick={() => setRegistering(true)}>
                    <UserPlus />
                    Register New Applicant
                  </Button>
                </div>
              )}
            </div>
          )
        }
      />
      {registering && (
        <ApplicantForm
          onClose={() => setRegistering(false)}
          onSaved={(person) => {
            setSelectedId(person.id);
            setRegistrationTime(new Date().toISOString());
            setRegistering(false);
          }}
        />
      )}
    </>
  );
}
