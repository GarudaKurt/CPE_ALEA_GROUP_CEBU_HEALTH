"use client";

import { useState, type ReactNode } from "react";
import {
  Loader2,
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
} from "lucide-react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type FilterFn,
  type SortingState,
} from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { number } from "@/lib/format";
import { useData } from "./data-provider";

export function PageHeading({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <p className="section-eyebrow">CEBU CITY HEALTH DEPARTMENT</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="page-actions">{actions}</div>
    </div>
  );
}
export function StatusBadge({ status }: { status: string }) {
  const tone = ["Available", "Active", "Consumed"].includes(status)
    ? "good"
    : status === "Low Stock" || status === "Pending"
      ? "warning"
      : "neutral";
  return (
    <Badge variant="outline" className={`status-badge status-badge--${tone}`}>
      <span className="status-dot" />
      {status}
    </Badge>
  );
}
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
  allowAll = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  allLabel?: string;
  allowAll?: boolean;
}) {
  return (
    <div className="filter-select">
      <Label className="sr-only">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          {allowAll && <SelectItem value="all">{allLabel}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
export function ConfirmDialog({
  open,
  title,
  description,
  onClose,
  onConfirm,
  confirmLabel = "Confirm",
  destructive = false,
}: {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  confirmLabel?: string;
  destructive?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Loader2 className="animate-spin" />}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DataTable<T>({
  data,
  columns,
  filters,
  searchPlaceholder = "Search records…",
  initialSorting = [],
  defaultSize,
  caption = "Records",
  toolbarAction,
  globalFilterFn,
}: {
  data: T[];
  columns: ColumnDef<T>[];
  filters?: ReactNode;
  searchPlaceholder?: string;
  initialSorting?: SortingState;
  defaultSize?: string;
  caption?: string;
  toolbarAction?: (rows: T[]) => ReactNode;
  globalFilterFn?: FilterFn<T>;
}) {
  const { db } = useData();
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [globalFilter, setGlobalFilter] = useState("");
  const initialSize = defaultSize ?? db?.preferences.defaultPageSize ?? "10";
  const [size, setSize] = useState(initialSize);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize:
      initialSize === "all" ? Math.max(data.length, 1) : Number(initialSize),
  });
  // TanStack owns row models, sorting, filtering, and automatic page resets when source data changes.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      globalFilter,
      pagination:
        size === "all"
          ? { pageIndex: 0, pageSize: Math.max(data.length, 1) }
          : pagination,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: globalFilterFn ?? "auto",
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: true,
  });
  const total = table.getFilteredRowModel().rows.length;
  const current = table.getState().pagination;
  const start = total ? current.pageIndex * current.pageSize + 1 : 0;
  const end = Math.min(start + current.pageSize - 1, total);
  return (
    <div
      className={`data-panel${db?.preferences.compactRows ? " data-panel--compact" : ""}`}
    >
      <div className="table-toolbar">
        <div className="search-input">
          <Search size={17} />
          <Input
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            value={globalFilter}
            onChange={(event) => {
              setGlobalFilter(event.target.value);
              table.setPageIndex(0);
            }}
          />
        </div>
        <div className="table-filters">
          {filters}
          {toolbarAction?.(
            table.getSortedRowModel().rows.map((r) => r.original),
          )}
        </div>
      </div>
      <Table>
        <caption className="sr-only">{caption}</caption>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  aria-sort={
                    header.column.getIsSorted() === "asc"
                      ? "ascending"
                      : header.column.getIsSorted() === "desc"
                        ? "descending"
                        : undefined
                  }
                >
                  {header.isPlaceholder ? null : header.column.getCanSort() ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="sort-button"
                      onClick={header.column.getToggleSortingHandler()}
                    >
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                      <ArrowUpDown size={12} />
                    </Button>
                  ) : (
                    flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={columns.length}>
                <div className="empty-state">
                  <Inbox />
                  <strong>{globalFilter.trim() ? "No matching records" : "No records to display"}</strong>
                  {globalFilter.trim() && <p>Try another search or adjust your filters.</p>}
                </div>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <div className="table-pagination">
        <span>
          Showing {number(start)}–{number(Math.max(0, end))} of {number(total)}{" "}
          records
        </span>
        <div className="pagination-controls">
          <span className="rows-label">Rows per page</span>
          <FilterSelect
            label="Rows per page"
            allowAll={false}
            value={size}
            onChange={(value) => {
              setSize(value);
              setPagination({
                pageIndex: 0,
                pageSize:
                  value === "all" ? Math.max(data.length, 1) : Number(value),
              });
            }}
            options={["10", "20", "30", "50", "all"].map((value) => ({
              value,
              label: value === "all" ? "All" : value,
            }))}
          />
          <span>
            Page {total ? current.pageIndex + 1 : 1} of{" "}
            {Math.max(1, table.getPageCount())}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Previous page"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeft />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
