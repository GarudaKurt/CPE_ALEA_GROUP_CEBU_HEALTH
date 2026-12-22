"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  ChevronLeft,
  FileChartColumn,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftOpen,
  Settings,
  Users,
  ContactRound,
  Truck,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { DataProvider, useData } from "./data-provider";
import { DATABASE_VERSION } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetHeader,
  SheetDescription,
} from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmDialog } from "./shared";

const navigation = [
  { title: "Overview", path: "/dashboard", icon: LayoutDashboard },
  { title: "Medicine Inventory", path: "/dashboard/inventory", icon: Boxes },
  {
    title: "Applicant Management",
    path: "/dashboard/applicants",
    icon: ContactRound,
  },
  {
    title: "Medicine Distribution",
    path: "/dashboard/distribution",
    icon: Truck,
  },
  { title: "Reports", path: "/dashboard/reports", icon: FileChartColumn },
  { title: "User Management", path: "/dashboard/users", icon: Users },
  { title: "Settings", path: "/dashboard/settings", icon: Settings },
];

function Workspace({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const { db, error, reload, reset } = useData();
  function nav(compact = false) {
    return (
      <nav aria-label="Main navigation" className="dashboard-nav">
        {navigation.map(({ title, path: href, icon: NavIcon }, index) => (
          <div key={href}>
            {(index === 0 || index === 1 || href === "/dashboard/users") &&
              !compact && (
                <p className="nav-group-label">
                  {index === 0
                    ? "WORKSPACE"
                    : index === 1
                      ? "OPERATIONS"
                      : "ADMINISTRATION"}
                </p>
              )}
            <Link
              href={href}
              title={compact ? title : undefined}
              aria-current={path === href ? "page" : undefined}
              onClick={() => setMobile(false)}
            >
              <NavIcon size={20} />
              <span className={compact ? "sr-only" : ""}>{title}</span>
              {path === href && !compact && <span className="nav-active-dot" />}
            </Link>
          </div>
        ))}
      </nav>
    );
  }
  return (
    <div
      className={`dashboard-app${collapsed ? " dashboard-app--collapsed" : ""}`}
    >
      <a href="#workspace-content" className="skip-link">
        Skip to content
      </a>
      <aside className="dashboard-sidebar no-print">
        <div className="dashboard-brand">
          <HeartPulse size={28} />
          <div>
            <strong>Cebu Health</strong>
            <span>CITY HEALTH DEPARTMENT</span>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <PanelLeftOpen /> : <ChevronLeft />}
          </Button>
        </div>
        {nav(collapsed)}
        <div className="sidebar-bottom">
          <span className="workspace-avatar">CH</span>
          <div>
            <strong>{db?.preferences.displayName ?? "Department team"}</strong>
            <span>Demo workspace</span>
          </div>
          <Button asChild variant="ghost" size="icon-sm">
            <Link href="/login" aria-label="Return to login">
              <LogOut />
            </Link>
          </Button>
        </div>
      </aside>
      <div className="dashboard-main">
        <header className="workspace-header no-print">
          <div className="flex items-center gap-3">
            <Button
              className="mobile-menu"
              variant="outline"
              size="icon"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu />
            </Button>
            <span className="header-breadcrumb">
              Workspace <span>/</span>{" "}
              <strong>
                {navigation.find((item) => item.path === path)?.title ??
                  "Overview"}
              </strong>
            </span>
          </div>
          <div className="header-status">
            <span className="live-dot" />
            Demo data
            <span className="header-divider" />
            <ShieldCheck size={15} />
            <span>Cebu City, PH</span>
          </div>
        </header>
        <main id="workspace-content" className="workspace-content">
          {error ? (
            <div className="workspace-error" role="alert">
              <Activity />
              <h1>We couldn&apos;t load this workspace</h1>
              <p>{error}</p>
              <div className="flex justify-center gap-3">
                <Button onClick={() => void reload()}>Retry</Button>
                <Button variant="outline" onClick={() => setResetOpen(true)}>
                  Reset demo data
                </Button>
              </div>
            </div>
          ) : !db ? (
            <div
              className="space-y-6"
              role="status"
              aria-label="Loading dashboard"
            >
              <Skeleton className="h-14 w-72" />
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                {[1, 2, 3].map((n) => (
                  <Skeleton className="h-36" key={n} />
                ))}
              </div>
              <Skeleton className="h-96 w-full" />
            </div>
          ) : (
            children
          )}
        </main>
        <footer className="workspace-footer no-print">
          <span>© 2026 Cebu City Health Department</span>
          <span>
            Fictional records · Front-end demonstration{" "}
            <ArrowUpRight size={12} />
          </span>
        </footer>
      </div>
      <Sheet open={mobile} onOpenChange={setMobile}>
        <SheetContent side="left" className="mobile-nav-sheet">
          <SheetHeader>
            <SheetTitle>Cebu Health</SheetTitle>
            <SheetDescription>Department workspace navigation</SheetDescription>
          </SheetHeader>
          {nav()}
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset demonstration data?"
        description="This removes your locally saved edits and restores all fictional seed records."
        confirmLabel="Reset demo"
        destructive
        onConfirm={async () => {
          try {
            await reset();
            toast.success("Demo data restored");
          } catch {
            toast.error(
              "Browser storage is unavailable. Enable local storage and retry.",
            );
          }
        }}
      />
      <Toaster theme="light" richColors closeButton />
    </div>
  );
}
export function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <DataProvider key={DATABASE_VERSION}>
      <Workspace>{children}</Workspace>
    </DataProvider>
  );
}
