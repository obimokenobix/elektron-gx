using System.Text;
using VoltRgb;

// Rechnet Effekt-Bilder aus (Ornata V3 X: ganze Tastatur in einer Farbe).
// Aufruf: Preview <effekt> <farbwechsel 0/1> <sekunden> <datei> [text] [abstand]
var effect = Enum.Parse<EffectKind>(args[0]);
var cycle = args[1] == "1";
var secs = double.Parse(args[2], System.Globalization.CultureInfo.InvariantCulture);
var text = args.Length > 4 ? args[4] : "HALLO JOHANNES WAS GEHT";
var gap = args.Length > 5 ? double.Parse(args[5], System.Globalization.CultureInfo.InvariantCulture) : 0.17;
var engine = new Engine();
engine.Settings = new EffectSettings { Effect = effect, ColorCycle = cycle };
var sb = new StringBuilder();
sb.AppendLine(string.Join(";", Layout.Keys.Select(k => FormattableString.Invariant($"{k.X:0.##},{k.Y:0.##},{k.W:0.##},{k.H:0.##},{k.Label}"))));
int frame = 0, next = 0;
double maxLum = 0, minLum = 1;
for (double t = 0; t < secs; t += 1 / 30.0, frame++)
{
    while (next < text.Length && 0.4 + next * gap <= t)
    {
        var ch = text[next] == ' ' ? 0x20 : (int)text[next];
        engine.KeyDown(ch, t); engine.KeyUp(ch); next++;
    }
    var c = engine.Render(t);
    var lum = Math.Max(c.R, Math.Max(c.G, c.B));
    maxLum = Math.Max(maxLum, lum); minLum = Math.Min(minLum, lum);
    var hex = c.ToHex().TrimStart('#');
    sb.AppendLine(string.Join(" ", Enumerable.Repeat(hex, Layout.Keys.Count)));
}
File.WriteAllText(args[3], sb.ToString());
Console.WriteLine($"{frame} Bilder, Helligkeit {minLum:0.00}..{maxLum:0.00}, Tempo {engine.TypingSpeed:0.0}/s");
if (effect != EffectKind.Aus && maxLum < 0.2) { Console.Error.WriteLine("Effekt zu dunkel"); return 1; }
return 0;
