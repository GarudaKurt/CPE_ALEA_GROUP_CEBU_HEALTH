import type { CatalogMedicine, MedicineType } from "../types/domain";

function item(id: string, name: string, type: MedicineType = "Unspecified"): CatalogMedicine {
  return {
    id, name, type,
    category: type === "Unspecified" ? "Unspecified" : "Oral medicines",
    unit: type === "Tablet" ? "tablets" : type === "Capsule" ? "capsules" : "units",
  };
}

// Explicit IDs are independent of list order. The old seed used MED-0001 through MED-0112.
export const medicineCatalog = [
  item("MED-0004", "Losartan 50 mg", "Tablet"),
  item("MED-0113", "Losartan 100 mg"),
  item("MED-0003", "Amlodipine 5 mg", "Tablet"),
  item("MED-0114", "Amlodipine 10 mg"),
  item("MED-0115", "Atorvastatin 40 mg"),
  item("MED-0022", "Omeprazole 40 mg", "Capsule"),
  item("MED-0116", "Aspirin (Philprin) 80 mg"),
  item("MED-0117", "Aspirin (Azper) 80 mg"),
  item("MED-0006", "Cetirizine 10 mg", "Tablet"),
  item("MED-0118", "Clopidogrel 75 mg"),
  item("MED-0119", "Multi Vita"),
  item("MED-0120", "Metformin Hydrochloride"),
];
