using System;
using System.Globalization;

namespace VoltRgb;

/// <summary>Eine Farbe mit Werten 0..1 (für die Effekt-Berechnung).</summary>
public readonly struct Rgb
{
    public readonly double R, G, B;

    public Rgb(double r, double g, double b) { R = r; G = g; B = b; }

    public static readonly Rgb Black = new(0, 0, 0);
    public static readonly Rgb White = new(1, 1, 1);

    public static Rgb FromHex(string? hex, Rgb fallback)
    {
        if (string.IsNullOrWhiteSpace(hex)) return fallback;
        var h = hex.Trim().TrimStart('#');
        if (h.Length != 6 || !int.TryParse(h, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var v)) return fallback;
        return new Rgb(((v >> 16) & 255) / 255.0, ((v >> 8) & 255) / 255.0, (v & 255) / 255.0);
    }

    public string ToHex() => $"#{R8:X2}{G8:X2}{B8:X2}";

    public byte R8 => To8(R);
    public byte G8 => To8(G);
    public byte B8 => To8(B);

    static byte To8(double v) => (byte)Math.Round(Math.Clamp(v, 0, 1) * 255);

    public Rgb Scale(double f) => new(R * f, G * f, B * f);

    public static Rgb Lerp(Rgb a, Rgb b, double t)
    {
        t = Math.Clamp(t, 0, 1);
        return new Rgb(a.R + (b.R - a.R) * t, a.G + (b.G - a.G) * t, a.B + (b.B - a.B) * t);
    }

    /// <summary>Farbton (0..1), Sättigung, Helligkeit → Farbe.</summary>
    public static Rgb Hsv(double h, double s, double v)
    {
        h = h - Math.Floor(h);
        var i = (int)Math.Floor(h * 6);
        var f = h * 6 - i;
        double p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
        return (i % 6) switch
        {
            0 => new Rgb(v, t, p),
            1 => new Rgb(q, v, p),
            2 => new Rgb(p, v, t),
            3 => new Rgb(p, q, v),
            4 => new Rgb(t, p, v),
            _ => new Rgb(v, p, q),
        };
    }
}
