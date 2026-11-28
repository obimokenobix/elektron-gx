using System.Text;
using VoltRgb;

// Rendert Effekt-Bilder der Vorschau-Tastatur als Textdatei (eine Zeile pro Bild: Farben als Hex)
// Aufruf: Preview <effekt> <farbwechsel 0/1> <sekunden> <datei>
var effect = Enum.Parse<EffectKind>(args[0]);
var cycle = args[1] == "1";
var secs = double.Parse(args[2], System.Globalization.CultureInfo.InvariantCulture);
var engine = new Engine();
engine.Settings = new EffectSettings { Effect = effect, ColorCycle = cycle };
var surf = new LayoutSurface();
var text = args.Length > 4 ? args[4] : "HALLO JOHANNES WAS GEHT";
var gap = args.Length > 5 ? double.Parse(args[5], System.Globalization.CultureInfo.InvariantCulture) : 0.17;
var sb = new StringBuilder();
// Tasten-Liste schreiben
sb.AppendLine(string.Join(";", Layout.Keys.Select(k => FormattableString.Invariant($"{k.X:0.##},{k.Y:0.##},{k.W:0.##},{k.H:0.##},{k.Label}"))));
var buf = new Rgb[surf.LampCount];
int frame = 0; int next = 0;
for (double t = 0; t < secs; t += 1 / 30.0, frame++)
{
    while (next < text.Length && 0.4 + next * gap <= t)
    {
        var ch = text[next] == ' ' ? 0x20 : (int)text[next];
        engine.KeyDown(ch, t); engine.KeyUp(ch); next++;
    }
    engine.Render(surf, t, buf);
    sb.AppendLine(string.Join(" ", buf.Select(c => c.ToHex().TrimStart('#'))));
}
File.WriteAllText(args[3], sb.ToString());
Console.WriteLine($"{frame} Bilder, {surf.LampCount} Tasten");
