import { medicineCatalog } from "../../data/medicine-catalog";
import type { CatalogMedicine, Medicine, MockDatabase } from "../../types/domain";

export function medicineNameKey(name: string) {
  return name.normalize("NFKC").trim().toLowerCase()
    .replace(/\s+/g, " ").replace(/(\d)\s*mg\b/g, "$1 mg");
}

export function historicalMedicines(db: MockDatabase) {
  return [...db.medicines, ...db.archivedMedicines];
}

// Catalog identities survive deletion of an inventory row. During migration prefer
// the ID already used for this product, including IDs assigned by older browsers.
export function resolveCatalog(
  inventory: Medicine[],
  archived: Medicine[],
  entries: CatalogMedicine[] = medicineCatalog,
): CatalogMedicine[] {
  const usedIds = new Set([...inventory, ...archived].map(m => m.id));
  const reservedIds = new Set(entries.map(entry => entry.id));
  return entries.map(entry => {
    const candidates = inventory.filter(m => medicineNameKey(m.name) === medicineNameKey(entry.name));
    const compatible = candidates.filter(m => entry.type === "Unspecified" || m.type === entry.type);
    const match = candidates.find(m => m.id === entry.id) ??
      (compatible.length === 1 ? compatible[0] : undefined);
    if (match) {
      const { id, type, category, unit } = match;
      return { ...entry, id, type, category, unit };
    }
    let id = entry.id;
    for (let suffix = 1; usedIds.has(id) || (id !== entry.id && reservedIds.has(id)); suffix++)
      id = `${entry.id}-${suffix}`;
    usedIds.add(id);
    return { ...entry, id };
  });
}

export function reconcileMedicines(saved: Medicine[], now: string) {
  const catalog = resolveCatalog(saved, []);
  const activeIds = new Set(catalog.map(entry => entry.id));
  const medicines = catalog.map(entry => {
    const match = saved.find(m => m.id === entry.id);
    if (match) return { ...match, name: entry.name };
    return {
      ...entry, stock: 0, lowStockThreshold: 50,
      addedAt: now, updatedAt: now, outOfStockAt: now,
    };
  });
  return { medicineCatalog: catalog, medicines, archivedMedicines: saved.filter(m => !activeIds.has(m.id)) };
}
