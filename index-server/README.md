# HyperSearch-Index

Der eigene Suchindex für **HyperSearch X** im Volt-Browser. Er besteht aus drei Teilen:

- **Crawler:** Er besucht Webseiten (am Anfang Gaming-Seiten, Liste in `config.json`) und folgt ihren Links. Dabei hält er sich an `robots.txt` und wartet pro Webseite mindestens 5 Sekunden zwischen zwei Abrufen.
- **Index:** Titel, Beschreibung und Text jeder Seite werden durchsuchbar gespeichert, mit SQLite-Volltextsuche, die in Node eingebaut ist. Zusatzpakete braucht es keine.
- **Such-Schnittstelle:** `GET /search?q=minecraft` liefert die besten Treffer als JSON. Suchanfragen werden nicht gespeichert.

## Server einrichten (ca. 10 Minuten)

1. **Server mieten:** Ein kleiner Cloud-Server mit **Ubuntu** reicht für den Anfang, etwa bei Hetzner, Netcup oder IONOS. Empfohlen sind **2–4 GB RAM** und **mindestens 40 GB SSD**, denn 200.000 Seiten brauchen ungefähr 10 GB.
2. **Domain verbinden:** Bei deinem Domain-Anbieter einen **A-Eintrag** anlegen, zum Beispiel `suche.deinedomain.at` → IP-Adresse des Servers.
3. **Einloggen und installieren:** Mit dem Server verbinden (`ssh root@IP-ADRESSE`) und diesen einen Befehl ausführen:

   ```
   curl -fsSL https://raw.githubusercontent.com/obimokenobix/elektron-gx/main/index-server/install.sh | sudo bash -s -- suche.deinedomain.at
   ```

   Das Skript installiert Docker, startet den Index und holt automatisch ein HTTPS-Zertifikat (über Caddy).
4. **Prüfen:** `https://suche.deinedomain.at` im Browser öffnen. Dort steht, wie viele Seiten schon im Index sind.
5. **In Volt eintragen:** GX Control → Design → **Eigener Suchindex** → Adresse eintragen.

Passwörter oder Schlüssel des Servers gibst du nirgends in Volt ein. Volt braucht nur die Adresse.

## Wie schnell wächst der Index?

Mit den Standardwerten (6 gleichzeitige Abrufe, 5 Sekunden Pause pro Webseite) kommen je nach Seiten ungefähr **20.000–60.000 Seiten pro Tag** dazu. Die Grenze liegt bei 200.000 Seiten (`maxPages` in `config.json`).

## Anpassen

In `config.json`:

| Einstellung | Bedeutung |
|---|---|
| `allowedDomains` | nur diese Webseiten (und ihre Unterdomains) werden gecrawlt |
| `seeds` | Startseiten |
| `maxPages` | höchstens so viele Seiten im Index |
| `maxDepth` | wie viele Klicks weit von den Startseiten aus |
| `hostDelaySec` | Pause pro Webseite zwischen zwei Abrufen (nicht unter 3 setzen) |
| `languages` | nur Seiten in diesen Sprachen aufnehmen |

Nach einer Änderung auf dem Server: `cd /opt/elektron-gx/index-server && git pull && docker compose up -d --build`

## Befehle auf dem Server

```
docker compose logs -f index      # zusehen, was der Crawler macht
docker compose restart index      # neu starten
docker compose down               # anhalten (Index bleibt gespeichert)
```

## Schnittstelle

`GET /search?q=<Suche>&page=1&lang=de` →

```json
{ "query": "minecraft redstone", "total": 42, "ms": 3,
  "results": [ { "title": "Redstone in Minecraft", "url": "https://…", "host": "…", "snippet": "…" } ] }
```

`GET /stats` zeigt, wie viele Seiten im Index sind und wie viele in der Warteschlange warten.

## Testen

```
npm test
```

Der Test startet eine kleine Test-Webseite auf dem eigenen PC, crawlt sie und prüft unter anderem robots.txt, noindex und die Suche mit Umlauten.
