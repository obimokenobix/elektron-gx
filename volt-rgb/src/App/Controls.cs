using System.ComponentModel;
using System.Drawing.Drawing2D;
using System.Drawing.Text;

namespace VoltRgb;

/// <summary>Farben und Schriften im Volt-Stil.</summary>
static class Theme
{
    public static readonly Color Bg = Color.FromArgb(11, 11, 14);
    public static readonly Color Card = Color.FromArgb(19, 19, 24);
    public static readonly Color CardHover = Color.FromArgb(28, 28, 35);
    public static readonly Color Line = Color.FromArgb(38, 38, 46);
    public static readonly Color Text = Color.FromArgb(236, 236, 242);
    public static readonly Color Muted = Color.FromArgb(140, 140, 156);
    public static readonly Color Accent = Color.FromArgb(255, 45, 85);
    public static readonly Color Good = Color.FromArgb(52, 211, 120);
    public static readonly Color Warn = Color.FromArgb(255, 190, 60);

    public static Font Font(float size, FontStyle style = FontStyle.Regular)
        => new("Segoe UI", size, style, GraphicsUnit.Point);

    public static GraphicsPath Round(RectangleF r, float radius)
    {
        var p = new GraphicsPath();
        var d = Math.Min(radius * 2, Math.Min(r.Width, r.Height));
        if (d <= 0.5f) { p.AddRectangle(r); return p; }
        p.AddArc(r.X, r.Y, d, d, 180, 90);
        p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    public static void Smooth(Graphics g)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    }
}

/// <summary>Basis: doppelt gepuffert, durchsichtiger Hintergrund.</summary>
abstract class VControl : Control
{
    protected bool Hover;

    protected VControl()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint |
                 ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
        BackColor = Theme.Bg;
        ForeColor = Theme.Text;
        Cursor = Cursors.Hand;
    }

    protected override void OnMouseEnter(EventArgs e) { Hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { Hover = false; Invalidate(); base.OnMouseLeave(e); }
}

/// <summary>Auswahl-Knopf (z. B. für die Effekte).</summary>
sealed class Chip : VControl
{
    bool _selected;
    public string Icon { get; set; } = "";

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool Selected { get => _selected; set { _selected = value; Invalidate(); } }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Theme.Smooth(g);
        var r = new RectangleF(0.5f, 0.5f, Width - 1, Height - 1);
        using var path = Theme.Round(r, 9);
        using var fill = new SolidBrush(_selected ? Color.FromArgb(48, Theme.Accent) : Hover ? Theme.CardHover : Theme.Card);
        g.FillPath(fill, path);
        using var pen = new Pen(_selected ? Theme.Accent : Theme.Line, _selected ? 1.6f : 1f);
        g.DrawPath(pen, path);
        using var f = Theme.Font(10f, _selected ? FontStyle.Bold : FontStyle.Regular);
        var text = string.IsNullOrEmpty(Icon) ? Text : Icon + "  " + Text;
        TextRenderer.DrawText(g, text, f, Rectangle.Round(r), _selected ? Theme.Text : Color.FromArgb(205, 205, 215),
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
    }
}

/// <summary>Runder Farbknopf.</summary>
sealed class Swatch : VControl
{
    bool _selected;
    public Color Fill { get; set; } = Color.White;
    public bool IsCustom { get; set; }

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool Selected { get => _selected; set { _selected = value; Invalidate(); } }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Theme.Smooth(g);
        var s = Math.Min(Width, Height) - 1f;
        var outer = new RectangleF(0.5f, 0.5f, s, s);
        if (_selected)
        {
            using var p = new Pen(Theme.Text, 2f);
            g.DrawEllipse(p, outer.X + 1, outer.Y + 1, outer.Width - 2, outer.Height - 2);
        }
        var inner = RectangleF.Inflate(outer, -5, -5);
        if (IsCustom)
        {
            using var lg = new LinearGradientBrush(inner, Color.Red, Color.Blue, 45f)
            {
                InterpolationColors = new ColorBlend
                {
                    Colors = new[] { Color.Red, Color.Yellow, Color.Lime, Color.Cyan, Color.Blue, Color.Magenta },
                    Positions = new[] { 0f, .2f, .4f, .6f, .8f, 1f },
                },
            };
            g.FillEllipse(lg, inner);
            using var f = Theme.Font(11f, FontStyle.Bold);
            TextRenderer.DrawText(g, "+", f, Rectangle.Round(inner), Color.White,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
        else
        {
            using var b = new SolidBrush(Fill);
            g.FillEllipse(b, inner);
        }
        if (Hover && !_selected)
        {
            using var p = new Pen(Color.FromArgb(120, Theme.Text), 1f);
            g.DrawEllipse(p, outer.X + 1, outer.Y + 1, outer.Width - 2, outer.Height - 2);
        }
    }
}

/// <summary>Schalter mit Text.</summary>
sealed class Toggle : VControl
{
    bool _on;
    public event EventHandler? CheckedChanged;

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool Checked { get => _on; set { if (_on == value) return; _on = value; Invalidate(); } }

    protected override void OnClick(EventArgs e)
    {
        Checked = !Checked;
        CheckedChanged?.Invoke(this, EventArgs.Empty);
        base.OnClick(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Theme.Smooth(g);
        var track = new RectangleF(0.5f, (Height - 22) / 2f, 40, 22);
        using (var path = Theme.Round(track, 11))
        using (var b = new SolidBrush(_on ? Theme.Accent : Color.FromArgb(52, 52, 62)))
            g.FillPath(b, path);
        var knob = new RectangleF(_on ? track.Right - 19 : track.X + 3, track.Y + 3, 16, 16);
        using (var b = new SolidBrush(Color.White)) g.FillEllipse(b, knob);
        using var f = Theme.Font(10f);
        TextRenderer.DrawText(g, Text, f, new Rectangle(50, 0, Width - 50, Height), Hover ? Theme.Text : Color.FromArgb(215, 215, 225),
            TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.EndEllipsis);
    }
}

/// <summary>Schieberegler mit Beschriftung und Wert.</summary>
sealed class Slider : VControl
{
    int _value;
    bool _drag;
    public int Minimum { get; set; }
    public int Maximum { get; set; } = 100;
    public string Suffix { get; set; } = "%";
    public event EventHandler? ValueChanged;

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public int Value
    {
        get => _value;
        set { var v = Math.Clamp(value, Minimum, Maximum); if (v == _value) return; _value = v; Invalidate(); }
    }

    RectangleF Track => new(8, Height - 18, Width - 16, 6);

    void SetFromMouse(int x)
    {
        var t = Track;
        var f = Math.Clamp((x - t.X) / t.Width, 0, 1);
        var old = _value;
        Value = (int)Math.Round(Minimum + f * (Maximum - Minimum));
        if (old != _value) ValueChanged?.Invoke(this, EventArgs.Empty);
    }

    protected override void OnMouseDown(MouseEventArgs e) { _drag = true; SetFromMouse(e.X); base.OnMouseDown(e); }
    protected override void OnMouseMove(MouseEventArgs e) { if (_drag) SetFromMouse(e.X); base.OnMouseMove(e); }
    protected override void OnMouseUp(MouseEventArgs e) { _drag = false; base.OnMouseUp(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Theme.Smooth(g);
        using (var f = Theme.Font(10f))
        {
            TextRenderer.DrawText(g, Text, f, new Rectangle(4, 0, Width - 60, Height - 22), Theme.Text,
                TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            TextRenderer.DrawText(g, Suffix == "" ? $"{_value}" : $"{_value}{Suffix}", f, new Rectangle(Width - 64, 0, 60, Height - 22), Theme.Muted,
                TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
        }
        var t = Track;
        using (var path = Theme.Round(t, 3))
        using (var b = new SolidBrush(Color.FromArgb(46, 46, 56)))
            g.FillPath(b, path);
        var frac = (float)(_value - Minimum) / Math.Max(1, Maximum - Minimum);
        var filled = new RectangleF(t.X, t.Y, Math.Max(6, t.Width * frac), t.Height);
        using (var path = Theme.Round(filled, 3))
        using (var b = new SolidBrush(Theme.Accent))
            g.FillPath(b, path);
        var kx = t.X + t.Width * frac;
        using (var b = new SolidBrush(Color.White))
            g.FillEllipse(b, kx - 8, t.Y + t.Height / 2 - 8, 16, 16);
    }
}

/// <summary>Flacher Knopf.</summary>
sealed class FlatButton : VControl
{
    public bool Primary { get; set; }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Theme.Smooth(g);
        var r = new RectangleF(0.5f, 0.5f, Width - 1, Height - 1);
        using var path = Theme.Round(r, 8);
        var fill = Primary ? (Hover ? Color.FromArgb(255, 75, 110) : Theme.Accent) : (Hover ? Theme.CardHover : Theme.Card);
        using (var b = new SolidBrush(fill)) g.FillPath(b, path);
        if (!Primary) using (var p = new Pen(Theme.Line)) g.DrawPath(p, path);
        using var f = Theme.Font(9.5f, Primary ? FontStyle.Bold : FontStyle.Regular);
        TextRenderer.DrawText(g, Text, f, Rectangle.Round(r), Theme.Text,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
    }
}

/// <summary>Die Tastatur-Vorschau in der App. Reagiert auf Tastendrücke überall und auf Klicks.</summary>
sealed class KeyboardPreview : VControl
{
    readonly Engine _engine;
    readonly Rgb[] _buf;
    readonly System.Windows.Forms.Timer _timer;
    RectangleF[] _rects = Array.Empty<RectangleF>();
    float _scale;

    public KeyboardPreview(Engine engine)
    {
        _engine = engine;
        _buf = new Rgb[VoltRgb.Layout.Keys.Count];
        _timer = new System.Windows.Forms.Timer { Interval = 33 };
        _timer.Tick += (_, _) => { if (Visible && FindForm()?.WindowState != FormWindowState.Minimized) Invalidate(); };
        _timer.Start();
    }

    protected override void OnResize(EventArgs e) { Layouts(); base.OnResize(e); }

    void Layouts()
    {
        var pad = 26f;
        _scale = (float)Math.Min((Width - pad * 2) / VoltRgb.Layout.Width, (Height - pad * 2) / VoltRgb.Layout.Height);
        var ox = (Width - (float)VoltRgb.Layout.Width * _scale) / 2;
        var oy = (Height - (float)VoltRgb.Layout.Height * _scale) / 2;
        _rects = VoltRgb.Layout.Keys.Select(k => new RectangleF(ox + (float)k.X * _scale + 2.5f, oy + (float)k.Y * _scale + 2.5f,
            (float)k.W * _scale - 5, (float)k.H * _scale - 5)).ToArray();
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        for (int i = 0; i < _rects.Length; i++)
        {
            if (!_rects[i].Contains(e.Location)) continue;
            var vk = VoltRgb.Layout.Keys[i].Vk;
            _engine.KeyDown(vk, Clock.Now);
            _engine.KeyUp(vk);
            break;
        }
        base.OnMouseDown(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (_rects.Length == 0) Layouts();
        var g = e.Graphics; Theme.Smooth(g);
        // Gehäuse
        var body = new RectangleF(6, 6, Width - 12, Height - 12);
        using (var path = Theme.Round(body, 18))
        {
            using var b = new LinearGradientBrush(body, Color.FromArgb(24, 24, 30), Color.FromArgb(14, 14, 18), 90f);
            g.FillPath(b, path);
            using var p = new Pen(Theme.Line);
            g.DrawPath(p, path);
        }
        using (var cf = Theme.Font(8f, FontStyle.Bold))
            TextRenderer.DrawText(g, "RAZER ORNATA V3 X", cf, new Point(22, Height - 24), Color.FromArgb(70, 70, 84));

        var one = _engine.Render(Clock.Now);
        Array.Fill(_buf, one);
        using var font = Theme.Font(Math.Max(6f, _scale * 2.3f), FontStyle.Bold);

        // Leuchten unter den Tasten
        for (int i = 0; i < _rects.Length; i++)
        {
            var c = _buf[i];
            var lum = Math.Max(c.R, Math.Max(c.G, c.B));
            if (lum < 0.03) continue;
            var col = Color.FromArgb(c.R8, c.G8, c.B8);
            for (int k = 3; k >= 1; k--)
            {
                var a = (int)(lum * 38 / k);
                var r = RectangleF.Inflate(_rects[i], k * 2.6f, k * 2.6f);
                using var path = Theme.Round(r, 7 + k * 2);
                using var b = new SolidBrush(Color.FromArgb(Math.Clamp(a, 0, 255), col));
                g.FillPath(b, path);
            }
        }

        // Tasten
        for (int i = 0; i < _rects.Length; i++)
        {
            var c = _buf[i];
            var col = Color.FromArgb(c.R8, c.G8, c.B8);
            var r = _rects[i];
            using var path = Theme.Round(r, 6);
            using (var b = new SolidBrush(Color.FromArgb(22, 22, 27))) g.FillPath(b, path);
            using (var b = new SolidBrush(Color.FromArgb((int)(Math.Max(c.R, Math.Max(c.G, c.B)) * 70), col))) g.FillPath(b, path);
            using (var p = new Pen(Color.FromArgb(Math.Max(40, (int)(Math.Max(c.R, Math.Max(c.G, c.B)) * 255)), col), 1.6f)) g.DrawPath(p, path);
            var label = VoltRgb.Layout.Keys[i].Label;
            if (label.Length > 0)
            {
                var tc = Color.FromArgb(Math.Min(255, col.R + 40), Math.Min(255, col.G + 40), Math.Min(255, col.B + 40));
                TextRenderer.DrawText(g, label, font, Rectangle.Round(r), tc,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding);
            }
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _timer.Dispose();
        base.Dispose(disposing);
    }
}
