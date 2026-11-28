using System;
using System.Collections.Generic;

namespace VoltRgb;

/// <summary>
/// Effekte für die Razer Ornata V3 X. Sie hat nur EINE Lichtzone – die ganze Tastatur leuchtet immer in einer Farbe.
/// Darum reagieren alle Effekte mit der ganzen Tastatur.
/// </summary>
public enum EffectKind
{
    Blitz,      // jeder Tastendruck lässt die ganze Tastatur aufblitzen
    Hitze,      // je schneller du tippst, desto heißer (blau → rot)
    Atmen,
    Regenbogen,
    Statisch,
    Aus,
}

/// <summary>Alle Einstellungen, die der Benutzer ändern kann (werden als JSON gespeichert).</summary>
public sealed class EffectSettings
{
    public EffectKind Effect { get; set; } = EffectKind.Blitz;
    public string BaseColor { get; set; } = "#FF1FCE";
    public string FxColor { get; set; } = "#FFFFFF";
    /// <summary>Gesamthelligkeit 0..100.</summary>
    public int Brightness { get; set; } = 100;
    /// <summary>Wie stark die Tastatur zwischen den Tastendrücken leuchtet (0..100).</summary>
    public int BaseLevel { get; set; } = 40;
    /// <summary>Tempo 1..10.</summary>
    public int Speed { get; set; } = 5;
    /// <summary>Jeder Tastendruck bekommt die nächste Farbe (Pink → Grün → Blau …).</summary>
    public bool ColorCycle { get; set; } = true;
    public bool StartWithWindows { get; set; } = true;
    public bool UseOpenRgb { get; set; } = true;

    public EffectSettings Clone() => (EffectSettings)MemberwiseClone();

    public static readonly string[] CycleColors = { "#FF1FCE", "#22FF6A", "#1FC8FF", "#9B4DFF", "#FF3B3B", "#FFB21F" };
}

/// <summary>Rechnet die Farbe der Tastatur aus. Unabhängig von Windows, damit es testbar ist.</summary>
public sealed class Engine
{
    readonly object _lock = new();
    readonly HashSet<int> _down = new();
    readonly Queue<double> _presses = new();
    EffectSettings _s = new();
    int _cycleIndex;
    Rgb _base, _baseFrom;
    double _baseT0 = -10;
    double _lastPress = -10;
    Rgb _flashColor = Rgb.White;
    double _heat;      // geglättete Tipp-Geschwindigkeit
    double _heatT;

    public Engine() { _base = _baseFrom = Rgb.FromHex(_s.BaseColor, Rgb.White); }

    public EffectSettings Settings
    {
        get { lock (_lock) return _s.Clone(); }
        set
        {
            lock (_lock)
            {
                var cycleWasOn = _s.ColorCycle;
                _s = value.Clone();
                if (!_s.ColorCycle || !cycleWasOn) _base = _baseFrom = Rgb.FromHex(_s.BaseColor, Rgb.White);
                if (!_s.ColorCycle) _flashColor = Rgb.FromHex(_s.FxColor, Rgb.White);
            }
        }
    }

    /// <summary>Taste gedrückt. Gedrückt-Halten löst nur einmal aus.</summary>
    public void KeyDown(int vk, double now)
    {
        lock (_lock)
        {
            if (!_down.Add(vk)) return;
            _lastPress = now;
            _presses.Enqueue(now);
            if (_s.ColorCycle)
            {
                var c = Rgb.FromHex(EffectSettings.CycleColors[_cycleIndex++ % EffectSettings.CycleColors.Length], Rgb.White);
                _baseFrom = CurrentBase(now);
                _base = c;
                _baseT0 = now;
                _flashColor = Rgb.Lerp(c, Rgb.White, 0.35);
            }
            else _flashColor = Rgb.FromHex(_s.FxColor, Rgb.White);
        }
    }

    public void KeyUp(int vk) { lock (_lock) _down.Remove(vk); }

    Rgb CurrentBase(double now) => Rgb.Lerp(_baseFrom, _base, (now - _baseT0) / 0.25);

    /// <summary>Tastendrücke pro Sekunde (geglättet).</summary>
    public double TypingSpeed { get { lock (_lock) return _heat; } }

    /// <summary>Farbe der ganzen Tastatur zum Zeitpunkt <paramref name="now"/>.</summary>
    public Rgb Render(double now)
    {
        lock (_lock)
        {
            var s = _s;
            var speed = Math.Clamp(s.Speed, 1, 10);
            var bright = Math.Clamp(s.Brightness, 0, 100) / 100.0;
            var baseLevel = Math.Clamp(s.BaseLevel, 0, 100) / 100.0;
            var baseColor = s.ColorCycle ? CurrentBase(now) : Rgb.FromHex(s.BaseColor, Rgb.White);

            // Tipp-Geschwindigkeit der letzten 2 Sekunden, weich nachgeführt
            while (_presses.Count > 0 && now - _presses.Peek() > 2) _presses.Dequeue();
            var rate = _presses.Count / 2.0;
            var dt = Math.Clamp(now - _heatT, 0, 0.5);
            _heatT = now;
            _heat += (rate - _heat) * Math.Min(1, dt * 3);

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
                    var period = 6.5 - speed * 0.5;
                    var b = 0.5 - 0.5 * Math.Cos(now * 2 * Math.PI / period);
                    c = baseColor.Scale(0.06 + 0.94 * b);
                    break;
                }
                case EffectKind.Regenbogen:
                    c = Rgb.Hsv(now * (0.02 + speed * 0.018), 1, 1);
                    break;
                case EffectKind.Hitze:
                {
                    // 0 Tasten/s = kühles Blau, ab ~8 Tasten/s = glühendes Rot/Weiß
                    var h = Math.Clamp(_heat / 8.0, 0, 1);
                    var hue = 0.62 * (1 - h);
                    var col = Rgb.Hsv(hue, 1 - Math.Max(0, h - 0.85) * 2, 1);
                    var flash = Math.Exp(-(now - _lastPress) * 6);
                    c = col.Scale(Math.Min(1, 0.25 + 0.75 * h + 0.25 * flash));
                    break;
                }
                default: // Blitz
                {
                    var t = now - _lastPress;
                    var decay = 1.2 + speed * 0.55;
                    var flash = t < 0 ? 0 : Math.Exp(-t * decay);
                    c = Rgb.Lerp(baseColor.Scale(baseLevel), _flashColor, flash);
                    break;
                }
            }
            return c.Scale(bright);
        }
    }
}
