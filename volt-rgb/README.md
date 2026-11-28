# Volt RGB

Kostenlose Windows-App, die RGB-Tastaturen beim Tippen leuchten lässt – mit **Spinnennetz**, **Welle**, **Glühen**, **Statisch**, **Atmen** und **Regenbogen**, in jeder Farbe oder mit Farbwechsel bei jedem Tastendruck.

**Download:** https://obimokenobix.github.io/elektron-gx/volt-rgb.html

## So funktioniert's

- **Windows „Dynamische Beleuchtung“** (Windows 11): Volt RGB steuert jede Tastatur, die Windows dort anzeigt. Damit das Licht auch im Hintergrund (z. B. beim Spielen) läuft, unter *Einstellungen → Personalisierung → Dynamische Beleuchtung → Hintergrund-Lichtsteuerung* „Volt RGB“ ganz nach oben ziehen.
- **OpenRGB** (optional): Steht die Tastatur nicht in den Windows-Einstellungen, [OpenRGB](https://openrgb.org) installieren und den SDK-Server starten. Volt RGB verbindet sich automatisch mit `127.0.0.1:6742`.
- Die Tastatur braucht RGB pro Taste. Die App merkt sich nur, *welche* Taste gerade gedrückt wurde (damit das Licht dort startet), und speichert oder verschickt nichts.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/Core` | Effekt-Engine (ohne Windows-Abhängigkeit, testbar) und deutsches Tastatur-Layout |
| `src/App` | WinForms-App: Oberfläche, Tasten-Hook, Dynamische Beleuchtung (`Windows.Devices.Lights.LampArray`), OpenRGB |
| `package` | MSIX-Manifest mit `com.microsoft.windows.lighting`-Erweiterung (nötig für Hintergrund-Licht) |
| `installer` | Inno-Setup-Skript: trägt das Paket-Zertifikat ein und installiert das MSIX |
| `test` | Vorschau-Renderer für die Effekte |

Neue Version: Nummer in `version.txt` erhöhen und auf `main` pushen – der Workflow *Volt RGB* baut und veröffentlicht `VoltRGB-Setup.exe` als Release `volt-rgb-vX`.
