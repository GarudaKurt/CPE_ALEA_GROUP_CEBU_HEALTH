using System.Net;

if (args is ["--wia-list"] or ["--wia-scan", _]) {
    Environment.ExitCode = WiaWorker.Run(args);
    return;
}
if (args is ["--stop-for-setup"]) {
    Environment.ExitCode = InstalledBridge.Stop();
    return;
}
if (args is ["--check-setup-port"]) {
    Environment.ExitCode = InstalledBridge.CheckPort();
    return;
}

var builder = WebApplication.CreateSlimBuilder(args);
var origin = builder.Configuration["DashboardOrigin"] ?? "http://localhost:3000";
if (!Uri.TryCreate(origin, UriKind.Absolute, out var site) || origin != site.GetLeftPart(UriPartial.Authority)
    || site.UserInfo.Length != 0 || !(site.Scheme == "https" || (site.Scheme == "http" && site.IsLoopback)))
    throw new ArgumentException("DashboardOrigin must be one exact HTTPS origin or a local HTTP development origin.");
builder.Logging.ClearProviders();
builder.WebHost.ConfigureKestrel(options => {
    options.Listen(IPAddress.Loopback, InstalledBridge.Port);
    options.AddServerHeader = false;
    options.Limits.MaxRequestBodySize = 4096;
});
var app = builder.Build();
app.Use(async (context, next) => {
    var request = context.Request;
    if (request.Host.Value != "127.0.0.1:17654" || request.Headers.Origin.ToString() != origin) {
        context.Response.StatusCode = 403;
        return;
    }
    var headers = context.Response.Headers;
    headers.AccessControlAllowOrigin = origin;
    headers.CacheControl = "no-store";
    headers["X-Content-Type-Options"] = "nosniff";
    if (HttpMethods.IsOptions(request.Method)) {
        headers.AccessControlAllowMethods = "GET, POST";
        headers.AccessControlAllowHeaders = "Content-Type";
        headers["Access-Control-Allow-Private-Network"] = "true";
        context.Response.StatusCode = 204;
        return;
    }
    await next();
});

var driver = new DriverSession(app.Lifetime.ApplicationStopping);
app.MapGet("/scanners", (CancellationToken cancelled) => driver.Run(null, cancelled));
app.MapPost("/scans", (ScanRequest input, CancellationToken cancelled) => {
    if (string.IsNullOrWhiteSpace(input.ScannerId) || input.ScannerId.Length > 1024)
        return Task.FromResult(Results.BadRequest(new { message = "Select an available scanner." }));
    return driver.Run(input.ScannerId, cancelled);
});
Console.WriteLine($"Scanner bridge listening on 127.0.0.1:17654 for {origin}");
if (builder.Configuration.GetValue<bool>("ManagedStartup"))
    InstalledBridge.Run(app);
else
    app.Run();

record ScanRequest(string ScannerId);
record Scanner(string Id, string Name);
