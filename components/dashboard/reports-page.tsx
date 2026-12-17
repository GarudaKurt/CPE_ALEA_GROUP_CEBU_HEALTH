"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, RotateCcw, FileText, HeartPulse } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useData } from "./data-provider";
import { DataTable, FilterSelect, PageHeading } from "./shared";
import { distributionRows } from "@/lib/data/selectors";
import { dateKey, dateTime, number } from "@/lib/format";

interface ReportRow {
  id: string;
  fullName: string;
  personId: string;
  barangay: string;
  barangayId: string;
  medicineId: string;
  medicineName: string;
  type: string;
  quantity: number;
  unit: string;
  date: string;
}
const initial = {
  source: "distribution",
  barangay: "all",
  medicine: "all",
  type: "all",
  from: "",
  to: "",
  month: "all",
  year: "all",
  order: "newest",
};
export function ReportsPage() {
  const { db } = useData();
  const [filters, setFilters] = useState(initial);
  const [preview, setPreview] = useState<{
    rows: ReportRow[];
    source: string;
    generatedAt: string;
    criteria: string;
  } | null>(null);
  function change(key: keyof typeof filters, value: string) {
    setFilters((current) => ({ ...current, ...(key === "source" ? { medicine: "all", type: "all" } : {}), [key]: value }));
  }
  const columns = useMemo<ColumnDef<ReportRow>[]>(
    () => [
      { accessorKey: "id", header: "Record ID" },
      { accessorKey: "fullName", header: "Full name" },
      { accessorKey: "personId", header: "Person ID" },
      { accessorKey: "barangay", header: "Barangay" },
      { accessorKey: "medicineName", header: "Medicine" },
      { accessorKey: "type", header: "Type" },
      {
        accessorKey: "quantity",
        header: "Quantity",
        cell: ({ row }) =>
          `${number(row.original.quantity)} ${row.original.unit}`,
      },
      {
        accessorKey: "date",
        header: "Transaction date (PHT)",
        cell: ({ getValue }) => dateTime(getValue<string>()),
      },
    ],
    [],
  );
  if (!db) return null;
  const distributedIds = new Set(db.distributions.map(row => row.medicineId));
  const medicineChoices = filters.source === "inventory" ? db.medicines : [...db.medicines, ...db.archivedMedicines.filter(m => distributedIds.has(m.id))];
  const source: ReportRow[] =
    filters.source === "distribution"
      ? distributionRows(db).map((r) => ({ ...r, date: r.distributedAt }))
      : db.medicines.map((m) => ({
          id: m.id,
          fullName: "—",
          personId: "—",
          barangay: "Central inventory",
          barangayId: "",
          medicineId: m.id,
          medicineName: m.name,
          type: m.type,
          quantity: m.stock,
          unit: m.unit,
          date: m.updatedAt,
        }));
  const invalidRange = Boolean(
    filters.from && filters.to && filters.from > filters.to,
  );
  const rows = source.filter((r) => {
    const key = dateKey(r.date);
    return (
      !invalidRange &&
      (filters.source === "inventory" ||
        filters.barangay === "all" ||
        r.barangayId === filters.barangay) &&
      (filters.medicine === "all" || r.medicineId === filters.medicine) &&
      (filters.type === "all" || r.type === filters.type) &&
      (!filters.from || key >= filters.from) &&
      (!filters.to || key <= filters.to) &&
      (filters.month === "all" || key.slice(5, 7) === filters.month) &&
      (filters.year === "all" || key.slice(0, 4) === filters.year)
    );
  });
  const years = [...new Set(source.map((r) => dateKey(r.date).slice(0, 4)))]
    .sort()
    .reverse();
  const filterKey = JSON.stringify(filters);
  const reportContent = (
    <div className="report-print">
      {preview && (
        <>
          <header className="print-heading">
            <HeartPulse size={32} />
            <div>
              <p>REPUBLIC OF THE PHILIPPINES</p>
              <h2>Cebu City Health Department</h2>
              <h3>
                {preview.source === "inventory"
                  ? "Medicine Inventory Report"
                  : "Medicine Distribution Report"}
              </h3>
            </div>
          </header>
          <div className="print-meta">
            <span>Generated: {dateTime(preview.generatedAt)} PHT</span>
            <span>{number(preview.rows.length)} records</span>
          </div>
          <p className="print-criteria">{preview.criteria}</p>
          <table>
            <thead>
              <tr>
                <th>#</th>
                {preview.source !== "inventory" && (
                  <>
                    <th>Full name / Person ID</th>
                    <th>Barangay</th>
                  </>
                )}
                <th>Medicine</th>
                <th>Quantity</th>
                <th>
                  {preview.source === "inventory"
                    ? "Last updated"
                    : "Transaction date"}
                </th>
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row, index) => (
                <tr key={row.id}>
                  <td>{index + 1}</td>
                  {preview.source !== "inventory" && (
                    <>
                      <td>
                        {row.fullName}
                        <small>{row.personId}</small>
                      </td>
                      <td>{row.barangay}</td>
                    </>
                  )}
                  <td>
                    {row.medicineName}
                    <small>
                      {row.medicineId} · {row.type}
                    </small>
                  </td>
                  <td>
                    {number(row.quantity)} {row.unit}
                  </td>
                  <td>{dateTime(row.date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <footer className="print-disclaimer">
            Fictional demonstration records. This is not an official government
            or patient record.
          </footer>
        </>
      )}
    </div>
  );
  return (
    <>
      <PageHeading
        title="Reports"
        description="Find the records you need and prepare a clear, printable report."
        actions={
          <Button variant="outline" onClick={() => setFilters(initial)}>
            <RotateCcw />
            Reset filters
          </Button>
        }
      />
      <section className="report-filters dashboard-card">
        <div className="card-heading">
          <div>
            <h2>Report filters</h2>
            <p>All dates and times use Philippine time (UTC+8).</p>
          </div>
          <FileText className="text-primary" size={21} />
        </div>
        <div className="report-filter-grid">
          <div>
            <Label>Report source</Label>
            <FilterSelect
              label="Report source"
              allowAll={false}
              value={filters.source}
              onChange={(v) => change("source", v)}
              options={[
                { value: "distribution", label: "Medicine distribution" },
                { value: "inventory", label: "Current inventory" },
              ]}
            />
          </div>
          {filters.source === "distribution" && (
            <div>
              <Label>Barangay</Label>
              <FilterSelect
                label="Barangay"
                allLabel="All barangays"
                value={filters.barangay}
                onChange={(v) => change("barangay", v)}
                options={db.barangays.map((b) => ({
                  value: b.id,
                  label: b.name,
                }))}
              />
            </div>
          )}
          <div>
            <Label>Medicine</Label>
            <FilterSelect
              label="Medicine"
              allLabel="All medicines"
              value={filters.medicine}
              onChange={(v) => change("medicine", v)}
              options={medicineChoices.map((m) => ({
                value: m.id,
                label: `${m.name} · ${m.type}`,
              }))}
            />
          </div>
          <div>
            <Label>Medicine type</Label>
            <FilterSelect
              label="Medicine type"
              allLabel="All types"
              value={filters.type}
              onChange={(v) => change("type", v)}
              options={[...new Set(medicineChoices.map(m => m.type))].map((value) => ({ value, label: value }))}
            />
          </div>
          <div>
            <Label htmlFor="date-from">From date</Label>
            <DatePicker
              id="date-from"
              label="From date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(value) => change("from", value)}
            />
          </div>
          <div>
            <Label htmlFor="date-to">To date</Label>
            <DatePicker
              id="date-to"
              label="To date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(value) => change("to", value)}
            />
          </div>
          <div>
            <Label>Month</Label>
            <FilterSelect
              label="Month"
              allLabel="All months"
              value={filters.month}
              onChange={(v) => change("month", v)}
              options={Array.from({ length: 12 }, (_, i) => ({
                value: String(i + 1).padStart(2, "0"),
                label: new Date(2026, i, 1).toLocaleString("en", {
                  month: "long",
                }),
              }))}
            />
          </div>
          <div>
            <Label>Year</Label>
            <FilterSelect
              label="Year"
              allLabel="All years"
              value={filters.year}
              onChange={(v) => change("year", v)}
              options={years.map((value) => ({ value, label: value }))}
            />
          </div>
          <div>
            <Label>Date order</Label>
            <FilterSelect
              label="Date order"
              allowAll={false}
              value={filters.order}
              onChange={(v) => change("order", v)}
              options={[
                { value: "newest", label: "Newest first" },
                { value: "oldest", label: "Oldest first" },
              ]}
            />
          </div>
        </div>
        {invalidRange && (
          <p className="field__error p-5" role="alert">
            The start date must be on or before the end date.
          </p>
        )}
      </section>
      <div className="section-summary">
        <span>
          <strong>{number(rows.length)}</strong> matching records before text
          search
        </span>
        <span>
          {filters.source === "inventory"
            ? "Current stock snapshot · filtered by last update"
            : "Distribution transactions"}
        </span>
      </div>
      <DataTable
        key={filterKey}
        data={rows}
        columns={columns}
        initialSorting={[{ id: "date", desc: filters.order === "newest" }]}
        searchPlaceholder="Search full name, person ID, or medicine…"
        caption="Filtered report records"
        toolbarAction={(result) => (
          <Button
            disabled={!result.length}
            onClick={() =>
              setPreview({
                rows: result,
                source: filters.source,
                generatedAt: new Date().toISOString(),
                criteria: `Barangay: ${filters.source === "inventory" ? "Central inventory" : (db.barangays.find((b) => b.id === filters.barangay)?.name ?? "All")} · Medicine: ${medicineChoices.find((m) => m.id === filters.medicine)?.name ?? "All"} · Type: ${filters.type} · Dates: ${filters.from || "Any"} to ${filters.to || "Any"} · Month: ${filters.month} · Year: ${filters.year}`,
              })
            }
          >
            <Printer />
            Print preview ({result.length})
          </Button>
        )}
      />
      <Dialog
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        <DialogContent className="report-preview-dialog">
          <DialogHeader className="no-print">
            <DialogTitle>Print preview</DialogTitle>
            <DialogDescription>
              All matching records, in the current table sort order. Pagination
              does not limit this report.
            </DialogDescription>
          </DialogHeader>
          {reportContent}
          <div className="flex justify-end gap-2 no-print">
            <Button variant="outline" onClick={() => setPreview(null)}>
              Close preview
            </Button>
            <Button onClick={() => window.print()}>
              <Printer />
              Print report
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {preview &&
        createPortal(
          <div className="print-document">{reportContent}</div>,
          document.body,
        )}
    </>
  );
}
