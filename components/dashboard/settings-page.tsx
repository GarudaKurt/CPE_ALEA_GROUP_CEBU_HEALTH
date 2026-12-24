"use client";

import { useState } from "react";
import { Database, Pencil, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useData } from "./data-provider";
import { PageHeading } from "./shared";
import { FormSheet } from "./form-sheet";
import { ArduinoSettings } from "./arduino-settings";
import { preferencesSchema } from "@/lib/data/schemas";

export function SettingsPage() {
  const { db, execute } = useData();
  const [editing, setEditing] = useState(false);
  if (!db) return null;
  return (
    <>
      <PageHeading
        title="Settings"
        description="Manage your personal workspace preferences."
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
                Department data
              </h2>
              <p>Records available to your account.</p>
            </div>
          </div>
          <div className="department-data-details">
            <p>
              {db.medicines.length} medicines
              {db.permissions.health && <> · {db.distributions.length} distributions · {db.applicants.length} applicants · {db.activities.length} stock activities</>}
              {db.permissions.admin && <> · {db.users.length} users</>}
            </p>
            <p>
              Medicine types
              represent dosage forms. Quantities are inventory units, not dosing
              instructions.
            </p>

          </div>
        </section>
        <ArduinoSettings />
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

    </>
  );
}
