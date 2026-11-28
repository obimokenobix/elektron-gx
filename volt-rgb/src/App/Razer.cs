using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Windows.Devices.Enumeration;

namespace VoltRgb;

/// <summary>Gemeinsame Uhr für Vorschau und Tastatur.</summary>
public static class Clock
{
    static readonly Stopwatch Sw = Stopwatch.StartNew();
    public static double Now => Sw.Elapsed.TotalSeconds;
}

/// <summary>Sucht die Razer Ornata V3 X – andere Tastaturen werden absichtlich nicht unterstützt.</summary>
static class Ornata
{
    const string RazerVid = "VID_1532";
    // Ornata V3 X und Ornata V3 X (Rev. 2) – Kennungen wie bei OpenRGB
    static readonly string[] Pids = { "PID_0294", "PID_02A2" };

    static readonly string[] Selectors =
    {
        "System.Devices.InterfaceClassGuid:=\"{4D1E55B2-F16F-11CF-88CB-001111000030}\"", // HID-Geräte
        "System.Devices.InterfaceClassGuid:=\"{A5DCBF10-6530-11D2-901F-00C04FB951ED}\"", // USB-Geräte
    };

    public static bool IsOrnataId(string id)
    {
        var u = id.ToUpperInvariant();
        return u.Contains(RazerVid) && Pids.Any(u.Contains);
    }

    public static bool IsOrnataName(string? name)
        => name != null && name.Contains("Ornata", StringComparison.OrdinalIgnoreCase)
                        && name.Contains("V3 X", StringComparison.OrdinalIgnoreCase);

    /// <summary>true, wenn eine Ornata V3 X angesteckt ist.</summary>
    public static async Task<bool> IsConnectedAsync()
    {
        foreach (var sel in Selectors)
        {
            try
            {
                var list = await DeviceInformation.FindAllAsync(sel);
                if (list.Any(d => IsOrnataId(d.Id) || IsOrnataName(d.Name))) return true;
            }
            catch { /* nächste Suche probieren */ }
        }
        return false;
    }
}

/// <summary>
/// Spricht mit Razer Synapse über die offizielle Chroma-Schnittstelle (REST, nur auf diesem PC: localhost:54235).
/// Die Ornata V3 X hat eine Lichtzone, darum wird immer eine Farbe für die ganze Tastatur geschickt.
/// </summary>
sealed class ChromaClient : IDisposable
{
    static readonly string[] Hosts = { "127.0.0.1", "localhost" }; // IPv4 zuerst (localhost probiert oft erst IPv6)
    readonly HttpClient _http = new() { Timeout = TimeSpan.FromMilliseconds(3000) };
    string? _uri;
    double _ready, _lastBeat, _retryAt, _lastStatic;

    public bool Connected => _uri != null;
    public string? LastError { get; private set; }

    bool EnsureSession(double now)
    {
        if (_uri != null) return true;
        if (now < _retryAt) return false;
        try
        {
            var app = new JsonObject
            {
                ["title"] = "Volt RGB",
                ["description"] = "Licht-Effekte für die Razer Ornata V3 X",
                ["author"] = new JsonObject { ["name"] = "Johannes", ["contact"] = "https://github.com/obimokenobix" },
                ["device_supported"] = new JsonArray("keyboard"),
                ["category"] = "application",
            };
            string? body = null, host = null;
            Exception? last = null;
            foreach (var h in Hosts)
            {
                try
                {
                    using var req = new HttpRequestMessage(HttpMethod.Post, $"http://{h}:54235/razer/chromasdk")
                    {
                        Content = new StringContent(app.ToJsonString(), Encoding.UTF8, "application/json"),
                    };
                    FixHost(req);
                    using var res = _http.Send(req);
                    res.EnsureSuccessStatusCode();
                    body = res.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                    host = h;
                    break;
                }
                catch (Exception ex) { last = ex; }
            }
            if (body == null) throw last ?? new InvalidOperationException("Synapse nicht erreichbar");
            var json = JsonNode.Parse(body);
            var uri = json?["uri"]?.GetValue<string>();
            if (string.IsNullOrEmpty(uri)) throw new InvalidOperationException("Synapse hat keine Sitzung zurückgegeben");
            _uri = uri.TrimEnd('/').Replace("://localhost:", $"://{host}:");
            _ready = now + 1.0; // Synapse braucht kurz, bis die Sitzung bereit ist
            _lastBeat = now;
            LastError = null;
            return true;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            _retryAt = now + 3;
            return false;
        }
    }

    bool Put(string path, string? body)
    {
        using var req = new HttpRequestMessage(HttpMethod.Put, _uri + path);
        FixHost(req);
        if (body != null) req.Content = new StringContent(body, Encoding.UTF8, "application/json");
        using var res = _http.Send(req);
        return res.IsSuccessStatusCode;
    }

    /// <summary>Synapse nimmt nur Anfragen an „localhost“ an – auch wenn wir über 127.0.0.1 verbinden.</summary>
    static void FixHost(HttpRequestMessage req)
    {
        if (req.RequestUri is { Host: "127.0.0.1" } u) req.Headers.Host = $"localhost:{u.Port}";
    }

    /// <summary>Ganze Tastatur auf eine Farbe setzen.</summary>
    public bool Send(Rgb c, double now)
    {
        if (!EnsureSession(now) || now < _ready) return false;
        try
        {
            var bgr = c.R8 | (c.G8 << 8) | (c.B8 << 16); // Chroma erwartet Blau-Grün-Rot
            var row = "[" + string.Join(",", Enumerable.Repeat(bgr, 22)) + "]";
            var grid = "[" + string.Join(",", Enumerable.Repeat(row, 6)) + "]";
            var ok = Put("/keyboard", "{\"effect\":\"CHROMA_CUSTOM\",\"param\":" + grid + "}");
            if (now - _lastStatic > 1)
            {
                ok &= Put("/keyboard", "{\"effect\":\"CHROMA_STATIC\",\"param\":{\"color\":" + bgr + "}}");
                _lastStatic = now;
            }
            if (!ok) throw new InvalidOperationException("Synapse hat die Farbe abgelehnt");
            Heartbeat(now);
            return true;
        }
        catch (Exception ex)
        {
            Reset(now, ex.Message);
            return false;
        }
    }

    public void Heartbeat(double now)
    {
        if (_uri == null || now - _lastBeat < 1) return;
        try
        {
            if (!Put("/heartbeat", null)) throw new InvalidOperationException("Herzschlag abgelehnt");
            _lastBeat = now;
        }
        catch (Exception ex) { Reset(now, ex.Message); }
    }

    void Reset(double now, string why)
    {
        _uri = null;
        LastError = why;
        _retryAt = now + 2;
    }

    public void Dispose()
    {
        // Sitzung beenden – dann übernimmt Synapse wieder sein eigenes Licht
        try
        {
            if (_uri != null)
            {
                using var del = new HttpRequestMessage(HttpMethod.Delete, _uri);
                FixHost(del);
                _http.Send(del).Dispose();
            }
        }
        catch { }
        _uri = null;
        _http.Dispose();
    }
}

/// <summary>Ersatzweg über OpenRGB (nur falls Synapse nicht läuft) – ebenfalls nur für die Ornata V3 X.</summary>
sealed class OpenRgbOrnata : IDisposable
{
    OpenRGB.NET.OpenRgbClient? _client;
    int _index = -1;
    OpenRGB.NET.Color[] _colors = Array.Empty<OpenRGB.NET.Color>();
    double _retryAt;

    public bool Connected => _client != null && _index >= 0;

    public bool Send(Rgb c, double now)
    {
        if (!Connected)
        {
            if (now < _retryAt) return false;
            _retryAt = now + 5;
            try
            {
                var client = new OpenRGB.NET.OpenRgbClient(name: "Volt RGB", autoConnect: true, timeoutMs: 600);
                var devs = client.GetAllControllerData();
                var d = devs.FirstOrDefault(x => Ornata.IsOrnataName(x.Name));
                if (d == null) { client.Dispose(); return false; }
                try { client.SetCustomMode(d.Index); } catch { }
                _client = client;
                _index = d.Index;
                _colors = new OpenRGB.NET.Color[Math.Max(1, d.Leds.Length)];
            }
            catch { return false; }
        }
        try
        {
            var col = new OpenRGB.NET.Color(c.R8, c.G8, c.B8);
            Array.Fill(_colors, col);
            _client!.UpdateLeds(_index, _colors);
            return true;
        }
        catch
        {
            Dispose();
            return false;
        }
    }

    public void Dispose()
    {
        try { _client?.Dispose(); } catch { }
        _client = null;
        _index = -1;
    }
}

/// <summary>Schickt ~30-mal pro Sekunde die aktuelle Farbe an die Ornata.</summary>
sealed class LightLoop : IDisposable
{
    readonly Engine _engine;
    readonly ChromaClient _chroma = new();
    readonly OpenRgbOrnata _orgb = new();
    Thread? _thread;
    volatile bool _running;
    Rgb _last = new(-1, -1, -1);
    double _lastSent;

    public volatile bool OrnataPresent;
    public volatile bool AllowOpenRgb = true;
    public volatile string Via = ""; // "Synapse", "OpenRGB" oder ""

    public LightLoop(Engine engine) { _engine = engine; }

    public void Start()
    {
        _running = true;
        _thread = new Thread(Run) { IsBackground = true, Name = "Licht" };
        _thread.Start();
    }

    static bool Same(Rgb a, Rgb b) => a.R8 == b.R8 && a.G8 == b.G8 && a.B8 == b.B8;

    void Run()
    {
        const double frame = 1.0 / 30;
        while (_running)
        {
            var now = Clock.Now;
            if (OrnataPresent)
            {
                var c = _engine.Render(now);
                var force = now - _lastSent > 0.8;
                if (force || !Same(c, _last))
                {
                    if (_chroma.Send(c, now)) { Via = "Synapse"; _last = c; _lastSent = now; }
                    else if (AllowOpenRgb && _orgb.Send(c, now)) { Via = "OpenRGB"; _last = c; _lastSent = now; }
                    else Via = "";
                }
                else _chroma.Heartbeat(now);
            }
            else Via = "";
            var wait = frame - (Clock.Now - now);
            if (wait > 0) Thread.Sleep(TimeSpan.FromSeconds(wait));
        }
    }

    public void Dispose()
    {
        _running = false;
        _thread?.Join(500);
        _chroma.Dispose();
        _orgb.Dispose();
    }
}
