using System.Diagnostics;
using System.Reflection;

// WIA Transfer is synchronous and has no cancellation token. A worker process
// owns the whole COM apartment, including RCWs created by the driver's collections.
sealed class DriverSession(CancellationToken stopping) {
    readonly SemaphoreSlim gate = new(1, 1);

    public async Task<IResult> Run(string? scannerId, CancellationToken cancelled) {
        if (!gate.Wait(0)) return Error(409, "The scanner is busy. Wait for the current operation to finish.");
        try {
            using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(scannerId is null ? 4 : 90));
            using var life = CancellationTokenSource.CreateLinkedTokenSource(cancelled, stopping, deadline.Token);
            var start = new ProcessStartInfo(Environment.ProcessPath!) {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true,
            };
            if (Path.GetFileNameWithoutExtension(start.FileName).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
                start.ArgumentList.Add(Assembly.GetExecutingAssembly().Location);
            start.ArgumentList.Add(scannerId is null ? "--wia-list" : "--wia-scan");
            if (scannerId is not null) start.ArgumentList.Add(scannerId);
            life.Token.ThrowIfCancellationRequested();
            using var worker = Process.Start(start) ?? throw new IOException("Cannot start WIA worker.");
            using var output = new MemoryStream();
            // Start draining both pipes before waiting. Enforce the deadline on
            // process exit itself, independent of whether a pipe read is cancellable.
            var message = worker.StandardError.ReadToEndAsync();
            var drain = Task.WhenAll(message, worker.StandardOutput.BaseStream.CopyToAsync(output));
            try {
                await worker.WaitForExitAsync(life.Token);
                await drain;
                if (worker.ExitCode != 0) {
                    int status = worker.ExitCode;
                    if (status is not (404 or 409 or 413 or 502 or 503))
                        return Error(503, "The scanner driver stopped unexpectedly. Check the device and retry.");
                    return Error(status, (await message).Trim());
                }
                return Results.Bytes(output.ToArray(), scannerId is null ? "application/json" : "image/jpeg");
            }
            catch (OperationCanceledException) when (deadline.IsCancellationRequested) {
                return Error(504, "The scanner did not respond in time. Check its connection and retry.");
            }
            finally {
                // Do not admit another scan until this worker has actually exited.
                if (!worker.HasExited) {
                    try { worker.Kill(); } catch (InvalidOperationException) when (worker.HasExited) {}
                    await worker.WaitForExitAsync();
                }
                await drain;
            }
        }
        catch (OperationCanceledException) { return Results.StatusCode(499); }
        catch (Exception) { return Error(503, "The scanner session could not start or finish. Check the workstation bridge."); }
        finally { gate.Release(); }
    }
    static IResult Error(int status, string message) => Results.Json(new { message }, statusCode: status);
}
