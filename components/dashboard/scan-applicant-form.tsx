"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Loader2, ScanLine } from "lucide-react";
import { toast } from "sonner";
import type { Barangay } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { registrationValues } from "@/lib/scan/applicant-document";
import { acquireDocument, findScanners, type Scanner } from "@/lib/scan/workstation";

type ScanProps = {
  barangays: Barangay[];
  onApply: (values: Record<string, string>) => void;
};

export function ScanApplicantForm({ disabled, ...props }: ScanProps & { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const previousFields = useRef<string[]>([]);
  function applyScan(values: Record<string, string>) {
    const previous = Object.fromEntries(previousFields.current.map(key => [key, ""]));
    props.onApply({ ...previous, ...values });
    previousFields.current = Object.keys(values);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled}><ScanLine />Scan Form</Button>
      </DialogTrigger>
      {open && <ScanDialog {...props} onApply={applyScan} onClose={() => setOpen(false)} />}
    </Dialog>
  );
}

function ScanDialog({ barangays, onApply, onClose }: ScanProps & { onClose: () => void }) {
  const [devices, setDevices] = useState<Scanner[]>([]);
  const [scanner, setScanner] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [discovery, setDiscovery] = useState("Finding scanners…");
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const job = useRef<AbortController | null>(null);
  const autoScan = useEffectEvent((id: string) => {
    if (!file && !job.current) void extract("device", id);
  });

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
    // A development mount can be torn down before discovery starts. Avoid
    // opening a second driver enumeration for that discarded dialog.
    Promise.resolve().then(() => {
      signal.throwIfAborted();
      return findScanners(signal);
    }).then(list => {
      if (controller.signal.aborted) return;
      setDevices(list);
      setScanner(list[0]?.id ?? "");
      setDiscovery(list.length ? "" : "Windows found no WIA scanners. Check the scanner connection and installed scanner driver, then refresh.");
      if (attempt === 0 && list.length === 1) autoScan(list[0].id);
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      const reason = signal.aborted ? "Scanner discovery timed out." :
        cause instanceof TypeError ? "Cannot reach the local scanner bridge. Check that it is running and this site has local-network access." :
        cause instanceof Error ? cause.message : "Scanner discovery failed.";
      console.warn("[Scan Form] Discovery:", reason);
      setDiscovery(reason + " You can also upload an image.");
    });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => () => {
    job.current?.abort();
    job.current = null;
  }, []);

  async function extract(source: "device" | "file", scannerId = scanner) {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    const signal = controller.signal;
    // Some driver and OCR calls cannot observe an abort until they return.
    // End the visible job on its deadline and ignore any late completion.
    const deadline = window.setTimeout(() => {
      if (job.current !== controller) return;
      controller.abort();
      job.current = null;
      setStage("");
      setError("The operation timed out. Check the scanner and try again.");
    }, 180000);
    signal.addEventListener("abort", () => window.clearTimeout(deadline), { once: true });
    setError("");
    let phase = source === "device" ? "acquisition" : "file";
    try {
      setStage(source === "device" ? "Scanning document…" : "Reading document…");
      const document = source === "device" ? await acquireDocument(scannerId, signal) : file;
      if (!document) throw new Error("Choose a document first.");
      signal.throwIfAborted();
      setStage("Reading applicant fields…");
      phase = "decode";
      const { extractUpload } = await import("@/lib/scan/recognize");
      phase = "recognition";
      signal.throwIfAborted();
      const recognized = await extractUpload(document, signal, message => {
        if (!signal.aborted) setStage(message);
      }, barangays.map(b => b.name));
      const values = registrationValues(recognized, barangays);
      signal.throwIfAborted();
      if (!Object.keys(values).length) throw new Error("No applicant fields could be read. Try a clearer scan or enter the details manually.");
      onApply(values);
      toast.success("Review the scanned fields before registering the applicant.");
      if (recognized.barangay && !values.barangayId)
        toast.info("The scanned barangay did not match an available option. Review the barangay field.");
      onClose();
    } catch (cause) {
      if (!controller.signal.aborted) console.warn("[Scan Form] Extraction failed", {
        phase, source, timeout: signal.aborted, category: cause instanceof Error ? cause.name : "unknown",
      });
      if (!controller.signal.aborted)
        setError(signal.aborted ? "The operation timed out. Check the workstation and retry." :
          cause instanceof TypeError ? "Could not reach the scanner or read the image. Check the bridge and device connection, or upload an image." :
          cause instanceof Error ? cause.message : "Could not read the document.");
    } finally {
      window.clearTimeout(deadline);
      if (job.current === controller) {
        job.current = null;
        if (!signal.aborted) setStage("");
      }
    }
  }

  return (
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Scan Form</DialogTitle>
        <DialogDescription>Scan or upload one applicant’s form. Recognized fields will fill the registration form for review.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="applicant-scanner">Scanner</Label>
        {devices.length > 0 && <Select value={scanner} onValueChange={setScanner} disabled={!!stage}>
          <SelectTrigger id="applicant-scanner" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{devices.map(device => <SelectItem key={device.id} value={device.id}>{device.name}</SelectItem>)}</SelectContent>
        </Select>}
        {discovery && <p role="status" className="text-sm text-muted-foreground">{discovery}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={!!stage || discovery === "Finding scanners…"} onClick={() => {
            setDevices([]); setScanner(""); setDiscovery("Finding scanners…"); setAttempt(n => n + 1);
          }}>Refresh scanners</Button>
          {scanner && <Button type="button" disabled={!!stage} onClick={() => extract("device")}>Start scan</Button>}
        </div>
      </div>
      <div className="grid gap-2 border-t pt-4">
        <Label htmlFor="applicant-scan-file">Upload JPG, JPEG, or PNG</Label>
        <Input id="applicant-scan-file" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          onChange={event => {
            const selected = event.target.files?.[0];
            if (!selected) return;
            job.current?.abort();
            job.current = null;
            setStage(""); setFile(selected); setError("");
          }} />
        <p className="text-sm text-muted-foreground">Choose one image up to 20 MB. For handwriting, include the entire upright form.</p>
      </div>
      {stage && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" />{stage}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={!file || !!stage} onClick={() => extract("file")}>Extract fields</Button>
      </div>
    </DialogContent>
  );
}
