import { z } from "zod";

// The Windows companion binds this address on the operator's own workstation.
const bridge = "http://127.0.0.1:17654";
const devices = z.array(z.object({ id: z.string().min(1), name: z.string().min(1) }));
export type Scanner = z.infer<typeof devices>[number];

const localRequest: RequestInit = { credentials: "omit", redirect: "error", cache: "no-store" };
async function bridgeError(response: Response, fallback: string) {
  const detail = await response.json().catch(() => null);
  return new Error(typeof detail?.message === "string" ? detail.message.slice(0, 240) : fallback);
}
export async function findScanners(signal: AbortSignal) {
  const response = await fetch(bridge + "/scanners", { ...localRequest, signal });
  if (!response.ok) throw await bridgeError(response, `Scanner bridge returned HTTP ${response.status}. Check its permissions and driver.`);
  const result = devices.safeParse(await response.json().catch(() => null));
  if (!result.success) throw new Error("Scanner bridge returned an incompatible device list.");
  return result.data;
}

export async function acquireDocument(scannerId: string, signal: AbortSignal) {
  const response = await fetch(bridge + "/scans", {
    ...localRequest, signal, method: "POST", headers: { "Content-Type": "application/json", Accept: "image/jpeg, image/png" },
    body: JSON.stringify({ scannerId }),
  });
  if (!response.ok) throw await bridgeError(response, "The scanner could not finish. Check the paper and device connection, then retry.");
  return response.blob();
}
