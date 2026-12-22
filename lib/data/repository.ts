import type { MockDatabase } from "../../types/domain";
import { createMockDatabase } from "../../data/mock/seed";
import { migrateDatabase } from "./migrations";

export interface DataRepository {
  load(): Promise<MockDatabase>;
  save(database: MockDatabase, expectedRevision: number): Promise<void>;
  reset(): Promise<MockDatabase>;
}
export const STORAGE_KEY = "cebu-health-demo-v1";

/** Single persistence boundary. An API implementation can provide the same interface. */
export class LocalRepository implements DataRepository {
  async load() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const loaded = migrateDatabase(saved);
      // Earlier demo directories omitted Quiot, which appears on the paper form.
      const missingQuiot = !loaded.barangays.some(b => b.name.toLowerCase() === "quiot");
      if (missingQuiot) loaded.barangays.push({ id: "BRG-QUIOT", name: "Quiot" });
      if (missingQuiot || saved.revision !== loaded.revision) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(loaded));
      }
      return loaded;
    }
    const db = createMockDatabase();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return db;
  }
  async save(db: MockDatabase, expectedRevision: number) {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current && JSON.parse(current).revision !== expectedRevision)
      throw new Error("Data changed in another tab. Reload before saving.");
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }
  async reset() {
    const db = createMockDatabase();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return db;
  }
}
