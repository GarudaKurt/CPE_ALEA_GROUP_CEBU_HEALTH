import { z } from "zod";
import type { Command } from "@/types/domain";
import { databaseSchema } from "@/lib/data/schemas";
import { supabase } from "./client";

const snapshot = databaseSchema.extend({ permissions: z.object({ admin: z.boolean(), health: z.boolean() }) });
export type Workspace = z.infer<typeof snapshot>;

// Postgres emits UTC offsets; workspace forms use ISO UTC with a Z suffix.
function normalizeTimestamps(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeTimestamps);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key, key.endsWith("At") && typeof item === "string" ? new Date(item).toISOString() : normalizeTimestamps(item),
  ]));
}

export async function readWorkspace(): Promise<Workspace> {
  const { data, error } = await supabase().rpc("workspace_snapshot");
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Your account requires approval from a department administrator.");
  return snapshot.parse(normalizeTimestamps(data));
}

export async function writeCommand(command: Command, revision: number): Promise<string> {
  const { data, error } = await supabase().rpc("workspace_command", { command, expected_revision: revision });
  if (error) {
    if (error.code === "23505") throw new Error("A matching record already exists. Check the details before saving.");
    if (error.code === "23514" || error.code === "23502") throw new Error("Check the required fields, dates and quantities.");
    throw new Error(error.message);
  }
  return data;
}
