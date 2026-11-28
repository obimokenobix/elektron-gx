<#
  Volt RGB – PowerShell-Version (nur für die Razer Ornata V3 X)

  Starten: Doppelklick auf "VoltRGB starten.cmd"
  oder:    Rechtsklick auf VoltRGB.ps1 → "Mit PowerShell ausführen"

  Beispiele:
    .\VoltRGB.ps1                              (Blitz mit Farbwechsel)
    .\VoltRGB.ps1 -Effekt Hitze
    .\VoltRGB.ps1 -Effekt Blitz -Farbwechsel:$false -Farbe "#22FF6A"
    .\VoltRGB.ps1 -Effekt Atmen -Farbe "#9B4DFF" -Tempo 3

  Effekte: Blitz, Hitze, Atmen, Regenbogen, Statisch
  Beenden: Fenster schließen oder Strg+C

  Braucht: Razer Synapse (läuft) und Windows "Dynamische Beleuchtung" AUS.
  Merkt sich nur, DASS eine Taste gedrückt wurde – nichts wird gespeichert oder verschickt.
#>
param(
    [ValidateSet('Blitz', 'Hitze', 'Atmen', 'Regenbogen', 'Statisch')]
    [string]$Effekt = 'Blitz',
    [bool]$Farbwechsel = $true,
    [string]$Farbe = '#FF1FCE',
    [string]$Blitzfarbe = '#FFFFFF',
    [ValidateRange(0, 100)][int]$Helligkeit = 100,
    [ValidateRange(0, 100)][int]$Grundleuchten = 40,
    [ValidateRange(1, 10)][int]$Tempo = 5,
    [switch]$Test,          # nur für den automatischen Test: rechnet ein paar Farben und beendet sich
    [int]$TestSekunden = 0  # nur für den automatischen Test: ohne Tastatur-Prüfung N Sekunden laufen
)

$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Volt RGB - Ornata V3 X'

function Zeile([string]$text, [string]$farbe = 'Gray') { Write-Host $text -ForegroundColor $farbe }

Zeile ''
Zeile '  >> Volt RGB  -  Razer Ornata V3 X' 'Magenta'
Zeile '  ---------------------------------' 'DarkGray'

# ── Tastatur prüfen: nur die Ornata V3 X ──────────────────────────────────────
if (-not $Test -and $TestSekunden -eq 0) {
    $ornata = Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
        Where-Object { $_.InstanceId -match 'VID_1532&PID_(0294|02A2)' -or $_.FriendlyName -match 'Ornata V3 X' }
    if (-not $ornata) {
        Zeile '  [X] Keine Razer Ornata V3 X gefunden.' 'Red'
        Zeile '    Volt RGB funktioniert nur mit dieser Tastatur. Steck sie per USB an und starte nochmal.'
        Read-Host '  Enter zum Schließen'
        exit 1
    }
    Zeile '  [OK] Ornata V3 X gefunden' 'Green'

    try {
        $null = Invoke-RestMethod -Uri 'http://localhost:54235/razer/chromasdk' -TimeoutSec 5
        Zeile '  [OK] Razer Synapse läuft' 'Green'
    }
    catch {
        Zeile '  [!] Razer Synapse antwortet noch nicht - ich versuche es weiter.' 'Yellow'
        Zeile '      Falls es so bleibt: Razer Synapse starten und "Dynamische Beleuchtung" in Windows AUSschalten.'
    }
}

# ── Licht-Motor (C#, wird beim Start übersetzt) ───────────────────────────────
$code = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

public static class VoltRgbPs
{
    // ---------- Einstellungen ----------
    public static string Effect = "Blitz";
    public static bool Cycle = true;
    public static double[] BaseColor = { 1, 0.12, 0.81 };
    public static double[] FlashColor = { 1, 1, 1 };
    public static double Brightness = 1, BaseLevel = 0.4;
    public static int Speed = 5;

    static readonly string[] CycleHex = { "#FF1FCE", "#22FF6A", "#1FC8FF", "#9B4DFF", "#FF3B3B", "#FFB21F" };
    static readonly object Gate = new object();
    static readonly Stopwatch Clock = Stopwatch.StartNew();
    static readonly HashSet<int> Down = new HashSet<int>();
    static readonly Queue<double> Presses = new Queue<double>();
    static double lastPress = -10, baseT0 = -10, heat, heatT;
    static double[] baseFrom, baseTo, flash = { 1, 1, 1 };
    static int cycleIndex;

    public static double Now { get { return Clock.Elapsed.TotalSeconds; } }

    public static double[] Hex(string hex)
    {
        hex = hex.Trim().TrimStart('#');
        int v = Convert.ToInt32(hex, 16);
        return new double[] { ((v >> 16) & 255) / 255.0, ((v >> 8) & 255) / 255.0, (v & 255) / 255.0 };
    }

    static double[] Lerp(double[] a, double[] b, double t)
    {
        t = Math.Max(0, Math.Min(1, t));
        return new double[] { a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t };
    }

    static double[] Scale(double[] a, double f) { return new double[] { a[0] * f, a[1] * f, a[2] * f }; }

    static double[] Hsv(double h, double s, double v)
    {
        h = h - Math.Floor(h);
        int i = (int)Math.Floor(h * 6);
        double f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
        switch (i % 6)
        {
            case 0: return new double[] { v, t, p };
            case 1: return new double[] { q, v, p };
            case 2: return new double[] { p, v, t };
            case 3: return new double[] { p, q, v };
            case 4: return new double[] { t, p, v };
            default: return new double[] { v, p, q };
        }
    }

    static double[] CurrentBase(double now) { return Lerp(baseFrom, baseTo, (now - baseT0) / 0.25); }

    public static void KeyDown(int vk, double now)
    {
        lock (Gate)
        {
            if (!Down.Add(vk)) return;
            if (baseFrom == null) { baseFrom = BaseColor; baseTo = BaseColor; }
            lastPress = now;
            Presses.Enqueue(now);
            if (Cycle)
            {
                double[] c = Hex(CycleHex[cycleIndex++ % CycleHex.Length]);
                baseFrom = CurrentBase(now);
                baseTo = c;
                baseT0 = now;
                flash = Lerp(c, new double[] { 1, 1, 1 }, 0.35);
            }
            else flash = FlashColor;
        }
    }

    public static void KeyUp(int vk) { lock (Gate) Down.Remove(vk); }

    /// Farbe der ganzen Tastatur (die Ornata V3 X hat nur eine Lichtzone)
    public static double[] Render(double now)
    {
        lock (Gate)
        {
            if (baseFrom == null) { baseFrom = BaseColor; baseTo = BaseColor; }
            double[] baseC = Cycle ? CurrentBase(now) : BaseColor;
            while (Presses.Count > 0 && now - Presses.Peek() > 2) Presses.Dequeue();
            double rate = Presses.Count / 2.0;
            double dt = Math.Max(0, Math.Min(0.5, now - heatT));
            heatT = now;
            heat += (rate - heat) * Math.Min(1, dt * 3);

            double[] c;
            if (Effect == "Statisch") c = baseC;
            else if (Effect == "Atmen")
            {
                double period = 6.5 - Speed * 0.5;
                double b = 0.5 - 0.5 * Math.Cos(now * 2 * Math.PI / period);
                c = Scale(baseC, 0.06 + 0.94 * b);
            }
            else if (Effect == "Regenbogen") c = Hsv(now * (0.02 + Speed * 0.018), 1, 1);
            else if (Effect == "Hitze")
            {
                double h = Math.Max(0, Math.Min(1, heat / 8.0));
                double[] col = Hsv(0.62 * (1 - h), 1 - Math.Max(0, h - 0.85) * 2, 1);
                double f = Math.Exp(-(now - lastPress) * 6);
                c = Scale(col, Math.Min(1, 0.25 + 0.75 * h + 0.25 * f));
            }
            else
            {
                double t = now - lastPress;
                double f = t < 0 ? 0 : Math.Exp(-t * (1.2 + Speed * 0.55));
                c = Lerp(Scale(baseC, BaseLevel), flash, f);
            }
            return Scale(c, Brightness);
        }
    }

    public static int ToBgr(double[] c)
    {
        int r = (int)Math.Round(Math.Max(0, Math.Min(1, c[0])) * 255);
        int g = (int)Math.Round(Math.Max(0, Math.Min(1, c[1])) * 255);
        int b = (int)Math.Round(Math.Max(0, Math.Min(1, c[2])) * 255);
        return r | (g << 8) | (b << 16);
    }

    // ---------- Razer Synapse (Chroma REST, nur localhost) ----------
    static string sessionUri;

    static string Http(string method, string url, string body)
    {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.ServicePoint.Expect100Continue = false;
        req.KeepAlive = true;
        var u = new Uri(url);
        if (u.Host == "127.0.0.1") req.Host = "localhost:" + u.Port; // Synapse nimmt nur "localhost" an
        req.Method = method;
        req.Timeout = 3000;
        req.ContentType = "application/json";
        if (body != null)
        {
            byte[] data = System.Text.Encoding.UTF8.GetBytes(body);
            req.ContentLength = data.Length;
            using (var s = req.GetRequestStream()) s.Write(data, 0, data.Length);
        }
        else if (method != "GET" && method != "DELETE") req.ContentLength = 0;
        try
        {
            using (var res = (HttpWebResponse)req.GetResponse())
            using (var rd = new System.IO.StreamReader(res.GetResponseStream()))
                return rd.ReadToEnd();
        }
        catch (WebException ex)
        {
            string detail = ex.Message;
            var r = ex.Response as HttpWebResponse;
            if (r != null)
            {
                try { using (var rd = new System.IO.StreamReader(r.GetResponseStream())) detail = (int)r.StatusCode + " " + rd.ReadToEnd(); }
                catch { detail = ((int)r.StatusCode).ToString(); }
            }
            throw new Exception(method + " " + url.Substring(url.LastIndexOf('/')) + " -> " + detail);
        }
    }

    static string lastLog = "";
    static void Log(string text, ConsoleColor color)
    {
        if (text == lastLog) return;
        lastLog = text;
        lock (Gate)
        {
            var old = Console.ForegroundColor;
            Console.ForegroundColor = color;
            Console.WriteLine("  [" + DateTime.Now.ToString("HH:mm:ss") + "] " + text);
            Console.ForegroundColor = old;
        }
    }

    static string Grid(int bgr)
    {
        // 6 x 22 Felder – die Ornata V3 X nimmt daraus ihre eine Farbe
        string cell = bgr.ToString();
        var row = new System.Text.StringBuilder("[");
        for (int c = 0; c < 22; c++) { if (c > 0) row.Append(','); row.Append(cell); }
        row.Append(']');
        string r = row.ToString();
        var sb = new System.Text.StringBuilder("[");
        for (int i = 0; i < 6; i++) { if (i > 0) sb.Append(','); sb.Append(r); }
        sb.Append(']');
        return sb.ToString();
    }

    static bool Connect()
    {
        try
        {
            string app = "{\"title\":\"Volt RGB\",\"description\":\"Licht-Effekte fuer die Razer Ornata V3 X\"," +
                         "\"author\":{\"name\":\"Johannes\",\"contact\":\"https://github.com/obimokenobix\"}," +
                         "\"device_supported\":[\"keyboard\"],\"category\":\"application\"}";
            // 127.0.0.1 zuerst: "localhost" probiert unter Windows oft erst IPv6 und läuft dann in die Zeitgrenze
            string res = null, host = null, lastErr = "";
            foreach (string h in new[] { "127.0.0.1", "localhost" })
            {
                try { res = Http("POST", "http://" + h + ":54235/razer/chromasdk", app); host = h; break; }
                catch (Exception e) { lastErr = e.Message; }
            }
            if (res == null) throw new Exception(lastErr);
            Match m = Regex.Match(res, "\"uri\"\\s*:\\s*\"([^\"]+)\"");
            if (!m.Success) { Log("Synapse-Antwort ohne Sitzung: " + res, ConsoleColor.Red); return false; }
            sessionUri = m.Groups[1].Value.TrimEnd('/').Replace("://localhost:", "://" + host + ":");
            Log("Mit Razer Synapse verbunden (" + sessionUri + ")", ConsoleColor.Green);
            Thread.Sleep(1500); // Synapse braucht kurz
            return true;
        }
        catch (Exception ex) { Log("Synapse nicht erreichbar: " + ex.Message, ConsoleColor.Red); return false; }
    }

    public static string Status = "";
    static volatile bool running;

    static void LightLoop()
    {
        int last = -1, sent = 0, errors = 0;
        double lastSent = 0, lastBeat = 0, lastStatic = 0, lastReport = 0;
        while (running)
        {
            double now = Now;
            if (sessionUri == null)
            {
                if (!Connect()) { Thread.Sleep(2000); continue; }
                lastBeat = Now;
            }
            try
            {
                int bgr = ToBgr(Render(now));
                if (bgr != last || now - lastSent > 0.8)
                {
                    string res = Http("PUT", sessionUri + "/keyboard", "{\"effect\":\"CHROMA_CUSTOM\",\"param\":" + Grid(bgr) + "}");
                    if (res.IndexOf("\"result\":0") < 0 && res.IndexOf("\"result\": 0") < 0)
                        Log("Synapse meldet bei CUSTOM: " + res, ConsoleColor.Yellow);
                    last = bgr; lastSent = now; sent++;
                }
                if (now - lastStatic > 1)
                {
                    string res = Http("PUT", sessionUri + "/keyboard", "{\"effect\":\"CHROMA_STATIC\",\"param\":{\"color\":" + bgr + "}}");
                    if (res.IndexOf("\"result\":0") < 0 && res.IndexOf("\"result\": 0") < 0)
                        Log("Synapse meldet bei STATIC: " + res, ConsoleColor.Yellow);
                    lastStatic = now;
                }
                if (now - lastBeat > 1) { Http("PUT", sessionUri + "/heartbeat", null); lastBeat = now; }
                if (now - lastReport > 5)
                {
                    Log("Läuft: " + sent + " Farben geschickt, " + errors + " Fehler, jetzt #" + (bgr & 255).ToString("X2") + ((bgr >> 8) & 255).ToString("X2") + ((bgr >> 16) & 255).ToString("X2"), ConsoleColor.DarkGray);
                    lastReport = now;
                }
            }
            catch (Exception ex)
            {
                errors++;
                Log("Fehler: " + ex.Message, ConsoleColor.Red);
                sessionUri = null;
                Thread.Sleep(1000);
            }
            double wait = 1.0 / 30 - (Now - now);
            if (wait > 0) Thread.Sleep(TimeSpan.FromSeconds(wait));
        }
        try { if (sessionUri != null) Http("DELETE", sessionUri, null); } catch { }
    }

    // ---------- Tasten (nur: welche Taste gedrückt wurde) ----------
    delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc fn, IntPtr mod, uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
    [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
    static HookProc proc;
    static IntPtr hook;

    static IntPtr OnKey(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            int vk = Marshal.ReadInt32(lParam);
            int msg = wParam.ToInt32();
            if (msg == 0x100 || msg == 0x104) KeyDown(vk, Now);
            else if (msg == 0x101 || msg == 0x105) KeyUp(vk);
        }
        return CallNextHookEx(hook, nCode, wParam, lParam);
    }

    public static void Run(int seconds)
    {
        ServicePointManager.Expect100Continue = false;
        ServicePointManager.UseNagleAlgorithm = false;
        running = true;
        var t = new Thread(LightLoop);
        t.IsBackground = true;
        t.Start();
        proc = OnKey;
        hook = SetWindowsHookEx(13, proc, GetModuleHandle(null), 0);
        if (seconds > 0)
        {
            var timer = new System.Windows.Forms.Timer();
            timer.Interval = seconds * 1000;
            timer.Tick += delegate { timer.Stop(); Application.ExitThread(); };
            timer.Start();
        }
        Application.Run(); // wartet auf Tasten, bis das Fenster geschlossen wird
        running = false;
        UnhookWindowsHookEx(hook);
        t.Join(1000);
    }

    /// Für den automatischen Test: Tastendrücke simulieren und Farben ausgeben
    public static string SelfTest()
    {
        var sb = new System.Text.StringBuilder();
        for (int i = 0; i < 6; i++)
        {
            double t = i * 0.2;
            if (i % 2 == 0) { KeyDown(65 + i, t); KeyUp(65 + i); }
            sb.Append(ToBgr(Render(t + 0.05)).ToString("X6")).Append(' ');
        }
        if (Grid(255).Length < 100) throw new Exception("Raster falsch");
        return sb.ToString().Trim();
    }
}
'@

if (-not ('VoltRgbPs' -as [type])) {
    Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms
}

[VoltRgbPs]::Effect = $Effekt
[VoltRgbPs]::Cycle = $Farbwechsel
[VoltRgbPs]::BaseColor = [VoltRgbPs]::Hex($Farbe)
[VoltRgbPs]::FlashColor = [VoltRgbPs]::Hex($Blitzfarbe)
[VoltRgbPs]::Brightness = $Helligkeit / 100.0
[VoltRgbPs]::BaseLevel = $Grundleuchten / 100.0
[VoltRgbPs]::Speed = $Tempo

if ($Test) {
    $farben = [VoltRgbPs]::SelfTest()
    Zeile "  Test ok – Farben: $farben" 'Green'
    exit 0
}

Zeile "  Effekt: $Effekt   Farbwechsel: $Farbwechsel   Helligkeit: $Helligkeit%" 'Cyan'
Zeile '  Tipp los! Zum Beenden dieses Fenster schließen (oder Strg+C).' 'Gray'
Zeile ''
[VoltRgbPs]::Run($TestSekunden)
