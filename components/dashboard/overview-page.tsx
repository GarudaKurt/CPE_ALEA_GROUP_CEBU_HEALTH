"use client";

import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpRight,
  Boxes,
  CircleAlert,
  CircleOff,
  Pill,
  Users,
  Plus,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useData } from "./data-provider";
import { PageHeading, StatusBadge } from "./shared";
import { historicalMedicines, summary, stockStatus } from "@/lib/data/selectors";
import { dateTime, number } from "@/lib/format";

export function OverviewPage() {
  const { db } = useData();
  if (!db) return null;
  const medicinesForHistory = historicalMedicines(db);
  const stats = summary(db);
  const cards = [
    {
      label: "Medicine types",
      value: stats.types,
      icon: Pill,
      detail: `${db.medicines.length} medicines in the catalog`,
    },
    {
      label: "Available stock",
      value: stats.stock,
      icon: Boxes,
      detail: "Total units across all medicines",
    },
    {
      label: "Low stock medicines",
      value: stats.low,
      icon: CircleAlert,
      detail: "At or below reorder threshold",
      tone: "amber",
    },
    {
      label: "Out of stock",
      value: stats.out,
      icon: CircleOff,
      detail: "Medicines requiring replenishment",
      tone: "red",
    },
    {
      label: "Registered users",
      value: stats.users,
      icon: Users,
      detail: `${db.users.filter((u) => u.status === "Active").length} active department accounts`,
    },
    {
      label: "Medicines distributed",
      value: stats.distributed,
      icon: ArrowDownToLine,
      detail: `${db.distributions.length} distribution transactions`,
    },
  ];
  const recent = [...db.activities]
    .sort(
      (a, b) =>
        b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id),
    )
    .slice(0, 10);
  const attention = db.medicines
    .filter((m) => m.stock <= m.lowStockThreshold)
    .slice(0, 4);
  return (
    <>
      <PageHeading
        title="Overview"
        description="A clear view of your department’s medicines, supplies, and people."
        actions={
          <Button asChild>
            <Link href="/dashboard/inventory">
              <Plus />
              Manage medicines
            </Link>
          </Button>
        }
      />
      <div className="summary-grid">
        {cards.filter(card => (card.label !== "Registered users" || db.permissions.admin) && (card.label !== "Medicines distributed" || db.permissions.health)).map(({ label, value, icon: StatIcon, detail, tone }) => (
          <Card
            key={label}
            className={`summary-card${tone ? ` summary-card--${tone}` : ""}`}
          >
            <CardContent>
              <div className="summary-card-label">
                <span className="summary-icon">
                  <StatIcon size={21} />
                </span>
                <span>{label}</span>
              </div>
              <strong className="summary-number">{number(value)}</strong>
              <p>{detail}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="overview-panels">
        <section className="dashboard-card">
          <div className="card-heading">
            <div>
              <h2>Stock needs attention</h2>
              <p>Keep essential supplies ready for your community.</p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/inventory">
                View inventory <ArrowUpRight />
              </Link>
            </Button>
          </div>
          <div className="attention-grid">
            {attention.length ? (
              attention.map((medicine) => (
                <div className="attention-item" key={medicine.id}>
                  <span className="medicine-icon">
                    <Pill size={18} />
                  </span>
                  <div>
                    <strong>{medicine.name}</strong>
                    <span>
                      {medicine.id} · {medicine.type}
                    </span>
                  </div>
                  <StatusBadge
                    status={stockStatus(
                      medicine.stock,
                      medicine.lowStockThreshold,
                    )}
                  />
                </div>
              ))
            ) : (
              <p className="p-6 text-muted-foreground">
                {db.medicines.length ? "All medicines are above their stock thresholds." : "No inventory records yet."}
              </p>
            )}
          </div>
        </section>
      </div>
      {db.permissions.health && <section className="dashboard-card">
        <div className="card-heading">
          <div>
            <h2>Recent inventory activity</h2>
            <p>The 10 most recent stock records across your workspace.</p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/inventory">
              View all <ArrowUpRight />
            </Link>
          </Button>
        </div>
        <Table>
          <caption className="sr-only">
            Ten most recent inventory activities
          </caption>
          <TableHeader>
            <TableRow>
              <TableHead>Medicine</TableHead>
              <TableHead>Activity</TableHead>
              <TableHead>Change</TableHead>
              <TableHead>Balance after activity</TableHead>
              <TableHead>Date & time (PHT)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!recent.length && <TableRow><TableCell colSpan={5}>No inventory activity recorded yet.</TableCell></TableRow>}
            {recent.map((row) => {
              const medicine = medicinesForHistory.find(
                (m) => m.id === row.medicineId,
              )!;
              return (
                <TableRow key={row.id}>
                  <TableCell>
                    <strong className="table-primary">{medicine.name}</strong>
                    <span className="table-secondary">{medicine.id}</span>
                  </TableCell>
                  <TableCell>{row.action}</TableCell>
                  <TableCell
                    className={
                      row.delta >= 0 ? "text-primary" : "text-destructive"
                    }
                  >
                    {row.delta > 0 ? "+" : ""}
                    {number(row.delta)}
                  </TableCell>
                  <TableCell>{number(row.balance)}</TableCell>
                  <TableCell>{dateTime(row.occurredAt)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>}
    </>
  );
}
