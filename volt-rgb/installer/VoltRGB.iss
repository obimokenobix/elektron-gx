; Installer für Volt RGB: vertraut dem Zertifikat des App-Pakets und installiert dann das Paket (MSIX).
; Das Paket ist nötig, damit Windows Volt RGB unter „Hintergrund-Lichtsteuerung“ anzeigt.

#ifndef MyVersion
  #define MyVersion "1.0.0"
#endif

[Setup]
AppId={{7B3E2C1A-5D4F-4E8B-9A61-2F0C9D7E4B35}
AppName=Volt RGB
AppVersion={#MyVersion}
AppPublisher=Elektron
AppPublisherURL=https://obimokenobix.github.io/elektron-gx/volt-rgb.html
DefaultDirName={autopf}\Volt RGB
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=admin
Uninstallable=no
CreateAppDir=no
OutputDir=..\out
OutputBaseFilename=VoltRGB-Setup
SetupIconFile=..\assets\app.ico
WizardStyle=modern
WizardSizePercent=100
Compression=lzma2/max
SolidCompression=yes
MinVersion=10.0.19041
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Messages]
de.WelcomeLabel2=Volt RGB bringt Spinnennetz-, Wellen- und Regenbogen-Licht auf deine Tastatur.%n%nKlick auf „Installieren“.
de.FinishedLabel=Volt RGB ist installiert. Du findest es im Startmenü.%n%nTipp: Unter Windows-Einstellungen → Personalisierung → Dynamische Beleuchtung „Volt RGB“ ganz nach oben ziehen.

[Files]
Source: "..\out\VoltRGB.msix"; DestDir: "{tmp}"; Flags: deleteafterinstall
Source: "..\out\VoltRGB.cer"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; \
  Parameters: "-NoProfile -WindowStyle Hidden -Command ""$p = Get-AppxPackage -Name Elektron.VoltRGB; if ($p) {{ Start-Process ('shell:AppsFolder\' + $p.PackageFamilyName + '!VoltRGB') }"""; \
  Description: "Volt RGB jetzt starten"; Flags: postinstall nowait skipifsilent runasoriginaluser runhidden

[Code]
function RunPs(const Cmd: String; AsUser: Boolean; var Code: Integer): Boolean;
var
  Params: String;
begin
  Params := '-NoProfile -ExecutionPolicy Bypass -Command "' + Cmd + '"';
  if AsUser then
    Result := ExecAsOriginalUser(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, Code)
  else
    Result := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Code: Integer;
  Log: String;
begin
  if CurStep <> ssPostInstall then Exit;
  Log := ExpandConstant('{tmp}\voltrgb-install.log');

  WizardForm.StatusLabel.Caption := 'Zertifikat wird eingetragen …';
  RunPs('Import-Certificate -FilePath ''' + ExpandConstant('{tmp}\VoltRGB.cer') +
        ''' -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null', False, Code);

  WizardForm.StatusLabel.Caption := 'Volt RGB wird installiert …';
  Log := ExpandConstant('{localappdata}\VoltRGB-install.log');
  if not RunPs('try { Get-Process VoltRGB -ErrorAction SilentlyContinue | Stop-Process -Force; ' +
               'Add-AppxPackage -Path ''' + ExpandConstant('{tmp}\VoltRGB.msix') + ''' -ForceApplicationShutdown -ErrorAction Stop; exit 0 } ' +
               'catch { $_ | Out-File -FilePath ''' + Log + '''; exit 1 }', True, Code) or (Code <> 0) then
  begin
    MsgBox('Volt RGB konnte nicht installiert werden.' + #13#10 + #13#10 +
           'Details stehen in:' + #13#10 + Log + #13#10 + #13#10 +
           'Tipp: Windows 10 (2004) oder neuer wird gebraucht, Windows 11 für Licht im Hintergrund.', mbError, MB_OK);
  end;
end;
