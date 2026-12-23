"use client";
import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { GENDERS, type Applicant } from "@/types/domain";
import { dateKey, dateTime, number } from "@/lib/format";
import { useData } from "./data-provider";
import { ConfirmDialog, DataTable, FilterSelect, PageHeading } from "./shared";
import { RecordActions } from "./record-actions";
import { ApplicantForm } from "./applicant-form";
import { ApplicantDetails } from "./applicant-details";
import { applicantFullName, applicantMiddleInitial } from "@/lib/applicant-name";
import { searchApplicants } from "@/lib/data/applicants";

type ApplicantRow = Applicant & { barangay: string };
export function ApplicantsPage() {
  const { db, execute } = useData();
  const [deletion, setDeletion] = useState<Applicant | null>(null);
  const [editor, setEditor] = useState<{
    mode: "add" | "edit" | "view";
    id?: string;
  } | null>(null);
  const [barangay, setBarangay] = useState("all");
  const [gender, setGender] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const columns = useMemo<ColumnDef<ApplicantRow>[]>(
    () => [
      { accessorKey: "id", header: "Person ID" },
      {
        accessorKey: "firstName",
        header: "First Name",
        cell: ({ getValue }) => (
          <strong className="table-primary">{getValue<string>()}</strong>
        ),
      },
      {
        accessorKey: "middleName",
        header: "M.I.",
        cell: ({ getValue }) => applicantMiddleInitial(getValue<string>()),
      },
      {
        accessorKey: "lastName",
        header: "Last Name",
        cell: ({ getValue }) => (
          <strong className="table-primary">{getValue<string>()}</strong>
        ),
      },
      { accessorKey: "contactNumber", header: "Contact number" },
      { accessorKey: "birthdate", header: "Birthdate" },
      { accessorKey: "gender", header: "Gender" },
      { accessorKey: "barangay", header: "Barangay" },
      {
        accessorKey: "address",
        header: "Complete address",
        cell: ({ getValue }) => (
          <span className="applicant-table-address">{getValue<string>()}</span>
        ),
      },
      {
        accessorKey: "registeredAt",
        header: "Registered (PHT)",
        cell: ({ getValue }) => dateTime(getValue<string>()),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <RecordActions
            onView={() => setEditor({ mode: "view", id: row.original.id })}
            onEdit={() => setEditor({ mode: "edit", id: row.original.id })}
            onDelete={() => setDeletion(row.original)}
          />
        ),
      },
    ],
    [],
  );
  if (!db?.permissions.applicants) return null;
  const rows = db.applicants
    .filter(
      (person) =>
        (barangay === "all" || person.barangayId === barangay) &&
        (gender === "all" || person.gender === gender) &&
        (!from || dateKey(person.registeredAt) >= from) &&
        (!to || dateKey(person.registeredAt) <= to),
    )
    .map((person) => ({
      ...person,
      barangay:
        db.barangays.find((b) => b.id === person.barangayId)?.name ?? "",
    }));
  const applicant = db.applicants.find((person) => person.id === editor?.id);
  return (
    <>
      <PageHeading
        title="Applicant Management"
        description="Register medicine recipients once, then keep their information and medicine history together."
        actions={
          <Button onClick={() => setEditor({ mode: "add" })}>
            <UserPlus />
            Register New Applicant
          </Button>
        }
      />
      <div className="section-summary">
        <span>
          <strong>{number(db.applicants.length)}</strong> registered applicants
        </span>
        <span>Applicant records are separate from personnel accounts</span>
      </div>
      <section className="dashboard-card applicant-filter-panel">
        <div>
          <Label htmlFor="applicant-from">Registered from</Label>
          <DatePicker
            id="applicant-from"
            label="Registered from"
            value={from}
            onChange={setFrom}
            max={to || undefined}
          />
        </div>
        <div>
          <Label htmlFor="applicant-to">Registered to</Label>
          <DatePicker
            id="applicant-to"
            label="Registered to"
            value={to}
            onChange={setTo}
            min={from || undefined}
          />
        </div>
        <Button
          variant="outline"
          onClick={() => {
            setBarangay("all");
            setGender("all");
            setFrom("");
            setTo("");
          }}
        >
          Reset filters
        </Button>
      </section>
      <DataTable
        key={`${barangay}-${gender}-${from}-${to}`}
        columns={columns}
        data={rows}
        defaultSize="10"
        caption="Registered medicine applicants"
        searchPlaceholder="Search name, Person ID, or contact number…"
        globalFilterFn={(row, columnId, query: string) =>
          (columnId === "firstName" &&
            searchApplicants([row.original], query).length > 0) ||
          String(row.getValue(columnId) ?? "")
            .toLowerCase()
            .includes(query.trim().toLowerCase())
        }
        initialSorting={[{ id: "registeredAt", desc: true }]}
        filters={
          <>
            <FilterSelect
              label="Barangay"
              allLabel="All barangays"
              value={barangay}
              onChange={setBarangay}
              options={db.barangays.map((b) => ({
                value: b.id,
                label: b.name,
              }))}
            />
            <FilterSelect
              label="Gender"
              allLabel="All genders"
              value={gender}
              onChange={setGender}
              options={GENDERS.map((value) => ({ value, label: value }))}
            />
          </>
        }
      />
      {editor?.mode === "add" && (
        <ApplicantForm onClose={() => setEditor(null)} />
      )}
      {editor?.mode === "edit" && applicant && (
        <ApplicantForm applicant={applicant} onClose={() => setEditor(null)} />
      )}
      {editor?.mode === "view" && applicant && (
        <ApplicantDetails
          applicant={applicant}
          onClose={() => setEditor(null)}
          onEdit={() => setEditor({ mode: "edit", id: applicant.id })}
        />
      )}
      <ConfirmDialog
        open={Boolean(deletion)}
        title="Delete applicant?"
        description={`Remove ${deletion ? applicantFullName(deletion) : "this applicant"} from Applicant Management? If they have received medicine, their record will be archived to preserve their history.`}
        confirmLabel="Delete applicant"
        destructive
        onClose={() => setDeletion(null)}
        onConfirm={async () => {
          if (!deletion) return;
          try {
            await execute({ kind: "delete-applicant", id: deletion.id });
            toast.success("Applicant removed");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to remove applicant.");
          }
        }}
      />
    </>
  );
}
