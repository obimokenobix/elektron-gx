# Volt – der schnelle, sichere Gaming-Browser

*Volt hieß bis Version 3 „Elektron“ – Elektron bleibt der Name der Marke dahinter.*

![Volt](docs/img/og.png)

**Kostenloser Browser für PC-Gamer mit der eigenen Engine Avolos (Chromium-Basis).** Gaming-Modus, RAM-/CPU-/Netzwerk-Limiter, Split-Screen, schwebende Fenster, Werbeblocker inkl. YouTube, Chrome-Erweiterungen, Claude & ChatGPT in der Seitenleiste.

**[⬇ Download für Windows](https://obimokenobix.github.io/elektron-gx/)** · [Alle Versionen](https://github.com/obimokenobix/elektron-gx/releases)

| Split-Screen | Schwebendes Fenster |
| --- | --- |
| ![Split-Screen](docs/img/split.webp) | ![Schwebendes Fenster](docs/img/float.webp) |

## Funktionen

- **GX Control** (Tacho-Symbol links): Live-Anzeige von RAM und CPU des Browsers
- **RAM-Limiter**: legt die am längsten unbenutzten Tabs schlafen, wenn das Limit überschritten wird
- **CPU-Limiter**: friert den hungrigsten Hintergrund-Tab ein, wenn der Browser zu viel CPU braucht
- **Netzwerk-Limiter**: begrenzt die Bandbreite aller Tabs
- **Gaming-Modus** (Strg+Umschalt+G): friert alle Hintergrund-Tabs ein und senkt die Prozess-Priorität des Browsers
- **Beim Minimieren einfrieren**: Tabs ohne Ton ruhen, solange der Browser minimiert ist
- **Werbeblocker** (Ghostery-Engine, volle Listen inkl. Cookie-Banner) mit Zähler, blockiert Werbe-Popups
- **YouTube-Werbung überspringen**: Videowerbung wird stummgeschaltet und sofort übersprungen
- **Split-Screen** (Strg+Umschalt+S): zwei Tabs nebeneinander, Trennlinie ziehbar
- **Schwebende Fenster** (Strg+Umschalt+F): Tab als kleines Fenster immer im Vordergrund, mit Transparenz-Regler
- **Video ausklappen** (Strg+Umschalt+P): Bild-in-Bild, auch automatisch beim Tab-Wechsel oder Minimieren
- **Webcam/Mikrofon-Regeln**: Kamera standardmäßig ohne Nachfrage blockiert
- **Seitenleiste** mit Discord, Twitch, YouTube und WhatsApp – läuft im Hintergrund weiter (z. B. Discord-Sprachkanal)
- **Gaming-Startseite** mit Google-Suche und bearbeitbarem Schnellzugriff
- Dedizierte Grafikkarte erzwingen, FPS-Limit für Browser-Spiele aufheben
- Tabs wiederherstellen (laden erst beim Anklicken), Akzentfarben, Downloads, Berechtigungs-Abfragen

- **Lesezeichen** mit Stern in der Adressleiste, Lesezeichenleiste und Verwaltung; Import aus Edge, Chrome und Opera GX
- **Verlauf** mit Suche und Löschen (letzte Stunde, 24 Stunden, alles)
- **Vorschläge in der Adressleiste** aus Lesezeichen, Verlauf und Google
- **Suchen auf der Seite** (Strg+F), **Downloads-Übersicht** mit Fortschritt, **private Tabs**
- **PDF-Anzeige** und **Rechtschreibprüfung** (Deutsch/Englisch)
- **Chrome-Erweiterungen** aus dem Chrome Web Store (Symbole in der Leiste, Popups, Rechtsklick-Einträge, automatische Updates), Verwaltung unter `elektron://start/extensions.html`
- **Claude und ChatGPT** in der Seitenleiste
- **Phishing- und Malware-Schutz** mit öffentlichen Sperrlisten (Phishing.Database, URLhaus), Warnseite, auch für Downloads
- **Nur-HTTPS-Modus** mit Warnseite für unverschlüsselte Seiten
- **Virenscan für Downloads** mit dem eingebauten Microsoft Defender
- **Automatische Chromium-Sicherheitsupdates** (`.github/workflows/chromium-update.yml`, täglich)
- **Willkommensseite beim ersten Start** mit empfohlenen Erweiterungen (Malwarebytes Browser Guard, Bitwarden, optional Avast) zum Ankreuzen
- **Automatische Updates** über GitHub Releases; als Standardbrowser auswählbar

**Neu in 4.8.2 – VPN mit Erde**

- **VPN-Erde** (`start/vpn.html`, Knopf „VPN“ oben): drehbare Erde mit einem Punkt pro Land – leuchtende Punkte sind die 30 Länder mit Tor-Ausgängen. Antippen → „Bestätigen“ → verbunden. Dazu „⚡ Schnellster Standort“, Länderliste und VPN ausschalten. Rechtsklick auf „VPN“ öffnet weiter das schnelle Menü
- Karte aus Natural Earth (`start/vpn-world.js`, gemeinfrei), gezeichnet mit Canvas ohne zusätzliche Bibliothek

**Neu: Volt für Android mit GX Control**

- **GX Control** (Zahnrad oben in der App, `android/app/src/main/assets/gx`): Einstellungen im Stil von GX Control am PC – Suchmaschine (HyperSearch X, Google, DuckDuckGo, Brave, Startpage), Sicherheits-Check, Werbeblocker, Phishing- und Malware-Schutz, Drittanbieter-Cookies, Pop-ups, Daten beim Schließen löschen, Im Hintergrund einfrieren, Datensparmodus, Akzentfarbe, Webseiten dunkel, Desktop-Ansicht, Textgröße, Startseite, Volt Sync und Browserdaten löschen
- **HyperSearch X auf dem Handy**: dieselbe Suchseite wie am PC (`scripts/android-hyper.js` übernimmt sie beim Bauen); die Daten von Wikipedia, Wikidata und DuckDuckGo holt die App selbst (`AssetServer.kt`)
- **Schutzlisten** (`Shield.kt`, `Blocklist.kt`): Werbeliste, Phishing- und Malware-Listen wie am PC, kompakt als Hash-Tabelle (rund 3 MB für 400 000 Domains), Warnseite mit „Trotzdem öffnen“
- Workflow `android-test.yml`: baut die App, führt die Tests aus und macht Bildschirmfotos im Android-Emulator

**Neu in 4.8.0 – Schneller Start und Wächter**

- **Schneller:** Die Startseite wartet nicht mehr auf Website-Symbole, der nächste neue Tab ist schon vorbereitet, die Oberfläche zeichnet nur noch bei echten Änderungen neu, Verlauf und Lesezeichen werden im Hintergrund gespeichert, Verbindungen entstehen schon beim Tippen
- **Wächter** (`guard.js`): Webseiten können interne Seiten (Passwörter, Einstellungen) weder öffnen noch einbetten; jede interne Seite darf nur noch ihre eigenen Befehle benutzen
- **Schutzlisten repariert:** Beide Quellen waren abgeschaltet, neue Installationen hatten deshalb keine Listen. Phishing kommt jetzt von phish.co.za (mit Reserve-Liste), Virenseiten über das Projekt malware-filter (Daten von URLhaus). Nach einem Fehler gibt es schneller einen neuen Versuch. Bekannte Virenseiten werden auch als Skript oder Verbindung blockiert
- **VPN-Notausschalter:** Ohne VPN-Verbindung geht nichts über die echte IP – auch nicht beim Start, beim Standortwechsel oder wenn Tor abstürzt
- **Popups nur nach Klick**, Popup-Fenster zeigen immer ihre Adresse und haben denselben Schutz wie Tabs
- **Programme speichern** ohne dein Zutun nur nach Rückfrage; ungeprüfte Programme und laufende Virenscans werden vor dem Öffnen abgefangen
- **Passwörter** werden nur nach einem echten Klick und nur in sichtbare Felder eingetragen
- **Rechte:** Benachrichtigungen, Standort & Co. gelten erst nach deiner Zustimmung; private Tabs merken sich nichts; kein Zugriff auf USB-, HID- und serielle Geräte
- **Updates nur über https**, Sicherungsdateien werden beim Wiederherstellen geprüft
- **Werbeblocker** startet sofort mit den gespeicherten Listen und erneuert sie danach

**Neu in 4.7.1 – Funkia KI, Volt Sync, Volt Store und Volt für Android**

- **Volt Sync** (`sync.js`): Lesezeichen, Passwörter und offene Tabs zwischen PCs und Handy abgleichen – ohne Konto und ohne eigenen Server. Volt legt die verschlüsselte Datei `Volt-Sync.voltsync` in einen Ordner deiner Wahl (OneDrive, Google Drive …); AES-256-GCM, Schlüssel per PBKDF2-SHA256 (310 000 Runden) aus deinem Sync-Passwort. Gelöschte Lesezeichen/Passwörter werden mit abgeglichen, pro Eintrag gewinnt der neueste Stand. GX Control → Schutz → Volt Sync; „Tabs von anderen Geräten“ öffnet Tabs vom anderen PC oder Handy
- **Volt Store**: die Erweiterungsseite zeigt 20 handverlesene Erweiterungen mit Kategorien (Sicherheit, YouTube, Twitch, Gaming, Design, Schreiben, KI, Entwickler)
- **Volt für Android** (`android/`): eigener Browser fürs Handy (WebView, DuckDuckGo-Suche, Lesezeichen, Downloads) mit Volt Sync – liest und schreibt dieselbe Sync-Datei wie Volt für Windows (Passwörter werden auf dem Handy nicht angezeigt, aber unverändert mitgeschrieben). Das APK hängt an jedem Release; gebaut wird es im Release-Workflow (Job `android`). Ein fester Signierschlüssel kommt über die Secrets `VOLT_ANDROID_KEYSTORE_B64` und `VOLT_ANDROID_KEYSTORE_PASSWORD`, sonst wird ein Vorschau-Schlüssel benutzt

**Funkia KI (offline)**

- **Funkia** (`funkia.js`, Seite `elektron://start/funkia.html`): die eingebaute KI – läuft komplett auf dem PC über llama.cpp (`node-llama-cpp`, Grafikkarte über Vulkan, sonst Prozessor). Kein Konto, kein API-Schlüssel, keine Daten verlassen den PC
- Ein Modell für alle Modi: **Profi, Witzig, Kreativ, Übersetzer, Coder, Lehrer, Denker** (Denker zeigt seinen Gedankengang). Modell: Qwen3.5-2B (Q4_K_M, Apache-2.0), wird beim ersten Öffnen einmalig geladen (1,3 GB, Fortsetzen möglich, feste SHA-256-Prüfsumme) – nicht im Setup, damit Updates klein bleiben
- Öffnen: Funkia-Symbol in der Seitenleiste, Menü → „Funkia KI“ oder markierten Text per Rechtsklick „Mit Funkia übersetzen / erklären (offline)“
- Antworten werden Wort für Wort angezeigt, Stopp jederzeit, „Neues Gespräch“, Kopieren. Nach 10 Minuten ohne Frage gibt Funkia den Arbeitsspeicher frei; der Spiel-Schutz entlädt das Modell sofort, wenn ein Spiel startet
- Schlüssel-Symbol in der Leiste öffnet die Passwörter (Punkt = für diese Seite gespeichert)

**Neu in 4.6 – Kostenloses VPN und Passwort-Manager**

- **VPN (kostenlos, über Tor):** Knopf „VPN“ oben in der Leiste – Standort wählen (Österreich, Deutschland, Schweiz, USA, Japan … oder „Schnellster Standort“) und einschalten. Volt startet das mitgelieferte `tor.exe` (offizielles Tor Expert Bundle, beim Bauen mit der Signatur der Tor-Browser-Entwickler geprüft – `scripts/fetch-tor.js`) und leitet alle Tabs, auch private, über einen lokalen SOCKS5-Proxy. Kein Konto, kein eigener Server, keine Kosten. WebRTC läuft dann nur noch über den Proxy, damit Video-Chats die echte IP nicht verraten. Tor ist langsamer als ein normales VPN, manche Seiten blockieren Tor
- **Passwort-Manager:** Volt fragt nach dem Anmelden, ob das Passwort gespeichert werden soll (oder ein geändertes aktualisiert werden soll), und füllt es beim nächsten Mal aus – erst wenn du ein Anmeldefeld anklickst, nur im Hauptfenster und nur auf genau derselben Seite (https)
- Verschlüsselt mit der Windows-Verschlüsselung (DPAPI über Electrons safeStorage) in `passwoerter.dat` – nie im Klartext, nie hochgeladen; private Tabs speichern nichts
- Seite „Passwörter“ (Menü → Passwörter oder GX Control → Schutz): suchen, anzeigen, kopieren (nach 30 Sekunden wieder aus der Zwischenablage), bearbeiten, löschen, von Hand hinzufügen, Warnung bei schwachen und mehrfach verwendeten Passwörtern, Generator für sichere Passwörter
- Woher eine Anmeldung kommt, bestimmt Volt selbst aus dem Frame – eine Seite kann nie Passwörter anderer Seiten abfragen

**4.5.1:** HyperSearch X ohne die Leiste „Im ganzen Web suchen“ (DuckDuckGo, Google, Steam …) – die Treffer stehen direkt auf der Seite. Wikipedia-Begriffsklärungen („SSS steht für: …“) erscheinen nicht mehr als Übersicht

**Neu in 4.5 – Avolos-Engine und Spiel-Schutz**

- **Avolos** (`avolos.js`): die eigene Engine von Volt auf Chromium-Basis, sichtbar in GX Control → „Avolos Engine“
  - **Optimierte RAM-Verwaltung:** Speicher-Druck-Schutz – wird der Arbeitsspeicher des ganzen PCs knapp (unter 12 % frei), schlafen die ältesten Hintergrund-Tabs automatisch ein
  - **Eigene GPU-Optimierungen:** Grafik-Profile Leistung (dedizierte GPU), Ausgewogen (Windows entscheidet) und Sparsam (Prozessor-Grafik)
  - **Integrierter Tracking-Schutz:** „Herkunft verbergen“ – fremde Seiten bekommen als Referrer nur noch die Domain, nie die ganze Adresse
  - **Eigene Energieverwaltung:** Energiesparmodus (Auto im Akkubetrieb / An / Aus) – Hintergrund-Tabs frieren nach 1 Minute ein, unbenutzte Tabs schlafen spätestens nach 10 Minuten
  - **Automatische Sicherheitsupdates:** stündliche Update-Suche, Chromium-Sicherheitsfixes täglich über `.github/workflows/chromium-update.yml`
- **Spiel-Schutz:** Volt erkennt laufende PC-Spiele (VALORANT, Fortnite, CS2, LoL, Apex, Roblox, GTA V, Minecraft und über 30 weitere, dazu eigene Programme) und macht sich automatisch klein: Hintergrund-Tabs einfrieren, Priorität senken, Bandbreite der Tabs drosseln (Ping-Schutz; die Seitenleiste mit Discord bleibt schnell) und laufende Downloads pausieren. Ist das Spiel zu, läuft alles von selbst weiter
- Neue Texte, die in einer Sprache noch nicht übersetzt sind, erscheinen auf Englisch statt auf Deutsch
- **Neue Lizenz:** Ab 4.5.0 gilt „Alle Rechte vorbehalten“ (siehe [LICENSE](LICENSE)). Versionen bis 4.4.0 bleiben unter der MIT-Lizenz

**Neu in 4.4 – Echte Web-Treffer und eigener Suchindex**

- **Echte Webseiten statt nur Wikipedia:** HyperSearch X zeigt unter der Übersicht Treffer aus dem ganzen Web (über DuckDuckGo, ohne Konto, ohne API-Schlüssel). Bei Firmen und Marken steht die **offizielle Webseite** ganz oben (aus Wikidata, z. B. „Xiaomi“ → mi.com). Wikipedia kommt danach unter „Mehr auf Wikipedia“ (3 Treffer, Rest auf Knopfdruck); die Übersicht oben bleibt die Wikipedia-Karte

- **HyperSearch-Index** (`index-server/`): eigener Crawler, Volltext-Index (SQLite FTS5) und Such-Schnittstelle zum Selbst-Hosten – Start mit Gaming-Seiten, hält sich an robots.txt, Installation mit einem Befehl (Docker + automatisches HTTPS). Anleitung: [index-server/README.md](index-server/README.md)
- Volt zeigt in HyperSearch X die **Web-Treffer aus dem eigenen Index** über dem Wikipedia-Wissen, sobald in GX Control → Design → „Eigener Suchindex“ die Server-Adresse eingetragen ist

**Neu in 4.3 – Übersicht als Wikipedia-Karte**

- Die Übersicht oben in HyperSearch X ist jetzt die Wikipedia-Erklärung zum besten Treffer: Titel, kurze Einordnung, ein Absatz – baut sich Wort für Wort auf, ohne „Ganzen Artikel lesen“. Die Karte rechts entfällt
- Die KI-Übersicht mit eigenem API-Schlüssel (4.1) und die zusammengesetzte Übersicht (4.2) wurden entfernt; gespeicherte Schlüssel werden beim Update gelöscht. Schalter: GX Control → Design → „Übersicht in HyperSearch X“ (An/Aus)

**Neu in 4.2 – Übersicht ohne KI**

- **4.2.1:** Übersicht (mit und ohne KI) im Stil der Wikipedia-Karte: Titel, kurze Einordnung, ein Absatz – ohne Stichpunkte und Nummern
- **Übersicht ohne KI** (`answer.js`, Standard): HyperSearch X holt mehrere passende Wikipedia-Artikel und die Sofort-Antwort von DuckDuckGo und stellt daraus die passendsten Sätze mit Quellen [1], [2] zusammen – erscheint wie eine KI-Antwort, braucht aber kein Konto und keinen Schlüssel und erfindet nichts
- GX Control → Design → „Übersicht in HyperSearch X“: Ohne KI / Mit KI (API) / Aus. Wer schon einen KI-Schlüssel eingetragen hatte, behält die KI-Übersicht

**Neu in 4.1 – KI-Übersicht**

- **KI-Übersicht in HyperSearch X** (`ai.js`): kurze Antwort mit Quellen oben auf der Suchseite – wie „AI Overview“ bei Google. Mit eigenem API-Schlüssel von Anthropic (Claude Haiku 5.5) oder OpenAI (gpt-6-luna), live Wort für Wort, mit Verweisen [1] auf die Wikipedia-Treffer
- Einstellbar in GX Control → Design → „KI-Übersicht“: Anbieter, Automatisch / Auf Knopfdruck / Aus. Der Schlüssel wird mit Windows verschlüsselt (`safeStorage`) gespeichert und nie in Sicherungen übernommen; private Tabs bekommen keine KI-Übersicht

**Neu in 4.0 – Volt**

- **Neuer Name: Volt** – mit neuem Logo. Lesezeichen, Verlauf, Einstellungen und Standardbrowser-Eintrag bleiben erhalten, Updates laufen nahtlos weiter (die Programmdatei heißt intern weiterhin `Elektron.exe`)
- **Zweiter Virenscanner** (`hashscan.js`): Jeder Download wird zusätzlich zum Microsoft Defender mit der [Malware Hash Registry](https://hash.cymru.com/) von Team Cymru abgeglichen (über 30 Antivirus-Datenbanken). Übertragen wird nur der SHA-1-Fingerabdruck per DNS, nie die Datei. Erkannte Schadsoftware wird in `%APPDATA%\Elektron GX\Quarantaene` verschoben
- **HyperSearch X** (`hyper.js`, `start/search.html`): eigene Suche mit Sofort-Rechner (`(12+8)*3`), Wissen aus Wikipedia mit Infokarte, Websuche über DuckDuckGo/Brave/Startpage/Google ohne Tracking. Als Suchmaschine wählbar
- **Abkürzungen (Bangs) in der Adressleiste** für jede Suchmaschine: `!yt`, `!w`, `!gh`, `!st`, `!map`, `!r`, `!tw`, `!d`, `!b`, `!sp`, `!g`
- **Rechner in der Adressleiste**: Rechnungen zeigen das Ergebnis schon in den Vorschlägen
- **Designs & Anpassungen** (`start/design.html`, Menü oder Rechtsklick → „Design für diese Seite …“): eigenes CSS für jede Webseite (gilt auch für Unterseiten) und für die Browser-Oberfläche, mit Vorlagen (Dunkelmodus erzwingen, größere Schrift, Animationen aus, OLED-Schwarz …). Notausgang: `Elektron.exe --ohne-design`
- **Tabs automatisch schlafen legen**: unbenutzte Tabs geben nach 5 Min. bis 4 Std. (Standard 30 Min.) ihren Arbeitsspeicher frei, Tabs mit Ton nie

**Neu in 3.0 – Elektron Studio und neuer Name**

- Der Browser heißt jetzt **Elektron** (Daten bleiben im bisherigen Ordner `%APPDATA%\Elektron GX`, Updates laufen nahtlos weiter)
- **Volt Studio** (Strg+Umschalt+E, `start/studio.html`): Node-Editor wie in Unreal Engine
  - **Shader & Bilder**: Bild aus dem Internet oder vom PC, Verlauf, Rauschen, Muster, Plasma → Effekte (Helligkeit, Farbton, Unschärfe, Pixel, Glitch, Wellen, Neon-Kanten, Kaleidoskop …) → Mischen/Maske → eigener GLSL-Shader → Live-Vorschau (WebGL 2), als PNG speichern oder als Startseiten-Hintergrund setzen
  - **Abläufe** (wie Blueprints): Auslöser (Start, Seite geöffnet, Uhrzeit, Intervall, Strg+Alt+1–9, Gaming-Modus, Download) → Bedingungen → Aktionen (Tab öffnen, Gaming-Modus, Werbeblocker, Hinweis, Ton, Screenshot, Seitenleiste, Hintergrund, Stil, Warten …); läuft im Hauptprozess (`flows.js`), nur eingebaute, sichere Aktionen

**Neu in 2.7 – Datenschutz und Sicherheit**

- **DuckDuckGo als Standard-Suche** (einmalige Umstellung mit Hinweis und „Zurück zu Google“)
- **Werbe-Schnittstellen von Chromium aus**: Topics, FLEDGE/Interessengruppen, Attribution Reporting, Shared Storage
- **Client Hints gekürzt** (keine genaue Windows-/Browser-Version, Architektur, Modell)
- **Tracking-Pings** (`<a ping>`, Beacons) an fremde Seiten blockiert
- **Doppelgänger-Warnung** (`lookalike.js`): paypa1.com, steamcommunlty.com, kyrillische Buchstaben … mit Knopf zur echten Seite
- **Downloads als „aus dem Internet“ markiert** (Mark of the Web) – Windows SmartScreen prüft beim Öffnen
- **Maximale Sicherheit** (optional): JavaScript ohne JIT-Compiler
- **Schnellere Sicherheitsupdates**: CI prüft alle 3 Stunden auf neue Electron-/Chromium-Versionen, der Browser stündlich

**Neu in 2.6 – Datenschutz**

- **Schild in der Adressleiste**: zeigt pro Seite, was blockiert wurde; Werbeblocker, Fremd-Cookies und Fingerprint-Schutz pro Seite abschaltbar; **JavaScript pro Seite blockieren**; **Seite beim Schließen vergessen** (Cookies und Website-Daten löschen)
- **Links säubern**: entfernt utm_, fbclid, gclid & Co., überspringt Umleitungs-Tracker (Google, Facebook, Instagram, YouTube, Reddit …), öffnet AMP-Seiten im Original (`privacy.js`)
- **WebRTC-IP-Schutz**: Webseiten sehen deine lokale IP-Adresse nicht (auch hinter VPN)
- **Global Privacy Control** (`Sec-GPC: 1` und `navigator.globalPrivacyControl`)
- **Stärkerer Fingerprint-Schutz**: zusätzlich Audio, und jetzt auch in eingebetteten Frames (iframes)
- **Website-Symbole ohne Google** (`favicons.js`): direkt von der Seite, mit Zwischenspeicher
- **Suchmaschine wählbar**: Google, DuckDuckGo, Brave Search, Startpage; Suchvorschläge abschaltbar
- **Links vorladen abschaltbar** (in privaten Tabs immer aus)
- **Oberfläche über eigenes Protokoll** (`elektron-ui://`) – Datei-Sonderrechte (Fuse) wieder aus

**Neu in 2.5 – Sicherheit**

- **Sicherheits-Check** in GX Control: zeigt auf einen Blick, welche Schutzfunktionen aktiv sind
- **Fremd-Cookies blockieren** (Tracking-Schutz) mit Ausnahmen für Anmelden, Captchas, Bezahlen und Seiten derselben Firma (`privacy.js`)
- **Schutz vor Fingerprinting**: Canvas-Rauschen pro Seite und Browser-Start, allgemeiner WebGL-Grafikkarten-Name, einheitliche CPU-/RAM-Werte (`preload-internal.js`)
- **Sicheres DNS** (DNS über HTTPS mit Quad9, sperrt zusätzlich Schadsoftware-Domains)
- **Gehärtetes Programm** (Electron-Fuses): kein `ELECTRON_RUN_AS_NODE`, kein `NODE_OPTIONS`, kein `--inspect`, verschlüsselte Cookies, App-Code nur aus geprüftem `app.asar` (ASAR-Integrität)
- **Starttest vor jeder Veröffentlichung**: Die gebaute Windows-Version wird im CI gestartet – nur wenn sie läuft, wird sie veröffentlicht

**Neu in 2.4**

- **Browser-Stil umschaltbar**: Gaming (alle Extras) oder Normal (ruhig, blau, ohne Gaming-Anzeigen) – Menü oder GX Control → Design
- **8 Hintergründe** für die Startseite (Neon, Schlicht, Nebel, Galaxie, Retro, Polarlicht, Wellen, eigenes Bild)
- **Deine Steam-Spiele** auf der Startseite, Start mit einem Klick
- **Grafikkarten-Anzeige** in GX Control (Auslastung, Temperatur, VRAM, Watt) über `nvidia-smi` bei NVIDIA-Karten
- **Screenshots** (Strg+Umschalt+X, auch ganze Seite) – gespeichert unter Bilder\Volt und in die Zwischenablage kopiert
- **Lesemodus** (F9 oder Buch-Symbol): nur Text, ohne Werbung und Menüs
- **KI per Rechtsklick**: Seite zusammenfassen, Markiertes erklären (Claude oder ChatGPT)
- **Übersetzen** von Seiten und markiertem Text (Google Übersetzer)
- **Sichern & Wiederherstellen** von Lesezeichen, Schnellzugriff und Einstellungen als Datei
- **Schnelleres Laden**: Verbindung wird schon beim Zeigen auf einen Link aufgebaut, Erweiterungen laden parallel zum Fenster

## Tastenkürzel

| Kürzel | Aktion |
|---|---|
| Strg+T / Strg+W | Neuer Tab / Tab schließen |
| Strg+Umschalt+T | Geschlossenen Tab wiederherstellen |
| Strg+Tab, Strg+1…9 | Tabs wechseln |
| Strg+L | Adressleiste |
| F5 / Strg+F5 | Neu laden / ohne Cache |
| Alt+← / Alt+→ | Zurück / Vor |
| F11 | Vollbild |
| Strg+Umschalt+G | Gaming-Modus |
| Strg+Umschalt+S | Split-Screen |
| Strg+Umschalt+F | Tab als schwebendes Fenster |
| Strg+Umschalt+P | Video ausklappen (Bild-in-Bild) |
| Strg+Umschalt+X | Screenshot |
| F9 | Lesemodus |
| Strg+Umschalt+N | Privater Tab |
| Strg+D / Strg+Umschalt+B / Strg+Umschalt+O | Lesezeichen setzen / Leiste ein-aus / verwalten |
| Strg+H / Strg+J | Verlauf / Downloads |
| Strg+F, F3 | Auf der Seite suchen, nächster Treffer |
| Strg+P | Drucken |
| Strg+Plus / Minus / 0 | Zoom |
| F12 | Entwicklertools |

## Selbst bauen (Windows)

Voraussetzung: [Node.js](https://nodejs.org) (LTS).

```
npm install
npm start            # Browser starten
npm run dist:win     # Windows-Installer in dist\ erzeugen
```

## Updates veröffentlichen

1. In `package.json` die Versionsnummer erhöhen (z. B. 2.0.0 → 2.0.1), committen und hochladen.
2. GitHub baut den Installer automatisch auf Windows (`.github/workflows/release.yml`) und veröffentlicht ihn als Release.
3. Fertig – installierte Browser finden das Update innerhalb von 4 Stunden (oder sofort über „Nach Updates suchen“).

Die Update-Adresse (`releases/latest/download/`) steht in `update.json` und lässt sich in GX Control → Updates ändern.
Die Webseite liegt im Ordner `docs/` und wird über GitHub Pages veröffentlicht: https://obimokenobix.github.io/elektron-gx/
Neue Chromium-Sicherheitsupdates kommen durch eine neuere Electron-Version: `npm install electron@latest`, Version erhöhen, neu bauen, hochladen.

## Grenzen

- Netflix, Disney+ und andere DRM-Dienste funktionieren nicht (kein Widevine in Electron).
- Sehr umfangreiche Chrome-Erweiterungen (z. B. mit eigener Seitenleiste) laufen evtl. nur teilweise.
- Die App ist nicht signiert – Windows SmartScreen fragt bei der Installation nach.
- Kein Passwort-Manager und keine Synchronisierung zwischen Geräten.

## Projektstruktur

- `main.js` – Hauptprozess: Fenster, Tabs, Limiter, Gaming-Modus, Werbeblocker, Updates
- `store.js` – Lesezeichen, Verlauf, Downloads (JSON im Benutzerordner)
- `extensions.js` – Chrome-Erweiterungen und Chrome Web Store
- `installer.nsh` – Registrierung als Browser bei Windows
- `guard.js` – Wächter: Regeln zwischen Webseiten und Browser (Test: `node test/guard.test.js`)
- `hashscan.js` – zweiter Virenscanner (Malware Hash Registry, nur Fingerabdruck per DNS)
- `hyper.js` – HyperSearch X: Rechner, Abkürzungen (!yt …), Wikipedia-Sprache
- `preload-ui.js` – sichere Brücke zwischen Oberfläche und Hauptprozess
- `preload-float.js`, `ui/float.*` – Leiste der schwebenden Fenster
- `ui/` – Browser-Oberfläche (Tabs, Adressleiste, Seitenleiste, GX Control)
- `start/` – Startseite, Fehlerseite, HyperSearch X (`search.html`) und Designs (`design.html`) unter `elektron://start/`
- `assets/` – Logo und Icons

## Lizenz

Copyright © 2026 Elektron. **Alle Rechte vorbehalten.** Volt darf kostenlos heruntergeladen und benutzt werden. Den Quellcode oder Teile davon zu kopieren, zu verändern, weiterzugeben oder für eigene Projekte zu verwenden, ist ohne schriftliche Erlaubnis nicht erlaubt. Enthaltene Software anderer Hersteller (Chromium, Electron, Ghostery …) steht unter deren eigenen Lizenzen. Details: [LICENSE](LICENSE)

## Microsoft Store

1. Kostenloses Entwicklerkonto unter https://storedeveloper.microsoft.com anlegen und den Namen „Volt“ reservieren.
2. Im Partner Center unter *Produktidentität* die Werte *Package/Identity/Name*, *Package/Identity/Publisher* und *PublisherDisplayName* in `package.json` → `build.appx` eintragen (`identityName`, `publisher`, `publisherDisplayName`).
3. Auf GitHub unter *Actions → Microsoft Store → Run workflow* das Paket bauen und die `.appx` aus den Artefakten im Partner Center hochladen.
4. Datenschutz-Adresse für den Store: https://obimokenobix.github.io/elektron-gx/datenschutz.html
