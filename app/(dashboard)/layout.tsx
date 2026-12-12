import { Suspense } from "react";
import { DashboardShell } from "@/components/dashboard/shell";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p className="p-8">Loading workspace…</p>}><DashboardShell>{children}</DashboardShell></Suspense>;
}
