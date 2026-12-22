"use client";

import { useMemo, useState } from "react";
import { Plus, UserRoundCheck, UserRoundX } from "lucide-react";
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
import { userSchema } from "@/lib/data/schemas";
import { dateTime } from "@/lib/format";
import { USER_ROLES, type RegisteredUser } from "@/types/domain";

const fields: FormField[] = [
  { name: "fullName", label: "Full name", required: true },
  { name: "email", label: "Email address", type: "email", required: true },
  {
    name: "role",
    label: "Assigned role",
    type: "select",
    required: true,
    options: USER_ROLES.map((value) => ({ value, label: value })),
  },
  {
    name: "status",
    label: "Account status",
    type: "select",
    required: true,
    options: ["Active", "Inactive"].map((value) => ({ value, label: value })),
  },
];
export function UsersPage() {
  const { db, execute } = useData();
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [editor, setEditor] = useState<{
    mode: "add" | "edit" | "view";
    record?: RegisteredUser;
  } | null>(null);
  const [confirm, setConfirm] = useState<{
    kind: "delete" | "toggle";
    record: RegisteredUser;
  } | null>(null);
  const columns = useMemo<ColumnDef<RegisteredUser>[]>(
    () => [
      { accessorKey: "id", header: "User ID" },
      {
        accessorKey: "fullName",
        header: "Full name",
        cell: ({ getValue }) => (
          <strong className="table-primary">{getValue<string>()}</strong>
        ),
      },
      { accessorKey: "email", header: "Email address" },
      { accessorKey: "role", header: "Assigned role" },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusBadge status={getValue<string>()} />,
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
          <div className="record-actions">
            <RecordActions
              onView={() => setEditor({ mode: "view", record: row.original })}
              onEdit={() => setEditor({ mode: "edit", record: row.original })}
              onDelete={() =>
                setConfirm({ kind: "delete", record: row.original })
              }
            />
            <Button
              variant="ghost"
              size="icon-sm"
              title={
                row.original.status === "Active"
                  ? "Deactivate account"
                  : "Activate account"
              }
              aria-label={
                row.original.status === "Active"
                  ? "Deactivate account"
                  : "Activate account"
              }
              onClick={() =>
                setConfirm({ kind: "toggle", record: row.original })
              }
            >
              {row.original.status === "Active" ? (
                <UserRoundX />
              ) : (
                <UserRoundCheck />
              )}
            </Button>
          </div>
        ),
      },
    ],
    [],
  );
  if (!db) return null;
  const record = editor?.record;
  return (
    <>
      <PageHeading
        title="User Management"
        description="Manage your department’s team and account information."
        actions={
          <Button onClick={() => setEditor({ mode: "add" })}>
            <Plus />
            Register user
          </Button>
        }
      />
      <div className="section-summary">
        <span>
          <strong>{db.users.length}</strong> registered users
        </span>
        <span>
          <strong>
            {db.users.filter((u) => u.status === "Active").length}
          </strong>{" "}
          active accounts
        </span>
        <span>Two department roles</span>
      </div>
      <DataTable
        key={`${role}-${status}`}
        columns={columns}
        data={db.users.filter(
          (u) =>
            (role === "all" || u.role === role) &&
            (status === "all" || u.status === status),
        )}
        caption="Registered users"
        searchPlaceholder="Search name, email, or user ID…"
        filters={
          <>
            <FilterSelect
              label="Assigned role"
              allLabel="All roles"
              value={role}
              onChange={setRole}
              options={USER_ROLES.map((value) => ({ value, label: value }))}
            />
            <FilterSelect
              label="Account status"
              allLabel="All account statuses"
              value={status}
              onChange={setStatus}
              options={["Active", "Inactive"].map((value) => ({
                value,
                label: value,
              }))}
            />
          </>
        }
      />
      {editor && editor.mode !== "view" && (
        <FormSheet
          title={record ? "Edit user" : "Register user"}
          fields={fields}
          defaults={
            record
              ? { ...record }
              : {
                  fullName: "",
                  email: "",
                  role: "City Health Worker",
                  status: "Active",
                }
          }
          description="Register personnel using their sign-in email. They must create and verify their own password account."
          schema={userSchema}
          onSave={async (values) =>
            execute({
              kind: "save-user",
              id: record?.id,
              input: userSchema.parse(values),
            })
          }
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.mode === "view" && record && (
        <DetailSheet
          title="Account details"
          onClose={() => setEditor(null)}
          entries={[
            ["User ID", record.id],
            ["Full name", record.fullName],
            ["Email", record.email],
            ["Role", record.role],
            ["Status", record.status],
            ["Registered", dateTime(record.registeredAt)],
          ]}
        />
      )}
      <ConfirmDialog
        open={Boolean(confirm)}
        title={
          confirm?.kind === "delete"
            ? "Delete user?"
            : `${confirm?.record.status === "Active" ? "Deactivate" : "Activate"} account?`
        }
        description={
          confirm?.kind === "delete"
            ? "This removes the personnel record and its access to this workspace."
            : "Inactive accounts lose access to department records."
        }
        confirmLabel={
          confirm?.kind === "delete" ? "Delete user" : "Update status"
        }
        destructive={
          confirm?.kind === "delete" || confirm?.record.status === "Active"
        }
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          try {
            await execute(
              confirm.kind === "delete"
                ? { kind: "delete-user", id: confirm.record.id }
                : {
                    kind: "save-user",
                    id: confirm.record.id,
                    input: {
                      ...confirm.record,
                      status:
                        confirm.record.status === "Active"
                          ? "Inactive"
                          : "Active",
                    },
                  },
            );
            toast.success("User updated");
          } catch (error) {
            toast.error((error as Error).message);
          }
        }}
      />
    </>
  );
}
