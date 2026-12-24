// Web Serial exposes USB identifiers, not operating-system COM paths.
interface PortInfo {
  usbVendorId?: number;
  usbProductId?: number;
  bluetoothServiceClassId?: string;
}

export interface DevicePort extends EventTarget {
  readonly connected?: boolean;
  getInfo(): PortInfo;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}

export interface BrowserSerial extends EventTarget {
  getPorts(): Promise<DevicePort[]>;
  requestPort(): Promise<DevicePort>;
}

export const baudRate = 9600;

function describe(port: DevicePort, index: number) {
  const { usbVendorId: vid, usbProductId: pid, bluetoothServiceClassId } = port.getInfo();
  const arduino = vid === 0x2341 || vid === 0x2a03;
  const usbId = (n?: number) => n?.toString(16).toUpperCase().padStart(4, "0") ?? "—";
  // Official UNO identifiers from ArduinoCore-avr/boards.txt. USB-to-serial
  // bridges can be used with many products, so do not infer a board from them.
  const uno = arduino && (pid === 0x0043 || pid === 0x0001);
  const description = uno ? "Arduino Uno" : arduino ? "Arduino board" :
    bluetoothServiceClassId ? "Bluetooth serial device" : vid !== undefined ? "USB serial device" : "Serial device";
  return {
    port, id: String(index), label: `${description} · Port ${index}`,
    manufacturer: arduino ? "Arduino (USB vendor)" : "Unavailable",
    usb: vid !== undefined || pid !== undefined ? `${usbId(vid)} / ${usbId(pid)}` : undefined,
  };
}

type Entry = ReturnType<typeof describe>;
type Activity = "checking" | "choosing" | "opening" | "closing" | null;

export interface SerialState {
  ports: Entry[];
  selected: string;
  connected: boolean;
  activity: Activity;
  message: string;
}

export const initialState: SerialState = { ports: [], selected: "", connected: false, activity: "checking", message: "" };

export function browserSerial(): { api?: BrowserSerial; problem?: string } {
  if (!window.isSecureContext) return { problem: "Open Settings over HTTPS or localhost to access serial devices." };
  const api = (navigator as Navigator & { serial?: BrowserSerial }).serial;
  return api ? { api } : { problem: "Web Serial is unavailable in this browser. Open Settings in desktop Chrome or Edge." };
}

function failure(error: unknown, fallback: string) {
  if (error instanceof Error && ["SecurityError", "NotAllowedError"].includes(error.name))
    return "Serial access was blocked. Check browser permissions or contact your browser administrator.";
  return fallback;
}

// One session owns at most one open port for the lifetime of the Settings view.
export class SerialSession {
  private state: SerialState = { ...initialState };
  private labels = new WeakMap<DevicePort, Entry>();
  private nextLabel = 1;
  private owned?: DevicePort;
  private disposed = false;
  private listVersion = 0;

  constructor(private api: BrowserSerial, private publish: (state: SerialState) => void) {}

  private update(patch: Partial<SerialState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.publish(this.state);
  }

  private entry(port: DevicePort) {
    let entry = this.labels.get(port);
    if (!entry) {
      entry = describe(port, this.nextLabel++);
      this.labels.set(port, entry);
    }
    return entry;
  }

  start() {
    this.api.addEventListener("connect", this.refresh);
    this.api.addEventListener("disconnect", this.removed);
    void this.refresh();
  }

  private refresh = async () => {
    const version = ++this.listVersion;
    try {
      const ports = (await this.api.getPorts()).filter(port => port.connected !== false).map(port => this.entry(port));
      if (version !== this.listVersion || this.disposed) return;
      if (this.state.selected && !ports.some(p => p.id === this.state.selected)) {
        await this.lostSelection(ports);
      } else {
        this.update({ ports });
      }
    } catch (error) {
      if (version === this.listVersion) this.update({ message: failure(error, "Unable to list serial ports. Try scanning again.") });
    } finally {
      if (this.state.activity === "checking") this.update({ activity: null });
    }
  };

  private lostSelection(ports: Entry[]) {
    const port = this.owned;
    this.owned = undefined;
    this.update({ ports, selected: "", connected: false, message: "The selected device was disconnected." });
    return port?.close().catch(() => {});
  }

  private removed = (event: Event) => {
    const port = (event as Event & { port?: DevicePort }).port ?? event.target;
    const entry = this.state.ports.find(p => p.port === port);
    if (!entry) { void this.refresh(); return; }
    ++this.listVersion;
    const ports = this.state.ports.filter(p => p !== entry);
    if (entry.id === this.state.selected) void this.lostSelection(ports);
    else this.update({ ports });
  };

  select(id: string) {
    if (!this.state.activity && !this.owned && this.state.ports.some(p => p.id === id))
      this.update({ selected: id, message: "" });
  }

  async scan() {
    if (this.disposed || this.state.activity || this.owned) return;
    this.update({ activity: "choosing", message: "" });
    try {
      // Call directly from the button click while user activation is available.
      const entry = this.entry(await this.api.requestPort());
      ++this.listVersion;
      const ports = this.state.ports.filter(p => p.port !== entry.port);
      this.update({ ports: [...ports, entry], selected: entry.id });
    } catch (error) {
      this.update({ message: error instanceof Error && error.name === "NotFoundError"
        ? "No new port was chosen." : failure(error, "Unable to scan serial ports. Check the USB connection and driver.") });
    } finally {
      await this.refresh();
      this.update({ activity: null });
    }
  }

  async connect() {
    const entry = this.state.ports.find(p => p.id === this.state.selected);
    if (!entry || this.disposed || this.state.activity || this.owned) return;
    this.update({ activity: "opening", message: "" });
    try {
      await entry.port.open({ baudRate });
      if (this.disposed || this.state.selected !== entry.id) {
        await entry.port.close().catch(() => {});
        return;
      }
      this.owned = entry.port;
      this.update({ connected: true });
    } catch (error) {
      this.update({ message: failure(error, "Could not open the port. Check the cable and close other apps using it, such as Serial Monitor.") });
      await this.refresh();
    } finally {
      this.update({ activity: null });
    }
  }

  async disconnect() {
    const port = this.owned;
    if (!port || this.disposed || this.state.activity) return;
    this.update({ activity: "closing", message: "" });
    try {
      await port.close();
      this.owned = undefined;
      this.update({ connected: false });
    } catch (error) {
      if (this.owned) this.update({ message: failure(error, "Could not close the port. Try disconnecting again.") });
    } finally {
      this.update({ activity: null });
    }
  }

  dispose() {
    this.disposed = true;
    this.api.removeEventListener("connect", this.refresh);
    this.api.removeEventListener("disconnect", this.removed);
    if (this.owned && this.state.activity !== "closing") void this.owned.close().catch(() => {});
  }
}
