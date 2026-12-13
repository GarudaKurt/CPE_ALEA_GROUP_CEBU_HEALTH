"use client";
import type { Applicant } from "@/types/domain";
import { useData } from "./data-provider";
import { dateTime, number } from "@/lib/format";
import { distributionRows } from "@/lib/data/selectors";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { ColumnDef } from "@tanstack/react-table";
import type { DistributionRow } from "@/lib/data/selectors";
import { DataTable } from "./shared";
import { Button } from "@/components/ui/button";
import { applicantFullName } from "@/lib/applicant-name";

export function ApplicantInformation({ applicant }: { applicant: Applicant }) {
  const { db } = useData();
  return (
    <dl className="applicant-information">
      <div>
        <dt>Person ID</dt>
        <dd>{applicant.id}</dd>
      </div>
      <div>
        <dt>Full name</dt>
        <dd>{applicantFullName(applicant)}</dd>
      </div>
      <div>
        <dt>Contact number</dt>
        <dd>{applicant.contactNumber}</dd>
      </div>
      <div>
        <dt>Birthdate</dt>
        <dd>{applicant.birthdate}</dd>
      </div>
      <div>
        <dt>Gender</dt>
        <dd>{applicant.gender}</dd>
      </div>
      <div>
        <dt>Barangay</dt>
        <dd>
          {db?.barangays.find((b) => b.id === applicant.barangayId)?.name}
        </dd>
      </div>
      <div className="applicant-address">
        <dt>Complete address</dt>
        <dd>{applicant.address}</dd>
      </div>
    </dl>
  );
}

const historyColumns: ColumnDef<DistributionRow>[] = [
  { accessorKey: "medicineName", header: "Medicine name" },
  { accessorKey: "type", header: "Medicine type" },
  {
    accessorKey: "quantity",
    header: "Quantity received",
    cell: ({ row }) => `${number(row.original.quantity)} ${row.original.unit}`,
  },
  {
    accessorKey: "distributedAt",
    header: "Distributed (PHT)",
    cell: ({ getValue }) => dateTime(getValue<string>()),
  },
  {
    accessorKey: "consumedAt",
    header: "Consumed (PHT)",
    cell: ({ getValue }) => dateTime(getValue<string | null>()),
  },
];
export function ApplicantHistory({ applicantId }: { applicantId: string }) {
  const { db } = useData();
  if (!db) return null;
  const history = distributionRows(db).filter(
    (row) => row.applicantId === applicantId,
  );
  return (
    <section className="applicant-history">
      <h3>
        Medicine distribution history <span>({history.length})</span>
      </h3>
      {history.length ? (
        <DataTable
          key={applicantId}
          data={history}
          columns={historyColumns}
          defaultSize="10"
          caption="Applicant medicine distribution history"
          searchPlaceholder="Search medicine history"
          initialSorting={[{ id: "distributedAt", desc: true }]}
        />
      ) : (
        <p className="p-5 text-sm text-muted-foreground">
          No previous medicine distributions.
        </p>
      )}
    </section>
  );
}

export function ApplicantDetails({
  applicant,
  onClose,
  onEdit,
}: {
  applicant: Applicant;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="record-sheet applicant-detail-sheet">
        <SheetHeader>
          <SheetTitle>Applicant details</SheetTitle>
          <SheetDescription>
            Personal information and medicine history for{" "}
            {applicantFullName(applicant)}.
          </SheetDescription>
        </SheetHeader>
        <div className="applicant-detail-content">
          <h3>Personal Information</h3>
          <ApplicantInformation applicant={applicant} />
          <p className="field-hint">
            Registered {dateTime(applicant.registeredAt)} PHT
          </p>
          <ApplicantHistory applicantId={applicant.id} />
        </div>
        <div className="sheet-form-footer">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={onEdit}>Edit applicant</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
