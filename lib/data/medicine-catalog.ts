import { medicineCatalog } from "../../data/medicine-catalog";
import type { Medicine, MockDatabase } from "../../types/domain";

export function medicineNameKey(name: string) {
  return name.normalize("NFKC").trim().toLowerCase()
    .replace(/\s+/g, " ").replace(/(\d)\s*mg\b/g, "$1 mg");
}

export function historicalMedicines(db: MockDatabase) {
  return [...db.medicines, ...db.archivedMedicines];
}

export function reconcileMedicines(saved: Medicine[], now: string) {
  const usedIds = new Set(saved.map(m => m.id));
  const retained = new Set<string>();
  const medicines = medicineCatalog.map(entry => {
    const candidates = saved.filter(m => medicineNameKey(m.name) === medicineNameKey(entry.name) &&
      (entry.type === "Unspecified" || m.type === entry.type));
    const match = candidates.find(m => m.id === entry.id) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    if (match) {
      retained.add(match.id);
      return { ...match, name: entry.name };
    }
    // A legacy user may have renamed an item or imported a conflicting ID.
    // Leave its ID and ledger together and allocate a separate catalog identity.
    let id = entry.id;
    for (let suffix = 1; usedIds.has(id); suffix++) id = `${entry.id}-${suffix}`;
    usedIds.add(id);
    return {
      ...entry, id, stock: 0, lowStockThreshold: 50,
      addedAt: now, updatedAt: now, outOfStockAt: now,
    };
  });
  return { medicines, archivedMedicines: saved.filter(m => !retained.has(m.id)) };
}
