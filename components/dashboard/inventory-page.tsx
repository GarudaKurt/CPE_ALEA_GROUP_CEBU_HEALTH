"use client";
import { historicalMedicines } from "@/lib/data/medicine-catalog";

import { useMemo, useState } from "react";
import { Plus, History, Boxes } from "lucide-react";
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
import { DetailSheet, FormSheet, type FormField } from "./form-sheet";
import { RecordActions } from "./record-actions";
import { medicineReceiptSchema, medicineSchema, stockSchema } from "@/lib/data/schemas";
import { stockStatus } from "@/lib/data/operations";
import { dateTime, number } from "@/lib/format";
import {
  MEDICINE_TYPES,
  type Medicine,
  type InventoryActivity,
} from "@/types/domain";

const medicineFields: FormField[] = [
  { name: "name", label: "Medicine name (include strength if known)", required: true },
  {
    name: "type",
    label: "Medicine type",
    type: "select",
    options: MEDICINE_TYPES.map((value) => ({ value, label: value })),
    required: true,
  },
  { name: "category", label: "Category", required: true },
  {
    name: "unit",
    label: "Stock unit",
    required: true,
    hint: "For example: tablets, bottles, tubes, or vials.",
  },
  {
    name: "lowStockThreshold",
    label: "Low stock threshold",
    type: "number",
    required: true,
  },
];

export function InventoryPage() {
  const { db, execute } = useData();
  const canManage = db?.permissions.health === true;
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [history, setHistory] = useState(false);
  const [editor, setEditor] = useState<{
    mode: "add" | "edit" | "view" | "stock";
    record?: Medicine;
  } | null>(null);
  const [deletion, setDeletion] = useState<Medicine | null>(null);
  const columns = useMemo<ColumnDef<Medicine>[]>(
    () => [
      { accessorKey: "id", header: "Medicine ID" },
      {
        accessorKey: "name",
        header: "Medicine name",
        cell: ({ row }) => (
          <strong className="table-primary min-w-44">
            {row.original.name}
            <span className="table-secondary">{row.original.category}</span>
          </strong>
        ),
      },
      { accessorKey: "type", header: "Type" },
      {
        accessorKey: "stock",
        header: "Available stock",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {number(row.original.stock)}{" "}
            <span className="text-muted-foreground text-xs">
              {row.original.unit}
            </span>
          </span>
        ),
      },
      {
        id: "status",
        accessorFn: (m) => stockStatus(m.stock, m.lowStockThreshold),
        header: "Stock status",
        cell: ({ getValue }) => <StatusBadge status={getValue<string>()} />,
      },
      {
        accessorKey: "addedAt",
        header: "Added (PHT)",
        cell: ({ getValue }) => dateTime(getValue<string>()),
      },
      {
        accessorKey: "updatedAt",
        header: "Last stock update",
        cell: ({ getValue }) => dateTime(getValue<string>()),
      },
      {
        accessorKey: "outOfStockAt",
        header: "Out of stock since",
        cell: ({ getValue }) => dateTime(getValue<string | null>()),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <RecordActions
            onView={() => setEditor({ mode: "view", record: row.original })}
            onEdit={canManage ? () => setEditor({ mode: "edit", record: row.original }) : undefined}
            onStock={canManage ? () => setEditor({ mode: "stock", record: row.original }) : undefined}
            onDelete={canManage ? () => setDeletion(row.original) : undefined}
          />
        ),
      },
    ],
    [canManage],
  );
  const activityColumns = useMemo<
    ColumnDef<InventoryActivity & { medicineName: string }>[]
  >(
    () => [
      { accessorKey: "id", header: "Activity ID" },
      { accessorKey: "medicineName", header: "Medicine" },
      { accessorKey: "medicineId", header: "Medicine ID" },
      { accessorKey: "action", header: "Activity" },
      { accessorKey: "delta", header: "Change" },
      { accessorKey: "balance", header: "Balance" },
      {
        accessorKey: "occurredAt",
        header: "Date & time (PHT)",
        cell: ({ getValue }) => dateTime(getValue<string>()),
      },
      { accessorKey: "note", header: "Reference / reason" },
    ],
    [],
  );
  if (!db) return null;
  const medicinesForHistory = historicalMedicines(db);
  const filtered = db.medicines.filter(
    (m) =>
      (type === "all" || m.type === type) &&
      (status === "all" ||
        stockStatus(m.stock, m.lowStockThreshold) === status),
  );
  const record = editor?.record;
  return (
    <>
      <PageHeading
        title="Medicine Inventory"
        description="Monitor availability and keep every stock movement accounted for."
        actions={canManage && (
          <>
            <Button variant="outline" onClick={() => setHistory(!history)}>
              {history ? <Boxes /> : <History />}
              {history ? "Medicine catalog" : "Activity history"}
            </Button>
            <Button onClick={() => setEditor({ mode: "add" })}>
              <Plus />
              Add medicine
            </Button>
          </>
        )}
      />
      <div className="section-summary">
        <span>
          <strong>{number(db.medicines.length)}</strong> medicines
        </span>
        <span>
          <strong>
            {number(db.medicines.reduce((s, m) => s + m.stock, 0))}
          </strong>{" "}
          total units
        </span>
        <span>Stock thresholds are set per medicine</span>
      </div>
      {history ? (
        <DataTable
          data={db.activities.map((a) => ({
            ...a,
            medicineName:
              medicinesForHistory.find((m) => m.id === a.medicineId)?.name ?? "",
          }))}
          columns={activityColumns}
          initialSorting={[{ id: "occurredAt", desc: true }]}
          caption="Inventory activity ledger"
          searchPlaceholder="Search activities, medicines, or references…"
        />
      ) : (
        <DataTable
          key={`${status}-${type}`}
          data={filtered}
          columns={columns}
          initialSorting={[{ id: "updatedAt", desc: true }]}
          caption="Medicine inventory"
          searchPlaceholder="Search medicine name, ID, or type…"
          filters={
            <>
              <FilterSelect
                label="Stock status"
                value={status}
                onChange={setStatus}
                allLabel="All stock statuses"
                options={["Available", "Low Stock", "Out of Stock"].map(
                  (value) => ({ value, label: value }),
                )}
              />
              <FilterSelect
                label="Medicine type"
                value={type}
                onChange={setType}
                allLabel="All medicine types"
                options={[...new Set(db.medicines.map(m => m.type))].map((value) => ({
                  value,
                  label: value,
                }))}
              />
            </>
          }
        />
      )}
      {editor?.mode === "add" && (
        <FormSheet
          title="Add medicine"
          description="Select a catalog medicine and enter the quantity received."
          defaults={{ medicineId: "", quantity: "", lowStockThreshold: 50 }}
          fields={[
            {
              name: "medicineId", label: "Medicine", type: "select", required: true,
              options: db.medicineCatalog.map(m => ({ value: m.id, label: m.name })),
              selectionDefaults: id => {
                const medicine = db.medicineCatalog.find(m => m.id === id)!;
                const inventory = db.medicines.find(m => m.id === id);
                return {
                  type: medicine.type, category: medicine.category, unit: medicine.unit,
                  lowStockThreshold: inventory?.lowStockThreshold ?? 50,
                };
              },
            },
            { name: "type", label: "Medicine type", disabled: true },
            { name: "category", label: "Category", disabled: true },
            { name: "unit", label: "Stock unit", disabled: true },
            { name: "quantity", label: "Quantity to add", type: "number", required: true },
            { name: "lowStockThreshold", label: "Low stock threshold", type: "number", required: true },
          ]}
          schema={medicineReceiptSchema.strip().refine(
            input => db.medicineCatalog.some(m => m.id === input.medicineId),
            { path: ["medicineId"], message: "Select a medicine from the catalog." },
          )}
          submitLabel="Add stock"
          successMessage="Stock added"
          onSave={async values => execute({ kind: "receive-medicine", input: medicineReceiptSchema.parse(values) })}
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.mode === "edit" && record && (
        <FormSheet
          title="Edit medicine"
          defaults={{ ...record }}
          fields={medicineFields.map(field => field.name === "name" ? { ...field, readOnly: true } : field)}
          schema={medicineSchema}
          onSave={async values => execute({
            kind: "save-medicine", id: record.id, input: medicineSchema.parse(values),
          })}
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.mode === "stock" && record && (
        <FormSheet
          title={`Update stock · ${record.id}`}
          description={`${record.name} · ${number(record.stock)} ${record.unit} currently available.`}
          defaults={{ delta: 0, note: "" }}
          fields={[
            {
              name: "delta",
              label: "Quantity change",
              type: "number",
              required: true,
              hint: "Use a positive number to receive stock or a negative number to remove stock.",
            },
            {
              name: "note",
              label: "Reason / reference",
              type: "textarea",
              required: true,
            },
          ]}
          schema={stockSchema}
          onSave={async (values) =>
            execute({
              kind: "stock",
              id: record.id,
              ...stockSchema.parse(values),
            })
          }
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.mode === "view" && record && (
        <DetailSheet
          title="Medicine details"
          onClose={() => setEditor(null)}
          entries={[
            ["Medicine ID", record.id],
            ["Name", record.name],
            ["Type", record.type],
            ["Category", record.category],
            ["Available stock", `${number(record.stock)} ${record.unit}`],
            ["Low stock threshold", record.lowStockThreshold],
            ["Status", stockStatus(record.stock, record.lowStockThreshold)],
            ["Added", dateTime(record.addedAt)],
            ["Updated", dateTime(record.updatedAt)],
            ["Out of stock since", dateTime(record.outOfStockAt)],
          ]}
        />
      )}
      <ConfirmDialog
        open={Boolean(deletion)}
        title="Delete medicine?"
        description="Medicines with distribution records cannot be deleted. Unreferenced medicines and their activity records will be removed."
        confirmLabel="Delete medicine"
        destructive
        onClose={() => setDeletion(null)}
        onConfirm={async () => {
          try {
            await execute({ kind: "delete-medicine", id: deletion!.id });
            toast.success("Medicine deleted");
          } catch (error) {
            toast.error((error as Error).message);
          }
        }}
      />
    </>
  );
}
