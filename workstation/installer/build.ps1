[CmdletBinding()]
param([string] $Compiler = 'ISCC.exe')

$ErrorActionPreference = 'Stop'
$output = Join-Path $PSScriptRoot '..\..\build\scanner-installer'
$null = New-Item -ItemType Directory -Force -Path $output
$output = (Resolve-Path -LiteralPath $output).Path
$payload = Join-Path $output ('payload-' + [Guid]::NewGuid().ToString('N'))
$project = Join-Path $PSScriptRoot '..\scanner\CebuScanner.csproj'
$compilerPath = (Get-Command $Compiler -CommandType Application -ErrorAction Stop).Source
try {
    & dotnet publish $project -c Release -r win-x64 --self-contained true -p:OutputType=WinExe -p:DebugType=None -p:DebugSymbols=false -p:IsTransformWebConfigDisabled=true -o $payload
    if ($LASTEXITCODE -ne 0) { throw 'Scanner bridge publish failed.' }
    & $compilerPath "/DPayload=$payload" "/DOutputDirectory=$output" (Join-Path $PSScriptRoot 'CebuScanner.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Scanner installer compilation failed.' }
} finally {
    if (Test-Path -LiteralPath $payload) {
        $resolved = (Resolve-Path -LiteralPath $payload).Path
        if ((Split-Path -Parent $resolved) -eq $output -and (Split-Path -Leaf $resolved) -match '^payload-[a-f0-9]{32}$') {
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
}
