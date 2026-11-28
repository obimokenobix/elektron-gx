using System;
using System.Collections.Generic;

namespace VoltRgb;

public enum EffectKind
{
    Spinnennetz,
    Welle,
    Gluehen,
    Statisch,
    Atmen,
    Regenbogen,
    Aus,
}

/// <summary>Alle Einstellungen, die der Benutzer ändern kann (werden als JSON gespeichert).</summary>
public sealed class EffectSettings
{
    public EffectKind Effect { get; set; } = EffectKind.Spinnennetz;
    public string BaseColor { get; set; } = "#FF1FCE";
    public string FxColor { get; set; } = "#FF1FCE";
    /// <summary>Gesamthelligkeit 0..100.</summary>
    public int Brightness { get; set; } = 100;
    /// <summary>Wie stark die ganze Tastatur dauernd leuchtet (0..100).</summary>
    public int BaseLevel { get; set; } = 35;
    /// <summary>Tempo 1..10.</summary>
    public int Speed { get; set; } = 5;
    /// <summary>Jeder Tastendruck bekommt die nächste Farbe (wie im Video: Grün → Pink …).</summary>
    public bool ColorCycle { get; set; }
    public bool StartWithWindows { get; set; } = true;
    public bool UseOpenRgb { get; set; } = true;

    public EffectSettings Clone() => (EffectSettings)MemberwiseClone();

    public static readonly string[] CycleColors = { "#FF1FCE", "#22FF6A", "#1FC8FF", "#9B4DFF", "#FF3B3B", "#FFB21F" };
}

/// <summary>Eine Fläche mit Lämpchen (echte Tastatur oder Vorschau). Lage in Millimetern.</summary>
public interface ILightSurface
{
    int LampCount { get; }
    double LampX(int i);
    double LampY(int i);
    /// <summary>Wo liegt diese Taste auf dieser Tastatur? (für den Ursprung der Welle)</summary>
    bool TryGetKeyPosition(int vk, out double x, out double y);
    double CenterX { get; }
    double CenterY { get; }
    double Diagonal { get; }
}

/// <summary>Rechnet die Farben aller Lämpchen aus. Unabhängig von Windows, damit es testbar ist.</summary>
public sealed class Engine
{
    sealed record Impact(int Vk, double T0, Rgb Color, double Rotation, double FallbackX, double FallbackY);

    readonly object _lock = new();
    readonly List<Impact> _impacts = new();
    readonly HashSet<int> _down = new();
    readonly Random _rnd = new(7);
    EffectSettings _s = new();
    int _cycleIndex;
    Rgb _cycleBase;
    Rgb _cycleBaseFrom;
    double _cycleBaseT0 = -10;

    public Engine() { _cycleBase = _cycleBaseFrom = Rgb.FromHex(_s.BaseColor, Rgb.White); }

    public EffectSettings Settings
    {
        get { lock (_lock) return _s.Clone(); }
        set
        {
            lock (_lock)
            {
                _s = value.Clone();
                if (!_s.ColorCycle) _cycleBase = _cycleBaseFrom = Rgb.FromHex(_s.BaseColor, Rgb.White);
            }
        }
    }

    double Velocity => 160 + Math.Clamp(_s.Speed, 1, 10) * 70; // mm pro Sekunde

    /// <summary>Taste gedrückt. Gedrückt-Halten löst nur einmal aus.</summary>
    public void KeyDown(int vk, double now, double fallbackX = double.NaN, double fallbackY = double.NaN)
    {
        lock (_lock)
        {
            if (!_down.Add(vk)) return;
            Rgb color;
            if (_s.ColorCycle)
            {
                var hex = EffectSettings.CycleColors[_cycleIndex++ % EffectSettings.CycleColors.Length];
                color = Rgb.FromHex(hex, Rgb.White);
                _cycleBaseFrom = CurrentCycleBase(now);
                _cycleBase = color;
                _cycleBaseT0 = now;
            }
            else color = Rgb.FromHex(_s.FxColor, Rgb.White);

            _impacts.Add(new Impact(vk, now, color, _rnd.NextDouble() * Math.PI, fallbackX, fallbackY));
            if (_impacts.Count > 40) _impacts.RemoveAt(0);
        }
    }

    public void KeyUp(int vk) { lock (_lock) _down.Remove(vk); }

    Rgb CurrentCycleBase(double now) => Rgb.Lerp(_cycleBaseFrom, _cycleBase, (now - _cycleBaseT0) / 0.6);

    /// <summary>Füllt <paramref name="output"/> mit einer Farbe pro Lämpchen.</summary>
    public void Render(ILightSurface surface, double now, Span<Rgb> output)
    {
        EffectSettings s;
        Impact[] impacts;
        Rgb baseColor;
        lock (_lock)
        {
            s = _s;
            var life = LifeTime(surface);
            _impacts.RemoveAll(i => now - i.T0 > life);
            impacts = _impacts.ToArray();
            baseColor = s.ColorCycle ? CurrentCycleBase(now) : Rgb.FromHex(s.BaseColor, Rgb.White);
        }

        var fx = Rgb.FromHex(s.FxColor, Rgb.White);
        var bright = Math.Clamp(s.Brightness, 0, 100) / 100.0;
        var baseLevel = Math.Clamp(s.BaseLevel, 0, 100) / 100.0;
        var n = Math.Min(surface.LampCount, output.Length);

        // Ursprung jeder Welle auf dieser Tastatur bestimmen
        var ox = new double[impacts.Length];
        var oy = new double[impacts.Length];
        for (int k = 0; k < impacts.Length; k++)
        {
            if (!surface.TryGetKeyPosition(impacts[k].Vk, out ox[k], out oy[k]))
            {
                ox[k] = double.IsNaN(impacts[k].FallbackX) ? surface.CenterX : impacts[k].FallbackX;
                oy[k] = double.IsNaN(impacts[k].FallbackY) ? surface.CenterY : impacts[k].FallbackY;
            }
        }

        for (int i = 0; i < n; i++)
        {
            double x = surface.LampX(i), y = surface.LampY(i);
            Rgb c;
            switch (s.Effect)
            {
                case EffectKind.Aus:
                    c = Rgb.Black;
                    break;
                case EffectKind.Statisch:
                    c = baseColor;
                    break;
                case EffectKind.Atmen:
                {
                    var period = 6.5 - Math.Clamp(s.Speed, 1, 10) * 0.5;
                    var b = 0.5 - 0.5 * Math.Cos(now * 2 * Math.PI / period);
                    c = baseColor.Scale(0.08 + 0.92 * b);
                    break;
                }
                case EffectKind.Regenbogen:
                {
                    var hue = x / 420.0 + y / 1400.0 - now * (0.05 + s.Speed * 0.035);
                    c = Rgb.Hsv(hue, 1, 1);
                    break;
                }
                default:
                {
                    // Reaktive Effekte: Grundleuchten + Wellen der Tastendrücke
                    c = baseColor.Scale(baseLevel);
                    double best = 0;
                    Rgb bestColor = fx;
                    for (int k = 0; k < impacts.Length; k++)
                    {
                        var t = now - impacts[k].T0;
                        if (t < 0) continue;
                        double dx = x - ox[k], dy = y - oy[k];
                        var d = Math.Sqrt(dx * dx + dy * dy);
                        var v = s.Effect switch
                        {
                            EffectKind.Spinnennetz => Web(d, Math.Atan2(dy, dx), t, impacts[k].Rotation),
                            EffectKind.Welle => Ring(d, t),
                            _ => Glow(d, t),
                        };
                        if (v > best) { best = v; bestColor = impacts[k].Color; }
                    }
                    if (best > 0)
                    {
                        // ganz hell = Richtung Weiß, damit man das Netz auch auf gleicher Farbe sieht
                        var top = Rgb.Lerp(bestColor, Rgb.White, Math.Max(0, best - 0.85) * 2.2);
                        c = Rgb.Lerp(c, top, Math.Min(1, best));
                    }
                    break;
                }
            }
            output[i] = c.Scale(bright);
        }
    }

    double LifeTime(ILightSurface surface) => 600 / (Velocity * 0.8) + 1.6;

    /// <summary>Spinnennetz: Speichen + vieleckige Ringe, die sich ausbreiten und dann verblassen.</summary>
    double Web(double d, double angle, double t, double rotation)
    {
        var v = Velocity * 0.8;
        var front = v * t;
        if (d > front + 20) return 0;

        // dünne, schwache Wellenfront
        var frontGlow = Math.Exp(-Math.Pow((d - front) / 9, 2)) * 0.45 * Math.Exp(-t * 1.5);

        double web = 0;
        if (d <= front + 4)
        {
            // 6 Speichen, passend zu den versetzten Tastenreihen (links, rechts und schräg)
            var spokeAngles = new[] { 0.0, SpokeDiag, Math.PI - SpokeDiag, Math.PI };
            double delta = double.MaxValue;
            var aa = Math.Abs(angle);
            foreach (var sa in spokeAngles) delta = Math.Min(delta, Math.Abs(aa - sa));
            var arc = d * Math.Sin(Math.Min(delta, Math.PI / 2));
            var spoke = Math.Exp(-Math.Pow(arc / 6.5, 2));

            // vieleckige Ringe (gerade Fäden zwischen den Speichen)
            const double spacing = 40;
            var rr = d * Math.Cos(Math.Min(delta, Math.PI / 2));
            var ringDist = Math.Abs(rr - spacing * Math.Round(rr / spacing));
            var ring = rr > spacing * 0.6 ? Math.Exp(-Math.Pow(ringDist / 6, 2)) * 0.8 : 0;

            var center = d < 12 ? 1.0 : 0;
            web = Math.Max(center, Math.Max(spoke, ring));
            var since = Math.Max(0, t - d / v); // seit wann die Front hier vorbei ist
            web *= Math.Exp(-since * 1.1);
            _ = rotation;
        }
        return Math.Min(1, Math.Max(web, frontGlow));
    }

    const double SpokeDiag = 1.2; // ca. 69° – Richtung zur schrägen Nachbartaste

    /// <summary>Welle: ein heller Ring, der nach außen läuft.</summary>
    double Ring(double d, double t)
    {
        var front = Velocity * t;
        var ring = Math.Exp(-Math.Pow((d - front) / 20, 2));
        var trail = d < front ? Math.Exp(-(front - d) / 45) * 0.45 : 0;
        return Math.Max(ring, trail) * Math.Exp(-t * 0.9);
    }

    /// <summary>Glühen: nur die gedrückte Taste (und ein Hauch drumherum) leuchtet auf.</summary>
    double Glow(double d, double t)
    {
        var fade = Math.Exp(-t * (0.8 + Math.Clamp(_s.Speed, 1, 10) * 0.25));
        var spot = Math.Exp(-Math.Pow(d / 13, 2));
        return spot * fade;
    }
}

/// <summary>Die eingebaute Vorschau-Tastatur.</summary>
public sealed class LayoutSurface : ILightSurface
{
    readonly IReadOnlyList<KeyDef> _keys = Layout.Keys;
    public int LampCount => _keys.Count;
    public double LampX(int i) => _keys[i].Cx;
    public double LampY(int i) => _keys[i].Cy;
    public double CenterX => Layout.Width / 2;
    public double CenterY => Layout.Height / 2;
    public double Diagonal => Math.Sqrt(Layout.Width * Layout.Width + Layout.Height * Layout.Height);

    public bool TryGetKeyPosition(int vk, out double x, out double y)
    {
        var k = Layout.FindByVk(vk);
        if (k == null) { x = y = 0; return false; }
        x = k.Cx; y = k.Cy;
        return true;
    }
}
