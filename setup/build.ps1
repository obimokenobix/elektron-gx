# Baut Volt-Setup.exe (das kleine Setup mit eigener Oberfläche) mit dem csc.exe aus .NET Framework 4,
# das bei jedem Windows dabei ist. Aufruf aus dem Projektordner:  pwsh setup/build.ps1 -Out dist/Volt-Setup.exe
param([string]$Out = "dist/Volt-Setup.exe")
$ErrorActionPreference = 'Stop'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "csc.exe nicht gefunden: $csc" }
New-Item -ItemType Directory -Force -Path (Split-Path $Out) | Out-Null
$res = 1..8 | ForEach-Object { "/resource:setup\img\s$_.png,s$_.png" }
& $csc /nologo /codepage:65001 /optimize+ /target:winexe "/out:$Out" /win32icon:assets\icon.ico /win32manifest:setup\app.manifest `
  /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll @res setup\VoltSetup.cs
if ($LASTEXITCODE -ne 0) { throw "Setup konnte nicht gebaut werden" }
Get-Item $Out | Select-Object Name, Length
