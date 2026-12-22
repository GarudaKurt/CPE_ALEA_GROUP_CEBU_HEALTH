/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Exercise the real TypeScript domain modules without adding a test framework.
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
const { createMockDatabase } = require("../data/mock/seed.ts");
const {
  applyCommand,
  validateDatabase,
  stockStatus,
  summary,
} = require("../lib/data/operations.ts");
const { LocalRepository, STORAGE_KEY } = require("../lib/data/repository.ts");
const { migrateDatabase } = require("../lib/data/migrations.ts");
const { searchApplicants } = require("../lib/data/applicants.ts");
const { distributionRows } = require("../lib/data/selectors.ts");
const { applicantFullName } = require("../lib/applicant-name.ts");
const { applicantSchema } = require("../lib/data/schemas.ts");
const {
  createTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  getPaginationRowModel,
} = require("@tanstack/table-core");

// Stock and transactions belong to individual test scenarios, never to the live seed.
function stockedFixture() {
  const now = "2026-05-25T01:00:00.000Z";
  let db = createMockDatabase(now);
  for (const med of db.medicines.slice(0, 2)) {
    db = applyCommand(db, { kind: "stock", id: med.id, delta: 200, note: "Test delivery" }, now);
  }
  return applyCommand(db, { kind: "save-distribution", input: {
    medicineId: db.medicines[1].id, applicantId: db.applicants[0].id, quantity: 2,
    supplyNeeded: 2, distributedAt: now, consumedAt: null, notes: "",
  } }, now);
}

test("all page sizes, text search and sorting operate over the complete dataset", () => {
  const db = createMockDatabase();
  function table(pageSize, globalFilter = "") {
    return createTable({
      data: db.medicines,
      columns: [
        { accessorKey: "name" },
        { accessorKey: "id" },
        { accessorKey: "stock" },
      ],
      state: {
        pagination: { pageIndex: 0, pageSize },
        sorting: [{ id: "stock", desc: true }],
        globalFilter,
      },
      onStateChange: () => {},
      renderFallbackValue: null,
      getCoreRowModel: getCoreRowModel(),
      getFilteredRowModel: getFilteredRowModel(),
      getSortedRowModel: getSortedRowModel(),
      getPaginationRowModel: getPaginationRowModel(),
    });
  }
  for (const size of [10, 20, 30, 50, db.medicines.length]) {
    const grid = table(size);
    assert.equal(grid.getRowModel().rows.length, Math.min(size, db.medicines.length));
    assert.equal(grid.getPageCount(), Math.ceil(db.medicines.length / size));
    assert.equal(
      grid.getRowModel().rows[0].original.stock,
      Math.max(...db.medicines.map((m) => m.stock)),
    );
  }
  const found = table(10, "losartan");
  assert.equal(found.getFilteredRowModel().rows.length, 2);
  assert.ok(
    found
      .getRowModel()
      .rows.every((row) =>
        row.original.name.toLowerCase().includes("losartan"),
      ),
  );
  assert.equal(table(10, "no such medicine").getRowModel().rows.length, 0);
});

test("seed counts, IDs, fictional emails, foreign keys, chronological dates and stock ledger", () => {
  const db = validateDatabase(createMockDatabase());
  assert.equal(db.medicines.length, 12);
  assert.equal(db.distributions.length, 0);
  assert.equal(db.users.length, 64);
  assert.equal(db.activities.length, 0);
  assert.equal(db.barangays.length, 25);
  assert.equal(db.medicineTypes.length, 8);
  assert.equal(db.applicants.length, 120);
  assert.deepEqual(createMockDatabase(db.medicines[0].addedAt), db);
  for (const person of [...db.users, ...db.applicants])
    assert.match(person.email, /@example\.com$/);
  for (const record of db.distributions) {
    const medicine = db.medicines.find((m) => m.id === record.medicineId);
    const person = db.applicants.find((p) => p.id === record.applicantId);
    assert.ok(record.distributedAt >= medicine.addedAt);
    assert.ok(record.distributedAt >= person.registeredAt);
    assert.ok(Date.parse(record.distributedAt) <= Date.now());
    if (record.consumedAt)
      assert.ok(
        record.consumedAt >= record.distributedAt &&
          Date.parse(record.consumedAt) <= Date.now(),
      );
  }
  for (const medicine of db.medicines) {
    let balance = 0;
    for (const activity of db.activities.filter(
      (a) => a.medicineId === medicine.id,
    )) {
      balance += activity.delta;
      assert.equal(balance, activity.balance);
      assert.ok(balance >= 0);
    }
    assert.equal(balance, medicine.stock);
  }
  assert.deepEqual(
    new Set(db.medicines.map((m) => stockStatus(m.stock, m.lowStockThreshold))),
    new Set(["Out of Stock"]),
  );
});

test("distribution create, correction across medicines, consumption, delete and atomic rejection", () => {
  const seed = stockedFixture();
  const medicine = seed.medicines.find((m) => m.stock > 100);
  const other = seed.medicines.find(
    (m) => m.id !== medicine.id && m.stock > 100,
  );
  const input = {
    medicineId: medicine.id,
    applicantId: seed.applicants[0].id,
    supplyNeeded: 10,
    quantity: 10,
    distributedAt: new Date().toISOString(),
    consumedAt: null,
    notes: "Test record",
  };
  const added = applyCommand(seed, { kind: "save-distribution", input });
  const row = added.distributions.at(-1);
  assert.equal(
    added.medicines.find((m) => m.id === medicine.id).stock,
    medicine.stock - 10,
  );
  assert.equal(summary(added).distributed, summary(seed).distributed + 10);
  const corrected = applyCommand(added, {
    kind: "save-distribution",
    id: row.id,
    input: {
      ...input,
      medicineId: other.id,
      quantity: 5,
      consumedAt: new Date().toISOString(),
    },
  });
  assert.equal(
    corrected.medicines.find((m) => m.id === medicine.id).stock,
    medicine.stock,
  );
  assert.equal(
    corrected.medicines.find((m) => m.id === other.id).stock,
    other.stock - 5,
  );
  validateDatabase(corrected);
  const removed = applyCommand(corrected, {
    kind: "delete-distribution",
    id: row.id,
  });
  assert.equal(summary(removed).stock, summary(seed).stock);
  assert.equal(summary(removed).distributed, summary(seed).distributed);
  const snapshot = structuredClone(added);
  assert.throws(
    () =>
      applyCommand(added, {
        kind: "save-distribution",
        id: row.id,
        input: { ...input, quantity: 100000, supplyNeeded: 100000 },
      }),
    /stock/,
  );
  assert.deepEqual(snapshot, added);
  assert.throws(() =>
    applyCommand(seed, {
      kind: "save-distribution",
      input: { ...input, applicantId: "missing" },
    }),
  );
  assert.throws(() =>
    applyCommand(seed, {
      kind: "save-distribution",
      input: { ...input, consumedAt: "2020-01-01T00:00:00.000Z" },
    }),
  );
});

test("catalog migration preserves matching IDs, resolves collisions and keeps historical items on their original ledger", () => {
  const old = stockedFixture();
  old.version = 3;
  delete old.archivedMedicines;
  // A dated transaction references this ID; its product must never be relabelled.
  old.medicines[1].name = "Metformin 500 mg";
  const manuallyAdded = { ...old.medicines[2], id: "MED-custom", name: "Losartan 100mg", type: "Tablet" };
  old.medicines.push(manuallyAdded);
  old.medicines.find(m => m.id === "MED-0119").name = "Multivitamins syrup";
  const upgraded = validateDatabase(migrateDatabase(old));
  assert.equal(upgraded.medicines.length, 12);
  assert.equal(upgraded.medicines.find(m => m.name === "Losartan 100 mg").id, "MED-custom");
  assert.equal(upgraded.medicines.find(m => m.name === "Losartan 50 mg").id, "MED-0004");
  assert.equal(upgraded.medicines.find(m => m.name === "Amlodipine 5 mg").id, "MED-0003");
  assert.equal(upgraded.medicines.find(m => m.name === "Omeprazole 40 mg").id, "MED-0022");
  assert.equal(upgraded.medicines.find(m => m.name === "Cetirizine 10 mg").id, "MED-0006");
  assert.notEqual(upgraded.medicines.find(m => m.name === "Multi Vita").id, "MED-0119");
  assert.ok(upgraded.medicines.some(m => m.name === "Metformin Hydrochloride"));
  assert.deepEqual(upgraded.distributions, old.distributions);
  assert.deepEqual(upgraded.activities, old.activities);
  assert.equal(distributionRows(upgraded)[0].medicineName, "Metformin 500 mg");
  assert.deepEqual(migrateDatabase(upgraded), upgraded);
  const row = old.distributions[0];
  assert.throws(() => applyCommand(upgraded, { kind: "save-distribution", input: row }));
  const corrected = applyCommand(upgraded, { kind: "save-distribution", id: row.id, input: { ...row, quantity: 1 } });
  assert.equal(validateDatabase(corrected).archivedMedicines.find(m => m.id === row.medicineId).stock, 199);
  assert.throws(() => applyCommand(upgraded, { kind: "save-medicine", input: { ...manuallyAdded, name: "LOSARTAN  100 mg" } }), /already/);
});

test("stock receipts use the persisted catalog ID, preserve metadata and recreate deleted inventory once", () => {
  const db = stockedFixture();
  const item = db.medicines[0];
  const input = { medicineId: item.id, quantity: 7, lowStockThreshold: 15 };
  const receive = (source, fields = input) => applyCommand(source, { kind: "receive-medicine", input: fields });
  const received = receive(db);
  assert.equal(received.medicines.length, db.medicines.length);
  assert.deepEqual(received.medicines[0], {
    ...item, stock: item.stock + 7, updatedAt: received.activities.at(-1).occurredAt, lowStockThreshold: 15,
  });
  assert.equal(received.activities.at(-1).medicineId, item.id);
  assert.equal(received.activities.at(-1).delta, 7);
  validateDatabase(received);
  const deleted = applyCommand(received, { kind: "delete-medicine", id: item.id });
  const reopened = validateDatabase(JSON.parse(JSON.stringify(deleted)));
  const restored = receive(reopened);
  assert.equal(restored.activities.at(-1).action, "Opening stock");
  assert.equal(restored.medicines.find(m => m.id === item.id).stock, 7);
  const second = validateDatabase(receive(restored));
  assert.equal(second.medicines.filter(m => m.id === item.id).length, 1);
  assert.equal(second.medicines.find(m => m.id === item.id).stock, 14);
  for (const patch of [
    { medicineId: "" }, { medicineId: "MED-not-listed" }, { quantity: 0 }, { quantity: -1 },
    { quantity: 1.5 }, { quantity: 10000000 }, { lowStockThreshold: 0 }, { name: "Custom product" },
  ]) assert.throws(() => receive(db, { ...input, ...patch }));
  assert.equal(db.medicines[0].stock, item.stock);
});

test("loading a current workspace missing its catalog repairs storage once and supports a stock receipt", async () => {
  const saved = stockedFixture();
  delete saved.medicineCatalog;
  let raw = JSON.stringify(saved);
  let writes = 0;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => raw,
    setItem: (_, value) => { raw = value; writes++; },
  } });
  try {
    const repo = new LocalRepository();
    const repaired = await repo.load();
    assert.equal(repaired.medicineCatalog.length, 12);
    assert.deepEqual(JSON.parse(raw), repaired);
    assert.deepEqual(repaired.medicines, saved.medicines);
    assert.deepEqual(repaired.distributions, saved.distributions);
    assert.deepEqual(repaired.activities, saved.activities);
    assert.equal(repaired.revision, saved.revision + 1);
    assert.deepEqual(await repo.load(), repaired);
    assert.equal(writes, 1);
    const medicineId = repaired.medicineCatalog[0].id;
    const next = applyCommand(repaired, { kind: "receive-medicine", input: {
      medicineId, quantity: 3, lowStockThreshold: 50,
    } });
    await repo.save(next, repaired.revision);
    assert.deepEqual(await repo.load(), next);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
});

test("version four populates the dropdown from saved identities and keeps missing inventory absent", () => {
  const old = stockedFixture();
  old.version = 4;
  delete old.medicineCatalog;
  const item = old.medicines.find(m => m.name === "Multi Vita");
  item.id = "MED-legacy-vitamins";
  const removed = old.medicines.find(m => m.name === "Metformin Hydrochloride");
  old.medicines = old.medicines.filter(m => m !== removed);
  old.archivedMedicines.push({ ...removed, name: "Old formulation" });
  const db = migrateDatabase(old);
  assert.deepEqual(db.medicines, old.medicines);
  assert.deepEqual(db.distributions, old.distributions);
  assert.deepEqual(db.activities, old.activities);
  assert.equal(db.medicineCatalog.find(m => m.name === "Multi Vita").id, item.id);
  const choice = db.medicineCatalog.find(m => m.name === "Metformin Hydrochloride");
  assert.notEqual(choice.id, removed.id);
  assert.throws(() => applyCommand(db, { kind: "receive-medicine", input: {
    medicineId: removed.id, quantity: 1, lowStockThreshold: 5,
  } }));
  assert.deepEqual(migrateDatabase(db), db);
});

test("stock transitions, audit balance, metadata, duplicate user protection and deletion", () => {
  const db = stockedFixture();
  const medicine = db.medicines[1];
  const empty = applyCommand(db, {
    kind: "stock",
    id: medicine.id,
    delta: -medicine.stock,
    note: "Count adjustment",
  });
  assert.equal(empty.medicines[1].stock, 0);
  assert.ok(empty.medicines[1].outOfStockAt);
  const replenished = applyCommand(empty, {
    kind: "stock",
    id: medicine.id,
    delta: 20,
    note: "Received supply",
  });
  assert.equal(stockStatus(replenished.medicines[1].stock, 50), "Low Stock");
  assert.equal(replenished.medicines[1].outOfStockAt, null);
  validateDatabase(replenished);
  assert.throws(() =>
    applyCommand(empty, {
      kind: "stock",
      id: medicine.id,
      delta: -1,
      note: "Adjustment",
    }),
  );
  assert.throws(
    () => applyCommand(db, { kind: "delete-medicine", id: medicine.id }),
    /distribution/,
  );
  assert.throws(
    () => applyCommand(db, { kind: "save-user", input: db.users[0] }),
    /email/,
  );
  const user = {
    fullName: "Test Filipino",
    email: "test@example.com",
    role: "Cebu City Worker",
    status: "Inactive",
  };
  const added = applyCommand(db, { kind: "save-user", input: user });
  const removed = applyCommand(added, {
    kind: "delete-user",
    id: added.users.at(-1).id,
  });
  assert.equal(removed.users.length, db.users.length);
});

test("applicant profiles, normalized search, duplicate detection, stable IDs and distribution history", () => {
  const seed = stockedFixture();
  assert.ok(seed.applicants.length >= 100);
  for (const person of seed.applicants) {
    assert.match(person.contactNumber, /^09\d{9}$/);
    assert.ok(person.birthdate <= "2026-12-12");
    assert.ok(person.address.includes("Cebu City"));
    assert.ok(seed.barangays.some((b) => b.id === person.barangayId));
  }
  assert.equal(new Set(seed.applicants.map((p) => p.contactNumber)).size, 120);
  assert.ok(
    searchApplicants(seed.applicants, "MARIA DELA CRUZ").some(
      (p) => p.id === "PER-0001",
    ),
  );
  assert.equal(searchApplicants(seed.applicants, "PER-0001")[0].id, "PER-0001");
  assert.equal(
    searchApplicants(seed.applicants, "+639000000001")[0].id,
    "PER-0001",
  );
  assert.equal(searchApplicants(seed.applicants, "unknown person").length, 0);
  assert.equal(searchApplicants(seed.applicants, "").length, 0);
  const input = {
    firstName: "Lucia",
    middleName: "Demo",
    lastName: "Mercado",
    contactNumber: "09009990001",
    birthdate: "1990-02-18",
    gender: "Female",
    barangayId: seed.barangays[0].id,
    address: "Demo residence, Apas, Cebu City",
  };
  const added = applyCommand(
    seed,
    { kind: "save-applicant", input },
    "2026-12-01T01:00:00.000Z",
  );
  const person = added.applicants.at(-1);
  assert.match(person.id, /^PER-/);
  assert.equal(added.users.length, seed.users.length);
  assert.equal(added.distributions.length, seed.distributions.length);
  assert.throws(
    () =>
      applyCommand(added, {
        kind: "save-applicant",
        input: {
          ...input,
          firstName: "Other",
          lastName: "Name",
          contactNumber: "+63 900 999 0001",
        },
      }),
    /already/,
  );
  assert.throws(
    () =>
      applyCommand(added, {
        kind: "save-applicant",
        input: {
          ...input,
          firstName: "  LÚCIA ",
          middleName: "  DEMO ",
          lastName: " MERCADO ",
          contactNumber: "09009990002",
        },
      }),
    /already/,
  );
  assert.throws(() =>
    applyCommand(added, {
      kind: "save-applicant",
      input: { ...input, birthdate: "3000-01-01" },
    }),
  );
  assert.throws(() =>
    applyCommand(added, {
      kind: "save-applicant",
      input: { ...input, contactNumber: "123" },
    }),
  );
  const medicine = added.medicines.find((m) => m.stock > 100);
  const distributed = applyCommand(added, {
    kind: "save-distribution",
    input: {
      applicantId: person.id,
      medicineId: medicine.id,
      quantity: 3,
      supplyNeeded: 5,
      distributedAt: "2026-12-02T01:00:00.000Z",
      consumedAt: null,
      notes: "Demo applicant workflow",
    },
  });
  const edited = applyCommand(distributed, {
    kind: "save-applicant",
    id: person.id,
    input: { ...input, lastName: "Santos" },
  });
  const history = distributionRows(edited).filter(
    (row) => row.applicantId === person.id,
  );
  assert.equal(history.length, 1);
  assert.equal(history[0].fullName, "Lucia Demo Santos");
  assert.equal(history[0].medicineId, medicine.id);
  assert.equal(history[0].quantity, 3);
  assert.equal(edited.applicants.length, added.applicants.length);
  validateDatabase(edited);
});

test("legacy recipient data migrates once while preserving identities, saved edits, and transactions", async () => {
  const seed = stockedFixture();
  const legacy = {
    ...seed,
    version: 1,
    revision: 17,
    recipients: seed.applicants.map((p) => ({
      id: p.id,
      fullName: applicantFullName(p),
      email: p.email,
      barangayId: p.barangayId,
      registeredAt: p.registeredAt,
    })),
    distributions: seed.distributions.map((d) => ({
      id: d.id,
      medicineId: d.medicineId,
      recipientId: d.applicantId,
      supplyNeeded: d.supplyNeeded,
      quantity: d.quantity,
      distributedAt: d.distributedAt,
      consumedAt: d.consumedAt,
      notes: d.notes,
    })),
  };
  delete legacy.applicants;
  const migrated = migrateDatabase(legacy);
  assert.equal(migrated.version, 5);
  assert.equal(migrated.revision, 18);
  assert.deepEqual(
    migrated.applicants.map((p) => p.id),
    seed.applicants.map((p) => p.id),
  );
  assert.deepEqual(migrated.medicines, seed.medicines);
  assert.deepEqual(migrated.users, seed.users);
  assert.deepEqual(migrated.activities, seed.activities);
  assert.deepEqual(migrated.distributions, seed.distributions);
  assert.deepEqual(migrateDatabase(migrated), migrated);
  const memory = new Map([[STORAGE_KEY, JSON.stringify(legacy)]]);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
    },
  });
  const repository = new LocalRepository();
  assert.deepEqual(await repository.load(), migrated);
  assert.equal(JSON.parse(memory.get(STORAGE_KEY)).version, 5);
  assert.deepEqual(await repository.load(), migrated);
});

test("split names require first and last, allow an omitted middle, and compose every applicant display", () => {
  const seed = stockedFixture();
  const profile = { ...seed.applicants[0], contactNumber: "09009999001" };
  for (const names of [
    { firstName: "", lastName: "Reyes" },
    { firstName: "Ana", lastName: "   " },
    { firstName: "   ", lastName: "Reyes", middleName: "Santos" },
  ])
    assert.equal(
      applicantSchema.safeParse({ ...profile, ...names }).success,
      false,
    );
  const withoutMiddle = applicantSchema.parse({
    ...profile,
    firstName: "  Ana   Maria ",
    middleName: undefined,
    lastName: " Dela Cruz ",
  });
  assert.equal(withoutMiddle.middleName, "");
  assert.equal(applicantFullName(withoutMiddle), "Ana Maria Dela Cruz");
  const added = applyCommand(seed, {
    kind: "save-applicant",
    input: withoutMiddle,
  });
  const person = added.applicants.at(-1);
  assert.equal("fullName" in person, false);
  assert.equal(
    searchApplicants(added.applicants, "Ana Maria Dela Cruz").at(-1).id,
    person.id,
  );
  const edited = applyCommand(added, {
    kind: "save-applicant",
    id: person.id,
    input: { ...withoutMiddle, middleName: "  Santos  " },
  });
  assert.equal(
    applicantFullName(edited.applicants.at(-1)),
    "Ana Maria Santos Dela Cruz",
  );
  assert.equal(
    searchApplicants(edited.applicants, "Santos Dela Cruz").at(-1).id,
    person.id,
  );
  assert.equal(
    searchApplicants(edited.applicants, "Ana Maria Dela Cruz").at(-1).id,
    person.id,
  );
  const linked = {
    ...edited,
    distributions: [
      ...edited.distributions,
      {
        ...edited.distributions[0],
        id: "DST-name-display",
        applicantId: person.id,
      },
    ],
  };
  assert.equal(
    distributionRows(linked).at(-1).fullName,
    "Ana Maria Santos Dela Cruz",
  );
  const removedMiddle = applyCommand(edited, {
    kind: "save-applicant",
    id: person.id,
    input: { ...withoutMiddle, middleName: "   " },
  });
  assert.equal(
    applicantFullName(removedMiddle.applicants.at(-1)),
    "Ana Maria Dela Cruz",
  );
  validateDatabase(removedMiddle);
});

test("version 2 names migrate without dropping compound names, single names, IDs or history", async () => {
  const seed = stockedFixture();
  const legacy = {
    ...seed,
    version: 2,
    revision: 7,
    applicants: seed.applicants.map((person, index) => {
      const { firstName, middleName, lastName, ...metadata } = person;
      return {
        ...metadata,
        fullName:
          index === 0
            ? "  Juan Miguel Dela Cruz "
            : index === 1
              ? "Li"
              : applicantFullName({ firstName, middleName, lastName }),
      };
    }),
  };
  const migrated = migrateDatabase(legacy);
  assert.equal(migrated.version, 5);
  assert.equal(migrated.revision, 8);
  assert.equal(
    applicantFullName(migrated.applicants[0]),
    "Juan Miguel Dela Cruz",
  );
  assert.equal(migrated.applicants[0].lastName, "Miguel Dela Cruz");
  assert.equal(migrated.applicants[0].middleName, "");
  assert.equal(migrated.applicants[0].nameNeedsReview, true);
  assert.equal(applicantFullName(migrated.applicants[1]), "Li");
  assert.equal(migrated.applicants[1].nameNeedsReview, true);
  assert.deepEqual(migrated.distributions, seed.distributions);
  assert.deepEqual(migrated.users, seed.users);
  assert.deepEqual(migrated.medicines, seed.medicines);
  assert.equal(distributionRows(migrated)[0].fullName, "Juan Miguel Dela Cruz");
  assert.deepEqual(migrateDatabase(migrated), migrated);
  const corrected = applyCommand(migrated, {
    kind: "save-applicant",
    id: migrated.applicants[1].id,
    input: {
      ...migrated.applicants[1],
      firstName: "Li",
      middleName: "",
      lastName: "Reyes",
    },
  });
  assert.equal(corrected.applicants[1].nameNeedsReview, false);
  assert.equal(corrected.applicants[1].id, seed.applicants[1].id);
  const memory = new Map([[STORAGE_KEY, JSON.stringify(legacy)]]);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
    },
  });
  const repository = new LocalRepository();
  assert.deepEqual(await repository.load(), migrated);
  assert.equal(JSON.parse(memory.get(STORAGE_KEY)).version, 5);
  assert.deepEqual(await repository.load(), migrated);
});

test("repository survives reload, rejects stale saves, detects corruption, and resets", async () => {
  const memory = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
    },
  });
  const repo = new LocalRepository();
  const initial = await repo.load();
  const next = applyCommand(initial, {
    kind: "stock",
    id: initial.medicines[1].id,
    delta: 10,
    note: "Delivery received",
  });
  await repo.save(next, 0);
  assert.deepEqual(await new LocalRepository().load(), next);
  await assert.rejects(() => repo.save(next, 0), /another tab/);
  memory.set(STORAGE_KEY, '{"invalid":true}');
  await assert.rejects(() => repo.load());
  const restored = await repo.reset();
  assert.equal(restored.revision, 0);
  assert.deepEqual(await repo.load(), restored);
});
