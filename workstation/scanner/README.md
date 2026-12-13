# Windows scanner bridge

The bridge runs in the operator’s Windows session. Scan Form discovers WIA scanners through the loopback bridge. Opening Scan Form starts one scan when discovery returns exactly one device. With multiple devices, choose one and click **Start scan**. Refresh only updates the list. A successful scan goes into the existing image OCR and editable registration draft.

## Install and run

1. Install the manufacturer's Windows scanner driver and enable the Windows Image Acquisition service. For Wi-Fi, configure the scanner on the same network and register its network scanning device with Windows. WIA must enumerate the scanner. See [Canon’s G4070 WIA instructions](https://ij.manual.canon/ij/webmanual/ScanUtility/W/CO/EN/SU/su-401.html?model=G4070+series). A TWAIN-only driver would require a separate acquisition adapter.
2. Build from the repository root on Windows with the .NET 10 SDK:

   ```powershell
   dotnet publish workstation/scanner/CebuScanner.csproj -c Release -o build/scanner
   ```

3. Keep the entire published folder on the scanning workstation. A workstation running the published build needs the .NET 10 ASP.NET Core Runtime. Start the executable once per Windows login. The default allowed site is `http://localhost:3000`. To use a deployed dashboard, supply its exact HTTPS origin:

   ```powershell
   .\build\scanner\CebuScanner.exe --DashboardOrigin https://health.example.org
   ```

4. For automatic startup, place a shortcut to the published executable in the current user's `shell:startup` folder. Include the origin argument in the shortcut target if needed. Allow the dashboard's local-network permission if the browser asks. Use one bridge instance per workstation. To stop it, close its console or end **CebuScanner** in Task Manager. Remove the shortcut to disable login startup.

## Operation and security

The bridge listens on IPv4 loopback port 17654. It checks the HTTP Host and exact browser Origin before exposing discovery, acquisition, or CORS permissions. Only trust a dashboard origin controlled by your organization. Any JavaScript executing on that origin can request a scan. Origin checks protect against other websites; processes already running under the local account are part of the workstation trust boundary. Use a trusted, single-user workstation and protect its dashboard session.

The existing workstation protocol is `GET /scanners` and `POST /scans` with a JSON `scannerId`. WIA uses the driver's first scan item and current settings to transfer one JPEG in memory. Each request gets a fresh worker process that owns the WIA connection. The bridge waits for that process to exit before accepting another driver operation. Cancelling the request or reaching the deadline ends its worker. Discovery has a four-second driver deadline and acquisition has a 90-second deadline. The device may need a moment to park its scan head after cancellation. The bridge has no image archive or document logs.

If discovery returns an empty list, check the scanner in Windows Scan and verify the driver. If the bridge is unreachable, check its process, port, dashboard origin, and browser local-network permission. If the device is busy, finish the current scan or close the competing scanner application. Image upload remains available.
