"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useData } from "./data-provider";
import {
  ConfirmDialog,
  DataTable,
  FilterSelect,
  PageHeading,
  StatusBadge,
} from "./shared";
import { DetailSheet } from "./form-sheet";
import { DistributionWorkflow } from "./distribution-workflow";
import { RecordActions } from "./record-actions";
import { distributionRows, type DistributionRow } from "@/lib/data/selectors";
import { dateTime, number } from "@/lib/format";
import { MEDICINE_TYPES } from "@/types/domain";

export function DistributionPage() {
  const { db, execute } = useData();
  const [barangay, setBarangay] = useState("all");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [editor, setEditor] = useState<{
    mode: "add" | "edit" | "view";
    record?: DistributionRow;
  } | null>(null);
  const [deletion, setDeletion] = useState<DistributionRow | null>(null);
  const columns = useMemo<ColumnDef<DistributionRow>[]>(
    () => [
      { accessorKey: "barangay", header: "Barangay" },
      { accessorKey: "personId", header: "Person ID" },
      {
        accessorKey: "fullName",
        header: "Full name",
        cell: ({ getValue }) => (
          <strong className="table-primary">{getValue<string>()}</strong>
        ),
      },
      { accessorKey: "medicineId", header: "Medicine ID" },
      { accessorKey: "medicineName", header: "Medicine name" },
      { accessorKey: "supplyNeeded", header: "Supply needed" },
      { accessorKey: "type", header: "Type" },
      {
        accessorKey: "quantity",
        header: "Distributed",
        cell: ({ row }) =>
          `${number(row.original.quantity)} ${row.original.unit}`,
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
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusBadge status={getValue<string>()} />,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <RecordActions
            onView={() => setEditor({ mode: "view", record: row.original })}
            onEdit={() => setEditor({ mode: "edit", record: row.original })}
            onDelete={() => setDeletion(row.original)}
          />
        ),
      },
    ],
    [],
  );
  if (!db) return null;
  const rows = distributionRows(db);
  const record = editor?.record;
  return (
    <>
      <PageHeading
        title="Medicine Distribution"
        description="Follow medicine supplies from your inventory to the community."
        actions={
          <>
            <Button onClick={() => setEditor({ mode: "add" })}>
              <Plus />
              Record Medicine Distribution
            </Button>
          </>
        }
      />
      <div className="section-summary">
        <span>
          <strong>{number(rows.length)}</strong> transactions
        </span>
        <span>
          <strong>{number(rows.reduce((s, r) => s + r.quantity, 0))}</strong>{" "}
          units distributed
        </span>
        <span>
          <strong>{db.applicants.length}</strong> registered applicants
        </span>
      </div>
      <DataTable
        key={`${barangay}-${type}-${status}`}
        data={rows.filter(
          (r) =>
            (barangay === "all" || r.barangayId === barangay) &&
            (type === "all" || r.type === type) &&
            (status === "all" || r.status === status),
        )}
        columns={columns}
        initialSorting={[{ id: "distributedAt", desc: true }]}
        caption="Medicine distribution and consumption records"
        searchPlaceholder="Search applicant, Person ID, or medicine…"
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
              label="Medicine type"
              allLabel="All medicine types"
              value={type}
              onChange={setType}
              options={MEDICINE_TYPES.map((value) => ({ value, label: value }))}
            />
            <FilterSelect
              label="Consumption status"
              allLabel="All consumption"
              value={status}
              onChange={setStatus}
              options={["Consumed", "Pending"].map((value) => ({
                value,
                label: value,
              }))}
            />
          </>
        }
      />
      {editor && (editor.mode === "add" || editor.mode === "edit") && (
        <DistributionWorkflow record={record} onClose={() => setEditor(null)} />
      )}
      {editor?.mode === "view" && record && (
        <DetailSheet
          title="Distribution details"
          onClose={() => setEditor(null)}
          entries={[
            ["Transaction ID", record.id],
            ["Full name", record.fullName],
            ["Person ID", record.personId],
            ["Contact number", record.contactNumber],
            ["Barangay", record.barangay],
            ["Medicine ID", record.medicineId],
            ["Medicine", record.medicineName],
            ["Type", record.type],
            ["Supply needed", record.supplyNeeded],
            ["Distributed", `${record.quantity} ${record.unit}`],
            ["Distributed at", dateTime(record.distributedAt)],
            ["Consumed at", dateTime(record.consumedAt)],
            ["Notes", record.notes || "—"],
          ]}
        />
      )}
      <ConfirmDialog
        open={Boolean(deletion)}
        onClose={() => setDeletion(null)}
        title="Delete distribution record?"
        description="The distributed quantity will be returned to stock. A reversal will remain in the inventory activity history."
        confirmLabel="Delete & return stock"
        destructive
        onConfirm={async () => {
          try {
            await execute({ kind: "delete-distribution", id: deletion!.id });
            toast.success("Distribution deleted and stock restored");
          } catch (error) {
            toast.error((error as Error).message);
          }
        }}
      />
    </>
  );
}
