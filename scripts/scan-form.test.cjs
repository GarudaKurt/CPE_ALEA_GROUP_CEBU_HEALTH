/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};
const { registrationValues, extractedApplicant } = require("../lib/scan/applicant-document.ts");
const { findScanners, acquireDocument } = require("../lib/scan/workstation.ts");
const { splitTemplate } = require("../lib/scan/template.ts");
const { extractUpload } = require("../lib/scan/recognize.ts");

test("reject PDF content before OCR even if it is labelled as an image", async () => {
  const fakeImage = new Blob(["%PDF-1.7"], { type: "image/png" });
  await assert.rejects(extractUpload(fakeImage, new AbortController().signal, () => {}, []), /Choose a JPG, JPEG, or PNG image/);
});

test("template reader distinguishes marked, empty, and conflicting boxes", () => {
  const width = 520, height = 340;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const mark = (x, y) => data.fill(0, 4 * (y * width + x), 4 * (y * width + x) + 3);
  const image = { data, width, height };
  assert.throws(() => splitTemplate(image), /grid/);
  for (const y of [16,43,70,97,124,151,178,232,259,286])
    for (let x = 24; x <= 504; x++) mark(x,y);
  for (const cx of [133,218]) for (let i = -4; i <= 4; i++) {
    mark(cx+i,270); mark(cx+i,278); mark(cx-4,274+i); mark(cx+4,274+i);
  }
  assert.equal(splitTemplate(image).gender, "");
  for (let i = -2; i <= 2; i++) { mark(218+i,274+i); mark(218+i,273+i); }
  assert.equal(splitTemplate(image).gender, "Female");
  for (let i = -2; i <= 2; i++) { mark(133+i,274+i); mark(133+i,273+i); }
  assert.equal(splitTemplate(image).gender, "");
});

test("scanner discovery distinguishes an empty device list from bridge failures", async t => {
  const signal = new AbortController().signal;
  const fetch = t.mock.method(globalThis, "fetch");
  fetch.mock.mockImplementationOnce(async () => Response.json([]));
  assert.deepEqual(await findScanners(signal), []);
  fetch.mock.mockImplementationOnce(async () => new Response(null, {status: 403}));
  await assert.rejects(findScanners(signal), /403/);
  fetch.mock.mockImplementationOnce(async () => Response.json({devices: []}));
  await assert.rejects(findScanners(signal), /incompatible/);
});

test("map OCR output into draft fields and omit unreadable values", () => {
  const fields = extractedApplicant.parse({
    first_name: " Ana ", middle_name: "", last_name: "Cruz", complete_address: "Sample Street",
    contact_number: "09000000000", barangay: "Brgy. Lahug", birthdate: "2000-02-29", gender: "female",
  });
  const barangays = [{ id: "BRG-01", name: "Lahug" }];
  const directory = [{ id: "BRG-0025", name: "Quiot Pardo" }, { id: "BRG-0014", name: "Hippodromo" }];
  assert.equal(registrationValues({ ...fields, barangay: "Brgy. Quiot" }, directory).barangayId, "BRG-0025");
  assert.equal(registrationValues({ ...fields, barangay: "Hipodromo" }, directory).barangayId, "BRG-0014");
  assert.deepEqual(registrationValues(fields, barangays), {
    firstName: "Ana", lastName: "Cruz", address: "Sample Street", contactNumber: "09000000000",
    barangayId: "BRG-01", birthdate: "2000-02-29", gender: "Female",
  });
  const partial = registrationValues({ ...fields, barangay: "?", birthdate: "2001-02-29", gender: "two marks" }, barangays);
  for (const key of ["barangayId", "birthdate", "gender", "middleName"]) assert.ok(!(key in partial));
});

test("acquire from the selected scanner and surface failed scans", async t => {
  const signal = new AbortController().signal;
  const fetch = t.mock.method(globalThis, "fetch");
  fetch.mock.mockImplementationOnce(async () => Response.json([{id: "usb", name: "USB"}, {id: "wifi", name: "Wi-Fi"}]));
  const selected = (await findScanners(signal))[1];
  fetch.mock.mockImplementationOnce(async (url, options) => {
    assert.equal(new URL(url).pathname, "/scans");
    assert.deepEqual(JSON.parse(options.body), { scannerId: "wifi" });
    assert.equal(options.signal, signal);
    assert.equal(options.headers.Accept, "image/jpeg, image/png");
    return new Response(Uint8Array.of(255, 216, 255), { headers: { "Content-Type": "image/jpeg" } });
  });
  const image = await acquireDocument(selected.id, signal);
  assert.equal(image.type, "image/jpeg");
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), Uint8Array.of(255, 216, 255));
  fetch.mock.mockImplementationOnce(async () => new Response(null, {status: 503}));
  await assert.rejects(acquireDocument(selected.id, signal), /scanner could not finish/);
  fetch.mock.mockImplementationOnce(async () => Response.json(
    {message: "The feeder is empty. Load the form and retry."}, {status: 409}));
  await assert.rejects(acquireDocument(selected.id, signal), /feeder is empty/);
});
