using System.Security.Cryptography;
using System.Text;
using System.Net;
using System.Net.Sockets;

// Coordinate only copies launched by Setup, within this Windows login session.
static class InstalledBridge {
    public const int Port = 17654;
    static readonly string Name = @"Local\CebuHealth.Scanner." + Convert.ToHexString(
        SHA256.HashData(Encoding.UTF8.GetBytes(Environment.ProcessPath!.ToUpperInvariant())));

    public static int CheckPort() {
        using var listener = new TcpListener(IPAddress.Loopback, Port) { ExclusiveAddressUse = true };
        try { listener.Start(); return 0; }
        catch (SocketException) { return 1; }
    }

    public static void Run(WebApplication app) {
        using var stop = new EventWaitHandle(false, EventResetMode.AutoReset, Name + ".Stop");
        using var running = new Mutex(true, Name, out bool first);
        if (!first) return;
        var handler = ThreadPool.RegisterWaitForSingleObject(stop,
            (_, _) => app.Lifetime.StopApplication(), null, Timeout.Infinite, true);
        try { app.Run(); }
        finally {
            handler.Unregister(null);
            running.ReleaseMutex();
        }
    }

    public static int Stop() {
        if (!Mutex.TryOpenExisting(Name, out var running)) return 0;
        using (running) {
            if (EventWaitHandle.TryOpenExisting(Name + ".Stop", out var stop))
                using (stop) stop.Set();
            try {
                if (!running.WaitOne(TimeSpan.FromSeconds(35))) return 1;
            }
            catch (AbandonedMutexException) { /* The owner already exited. */ }
            running.ReleaseMutex();
        }
        return 0;
    }
}
