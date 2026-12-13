import * as ort from "onnxruntime-web/wasm";
import { splitTemplate, cropLine, type Raster } from "./template";

// PP-OCRv5 expects normalized BGR planes and returns per-character CTC probabilities.
function lineTensor(line: Raster, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = line.width; canvas.height = line.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(line.data), line.width, line.height), 0, 0);
  const width = Math.min(1600, Math.max(1, Math.round(line.width * height / line.height)));
  const scaled = document.createElement("canvas");
  scaled.width = width; scaled.height = height;
  const out = scaled.getContext("2d")!;
  out.drawImage(canvas, 0, 0, width, height);
  const rgba = out.getImageData(0, 0, width, height).data;
  const padded = Math.max(64, Math.ceil(width / 8) * 8), plane = padded * height;
  const data = new Float32Array(plane * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    for (let c = 0; c < 3; c++) data[c * plane + y * padded + x] = rgba[4 * (y * width + x) + 2 - c] / 127.5 - 1;
  }
  return new ort.Tensor("float32", data, [1, 3, height, padded]);
}

function decode(tensor: ort.Tensor, alphabet: string[]) {
  const classes = tensor.dims[2];
  const data = tensor.data as Float32Array;
  let text = "", last = 0, confidence = 0, count = 0;
  for (let offset = 0; offset < data.length; offset += classes) {
    let best = 0;
    for (let c = 1; c < classes; c++) if (data[offset + c] > data[offset + best]) best = c;
    if (best && best !== last) {
      text += alphabet[best] ?? ""; confidence += data[offset + best]; count++;
    }
    last = best;
  }
  return { text: text.trim(), score: count ? confidence / count : 0 };
}

export async function readTemplate(image: Raster, signal: AbortSignal, progress: (message: string) => void, barangays: string[]) {
  const { cells, gender } = splitTemplate(image);
  progress("Loading handwriting recognition…");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = {
    wasm: new URL("../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", import.meta.url).href,
    mjs: new URL("../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", import.meta.url).href,
  };
  const [model, dictionary] = await Promise.all(["en_PP-OCRv5_mobile_rec.onnx", "ppocrv5_en_dict.txt"]
    .map(async name => {
      const response = await fetch("/scan-model/" + name, { signal });
      if (!response.ok) throw new Error("Could not load the scanner recognition files. Reload the page and retry.");
      return response.arrayBuffer();
    }));
  const alphabet = ["", ...new TextDecoder().decode(dictionary).trimEnd().split(/\r?\n/), " "];
  const reader = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  const values: Record<string, string> = {};
  try {
    for (const [key, box] of Object.entries(cells)) {
      signal.throwIfAborted();
      values[key] = "";
      if (!box) continue;
      progress("Reading " + key.replaceAll("_", " ") + "…");
      let best = { text: "", score: 0 };
      for (const margin of [.18, .08, .3]) {
        signal.throwIfAborted();
        signal.throwIfAborted();
        // Try an inset bottom edge when the last stroke touches a printed rule.
        const bounds = key === "barangay" && margin !== .18 ?
          { ...box, height: Math.max(1, box.height - Math.max(1, Math.round(box.height * .12))) } : box;
        const input = lineTensor(cropLine(image, bounds, margin), 48);
        const outputs = await reader.run({ [reader.inputNames[0]]: input });
        const candidate = decode(outputs[reader.outputNames[0]], alphabet);
        if (candidate.score >= .72 && key === "barangay" &&
            barangays.some(name => name.toLowerCase() === candidate.text.toLowerCase())) {
          best = candidate;
          break;
        }
        if (candidate.score > best.score) best = candidate;
        if (best.score >= .97 && key !== "barangay") break;
      }
      if (best.score >= .72) values[key] = best.text;
    }
  } finally { await reader.release(); }
  return { first_name: values.first_name, middle_name: values.middle_name, last_name: values.last_name,
    contact_number: values.contact_number, barangay: values.barangay, complete_address: values.complete_address,
    birthdate: values.year && values.month && values.day
      ? [values.year, values.month.padStart(2, "0"), values.day.padStart(2, "0")].join("-") : "", gender };
}
