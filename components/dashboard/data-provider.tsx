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
  MockDatabase,
} from "@/types/domain";
import { LocalRepository, type DataRepository } from "@/lib/data/repository";
import { applyCommand } from "@/lib/data/operations";

type DataContextValue = {
  db: MockDatabase | null;
  error: string;
  execute: (command: Command) => Promise<void>;
  saveApplicant: (input: ApplicantInput, id?: string) => Promise<Applicant>;
  reload: () => Promise<void>;
  reset: () => Promise<void>;
};
const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({
  children,
  repository,
}: {
  children: ReactNode;
  repository?: DataRepository;
}) {
  const [repo] = useState(() => repository ?? new LocalRepository());
  const [db, setDb] = useState<MockDatabase | null>(null);
  const current = useRef<MockDatabase | null>(null);
  const busy = useRef(false);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const loaded = await repo.load();
      current.current = loaded;
      setDb(loaded);
      setError("");
    } catch {
      setError(
        "Saved demo data could not be loaded. Browser storage may be unavailable or the saved data is invalid. Retry or reset the demo.",
      );
    }
  }, [repo]);
  useEffect(() => {
    let cancelled = false;
    repo
      .load()
      .then((loaded) => {
        if (!cancelled) {
          current.current = loaded;
          setDb(loaded);
          setError("");
        }
      })
      .catch(() => {
        if (!cancelled)
          setError(
            "Saved demo data could not be loaded. Browser storage may be unavailable or the saved data is invalid. Retry or reset the demo.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [repo]);
  const commit = useCallback(
    async (command: Command) => {
      if (!current.current || busy.current)
        throw new Error("Another update is in progress. Please try again.");
      busy.current = true;
      try {
        const next = applyCommand(current.current, command);
        await repo.save(next, current.current.revision);
        current.current = next;
        setDb(next);
        return next;
      } finally {
        busy.current = false;
      }
    },
    [repo],
  );
  const execute = useCallback(
    async (command: Command) => {
      await commit(command);
    },
    [commit],
  );
  const saveApplicant = useCallback(
    async (input: ApplicantInput, id?: string) => {
      const next = await commit({ kind: "save-applicant", input, id });
      return (
        id
          ? next.applicants.find((person) => person.id === id)
          : next.applicants.at(-1)
      )!;
    },
    [commit],
  );
  const reset = useCallback(async () => {
    const next = await repo.reset();
    current.current = next;
    setDb(next);
    setError("");
  }, [repo]);
  return (
    <DataContext.Provider
      value={{ db, error, execute, saveApplicant, reload, reset }}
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
