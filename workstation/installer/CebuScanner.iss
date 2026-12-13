#ifndef Payload
  #error Build using build.ps1
#endif

[Setup]
AppId=CebuHealth.ScannerBridge
AppName=Cebu Health Scanner Bridge
AppVersion=1.0.0
DefaultDirName={localappdata}\Programs\Cebu Health Scanner Bridge
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
DisableDirPage=yes
DisableProgramGroupPage=yes
WizardStyle=modern
SetupMutex=CebuHealth.ScannerBridge.Setup
RestartApplications=no
UninstallDisplayIcon={app}\CebuScanner.exe
OutputDir={#OutputDirectory}
OutputBaseFilename=CebuHealthScannerSetup-x64
Compression=lzma2/fast
SolidCompression=yes

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userstartup}\Cebu Health Scanner Bridge"; Filename: "{app}\CebuScanner.exe"; Parameters: "--ManagedStartup true --DashboardOrigin {code:DashboardOrigin}"; WorkingDir: "{app}"

[Run]
Filename: "{app}\CebuScanner.exe"; Parameters: "--ManagedStartup true --DashboardOrigin {code:DashboardOrigin}"; WorkingDir: "{app}"; Flags: nowait runhidden; Check: ReadyToStart

[Code]
var
  DomainPage: TInputQueryWizardPage;
  Origin: String;

// Vercel custom domains use standard HTTPS. Only a validated DNS host reaches
// the shortcut command line, even when the operator pastes a full dashboard URL.
function NormalizeOrigin(Value: String): String;
var
  Host, LabelPart: String;
  I, Start: Integer;
begin
  Result := '';
  Host := Lowercase(Trim(Value));
  if Pos('https://', Host) = 1 then
    Delete(Host, 1, 8)
  else if Pos('://', Host) <> 0 then Exit;
  for I := 1 to Length(Host) do
    if Pos(Host[I], '/?#') > 0 then begin
      Host := Copy(Host, 1, I - 1);
      Break;
    end;
  if Copy(Host, Length(Host) - 3, 4) = ':443' then
    Delete(Host, Length(Host) - 3, 4);
  if (Length(Host) > 253) or (Pos('.', Host) < 2) then Exit;
  Start := 1;
  for I := 1 to Length(Host) + 1 do begin
    if (I > Length(Host)) or (Host[I] = '.') then begin
      LabelPart := Copy(Host, Start, I - Start);
      if (Length(LabelPart) = 0) or (Length(LabelPart) > 63) then Exit;
      if (LabelPart[1] = '-') or (LabelPart[Length(LabelPart)] = '-') then Exit;
      Start := I + 1;
    end else if Pos(Host[I], 'abcdefghijklmnopqrstuvwxyz0123456789-') = 0 then Exit;
  end;
  // Exclude IP literals and numeric TLDs that browsers may canonicalize as IPv4.
  if Pos(LabelPart[1], 'abcdefghijklmnopqrstuvwxyz') = 0 then Exit;
  Result := 'https://' + Host;
end;

procedure InitializeWizard();
begin
  DomainPage := CreateInputQueryPage(wpWelcome, 'Dashboard domain',
    'Which dashboard can use this scanner?',
    'Enter your department''s domain or paste its HTTPS dashboard URL. Setup will use the site origin for this Windows account.');
  DomainPage.Add('Dashboard domain or URL:', False);
  DomainPage.Values[0] := ExpandConstant('{param:DashboardUrl|' +
    GetPreviousData('DashboardOrigin', 'https://cebuhealthtrack.vercel.app') + '}');
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if CurPageID <> DomainPage.ID then Exit;
  Origin := NormalizeOrigin(DomainPage.Values[0]);
  Result := Origin <> '';
  if Result then DomainPage.Values[0] := Origin
  else SuppressibleMsgBox('Enter a valid HTTPS dashboard domain, for example https://cebuhealthtrack.vercel.app.', mbError, MB_OK, IDOK);
end;

function DashboardOrigin(Param: String): String;
begin
  Result := Origin;
end;

procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  SetPreviousData(PreviousDataKey, 'DashboardOrigin', Origin);
end;

function StopInstalledBridge(): Boolean;
var
  Bridge: String;
  Status: Integer;
begin
  Bridge := ExpandConstant('{app}\CebuScanner.exe');
  Result := True;
  if FileExists(Bridge) then
    Result := Exec(Bridge, '--stop-for-setup', ExpandConstant('{app}'),
      SW_HIDE, ewWaitUntilTerminated, Status) and (Status = 0);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Origin := NormalizeOrigin(DomainPage.Values[0]);
  if Origin = '' then Result := 'A valid HTTPS dashboard domain is required.'
  else if not StopInstalledBridge() then Result := 'The installed bridge could not close. Finish scanning and try setup again.'
  else Result := '';
end;

function InitializeUninstall(): Boolean;
begin
  Result := StopInstalledBridge();
  if not Result then
    SuppressibleMsgBox('The scanner bridge could not close. Finish scanning and try uninstalling again.', mbError, MB_OK, IDOK);
end;

function ReadyToStart(): Boolean;
var
  Status: Integer;
begin
  repeat
    Result := Exec(ExpandConstant('{app}\CebuScanner.exe'), '--check-setup-port',
      ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Status) and (Status = 0);
    if Result then Exit;
    Log('Automatic launch deferred: loopback port 17654 is unavailable or the bridge could not start.');
  until SuppressibleMsgBox('Setup installed the bridge, but it cannot start on port 17654. ' +
    'If an older bridge is running, close it and remove its old login shortcut. ' +
    'Choose Yes to retry, or No to finish. The new login shortcut is already installed.',
    mbInformation, MB_YESNO, IDNO) <> IDYES;
end;
