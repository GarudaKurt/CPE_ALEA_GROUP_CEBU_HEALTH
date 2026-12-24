"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Cable, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { baudRate, browserSerial, initialState, SerialSession } from "@/lib/devices/serial";

const subscribe = () => () => {};
const activityLabel = {
  checking: "Checking ports",
  choosing: "Choosing port",
  opening: "Connecting",
  closing: "Disconnecting",
};
function capability() {
  const { api, problem } = browserSerial();
  return api ?? problem;
}

export function ArduinoSettings() {
  const serial = useSyncExternalStore(subscribe, capability, () => undefined);
  const [state, setState] = useState(initialState);
  const session = useRef<SerialSession | null>(null);
  useEffect(() => {
    if (!serial || typeof serial === "string") return;
    const current = new SerialSession(serial, setState);
    session.current = current;
    current.start();
    return () => { session.current = null; current.dispose(); };
  }, [serial]);

  const selected = state.ports.find(p => p.id === state.selected);
  const busy = state.activity !== null;
  const portStatus = state.connected ? "Connected" : selected ? "Port selected" : "Disconnected";
  const status = typeof serial === "string" ? "Unavailable" : state.activity ? activityLabel[state.activity] : portStatus;

  return (
    <section className="dashboard-card col-span-full" aria-labelledby="arduino-heading">
      <div className="card-heading flex-wrap">
        <div>
          <h2 id="arduino-heading"><Cable size={19} /> Arduino connection</h2>
          <p>Choose a serial port on this computer.</p>
        </div>
        <Badge variant={state.connected ? "default" : "secondary"} role="status">{status}</Badge>
      </div>
      {typeof serial === "string" ? (
        <p className="p-5 text-sm text-muted-foreground">{serial}</p>
      ) : (
        <div className="grid gap-4 p-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="grid w-full gap-2 sm:max-w-sm">
              <Label htmlFor="arduino-port">Serial port</Label>
              <Select value={state.selected} disabled={busy || state.connected || !state.ports.length}
                onValueChange={id => session.current?.select(id)}>
                <SelectTrigger id="arduino-port" className="w-full"><SelectValue placeholder={
                  state.ports.length ? "Select a port" : busy ? "Checking available ports…" : "No authorized ports"
                } /></SelectTrigger>
                <SelectContent>{state.ports.map(p => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button variant="outline" disabled={busy || state.connected} onClick={() => void session.current?.scan()}>
              {state.activity === "choosing" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Scan devices
            </Button>
            <Button disabled={busy || !selected} onClick={() => void (state.connected ? session.current?.disconnect() : session.current?.connect())}>
              {state.connected ? "Disconnect" : "Connect"}
            </Button>
          </div>
          {selected ? (
            <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <div><dt className="text-muted-foreground">Manufacturer</dt><dd>{selected.manufacturer}</dd></div>
              {selected.usb && <div><dt className="text-muted-foreground">USB vendor / product</dt><dd>{selected.usb}</dd></div>}
              <div><dt className="text-muted-foreground">Baud rate</dt><dd>{baudRate.toLocaleString("en-US")}</dd></div>
            </dl>
          ) : null}
          <p className="text-sm text-muted-foreground">Use Scan devices to grant port access in the browser chooser. Check the COM name there when available.</p>
          {state.message && <p className="text-sm" role="status">{state.message}</p>}
        </div>
      )}
    </section>
  );
}
