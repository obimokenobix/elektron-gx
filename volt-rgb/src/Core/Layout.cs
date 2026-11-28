using System;
using System.Collections.Generic;
using System.Linq;

namespace VoltRgb;

/// <summary>Eine Taste: Beschriftung, Windows-Tastencode, Lage in Millimetern, Name bei OpenRGB.</summary>
public sealed record KeyDef(string Label, int Vk, double X, double Y, double W, double H, string OpenRgb)
{
    public double Cx => X + W / 2;
    public double Cy => Y + H / 2;
}

/// <summary>Deutsche Standard-Tastatur (ISO, mit Ziffernblock) für Vorschau und als Hilfe beim Zuordnen.</summary>
public static class Layout
{
    public const double U = 19.05; // Breite einer normalen Taste in mm
    /// <summary>Eigener Code für Enter im Ziffernblock (Windows meldet dort auch 0x0D).</summary>
    public const int NumpadEnter = 0x10D;

    public static readonly IReadOnlyList<KeyDef> Keys = Build();

    public static double Width => Keys.Max(k => k.X + k.W);
    public static double Height => Keys.Max(k => k.Y + k.H);

    static List<KeyDef> Build()
    {
        var list = new List<KeyDef>();
        void K(string label, int vk, double x, double y, string orgb, double w = 1, double h = 1)
            => list.Add(new KeyDef(label, vk, x * U, y * U, w * U, h * U, orgb));

        // Reihe 0: Esc + F-Tasten
        K("Esc", 0x1B, 0, 0, "Escape");
        for (int i = 0; i < 12; i++)
        {
            double x = 2 + i + (i >= 4 ? 0.5 : 0) + (i >= 8 ? 0.5 : 0);
            K($"F{i + 1}", 0x70 + i, x, 0, $"F{i + 1}");
        }
        K("Druck", 0x2C, 15.25, 0, "Print Screen");
        K("Rollen", 0x91, 16.25, 0, "Scroll Lock");
        K("Pause", 0x13, 17.25, 0, "Pause/Break");

        // Reihe 1: Zahlen
        double y = 1.5;
        K("^", 0xDC, 0, y, "`");
        string[] nums = { "1", "2", "3", "4", "5", "6", "7", "8", "9", "0" };
        for (int i = 0; i < 10; i++) K(nums[i], nums[i][0], 1 + i, y, nums[i]);
        K("ß", 0xDB, 11, y, "-");
        K("´", 0xDD, 12, y, "=");
        K("⌫", 0x08, 13, y, "Backspace", 2);
        K("Einfg", 0x2D, 15.25, y, "Insert");
        K("Pos1", 0x24, 16.25, y, "Home");
        K("Bild↑", 0x21, 17.25, y, "Page Up");
        K("Num", 0x90, 18.5, y, "Num Lock");
        K("/", 0x6F, 19.5, y, "Number Pad /");
        K("*", 0x6A, 20.5, y, "Number Pad *");
        K("-", 0x6D, 21.5, y, "Number Pad -");

        // Reihe 2: Q-Reihe
        y = 2.5;
        K("Tab", 0x09, 0, y, "Tab", 1.5);
        string[] r2 = { "Q", "W", "E", "R", "T", "Z", "U", "I", "O", "P" };
        string[] r2o = { "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P" };
        for (int i = 0; i < 10; i++) K(r2[i], r2[i][0], 1.5 + i, y, r2o[i]);
        K("Ü", 0xBA, 11.5, y, "[");
        K("+", 0xBB, 12.5, y, "]");
        K("Enter", 0x0D, 13.75, y, "Enter", 1.25, 2);
        K("Entf", 0x2E, 15.25, y, "Delete");
        K("Ende", 0x23, 16.25, y, "End");
        K("Bild↓", 0x22, 17.25, y, "Page Down");
        K("7", 0x67, 18.5, y, "Number Pad 7");
        K("8", 0x68, 19.5, y, "Number Pad 8");
        K("9", 0x69, 20.5, y, "Number Pad 9");
        K("+", 0x6B, 21.5, y, "Number Pad +", 1, 2);

        // Reihe 3: A-Reihe
        y = 3.5;
        K("⇪", 0x14, 0, y, "Caps Lock", 1.75);
        string[] r3 = { "A", "S", "D", "F", "G", "H", "J", "K", "L" };
        for (int i = 0; i < 9; i++) K(r3[i], r3[i][0], 1.75 + i, y, r3[i]);
        K("Ö", 0xC0, 10.75, y, ";");
        K("Ä", 0xDE, 11.75, y, "'");
        K("#", 0xBF, 12.75, y, "#");
        K("4", 0x64, 18.5, y, "Number Pad 4");
        K("5", 0x65, 19.5, y, "Number Pad 5");
        K("6", 0x66, 20.5, y, "Number Pad 6");

        // Reihe 4: Y-Reihe
        y = 4.5;
        K("⇧", 0xA0, 0, y, "Left Shift", 1.25);
        K("<", 0xE2, 1.25, y, "\\ (ISO)");
        string[] r4 = { "Y", "X", "C", "V", "B", "N", "M" };
        string[] r4o = { "Z", "X", "C", "V", "B", "N", "M" };
        for (int i = 0; i < 7; i++) K(r4[i], r4[i][0], 2.25 + i, y, r4o[i]);
        K(",", 0xBC, 9.25, y, ",");
        K(".", 0xBE, 10.25, y, ".");
        K("-", 0xBD, 11.25, y, "/");
        K("⇧", 0xA1, 12.25, y, "Right Shift", 2.75);
        K("↑", 0x26, 16.25, y, "Up Arrow");
        K("1", 0x61, 18.5, y, "Number Pad 1");
        K("2", 0x62, 19.5, y, "Number Pad 2");
        K("3", 0x63, 20.5, y, "Number Pad 3");
        K("↵", NumpadEnter, 21.5, y, "Number Pad Enter", 1, 2);

        // Reihe 5: Leertaste
        y = 5.5;
        K("Strg", 0xA2, 0, y, "Left Control", 1.25);
        K("⊞", 0x5B, 1.25, y, "Left Windows", 1.25);
        K("Alt", 0xA4, 2.5, y, "Left Alt", 1.25);
        K("", 0x20, 3.75, y, "Space", 6.25);
        K("AltGr", 0xA5, 10, y, "Right Alt", 1.25);
        K("⊞", 0x5C, 11.25, y, "Right Windows", 1.25);
        K("☰", 0x5D, 12.5, y, "Menu", 1.25);
        K("Strg", 0xA3, 13.75, y, "Right Control", 1.25);
        K("←", 0x25, 15.25, y, "Left Arrow");
        K("↓", 0x28, 16.25, y, "Down Arrow");
        K("→", 0x27, 17.25, y, "Right Arrow");
        K("0", 0x60, 18.5, y, "Number Pad 0", 2);
        K(",", 0x6E, 20.5, y, "Number Pad .");

        return list;
    }

    /// <summary>Andere Schreibweisen, die OpenRGB je nach Tastatur benutzt.</summary>
    static readonly Dictionary<string, string> Aliases = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Esc"] = "Escape", ["Backspace"] = "Backspace", ["Back"] = "Backspace",
        ["Left Ctrl"] = "Left Control", ["Right Ctrl"] = "Right Control",
        ["Left Win"] = "Left Windows", ["Right Win"] = "Right Windows", ["Left Super"] = "Left Windows",
        ["Right Super"] = "Right Windows", ["Context"] = "Menu", ["Context Menu"] = "Menu",
        ["Spacebar"] = "Space", ["Caps"] = "Caps Lock", ["Ins"] = "Insert", ["Del"] = "Delete",
        ["PgUp"] = "Page Up", ["PgDn"] = "Page Down", ["Print"] = "Print Screen", ["PrtSc"] = "Print Screen",
        ["Pause"] = "Pause/Break", ["Up"] = "Up Arrow", ["Down"] = "Down Arrow", ["Left"] = "Left Arrow",
        ["Right"] = "Right Arrow", ["\\ (ANSI)"] = "#", ["ISO \\"] = "\\ (ISO)", ["ISO #"] = "#",
        ["Number Pad Del"] = "Number Pad .", ["Numpad Enter"] = "Number Pad Enter",
    };

    /// <summary>Sucht zu einem OpenRGB-Lampennamen (z. B. "Key: Left Shift") die passende Taste.</summary>
    public static KeyDef? FindByOpenRgbName(string name)
    {
        var n = name.Trim();
        if (n.StartsWith("Key:", StringComparison.OrdinalIgnoreCase)) n = n[4..].Trim();
        if (Aliases.TryGetValue(n, out var a)) n = a;
        if (n.StartsWith("Numpad ", StringComparison.OrdinalIgnoreCase)) n = "Number Pad " + n[7..];
        return Keys.FirstOrDefault(k => string.Equals(k.OpenRgb, n, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Taste zu einem Windows-Tastencode (Shift/Strg/Alt ohne links/rechts werden auf links gelegt).</summary>
    public static KeyDef? FindByVk(int vk)
    {
        vk = vk switch { 0x10 => 0xA0, 0x11 => 0xA2, 0x12 => 0xA4, _ => vk };
        return Keys.FirstOrDefault(k => k.Vk == vk);
    }
}
