"use client";

import { useState } from "react";
import { Database, Pencil, RotateCcw, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useData } from "./data-provider";
import { ConfirmDialog, PageHeading } from "./shared";
import { FormSheet } from "./form-sheet";
import { preferencesSchema } from "@/lib/data/schemas";

export function SettingsPage() {
  const { db, execute, reset } = useData();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (!db) return null;
  return (
    <>
      <PageHeading
        title="Settings"
        description="Personalize this workspace and manage locally saved demonstration data."
      />
      <div className="settings-grid">
        <section className="dashboard-card">
          <div className="card-heading">
            <div>
              <h2>
                <Settings2 size={19} />
                Workspace preferences
              </h2>
              <p>Your profile label and table defaults.</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(true)}
            >
              <Pencil />
              Edit
            </Button>
          </div>
          <dl className="settings-details">
            <div>
              <dt>Display name</dt>
              <dd>{db.preferences.displayName}</dd>
            </div>
            <div>
              <dt>Email address</dt>
              <dd>{db.preferences.email}</dd>
            </div>
            <div>
              <dt>Default rows per page</dt>
              <dd>
                {db.preferences.defaultPageSize === "all"
                  ? "All rows"
                  : db.preferences.defaultPageSize}
              </dd>
            </div>
            <div>
              <dt>Compact table rows</dt>
              <dd>{db.preferences.compactRows ? "Enabled" : "Disabled"}</dd>
            </div>
          </dl>
        </section>
        <section className="dashboard-card">
          <div className="card-heading">
            <div>
              <h2>
                <Database size={19} />
                Demo data
              </h2>
              <p>Changes are saved in this browser.</p>
            </div>
          </div>
          <div className="demo-data-details">
            <p>
              {db.medicines.length} medicines · {db.distributions.length}{" "}
              distributions · {db.users.length} users · {db.applicants.length}{" "}
              applicants · {db.activities.length} stock activities
            </p>
            <p>
              Fictional personal and healthcare records. Medicine types
              represent dosage forms. Quantities are inventory units, not dosing
              instructions.
            </p>
            <Button
              variant="outline"
              className="text-destructive"
              onClick={() => setConfirm(true)}
            >
              <RotateCcw />
              Reset demo data
            </Button>
          </div>
        </section>
      </div>
      {editing && (
        <FormSheet
          title="Edit workspace preferences"
          schema={preferencesSchema}
          defaults={{ ...db.preferences }}
          fields={[
            { name: "displayName", label: "Display name", required: true },
            {
              name: "email",
              label: "Email address",
              type: "email",
              required: true,
            },
            {
              name: "defaultPageSize",
              label: "Default rows per page",
              type: "select",
              options: ["10", "20", "30", "50", "all"].map((value) => ({
                value,
                label: value === "all" ? "All rows" : value,
              })),
              hint: "Applied when you next open a table.",
            },
            {
              name: "compactRows",
              label: "Use compact table rows",
              type: "checkbox",
            },
          ]}
          onSave={async (values) =>
            execute({
              kind: "preferences",
              input: preferencesSchema.parse(values),
            })
          }
          onClose={() => setEditing(false)}
        />
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Restore the initial mock datasets?"
        description="All local registrations, edits, and stock changes will be replaced by the original fictional records."
        destructive
        confirmLabel="Reset demo data"
        onConfirm={async () => {
          try {
            await reset();
            toast.success("Demo data restored");
          } catch {
            toast.error("Reset failed. Check browser storage permissions.");
          }
        }}
      />
    </>
  );
}
