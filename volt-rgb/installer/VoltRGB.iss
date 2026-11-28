; Installer für Volt RGB (nur für die Razer Ornata V3 X).
; Installiert nur für den aktuellen Benutzer – keine Admin-Rechte nötig.

#ifndef MyVersion
  #define MyVersion "1.1.0"
#endif

[Setup]
AppId={{7B3E2C1A-5D4F-4E8B-9A61-2F0C9D7E4B35}
AppName=Volt RGB
AppVersion={#MyVersion}
AppVerName=Volt RGB {#MyVersion}
AppPublisher=Johannes
DefaultDirName={localappdata}\Programs\Volt RGB
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
OutputDir=..\out
OutputBaseFilename=VoltRGB-Setup
SetupIconFile=..\assets\app.ico
UninstallDisplayIcon={app}\VoltRGB.exe
UninstallDisplayName=Volt RGB
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
MinVersion=10.0.19041
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=force

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Messages]
de.WelcomeLabel2=Volt RGB bringt Blitz-, Hitze-, Atem- und Regenbogen-Licht auf deine Razer Ornata V3 X.%n%nKlick auf „Installieren“.

[Tasks]
Name: "desktop"; Description: "Symbol auf dem Desktop"; Flags: unchecked

[Files]
Source: "..\pkg\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Volt RGB"; Filename: "{app}\VoltRGB.exe"
Name: "{autodesktop}\Volt RGB"; Filename: "{app}\VoltRGB.exe"; Tasks: desktop

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "VoltRGB"; \
  ValueData: """{app}\VoltRGB.exe"" --tray"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\VoltRGB.exe"; Description: "Volt RGB jetzt starten"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM VoltRGB.exe"; Flags: runhidden; RunOnceId: "StopVoltRGB"

[Code]
procedure StopApp();
var
  Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM VoltRGB.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopApp();
  Result := '';
end;
