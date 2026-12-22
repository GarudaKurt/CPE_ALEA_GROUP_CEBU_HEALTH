"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Applicant,
  ApplicantInput,
  Command,
} from "@/types/domain";
import { supabase } from "@/lib/supabase/client";
import { readWorkspace, writeCommand, type Workspace } from "@/lib/supabase/workspace";

type DataContextValue = {
  db: Workspace | null;
  error: string;
  execute: (command: Command) => Promise<void>;
  saveApplicant: (input: ApplicantInput, id?: string) => Promise<Applicant>;
  reload: () => Promise<void>;
  logout: () => Promise<void>;
};
const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Workspace | null>(null);
  const current = useRef<Workspace | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const next = await readWorkspace();
      if (ticket !== generation.current) return;
      current.current = next;
      setDb(next);
      setError("");
    } catch (cause) {
      if (ticket !== generation.current) return;
      current.current = null;
      setDb(null);
      setError(cause instanceof Error ? cause.message : "Unable to load the department workspace.");
    }
  }, []);
  useEffect(() => {
    const invalidateReads = () => { generation.current++; };
    let client;
    try { client = supabase(); }
    catch (cause) { const timer = setTimeout(() => setError((cause as Error).message), 0); return () => clearTimeout(timer); }
    let identity: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let checking = false;
    let disposed = false;
    const refreshIfChanged = async () => {
      const previous = current.current;
      // Keep the revision attached to an open editor until the draft is submitted.
      const canRefresh = () => !disposed && !busy.current && !document.hidden
        && !document.querySelector('[role="dialog"], [role="alertdialog"]');
      if (!previous || checking || !canRefresh()) return;
      checking = true;
      try {
        const { data: state, error } = await client
          .from("workspace_revision").select("revision").eq("singleton", true).maybeSingle();
        if (previous === current.current && canRefresh() && (error || state?.revision !== previous.revision)) {
          await reload();
        }
      } finally { checking = false; }
    };
    const refresh = () => { void refreshIfChanged(); };
    const interval = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (!session) {
        invalidateReads();
        current.current = null;
        setDb(null);
        window.location.replace("/login");
      } else if (identity !== session.user.id || event === "TOKEN_REFRESHED") {
        if (identity !== session.user.id) {
          invalidateReads();
          current.current = null;
          setDb(null);
        }
        identity = session.user.id;
        clearTimeout(timer);
        timer = setTimeout(() => void reload(), 0);
      }
    });
    return () => {
      disposed = true;
      invalidateReads();
      clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      data.subscription.unsubscribe();
    };
  }, [reload]);
  const commit = async (command: Command) => {
    if (!current.current || busy.current) throw new Error("An update is in progress. Please retry.");
    busy.current = true;
    try {
      const id = await writeCommand(command, current.current.revision).catch(async cause => {
        // Reconcile an optimistic conflict or lost response before a manual retry.
        await reload();
        throw cause;
      });
      await reload();
      if (!current.current) throw new Error("Saved. Refresh the workspace to see the updated records.");
      return id;
    } finally { busy.current = false; }
  };
  const execute = async (command: Command) => { await commit(command); };
  const saveApplicant = async (input: ApplicantInput, id?: string) => {
    const saved = await commit({ kind: "save-applicant", input, id });
    const person = current.current?.applicants.find(row => row.id === saved);
    if (!person) throw new Error("Applicant saved. Refresh to view the registration.");
    return person;
  };
  const logout = async () => {
    const { error } = await supabase().auth.signOut({ scope: "local" });
    if (error) throw error;
    window.location.replace("/login");
  };
  return (
    <DataContext.Provider
      value={{ db, error, execute, saveApplicant, reload, logout }}
    >
      {children}
    </DataContext.Provider>
  );
}
export function useData() {
  const context = useContext(DataContext);
  if (!context) throw new Error("DataProvider is required.");
  return context;
}
