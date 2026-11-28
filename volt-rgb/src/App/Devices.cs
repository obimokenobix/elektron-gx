using System.Diagnostics;
using System.Numerics;
using Windows.Devices.Enumeration;
using Windows.Devices.Lights;
using Windows.System;
using WinColor = Windows.UI.Color;

namespace VoltRgb;

/// <summary>Gemeinsame Uhr für Vorschau und echte Geräte.</summary>
public static class Clock
{
    static readonly Stopwatch Sw = Stopwatch.StartNew();
    public static double Now => Sw.Elapsed.TotalSeconds;
}

/// <summary>Ein echtes Gerät mit Lämpchen, das Farben bekommen kann.</summary>
public interface IOutputDevice : ILightSurface
{
    string Name { get; }
    string Source { get; }
    bool IsKeyboard { get; }
    /// <summary>Darf Volt RGB das Licht gerade steuern?</summary>
    bool Available { get; }
    Rgb[] Buffer { get; }
    void Push();
}

/// <summary>Hilfsfunktionen für Lampen-Positionen.</summary>
static class SurfaceMath
{
    public static (double cx, double cy, double diag) Bounds(double[] xs, double[] ys)
    {
        if (xs.Length == 0) return (0, 0, 1);
        double minX = xs.Min(), maxX = xs.Max(), minY = ys.Min(), maxY = ys.Max();
        var w = maxX - minX; var h = maxY - minY;
        return ((minX + maxX) / 2, (minY + maxY) / 2, Math.Max(1, Math.Sqrt(w * w + h * h)));
    }
}

// ───────────────────────── Windows „Dynamische Beleuchtung“ ─────────────────────────

sealed class LampArrayDevice : IOutputDevice
{
    readonly LampArray _la;
    readonly double[] _xs, _ys;
    readonly int[] _indices;
    readonly WinColor[] _colors;
    readonly Dictionary<int, (bool ok, double x, double y)> _keyCache = new();
    readonly double _cx, _cy, _diag;
    public string Id { get; }

    public LampArrayDevice(string id, string name, LampArray la)
    {
        Id = id;
        _la = la;
        Name = string.IsNullOrWhiteSpace(name) ? "RGB-Gerät" : name;
        var n = la.LampCount;
        _xs = new double[n]; _ys = new double[n];
        _indices = Enumerable.Range(0, n).ToArray();
        _colors = new WinColor[n];
        Buffer = new Rgb[n];
        for (int i = 0; i < n; i++)
        {
            Vector3 p = la.GetLampInfo(i).Position;
            _xs[i] = p.X * 1000; // Meter → mm
            _ys[i] = p.Y * 1000;
        }
        (_cx, _cy, _diag) = SurfaceMath.Bounds(_xs, _ys);
        try { la.AvailabilityChanged += (_, _) => AvailabilityChanged?.Invoke(); } catch { /* ältere Windows-Version */ }
    }

    public event Action? AvailabilityChanged;
    public string Name { get; }
    public string Source => "Windows";
    public bool IsKeyboard => _la.LampArrayKind is LampArrayKind.Keyboard or LampArrayKind.Keypad;
    public Rgb[] Buffer { get; }
    public int LampCount => _xs.Length;
    public double LampX(int i) => _xs[i];
    public double LampY(int i) => _ys[i];
    public double CenterX => _cx;
    public double CenterY => _cy;
    public double Diagonal => _diag;

    public bool Available
    {
        get
        {
            try { return _la.IsAvailable; }
            catch { return true; } // Windows 10: nur im Vordergrund, Eigenschaft gibt es dort nicht
        }
    }

    public bool TryGetKeyPosition(int vk, out double x, out double y)
    {
        lock (_keyCache)
        {
            if (!_keyCache.TryGetValue(vk, out var e))
            {
                e = Lookup(vk);
                _keyCache[vk] = e;
            }
            x = e.x; y = e.y;
            return e.ok;
        }
    }

    (bool, double, double) Lookup(int vk)
    {
        if (!IsKeyboard) return (false, 0, 0);
        var key = vk == Layout.NumpadEnter ? 0x0D : vk;
        int[] idx;
        try { idx = _la.GetIndicesForKey((VirtualKey)key); } catch { idx = Array.Empty<int>(); }
        if (idx.Length == 0)
        {
            // links/rechts-Tasten: allgemeine Variante probieren
            var generic = key switch { 0xA0 or 0xA1 => 0x10, 0xA2 or 0xA3 => 0x11, 0xA4 or 0xA5 => 0x12, _ => -1 };
            if (generic > 0) try { idx = _la.GetIndicesForKey((VirtualKey)generic); } catch { }
        }
        if (idx.Length == 0) return (false, 0, 0);
        double sx = 0, sy = 0;
        foreach (var i in idx) { sx += _xs[i]; sy += _ys[i]; }
        return (true, sx / idx.Length, sy / idx.Length);
    }

    public void Push()
    {
        for (int i = 0; i < _colors.Length; i++)
        {
            var c = Buffer[i];
            _colors[i] = WinColor.FromArgb(255, c.R8, c.G8, c.B8);
        }
        _la.SetColorsForIndices(_colors, _indices);
    }
}

/// <summary>Findet alle Geräte, die Windows „Dynamische Beleuchtung“ unterstützen.</summary>
sealed class LampArrayBackend : IDisposable
{
    readonly object _lock = new();
    readonly Dictionary<string, LampArrayDevice> _devices = new();
    DeviceWatcher? _watcher;
    public event Action? Changed;
    public string? Error { get; private set; }

    public void Start()
    {
        try
        {
            _watcher = DeviceInformation.CreateWatcher(LampArray.GetDeviceSelector());
            _watcher.Added += async (_, info) =>
            {
                try
                {
                    var la = await LampArray.FromIdAsync(info.Id);
                    if (la == null || la.LampCount == 0) return;
                    var dev = new LampArrayDevice(info.Id, info.Name, la);
                    dev.AvailabilityChanged += () => Changed?.Invoke();
                    lock (_lock) _devices[info.Id] = dev;
                    Changed?.Invoke();
                }
                catch (Exception ex) { Error = ex.Message; Changed?.Invoke(); }
            };
            _watcher.Removed += (_, upd) =>
            {
                lock (_lock) _devices.Remove(upd.Id);
                Changed?.Invoke();
            };
            _watcher.Start();
        }
        catch (Exception ex) { Error = ex.Message; }
    }

    public IOutputDevice[] Devices { get { lock (_lock) return _devices.Values.ToArray<IOutputDevice>(); } }

    public void Dispose()
    {
        try { _watcher?.Stop(); } catch { }
    }
}

// ───────────────────────── OpenRGB (falls installiert und SDK-Server läuft) ─────────────────────────

sealed class OpenRgbDevice : IOutputDevice
{
    readonly OpenRgbBackend _owner;
    readonly double[] _xs, _ys;
    readonly Dictionary<int, (double x, double y)> _keys = new();
    readonly double _cx, _cy, _diag;
    public readonly int Index;
    readonly OpenRGB.NET.Color[] _colors;

    public OpenRgbDevice(OpenRgbBackend owner, OpenRGB.NET.Device d)
    {
        _owner = owner;
        Index = d.Index;
        Name = d.Name;
        var n = d.Leds.Length;
        _xs = new double[n]; _ys = new double[n];
        _colors = new OpenRGB.NET.Color[n];
        Buffer = new Rgb[n];
        var placed = new bool[n];

        // 1) Tasten-Raster der Zonen (so liegt jede Taste wirklich)
        int offset = 0; double zoneY = 0;
        foreach (var z in d.Zones)
        {
            var m = z.MatrixMap;
            if (m != null)
            {
                for (int r = 0; r < m.Height; r++)
                    for (int c = 0; c < m.Width; c++)
                    {
                        var v = m.Matrix[r, c];
                        if (v == uint.MaxValue) continue;
                        var li = offset + (int)v;
                        if (li < 0 || li >= n) continue;
                        _xs[li] = (c + 0.5) * Layout.U;
                        _ys[li] = zoneY + (r + 0.5) * Layout.U;
                        placed[li] = true;
                    }
                zoneY += m.Height * Layout.U;
            }
            offset += (int)z.LedCount;
        }

        // 2) Namen der Lämpchen ("Key: A") → Taste
        for (int i = 0; i < n; i++)
        {
            var k = Layout.FindByOpenRgbName(d.Leds[i].Name);
            if (k == null) continue;
            if (!placed[i]) { _xs[i] = k.Cx; _ys[i] = k.Cy; placed[i] = true; }
            if (k.Vk != 0) _keys.TryAdd(k.Vk, (_xs[i], _ys[i]));
        }

        // 3) Rest der Reihe nach verteilen
        for (int i = 0, j = 0; i < n; i++)
            if (!placed[i]) { _xs[i] = (j % 22 + 0.5) * Layout.U; _ys[i] = (j / 22 + 0.5) * Layout.U; j++; }

        (_cx, _cy, _diag) = SurfaceMath.Bounds(_xs, _ys);
    }

    public string Name { get; }
    public string Source => "OpenRGB";
    public bool IsKeyboard => true;
    public bool Available => _owner.Connected;
    public Rgb[] Buffer { get; }
    public int LampCount => _xs.Length;
    public double LampX(int i) => _xs[i];
    public double LampY(int i) => _ys[i];
    public double CenterX => _cx;
    public double CenterY => _cy;
    public double Diagonal => _diag;

    public bool TryGetKeyPosition(int vk, out double x, out double y)
    {
        var key = vk switch { 0x10 => 0xA0, 0x11 => 0xA2, 0x12 => 0xA4, _ => vk };
        if (_keys.TryGetValue(key, out var p)) { x = p.x; y = p.y; return true; }
        x = y = 0;
        return false;
    }

    public void Push()
    {
        for (int i = 0; i < _colors.Length; i++)
        {
            var c = Buffer[i];
            _colors[i] = new OpenRGB.NET.Color(c.R8, c.G8, c.B8);
        }
        _owner.Send(Index, _colors);
    }
}

/// <summary>Verbindet sich mit dem SDK-Server von OpenRGB (Port 6742) – unterstützt sehr viele Tastaturen.</summary>
sealed class OpenRgbBackend : IDisposable
{
    readonly object _lock = new();
    OpenRGB.NET.OpenRgbClient? _client;
    OpenRgbDevice[] _devices = Array.Empty<OpenRgbDevice>();
    Thread? _thread;
    volatile bool _running;
    public volatile bool Enabled = true;
    public event Action? Changed;
    public bool Connected { get; private set; }

    public void Start()
    {
        _running = true;
        _thread = new Thread(Loop) { IsBackground = true, Name = "OpenRGB" };
        _thread.Start();
    }

    void Loop()
    {
        while (_running)
        {
            if (Enabled && !Connected) TryConnect();
            if (!Enabled && Connected) Disconnect();
            Thread.Sleep(Connected ? 2000 : 5000);
        }
    }

    void TryConnect()
    {
        try
        {
            var c = new OpenRGB.NET.OpenRgbClient(name: "Volt RGB", autoConnect: true, timeoutMs: 800);
            var all = c.GetAllControllerData();
            var list = new List<OpenRgbDevice>();
            foreach (var d in all)
            {
                if (d.Type != OpenRGB.NET.DeviceType.Keyboard) continue;
                try { c.SetCustomMode(d.Index); } catch { }
                list.Add(new OpenRgbDevice(this, d));
            }
            lock (_lock) { _client = c; _devices = list.ToArray(); }
            Connected = true;
            Changed?.Invoke();
        }
        catch
        {
            Connected = false;
        }
    }

    void Disconnect()
    {
        lock (_lock)
        {
            try { _client?.Dispose(); } catch { }
            _client = null;
            _devices = Array.Empty<OpenRgbDevice>();
        }
        Connected = false;
        Changed?.Invoke();
    }

    public void Send(int index, OpenRGB.NET.Color[] colors)
    {
        OpenRGB.NET.OpenRgbClient? c;
        lock (_lock) c = _client;
        if (c == null) return;
        try { c.UpdateLeds(index, colors); }
        catch { Disconnect(); }
    }

    public IOutputDevice[] Devices { get { lock (_lock) return _devices.ToArray<IOutputDevice>(); } }

    public void Dispose()
    {
        _running = false;
        Disconnect();
    }
}

// ───────────────────────── Schleife, die alle Geräte mit Farben versorgt ─────────────────────────

sealed class LightLoop : IDisposable
{
    readonly Engine _engine;
    readonly Func<IOutputDevice[]> _devices;
    Thread? _thread;
    volatile bool _running;

    public LightLoop(Engine engine, Func<IOutputDevice[]> devices)
    {
        _engine = engine;
        _devices = devices;
    }

    public void Start()
    {
        _running = true;
        _thread = new Thread(Run) { IsBackground = true, Name = "Licht", Priority = ThreadPriority.AboveNormal };
        _thread.Start();
    }

    void Run()
    {
        const double frame = 1.0 / 40; // 40 Bilder pro Sekunde
        while (_running)
        {
            var start = Clock.Now;
            foreach (var d in _devices())
            {
                try
                {
                    if (!d.Available) continue;
                    _engine.Render(d, start, d.Buffer);
                    d.Push();
                }
                catch { /* Gerät kurz weg – nächstes Mal wieder */ }
            }
            var wait = frame - (Clock.Now - start);
            if (wait > 0) Thread.Sleep(TimeSpan.FromSeconds(wait));
        }
    }

    public void Dispose() { _running = false; }
}
