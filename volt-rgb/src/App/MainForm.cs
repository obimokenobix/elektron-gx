using System.Diagnostics;

namespace VoltRgb;

sealed class MainForm : Form
{
    readonly Engine _engine = new();
    EffectSettings _s;
    readonly LampArrayBackend _win = new();
    readonly OpenRgbBackend _orgb = new();
    readonly LightLoop _loop;
    KeyHook? _hook;
    volatile IOutputDevice[] _devices = Array.Empty<IOutputDevice>();
    EffectKind _lastOnEffect = EffectKind.Spinnennetz;

    readonly KeyboardPreview _preview;
    readonly Dictionary<EffectKind, Chip> _chips = new();
    readonly List<Swatch> _baseSwatches = new(), _fxSwatches = new();
    readonly Toggle _cycle = new(), _autostart = new(), _openrgb = new();
    readonly Slider _bright = new(), _baseLevel = new(), _speed = new();
    readonly Label _status = new(), _help = new(), _devicesLabel = new();
    readonly Panel _dot = new();
    readonly FlatButton _btnLighting = new(), _btnOpenRgb = new();
    readonly NotifyIcon _tray = new();
    readonly System.Windows.Forms.Timer _saveTimer = new() { Interval = 600 };
    readonly System.Windows.Forms.Timer _statusTimer = new() { Interval = 1000 };
    readonly bool _startHidden;
    bool _reallyClose, _toldAboutTray;

    static readonly (EffectKind kind, string icon, string text)[] Effects =
    {
        (EffectKind.Spinnennetz, "🕸", "Spinnennetz"),
        (EffectKind.Welle, "◎", "Welle"),
        (EffectKind.Gluehen, "✦", "Glühen"),
        (EffectKind.Statisch, "■", "Statisch"),
        (EffectKind.Atmen, "◐", "Atmen"),
        (EffectKind.Regenbogen, "🌈", "Regenbogen"),
        (EffectKind.Aus, "⏻", "Aus"),
    };

    static readonly string[] Palette =
        { "#FF1FCE", "#9B4DFF", "#1F6BFF", "#1FC8FF", "#22FF6A", "#FFE11F", "#FF8A1F", "#FF2B3B", "#FFFFFF" };

    public MainForm(bool startHidden)
    {
        _startHidden = startHidden;
        _s = SettingsStore.Load();
        if (_s.Effect != EffectKind.Aus) _lastOnEffect = _s.Effect;
        _engine.Settings = _s;

        Text = "Volt RGB";
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96f, 96f);
        ClientSize = new Size(1000, 680);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Theme.Bg;
        ForeColor = Theme.Text;
        Font = Theme.Font(9.5f);
        Icon = LoadIcon();
        DoubleBuffered = true;

        _preview = new KeyboardPreview(_engine) { Bounds = new Rectangle(16, 74, 968, 300) };
        Controls.Add(_preview);
        BuildHeader();
        BuildEffects();
        BuildColors();
        BuildSliders();
        BuildFooter();
        BuildTray();
        LoadValues();

        _loop = new LightLoop(_engine, () => _devices);
        _saveTimer.Tick += (_, _) => { _saveTimer.Stop(); SettingsStore.Save(_s); };
        _statusTimer.Tick += (_, _) => RefreshDevices();
    }

    static Icon LoadIcon()
    {
        try
        {
            using var st = typeof(MainForm).Assembly.GetManifestResourceStream("app.ico");
            if (st != null) return new Icon(st);
        }
        catch { }
        return SystemIcons.Application;
    }

    // ───────── Aufbau ─────────

    Label MakeLabel(string text, int x, int y, int w, int h, float size, FontStyle style, Color color)
    {
        var l = new Label
        {
            Text = text, Bounds = new Rectangle(x, y, w, h), Font = Theme.Font(size, style), ForeColor = color,
            BackColor = Color.Transparent, AutoSize = false,
        };
        Controls.Add(l);
        return l;
    }

    void BuildHeader()
    {
        MakeLabel("⚡", 14, 14, 34, 40, 20f, FontStyle.Bold, Theme.Accent);
        MakeLabel("Volt RGB", 48, 14, 220, 32, 18f, FontStyle.Bold, Theme.Text);
        MakeLabel("Licht-Effekte für deine Tastatur – tippe einfach los.", 50, 46, 420, 20, 9.5f, FontStyle.Regular, Theme.Muted);

        _dot.Bounds = new Rectangle(612, 30, 10, 10);
        _dot.Paint += (_, e) =>
        {
            Theme.Smooth(e.Graphics);
            e.Graphics.Clear(Theme.Bg);
            using var b = new SolidBrush((Color)(_dot.Tag ?? Theme.Muted));
            e.Graphics.FillEllipse(b, 0, 0, 9, 9);
        };
        Controls.Add(_dot);
        _status.Bounds = new Rectangle(628, 22, 356, 26);
        _status.Font = Theme.Font(10f, FontStyle.Bold);
        _status.ForeColor = Theme.Text;
        _status.BackColor = Color.Transparent;
        _status.TextAlign = ContentAlignment.MiddleLeft;
        _status.AutoEllipsis = true;
        Controls.Add(_status);
        _devicesLabel.Bounds = new Rectangle(628, 46, 356, 20);
        _devicesLabel.Font = Theme.Font(8.5f);
        _devicesLabel.ForeColor = Theme.Muted;
        _devicesLabel.BackColor = Color.Transparent;
        _devicesLabel.AutoEllipsis = true;
        Controls.Add(_devicesLabel);
    }

    void BuildEffects()
    {
        MakeLabel("EFFEKT", 18, 392, 200, 18, 8.5f, FontStyle.Bold, Theme.Muted);
        for (int i = 0; i < Effects.Length; i++)
        {
            var (kind, icon, text) = Effects[i];
            var chip = new Chip { Text = text, Icon = icon, Bounds = new Rectangle(16 + (i % 2) * 152, 414 + (i / 2) * 44, 144, 36) };
            chip.Click += (_, _) => SetEffect(kind);
            _chips[kind] = chip;
            Controls.Add(chip);
        }
    }

    void BuildColors()
    {
        MakeLabel("GRUNDFARBE", 340, 392, 200, 18, 8.5f, FontStyle.Bold, Theme.Muted);
        MakeSwatchRow(_baseSwatches, 336, 412, hex => { _s.BaseColor = hex; Apply(); });
        MakeLabel("EFFEKTFARBE (beim Tippen)", 340, 462, 260, 18, 8.5f, FontStyle.Bold, Theme.Muted);
        MakeSwatchRow(_fxSwatches, 336, 482, hex => { _s.FxColor = hex; Apply(); });

        _cycle.Text = "Farbwechsel bei jedem Tastendruck";
        _cycle.Bounds = new Rectangle(340, 536, 300, 30);
        _cycle.CheckedChanged += (_, _) => { _s.ColorCycle = _cycle.Checked; Apply(); };
        Controls.Add(_cycle);
    }

    void MakeSwatchRow(List<Swatch> list, int x, int y, Action<string> pick)
    {
        for (int i = 0; i <= Palette.Length; i++)
        {
            var custom = i == Palette.Length;
            var hex = custom ? "" : Palette[i];
            var sw = new Swatch
            {
                Bounds = new Rectangle(x + i * 32, y, 32, 32),
                IsCustom = custom,
                Fill = custom ? Color.White : ColorTranslator.FromHtml(hex),
                Tag = hex,
            };
            sw.Click += (_, _) =>
            {
                if (sw.IsCustom)
                {
                    using var dlg = new ColorDialog { FullOpen = true, AnyColor = true };
                    if (dlg.ShowDialog(this) != DialogResult.OK) return;
                    var c = dlg.Color;
                    pick($"#{c.R:X2}{c.G:X2}{c.B:X2}");
                }
                else pick((string)sw.Tag!);
                MarkSwatches();
            };
            list.Add(sw);
            Controls.Add(sw);
        }
    }

    void BuildSliders()
    {
        void S(Slider s, string text, int y, Action<int> set)
        {
            s.Text = text;
            s.Bounds = new Rectangle(676, y, 308, 46);
            s.ValueChanged += (_, _) => { set(s.Value); Apply(); };
            Controls.Add(s);
        }
        MakeLabel("EINSTELLUNGEN", 680, 392, 200, 18, 8.5f, FontStyle.Bold, Theme.Muted);
        S(_bright, "Helligkeit", 410, v => _s.Brightness = v);
        S(_baseLevel, "Grundleuchten", 458, v => _s.BaseLevel = v);
        _speed.Minimum = 1; _speed.Maximum = 10; _speed.Suffix = "";
        S(_speed, "Tempo", 506, v => _s.Speed = v);

        _autostart.Text = "Mit Windows starten";
        _autostart.Bounds = new Rectangle(680, 560, 300, 30);
        _autostart.CheckedChanged += async (_, _) =>
        {
            _s.StartWithWindows = _autostart.Checked;
            Apply();
            var ok = await Autostart.SetAsync(_autostart.Checked);
            if (_autostart.Checked && ok == false)
            {
                _autostart.Checked = false;
                MessageBox.Show(this, "Windows hat den Autostart gesperrt.\nEinstellungen → Apps → Autostart → „Volt RGB“ einschalten.",
                    "Volt RGB", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        };
        Controls.Add(_autostart);
    }

    void BuildFooter()
    {
        var line = new Panel { Bounds = new Rectangle(16, 598, 968, 1), BackColor = Theme.Line };
        Controls.Add(line);
        _help.Bounds = new Rectangle(16, 606, 600, 66);
        _help.Font = Theme.Font(9f);
        _help.ForeColor = Theme.Muted;
        _help.BackColor = Color.Transparent;
        Controls.Add(_help);

        _openrgb.Text = "OpenRGB mitbenutzen";
        _openrgb.Bounds = new Rectangle(626, 610, 190, 30);
        _openrgb.CheckedChanged += (_, _) => { _s.UseOpenRgb = _openrgb.Checked; _orgb.Enabled = _openrgb.Checked; Apply(); RefreshDevices(); };
        Controls.Add(_openrgb);

        _btnLighting.Text = "Windows-Beleuchtung";
        _btnLighting.Primary = true;
        _btnLighting.Bounds = new Rectangle(826, 610, 158, 32);
        _btnLighting.Click += (_, _) => Open("ms-settings:personalization-lighting");
        Controls.Add(_btnLighting);

        _btnOpenRgb.Text = "OpenRGB herunterladen";
        _btnOpenRgb.Bounds = new Rectangle(826, 646, 158, 28);
        _btnOpenRgb.Click += (_, _) => Open("https://openrgb.org/releases.html");
        Controls.Add(_btnOpenRgb);
    }

    void BuildTray()
    {
        _tray.Icon = Icon;
        _tray.Text = "Volt RGB";
        var menu = new ContextMenuStrip { ShowImageMargin = false };
        menu.Items.Add("Volt RGB öffnen", null, (_, _) => ShowFromTray());
        menu.Items.Add(new ToolStripSeparator());
        foreach (var (kind, _, text) in Effects)
            menu.Items.Add(text, null, (_, _) => SetEffect(kind));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Beenden", null, (_, _) => { _reallyClose = true; Close(); });
        _tray.ContextMenuStrip = menu;
        _tray.DoubleClick += (_, _) => ShowFromTray();
        _tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) ShowFromTray(); };
        _tray.Visible = true;
    }

    void LoadValues()
    {
        _bright.Value = _s.Brightness;
        _baseLevel.Value = _s.BaseLevel;
        _speed.Value = _s.Speed;
        _cycle.Checked = _s.ColorCycle;
        _autostart.Checked = _s.StartWithWindows;
        _openrgb.Checked = _s.UseOpenRgb;
        _orgb.Enabled = _s.UseOpenRgb;
        MarkEffect();
        MarkSwatches();
    }

    // ───────── Verhalten ─────────

    void SetEffect(EffectKind kind)
    {
        _s.Effect = kind;
        if (kind != EffectKind.Aus) _lastOnEffect = kind;
        MarkEffect();
        Apply();
    }

    void MarkEffect()
    {
        foreach (var (k, c) in _chips) c.Selected = k == _s.Effect;
    }

    void MarkSwatches()
    {
        static void Mark(List<Swatch> list, string hex)
        {
            var any = false;
            foreach (var sw in list)
            {
                var sel = !sw.IsCustom && string.Equals((string)sw.Tag!, hex, StringComparison.OrdinalIgnoreCase);
                sw.Selected = sel;
                any |= sel;
            }
            var custom = list[^1];
            custom.Selected = !any;
        }
        Mark(_baseSwatches, _s.BaseColor);
        Mark(_fxSwatches, _s.FxColor);
    }

    void Apply()
    {
        _engine.Settings = _s;
        _saveTimer.Stop();
        _saveTimer.Start();
    }

    void RefreshDevices()
    {
        var list = new List<IOutputDevice>(_win.Devices);
        if (_s.UseOpenRgb) list.AddRange(_orgb.Devices);
        _devices = list.ToArray();

        var keyboards = list.Where(d => d.IsKeyboard).ToList();
        var shown = keyboards.Count > 0 ? keyboards : list;
        if (shown.Count == 0)
        {
            SetStatus(Color.FromArgb(255, 80, 80), "Keine RGB-Tastatur gefunden");
            _devicesLabel.Text = "Die Vorschau oben funktioniert trotzdem.";
            _help.Text = "So klappt's: Klick auf „Windows-Beleuchtung“ und schalte „Dynamische Beleuchtung auf meinen Geräten verwenden“ ein. " +
                         "Steht deine Tastatur dort nicht, installiere OpenRGB und starte darin den SDK-Server – Volt RGB verbindet sich dann von selbst.";
            return;
        }

        var blocked = shown.Where(d => !d.Available).ToList();
        var names = string.Join(" · ", shown.Select(d => $"{d.Name} ({d.Source})"));
        _devicesLabel.Text = names;
        if (blocked.Count == shown.Count)
        {
            SetStatus(Theme.Warn, $"„{shown[0].Name}“ gefunden – Licht noch gesperrt");
            _help.Text = "Damit das Licht auch läuft, während du spielst: „Windows-Beleuchtung“ → „Hintergrund-Lichtsteuerung“ → " +
                         "„Volt RGB“ ganz nach oben ziehen. Hersteller-Programme (z. B. von Razer, Logitech oder Gigabyte) dort nach unten.";
        }
        else
        {
            var more = shown.Count > 1 ? $" (+{shown.Count - 1})" : "";
            SetStatus(Theme.Good, $"{shown.First(d => d.Available).Name} leuchtet{more}");
            _help.Text = "Alles bereit. Tipp: Fenster schließen – Volt RGB läuft unten rechts neben der Uhr weiter. " +
                         "Flackert es? Dann steuert noch ein anderes RGB-Programm die Tastatur – das am besten beenden.";
        }
    }

    void SetStatus(Color dot, string text)
    {
        _dot.Tag = dot;
        _dot.Invalidate();
        _status.Text = text;
    }

    void ShowFromTray()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    public void ShowFromOtherInstance() => BeginInvoke(ShowFromTray);

    static void Open(string target)
    {
        try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); } catch { }
    }

    // ───────── Fenster ─────────

    protected override void OnHandleCreated(EventArgs e)
    {
        Dwm.DarkTitle(Handle);
        base.OnHandleCreated(e);
    }

    protected override void SetVisibleCore(bool value)
    {
        // Beim Autostart unsichtbar starten (nur Symbol neben der Uhr)
        if (_startHidden && !IsHandleCreated)
        {
            CreateHandle();
            OnLoad(EventArgs.Empty);
            value = false;
        }
        base.SetVisibleCore(value);
    }

    bool _loaded;
    protected override void OnLoad(EventArgs e)
    {
        if (_loaded) return;
        _loaded = true;
        base.OnLoad(e);
        _hook = new KeyHook();
        _hook.Down += vk => _engine.KeyDown(vk, Clock.Now);
        _hook.Up += vk => _engine.KeyUp(vk);
        _win.Changed += () => { try { BeginInvoke(RefreshDevices); } catch { } };
        _orgb.Changed += () => { try { BeginInvoke(RefreshDevices); } catch { } };
        _win.Start();
        _orgb.Start();
        _loop.Start();
        _statusTimer.Start();
        RefreshDevices();
        if (!_s.StartWithWindows) _ = Autostart.SetAsync(false);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!_reallyClose && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
            if (!_toldAboutTray)
            {
                _toldAboutTray = true;
                _tray.ShowBalloonTip(4000, "Volt RGB läuft weiter",
                    "Das Licht bleibt an. Klick auf das Symbol neben der Uhr zum Öffnen – Rechtsklick → Beenden.", ToolTipIcon.Info);
            }
            return;
        }
        SettingsStore.Save(_s);
        _loop.Dispose();
        _hook?.Dispose();
        _win.Dispose();
        _orgb.Dispose();
        _tray.Visible = false;
        _tray.Dispose();
        base.OnFormClosing(e);
    }
}
