# Volt RGB (privat)

Johannes' eigene Licht-App für **genau eine Tastatur: die Razer Ornata V3 X**. Andere Tastaturen werden absichtlich nicht unterstützt.

Die Ornata V3 X hat nur **eine Lichtzone** – die ganze Tastatur leuchtet immer in einer Farbe. Deshalb reagieren alle Effekte mit der ganzen Tastatur:

| Effekt | Was passiert |
|---|---|
| Blitz | Jeder Tastendruck lässt die Tastatur aufblitzen (mit Farbwechsel: jede Taste eine neue Farbe) |
| Hitze | Je schneller du tippst, desto heißer: Blau → Grün → Gelb → Rot |
| Atmen, Regenbogen, Statisch, Aus | wie der Name sagt |

## So funktioniert's

- Erkennt die Ornata V3 X über die USB-Kennung (Razer `VID_1532`, `PID_0294` bzw. `PID_02A2`) oder den Gerätenamen.
- Steuert das Licht über **Razer Synapse** (offizielle Chroma-Schnittstelle auf `localhost:54235`). In Windows muss „Dynamische Beleuchtung“ dafür aus sein.
- Ersatzweg: OpenRGB (SDK-Server), ebenfalls nur für die Ornata V3 X.
- Merkt sich nur, *dass* eine Taste gedrückt wurde – nichts wird gespeichert oder verschickt.

Gebaut wird über den Workflow *Volt RGB*; das Ergebnis landet als **Entwurf-Release** (nicht öffentlich).
