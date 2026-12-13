using System.Runtime.InteropServices;
using System.Text.Json;

sealed class ScanFailure(int status, string message) : Exception(message) {
    public int Status { get; } = status;
}

static class WiaWorker {
    const string Jpeg = "{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}";
    public static int Run(string[] args) {
        int status = 0;
        var thread = new Thread(() => {
            try {
                byte[] bytes = Read(args.Length == 2 ? args[1] : null);
                using var output = Console.OpenStandardOutput();
                output.Write(bytes);
            }
            catch (Exception ex) {
                var failure = ex as ScanFailure ?? DriverError(ex.HResult);
                Console.Error.WriteLine(failure.Message);
                status = failure.Status;
            }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        return status;
    }

    // Retain named references (including collections) and release in reverse
    // order on the acquiring STA, even when Connect, Transfer or conversion fails.
    sealed class ComScope : IDisposable {
        readonly Stack<object> refs = new();
        public dynamic Keep(object value) { refs.Push(value); return value; }
        public dynamic Create(string name) => Keep(Activator.CreateInstance(Type.GetTypeFromProgID(name, true)!)!);
        public void Dispose() {
            while (refs.TryPop(out var value))
                if (Marshal.IsComObject(value)) Marshal.FinalReleaseComObject(value);
        }
    }
    static byte[] Read(string? id) {
        using var session = new ComScope();
        dynamic manager = session.Create("WIA.DeviceManager");
        dynamic infos = session.Keep(manager.DeviceInfos);
        var devices = new List<Scanner>();
        for (int n = 1; n <= (int)infos.Count; n++) {
            dynamic info = session.Keep(infos[n]);
            if ((int)info.Type != 1) continue;
            string deviceId = info.DeviceID;
            if (id is null) {
                dynamic properties = session.Keep(info.Properties);
                dynamic name = session.Keep(properties["Name"]);
                devices.Add(new Scanner(deviceId, (string)name.Value));
            } else if (id == deviceId) {
                dynamic device = session.Keep(info.Connect());
                dynamic items = session.Keep(device.Items);
                if ((int)items.Count == 0) throw new ScanFailure(503, "The driver has no scan source. Check the scanner driver.");
                dynamic item = session.Keep(items[1]);
                dynamic image = session.Keep(item.Transfer(Jpeg));
                if (!string.Equals((string)image.FormatID, Jpeg, StringComparison.OrdinalIgnoreCase)) {
                    dynamic converter = session.Create("WIA.ImageProcess");
                    dynamic filters = session.Keep(converter.Filters);
                    dynamic infosForFilter = session.Keep(converter.FilterInfos);
                    dynamic convert = session.Keep(infosForFilter["Convert"]);
                    filters.Add(convert.FilterID);
                    dynamic filter = session.Keep(filters[1]);
                    dynamic properties = session.Keep(filter.Properties);
                    dynamic format = session.Keep(properties["FormatID"]);
                    format.Value = Jpeg;
                    image = session.Keep(converter.Apply(image));
                }
                dynamic data = session.Keep(image.FileData);
                byte[] bytes = data.BinaryData;
                if (bytes.Length > 20 * 1024 * 1024) throw new ScanFailure(413, "The scan exceeds 20 MB. Lower the driver resolution and retry.");
                if (bytes.Length < 3 || bytes[0] != 255 || bytes[1] != 216 || bytes[2] != 255)
                    throw new ScanFailure(502, "The scanner returned an unreadable image.");
                return bytes;
            }
        }
        if (id is not null) throw new ScanFailure(404, "The selected scanner disconnected. Reconnect it and refresh scanners.");
        return JsonSerializer.SerializeToUtf8Bytes(devices, JsonSerializerOptions.Web);
    }
    static ScanFailure DriverError(int hr) => unchecked((uint)hr) switch {
        0x80210002 => new(409, "Paper jam. Clear the feeder and retry."),
        0x80210003 => new(409, "The feeder is empty. Load the form and retry."),
        0x80210005 or 0x8021000A or 0x80210015 => new(503, "The scanner is offline. Check its power and connection."),
        0x80210006 or 0x8021000D => new(409, "The scanner is busy. Close other scanning applications and retry."),
        0x80040154 or 0x80070422 => new(503, "Windows Image Acquisition is unavailable. Check the WIA service and Canon scanner driver."),
        _ => new(503, $"The scanner driver failed (0x{hr:X8}). Check the device, paper and driver, then retry.")
    };
}
