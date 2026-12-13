// Volt Setup – kleines Installationsprogramm mit eigener Oberfläche.
// Lädt die neueste Volt-Version von GitHub, prüft die SHA-512-Prüfsumme aus latest.yml
// und startet dann den normalen Volt-Installer (NSIS) unsichtbar (/S).
// Links laufen Folien mit den Funktionen von Volt, rechts die Schritte und der Fortschritt.
//
// Absichtlich in C# 5 geschrieben: wird im Release-Workflow mit dem csc.exe gebaut, das bei
// Windows (.NET Framework 4) dabei ist – keine weiteren Werkzeuge nötig.
//
// Testmodus für den Workflow:
//   --test-payload <Volt-Setup-x.exe>   statt Download diesen Installer nehmen
//   --test-download                     echten Download von GitHub testen
//   --test-dir <Ordner>                 dorthin installieren (/D=)
//   --shots <Ordner>                    Bildschirmfotos der Schritte speichern
//   --auto                              selbst auf „Installieren“ klicken, am Ende beenden (Exitcode 0 = ok)

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Volt Setup")]
[assembly: AssemblyDescription("Installiert Volt, den Gaming-Browser von Elektron")]
[assembly: AssemblyCompany("Elektron")]
[assembly: AssemblyProduct("Volt")]
[assembly: AssemblyCopyright("© 2026 Elektron")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace Elektron.VoltSetup
{
    sealed class Options
    {
        public string Payload;
        public bool TestDownload;
        public string Dir;
        public string Shots;
        public bool Auto;
        public bool Test { get { return Payload != null || TestDownload; } }

        public static Options Parse(string[] a)
        {
            var o = new Options();
            for (int i = 0; i < a.Length; i++)
            {
                string k = a[i].ToLowerInvariant();
                string next = i + 1 < a.Length ? a[i + 1] : null;
                if (k == "--test-payload" && next != null) { o.Payload = Path.GetFullPath(next); i++; }
                else if (k == "--test-download") o.TestDownload = true;
                else if (k == "--test-dir" && next != null) { o.Dir = Path.GetFullPath(next); i++; }
                else if (k == "--shots" && next != null) { o.Shots = Path.GetFullPath(next); i++; }
                else if (k == "--auto") o.Auto = true;
            }
            return o;
        }
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var form = new SetupForm(Options.Parse(args));
            Application.Run(form);
            return form.ExitCode;
        }
    }

    sealed class Hot
    {
        public RectangleF R;
        public string Id;
        public Action Click;
    }

    enum Page { Choose, Work, Done, Error }

    sealed class SetupForm : Form
    {
        const string REL = "https://github.com/obimokenobix/elektron-gx/releases/latest/download/";
        const string RELEASES = "https://github.com/obimokenobix/elektron-gx/releases/latest";
        const string LICENSE_URL = "https://github.com/obimokenobix/elektron-gx/blob/main/LICENSE";
        const string PRIVACY_URL = "https://obimokenobix.github.io/elektron-gx/datenschutz.html";
        const string REG_CMD = @"Software\Clients\StartMenuInternet\ElektronGX\shell\open\command";

        // Fenstergröße in logischen Pixeln (wird mit der Bildschirmskalierung multipliziert)
        const float W = 880, H = 540, TITLE = 40, LEFT = 340;
        const float RCX = LEFT + (W - LEFT) / 2;

        static readonly Color BG = C("#0b0b0f"), LEFTBG = C("#10121b"), PANEL = C("#161925"), LINE = C("#262a3a"),
            TEXT = C("#ececf2"), MUTED = C("#9195a8"), Y = C("#f2ff3d"), CY = C("#3ad8ff"), RED = C("#ff4d5e"),
            DARK = C("#0c1020"), TRACK = C("#23273a");

        static readonly string[] SlideTitle = {
            "Gaming-Modus und Spiel-Schutz",
            "Du bestimmst, wie viel Volt nimmt",
            "Werbeblocker eingebaut",
            "Kostenloses VPN",
            "Funkia KI – läuft offline",
            "Split-Screen und schwebende Fenster",
            "Seitenleiste für Discord und Co.",
            "Sicher unterwegs"
        };
        static readonly string[] SlideText = {
            "Ein Klick friert alle Hintergrund-Tabs ein. Startet ein Spiel, macht Volt sich von selbst klein – für mehr FPS und weniger Ping.",
            "Mit dem RAM-, CPU- und Netzwerk-Limiter legst du fest, wie viel Arbeitsspeicher, Prozessor und Internet der Browser höchstens bekommt.",
            "Blockiert Werbung, Tracker und Cookie-Banner – auch die Werbung in YouTube-Videos. Seiten laden dadurch schneller.",
            "Standort wählen, einschalten, fertig. Ohne Konto und ohne Kosten, über das Tor-Netzwerk.",
            "Die eingebaute KI übersetzt, erklärt und hilft beim Programmieren – direkt auf deinem PC. Keine Daten verlassen den Rechner.",
            "Zwei Seiten nebeneinander oder ein Video als kleines Fenster, das immer im Vordergrund bleibt.",
            "Discord, Twitch, YouTube und WhatsApp sind immer griffbereit und laufen im Hintergrund weiter – auch dein Sprachkanal.",
            "Schutz vor Phishing und Schadsoftware, Virenscan für Downloads und ein verschlüsselter Passwort-Manager."
        };

        readonly Options opt;
        readonly float S;
        readonly Image[] slides = new Image[8];
        readonly Font fTitle, fH, fBody, fSmall, fBtn, fStep, fBar, fWin;
        readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer();
        readonly List<Hot> hots = new List<Hot>();
        readonly Stopwatch clock = Stopwatch.StartNew();
        readonly object gate = new object();

        public int ExitCode = 0;

        Page page = Page.Choose;
        string hover, pressed;
        bool mouseLeft;
        int slide, prevSlide = -1;
        double slideAt;

        bool optDesktop = true, optStart = true, optDefault = false;
        string chosenDir;          // vom Benutzer gewählter Ordner (sonst null = Installer entscheidet)

        // vom Arbeits-Thread geschrieben (unter gate)
        double target;
        string status = "", detail = "";
        bool canCancel;
        volatile bool cancel;
        double shown;
        string errorText = "";
        string installedExe;
        bool launched, forceClose;
        int autoStep;
        double autoAt;
        readonly string existingExe = FindInstalledExe();

        static Color C(string hex)
        {
            return ColorTranslator.FromHtml(hex);
        }

        public SetupForm(Options o)
        {
            opt = o;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            MaximizeBox = false;
            Text = "Volt Setup";
            BackColor = BG;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            using (var g = CreateGraphics()) S = Math.Max(1f, g.DpiX / 96f);
            ClientSize = new Size((int)Math.Round(W * S), (int)Math.Round(H * S));

            fTitle = MakeFont("Segoe UI Semibold", 24f, FontStyle.Bold);
            fH = MakeFont("Segoe UI Semibold", 17f, FontStyle.Bold);
            fBtn = MakeFont("Segoe UI Semibold", 15f, FontStyle.Bold);
            fStep = MakeFont("Segoe UI Semibold", 12.5f, FontStyle.Bold);
            fBody = new Font("Segoe UI", 13.5f, FontStyle.Regular, GraphicsUnit.Pixel);
            fBar = new Font("Segoe UI", 13f, FontStyle.Regular, GraphicsUnit.Pixel);
            fSmall = new Font("Segoe UI", 12f, FontStyle.Regular, GraphicsUnit.Pixel);
            fWin = new Font("Segoe UI", 12.5f, FontStyle.Regular, GraphicsUnit.Pixel);

            var asm = Assembly.GetExecutingAssembly();
            for (int i = 0; i < slides.Length; i++)
            {
                try
                {
                    using (var s = asm.GetManifestResourceStream("s" + (i + 1) + ".png"))
                    using (var img = Image.FromStream(s)) slides[i] = new Bitmap(img);
                }
                catch { slides[i] = null; }
            }

            tick.Interval = 30;
            tick.Tick += delegate { OnTick(); };
            tick.Start();
            slideAt = Now();
            autoAt = Now();
        }

        static Font MakeFont(string family, float px, FontStyle fallback)
        {
            var f = new Font(family, px, FontStyle.Regular, GraphicsUnit.Pixel);
            if (f.Name == family) return f;
            f.Dispose();
            return new Font("Segoe UI", px, fallback, GraphicsUnit.Pixel);
        }

        double Now() { return clock.Elapsed.TotalSeconds; }

        // ------------------------------------------------------------------ Fenster ohne Rahmen
        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ClassStyle |= 0x20000;              // CS_DROPSHADOW
                cp.Style |= 0x00020000 | 0x00080000;   // WS_MINIMIZEBOX | WS_SYSMENU (Taskleiste)
                return cp;
            }
        }

        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int round = 2;  // DWMWCP_ROUND (Windows 11)
                DwmSetWindowAttribute(Handle, 33, ref round, 4);
                int dark = 1;
                DwmSetWindowAttribute(Handle, 20, ref dark, 4);
            }
            catch { }
        }

        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);
            if (m.Msg == 0x84 && (int)m.Result == 1)   // WM_NCHITTEST, HTCLIENT
            {
                long lp = m.LParam.ToInt64();
                var pt = PointToClient(new Point((short)(lp & 0xffff), (short)((lp >> 16) & 0xffff)));
                var lpt = new PointF(pt.X / S, pt.Y / S);
                if (lpt.Y < TITLE && HotAt(lpt) == null) m.Result = (IntPtr)2;   // HTCAPTION
            }
        }

        // ------------------------------------------------------------------ Maus
        Hot HotAt(PointF p)
        {
            for (int i = hots.Count - 1; i >= 0; i--) if (hots[i].R.Contains(p)) return hots[i];
            return null;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            var p = new PointF(e.X / S, e.Y / S);
            var h = HotAt(p);
            string id = h == null ? null : h.Id;
            mouseLeft = p.X < LEFT && p.Y > TITLE;
            if (id != hover) { hover = id; Invalidate(); }
            Cursor = h != null ? Cursors.Hand : Cursors.Default;
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            mouseLeft = false;
            if (hover != null) { hover = null; Invalidate(); }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;
            var h = HotAt(new PointF(e.X / S, e.Y / S));
            pressed = h == null ? null : h.Id;
            Invalidate();
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (e.Button != MouseButtons.Left) return;
            var h = HotAt(new PointF(e.X / S, e.Y / S));
            string was = pressed;
            pressed = null;
            Invalidate();
            if (h != null && h.Id == was && h.Click != null) h.Click();
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Enter) { Primary(); e.Handled = true; }
            else if (e.KeyCode == Keys.Right) GoSlide(slide + 1);
            else if (e.KeyCode == Keys.Left) GoSlide(slide - 1);
        }

        void Primary()
        {
            if (page == Page.Choose) StartInstall();
            else if (page == Page.Done) DoneButton();
            else if (page == Page.Error) StartInstall();
        }

        void GoSlide(int i)
        {
            int n = slides.Length;
            i = ((i % n) + n) % n;
            if (i == slide) return;
            prevSlide = slide;
            slide = i;
            slideAt = Now();
            Invalidate();
        }

        // ------------------------------------------------------------------ Takt
        void OnTick()
        {
            double now = Now();
            bool anim = false;
            if (!mouseLeft && now - slideAt > 6.5) GoSlide(slide + 1);
            if (now - slideAt < 0.45) anim = true;
            double t;
            lock (gate) t = target;
            if (page == Page.Work)
            {
                shown += (t - shown) * 0.12;
                anim = true;
            }
            else if (page == Page.Done && shown < 0.999) { shown += (1 - shown) * 0.2; anim = true; }
            if (anim) Invalidate();
            if (opt.Auto) AutoPilot(now);
        }

        // Testmodus: klickt selbst und macht Fotos
        void AutoPilot(double now)
        {
            if (autoStep == 0 && now - autoAt > 1.5) { Shot("1-auswahl"); GoSlide(3); autoStep = 1; autoAt = now; }
            else if (autoStep == 1 && now - autoAt > 1.0) { Shot("1b-folie-vpn"); StartInstall(); autoStep = 2; autoAt = now; }
            else if (autoStep == 2 && page == Page.Work && shown > 0.3 && shown < 0.8) { Shot("2-fortschritt"); autoStep = 3; }
            else if (autoStep <= 3 && page == Page.Work && shown > 0.86) { Shot("3-installieren"); autoStep = 4; }
            else if (autoStep >= 2 && autoStep < 9 && page == Page.Done && shown > 0.99) { Shot("4-fertig"); autoStep = 9; ExitCode = 0; forceClose = true; Close(); }
            else if (autoStep < 9 && page == Page.Error) { Shot("x-fehler"); autoStep = 9; ExitCode = 1; forceClose = true; Close(); }
            else if (autoStep < 9 && now > 900) { Shot("x-zeit"); ExitCode = 2; forceClose = true; Close(); }
        }

        void Shot(string name)
        {
            if (opt.Shots == null) return;
            try
            {
                Directory.CreateDirectory(opt.Shots);
                using (var bmp = new Bitmap(ClientSize.Width, ClientSize.Height))
                {
                    DrawToBitmap(bmp, ClientRectangle);
                    bmp.Save(Path.Combine(opt.Shots, name + ".png"), ImageFormat.Png);
                }
            }
            catch (Exception ex) { Console.Error.WriteLine("Foto fehlgeschlagen: " + ex.Message); }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!forceClose && page == Page.Work && !canCancel)
            {
                e.Cancel = true;
                MessageBox.Show(this, "Volt wird gerade installiert. Bitte warte noch einen Moment, bis die Installation fertig ist.",
                    "Volt Setup", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            cancel = true;
            base.OnFormClosing(e);
        }

        // ------------------------------------------------------------------ Zeichnen: Hilfen
        static GraphicsPath Round(RectangleF r, float rad)
        {
            var p = new GraphicsPath();
            float d = rad * 2;
            if (d > r.Height) d = r.Height;
            if (d > r.Width) d = r.Width;
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        static void FillRound(Graphics g, Brush b, RectangleF r, float rad)
        {
            using (var p = Round(r, rad)) g.FillPath(b, p);
        }

        static void StrokeRound(Graphics g, Pen pen, RectangleF r, float rad)
        {
            using (var p = Round(r, rad)) g.DrawPath(pen, p);
        }

        static readonly StringFormat Center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        static readonly StringFormat CenterTop = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Near };
        static readonly StringFormat LeftMid = new StringFormat { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap, Trimming = StringTrimming.EllipsisCharacter };
        static readonly StringFormat PathFmt = new StringFormat { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap, Trimming = StringTrimming.EllipsisPath };

        static void DrawText(Graphics g, string s, Font f, Color c, RectangleF r, StringFormat fmt)
        {
            using (var b = new SolidBrush(c)) g.DrawString(s, f, b, r, fmt);
        }

        void AddHot(string id, RectangleF r, Action click)
        {
            hots.Add(new Hot { Id = id, R = r, Click = click });
        }

        static PointF[] BoltPoints(float cx, float cy, float size)
        {
            float s = size / 256f;
            float[] xy = { 148, 33, 74, 143, 120, 143, 102, 225, 184, 110, 138, 110, 158, 33 };
            var pts = new PointF[xy.Length / 2];
            for (int i = 0; i < pts.Length; i++) pts[i] = new PointF(cx + (xy[i * 2] - 128) * s, cy + (xy[i * 2 + 1] - 128) * s);
            return pts;
        }

        // Volt-Logo: Sechseck mit Blitz (wie assets/logo.svg)
        static void DrawLogo(Graphics g, float cx, float cy, float size)
        {
            float s = size / 256f;
            float[] hx = { 128, 10, 230, 69, 230, 187, 128, 246, 26, 187, 26, 69 };
            var hex = new PointF[6];
            for (int i = 0; i < 6; i++) hex[i] = new PointF(cx + (hx[i * 2] - 128) * s, cy + (hx[i * 2 + 1] - 128) * s);
            using (var b = new SolidBrush(DARK)) g.FillPolygon(b, hex);
            using (var p = new Pen(Y, Math.Max(1.2f, 11 * s)) { LineJoin = LineJoin.Round }) g.DrawPolygon(p, hex);
            var bolt = BoltPoints(cx, cy, size);
            using (var lb = new LinearGradientBrush(new PointF(cx - size / 2, cy - size / 2), new PointF(cx + size / 2, cy + size / 2), Y, CY))
                g.FillPolygon(lb, bolt);
        }

        static void Chevron(Graphics g, float cx, float cy, bool right, Color c, float w)
        {
            float d = right ? 1 : -1;
            using (var p = new Pen(c, w) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                g.DrawLines(p, new[] { new PointF(cx - 3 * d, cy - 6), new PointF(cx + 3 * d, cy), new PointF(cx - 3 * d, cy + 6) });
        }

        static void Check(Graphics g, float cx, float cy, float size, Color c, float w)
        {
            using (var p = new Pen(c, w) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                g.DrawLines(p, new[] { new PointF(cx - size * 0.45f, cy + size * 0.02f), new PointF(cx - size * 0.12f, cy + size * 0.33f), new PointF(cx + size * 0.48f, cy - size * 0.3f) });
        }

        // ------------------------------------------------------------------ Zeichnen
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.ScaleTransform(S, S);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.TextRenderingHint = TextRenderingHint.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            hots.Clear();

            using (var b = new SolidBrush(BG)) g.FillRectangle(b, 0, 0, W, H);
            DrawTitleBar(g);
            DrawLeft(g);
            DrawSteps(g);
            if (page == Page.Choose) DrawChoose(g);
            else if (page == Page.Work) DrawWork(g);
            else if (page == Page.Done) DrawDone(g);
            else DrawError(g);

            using (var p = new Pen(LINE, 1f)) g.DrawRectangle(p, 0.5f, 0.5f, W - 1f, H - 1f);
        }

        void DrawTitleBar(Graphics g)
        {
            DrawLogo(g, 22, TITLE / 2, 20);
            DrawText(g, "Volt Setup", fWin, TEXT, new RectangleF(40, 0, 200, TITLE), LeftMid);

            var rMin = new RectangleF(W - 92, 0, 46, TITLE);
            var rClose = new RectangleF(W - 46, 0, 46, TITLE);
            if (hover == "min") using (var b = new SolidBrush(C("#1e2130"))) g.FillRectangle(b, rMin);
            if (hover == "close") using (var b = new SolidBrush(C("#c42b1c"))) g.FillRectangle(b, rClose);
            using (var p = new Pen(TEXT, 1.1f))
            {
                g.DrawLine(p, rMin.X + 18, TITLE / 2, rMin.X + 28, TITLE / 2);
                g.DrawLine(p, rClose.X + 18, TITLE / 2 - 5, rClose.X + 28, TITLE / 2 + 5);
                g.DrawLine(p, rClose.X + 28, TITLE / 2 - 5, rClose.X + 18, TITLE / 2 + 5);
            }
            AddHot("min", rMin, delegate { WindowState = FormWindowState.Minimized; });
            AddHot("close", rClose, delegate { Close(); });
        }

        void DrawLeft(Graphics g)
        {
            using (var b = new SolidBrush(LEFTBG)) g.FillRectangle(b, 0, TITLE, LEFT, H - TITLE);
            using (var p = new Pen(LINE, 1f)) g.DrawLine(p, LEFT, TITLE, LEFT, H);

            var imgR = new RectangleF(22, 66, 296, 180);
            double k = Math.Min(1, (Now() - slideAt) / 0.4);
            if (prevSlide >= 0 && k < 1) DrawSlideImage(g, prevSlide, imgR, 1f);
            DrawSlideImage(g, slide, imgR, (float)(prevSlide >= 0 ? k : 1));

            DrawText(g, SlideTitle[slide], fH, TEXT, new RectangleF(20, 262, LEFT - 40, 28), Center);
            DrawText(g, SlideText[slide], fBody, MUTED, new RectangleF(30, 298, LEFT - 60, 120), CenterTop);

            // Navigation:  <  • • • •  >
            float ny = 492;
            int n = slides.Length;
            float gap = 14, dotsW = (n - 1) * gap + 10;
            float x0 = LEFT / 2 - dotsW / 2 + 5;
            for (int i = 0; i < n; i++)
            {
                float x = x0 + i * gap + (i > slide ? 6 : 0);
                if (i == slide)
                    using (var b = new SolidBrush(Y)) FillRound(g, b, new RectangleF(x - 4, ny - 3.5f, 14, 7), 3.5f);
                else
                    using (var b = new SolidBrush(C("#3a3f55"))) g.FillEllipse(b, x - 3, ny - 3, 6, 6);
                int idx = i;
                AddHot("dot" + i, new RectangleF(x - 6, ny - 9, 14, 18), delegate { GoSlide(idx); });
            }
            var rPrev = new RectangleF(x0 - 40, ny - 14, 28, 28);
            var rNext = new RectangleF(x0 + dotsW + 6, ny - 14, 28, 28);
            foreach (var r in new[] { rPrev, rNext })
            {
                string id = r == rPrev ? "prev" : "next";
                if (hover == id) using (var b = new SolidBrush(C("#1e2130"))) g.FillEllipse(b, r);
                Chevron(g, r.X + r.Width / 2, r.Y + r.Height / 2, id == "next", hover == id ? TEXT : MUTED, 1.8f);
            }
            AddHot("prev", rPrev, delegate { GoSlide(slide - 1); });
            AddHot("next", rNext, delegate { GoSlide(slide + 1); });
        }

        void DrawSlideImage(Graphics g, int i, RectangleF r, float alpha)
        {
            var img = slides[i];
            if (img == null)
            {
                using (var b = new SolidBrush(PANEL)) FillRound(g, b, r, 14);
                DrawLogo(g, r.X + r.Width / 2, r.Y + r.Height / 2, 70);
                return;
            }
            if (alpha >= 0.999f) { g.DrawImage(img, r); return; }
            using (var ia = new ImageAttributes())
            {
                var cm = new ColorMatrix { Matrix33 = alpha };
                ia.SetColorMatrix(cm);
                g.DrawImage(img, new[] { r.Location, new PointF(r.Right, r.Y), new PointF(r.X, r.Bottom) },
                    new RectangleF(0, 0, img.Width, img.Height), GraphicsUnit.Pixel, ia);
            }
        }

        void DrawSteps(Graphics g)
        {
            string[] names = { "Auswählen", "Installieren", "Fertig!" };
            int cur = page == Page.Choose ? 0 : page == Page.Done ? 2 : 1;
            float y = 84, r = 13, step = 150;
            for (int i = 0; i < 3; i++)
            {
                float x = RCX - step + i * step;
                if (i < 2)
                    using (var p = new Pen(i < cur ? Y : LINE, 2f)) g.DrawLine(p, x + r + 6, y, x + step - r - 6, y);
                var cr = new RectangleF(x - r, y - r, 2 * r, 2 * r);
                bool err = page == Page.Error && i == 1;
                if (i <= cur)
                {
                    using (var b = new SolidBrush(err ? RED : Y)) g.FillEllipse(b, cr);
                    if (i < cur) Check(g, x, y, 12, DARK, 2.2f);
                    else DrawText(g, err ? "!" : (i + 1).ToString(), fStep, DARK, cr, Center);
                }
                else
                {
                    using (var p = new Pen(C("#3a3f55"), 1.6f)) g.DrawEllipse(p, cr);
                    DrawText(g, (i + 1).ToString(), fStep, MUTED, cr, Center);
                }
                DrawText(g, names[i], i == cur ? fStep : fBar, i == cur ? TEXT : MUTED, new RectangleF(x - 70, y + r + 4, 140, 22), Center);
            }
        }

        void DrawButton(Graphics g, string id, string label, RectangleF r, bool primary, Action click)
        {
            bool hov = hover == id, down = pressed == id && hov;
            Color bg = primary ? (down ? C("#cfe02a") : hov ? C("#f7ff7a") : Y) : (hov ? C("#22263a") : PANEL);
            if (primary && !down)
                using (var glow = new SolidBrush(Color.FromArgb(hov ? 60 : 35, Y))) FillRound(g, glow, new RectangleF(r.X - 3, r.Y - 2, r.Width + 6, r.Height + 6), r.Height / 2 + 3);
            using (var b = new SolidBrush(bg)) FillRound(g, b, r, r.Height / 2);
            if (!primary) using (var p = new Pen(LINE, 1f)) StrokeRound(g, p, r, r.Height / 2);
            DrawText(g, label, fBtn, primary ? DARK : TEXT, r, Center);
            AddHot(id, r, click);
        }

        // Ein Satz mit anklickbaren Wörtern, zentriert
        void RichLine(Graphics g, float cx, float y, Font f, params object[] parts)
        {
            var fmt = (StringFormat)StringFormat.GenericTypographic.Clone();
            fmt.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
            var widths = new float[parts.Length];
            float total = 0;
            for (int i = 0; i < parts.Length; i++)
            {
                string s = parts[i] as string ?? ((string[])parts[i])[0];
                widths[i] = g.MeasureString(s, f, PointF.Empty, fmt).Width;
                total += widths[i];
            }
            float x = cx - total / 2;
            for (int i = 0; i < parts.Length; i++)
            {
                var link = parts[i] as string[];
                string s = link == null ? (string)parts[i] : link[0];
                string id = link == null ? null : "link:" + link[1];
                Color c = link == null ? MUTED : (hover == id ? C("#f7ff7a") : Y);
                using (var b = new SolidBrush(c)) g.DrawString(s, f, b, new PointF(x, y), fmt);
                if (link != null)
                {
                    float h = f.GetHeight(g);
                    if (hover == id) using (var p = new Pen(c, 1f)) g.DrawLine(p, x, y + h, x + widths[i], y + h);
                    string url = link[1];
                    AddHot(id, new RectangleF(x - 2, y - 2, widths[i] + 4, h + 4), delegate { Open(url); });
                }
                x += widths[i];
            }
            fmt.Dispose();
        }

        static void Open(string target)
        {
            try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); } catch { }
        }

        void CheckRow(Graphics g, string id, string label, float x, float y, float w, bool on, Action toggle)
        {
            var row = new RectangleF(x, y, w, 34);
            if (hover == id) using (var b = new SolidBrush(C("#1b1e2c"))) FillRound(g, b, row, 8);
            var box = new RectangleF(x + 14, y + 8, 18, 18);
            if (on)
            {
                using (var b = new SolidBrush(Y)) FillRound(g, b, box, 5);
                Check(g, box.X + 9, box.Y + 9.5f, 11, DARK, 2f);
            }
            else using (var p = new Pen(C("#4a5068"), 1.6f)) StrokeRound(g, p, box, 5);
            DrawText(g, label, fBody, TEXT, new RectangleF(x + 44, y, w - 50, 34), LeftMid);
            AddHot(id, row, toggle);
        }

        string DisplayDir()
        {
            if (chosenDir != null) return chosenDir;
            if (existingExe != null) return Path.GetDirectoryName(existingExe);
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Volt");
        }

        void DrawChoose(Graphics g)
        {
            DrawLogo(g, RCX, 166, 54);
            bool update = existingExe != null;
            DrawText(g, update ? "Volt aktualisieren" : "Volt installieren", fTitle, TEXT, new RectangleF(LEFT, 196, W - LEFT, 36), Center);
            DrawText(g, "Der schnelle, sichere Gaming-Browser – kostenlos", fBody, MUTED, new RectangleF(LEFT, 230, W - LEFT, 22), Center);

            float bx = RCX - 190, bw = 380, by = 266;
            using (var b = new SolidBrush(PANEL)) FillRound(g, b, new RectangleF(bx, by, bw, 118), 12);
            using (var p = new Pen(LINE, 1f)) StrokeRound(g, p, new RectangleF(bx, by, bw, 118), 12);
            CheckRow(g, "o-desk", "Verknüpfung auf dem Desktop", bx + 4, by + 6, bw - 8, optDesktop, delegate { optDesktop = !optDesktop; Invalidate(); });
            CheckRow(g, "o-start", "Volt danach gleich starten", bx + 4, by + 42, bw - 8, optStart, delegate { optStart = !optStart; Invalidate(); });
            CheckRow(g, "o-def", "Als Standardbrowser festlegen", bx + 4, by + 78, bw - 8, optDefault, delegate { optDefault = !optDefault; Invalidate(); });

            float py = 394;
            DrawText(g, "Ordner:", fSmall, MUTED, new RectangleF(bx + 4, py, 50, 18), LeftMid);
            DrawText(g, DisplayDir(), fSmall, TEXT, new RectangleF(bx + 52, py, bw - 120, 18), PathFmt);
            var rChange = new RectangleF(bx + bw - 62, py - 2, 58, 22);
            DrawText(g, "Ändern", fSmall, hover == "dir" ? C("#f7ff7a") : Y, rChange, Center);
            AddHot("dir", rChange, ChooseDir);

            DrawButton(g, "install", update ? "Aktualisieren" : "Installieren", new RectangleF(RCX - 110, 426, 220, 48), true, StartInstall);
            RichLine(g, RCX, 494, fSmall, "Mit dem Klick stimmst du der ", new[] { "Lizenz", LICENSE_URL }, " und dem ", new[] { "Datenschutz", PRIVACY_URL }, " zu.");
        }

        void ChooseDir()
        {
            using (var d = new FolderBrowserDialog())
            {
                d.Description = "Wähle den Ordner, in den Volt installiert werden soll.";
                d.SelectedPath = Path.GetDirectoryName(DisplayDir());
                if (d.ShowDialog(this) != DialogResult.OK || string.IsNullOrEmpty(d.SelectedPath)) return;
                string p = d.SelectedPath;
                if (!string.Equals(Path.GetFileName(p.TrimEnd('\\')), "Volt", StringComparison.OrdinalIgnoreCase)) p = Path.Combine(p, "Volt");
                chosenDir = p;
                Invalidate();
            }
        }

        void DrawRing(Graphics g, float cx, float cy, float r, double p, Color a, Color b, bool water)
        {
            var outer = new RectangleF(cx - r - 12, cy - r - 12, 2 * r + 24, 2 * r + 24);
            using (var pen = new Pen(TRACK, 7f)) g.DrawEllipse(pen, outer);
            if (p > 0.002)
                using (var lb = new LinearGradientBrush(outer, a, b, 45f))
                using (var pen = new Pen(lb, 7f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                    g.DrawArc(pen, outer, -90, (float)(360 * Math.Min(1, p)));

            var inner = new RectangleF(cx - r, cy - r, 2 * r, 2 * r);
            using (var bb = new SolidBrush(C("#141725"))) g.FillEllipse(bb, inner);
            if (!water) return;

            using (var clip = new GraphicsPath())
            {
                clip.AddEllipse(inner);
                var old = g.Clip;
                g.SetClip(clip, CombineMode.Intersect);
                double t = Now();
                float level = (float)(cy + r - 2 * r * Math.Min(1, p));
                float amp = (p > 0.01 && p < 0.99) ? 4f : 0f;
                for (int layer = 0; layer < 2; layer++)
                {
                    var pts = new List<PointF>();
                    for (float x = cx - r - 2; x <= cx + r + 2; x += 3)
                        pts.Add(new PointF(x, level + amp * (float)Math.Sin(x * 0.07 + t * (layer == 0 ? 3.2 : -2.4) + layer * 1.7)));
                    pts.Add(new PointF(cx + r + 2, cy + r + 2));
                    pts.Add(new PointF(cx - r - 2, cy + r + 2));
                    using (var lb = new LinearGradientBrush(new PointF(cx, cy - r), new PointF(cx, cy + r), Color.FromArgb(layer == 0 ? 120 : 70, a), Color.FromArgb(layer == 0 ? 120 : 70, b)))
                        g.FillPolygon(lb, pts.ToArray());
                }
                g.Clip = old;
            }
        }

        void DrawWork(Graphics g)
        {
            double p;
            string st, de;
            bool cc;
            lock (gate) { st = status; de = detail; cc = canCancel; }
            p = shown;
            float cx = RCX, cy = 228;
            DrawRing(g, cx, cy, 72, p, Y, CY, true);
            using (var b = new SolidBrush(Color.FromArgb(235, TEXT))) g.FillPolygon(b, BoltPoints(cx, cy, 92));

            DrawText(g, string.Format("Installation läuft … {0} %", (int)Math.Floor(p * 100)), fH, TEXT, new RectangleF(LEFT, 334, W - LEFT, 28), Center);
            DrawText(g, st, fBody, MUTED, new RectangleF(LEFT + 20, 364, W - LEFT - 40, 24), Center);
            if (!string.IsNullOrEmpty(de)) DrawText(g, de, fSmall, MUTED, new RectangleF(LEFT + 20, 388, W - LEFT - 40, 20), Center);

            if (cc)
            {
                var r = new RectangleF(RCX - 50, 470, 100, 24);
                DrawText(g, "Abbrechen", fBar, hover == "cancel" ? TEXT : MUTED, r, Center);
                AddHot("cancel", r, delegate { cancel = true; });
            }
        }

        void DrawDone(Graphics g)
        {
            float cx = RCX, cy = 228;
            DrawRing(g, cx, cy, 72, shown, Y, CY, true);
            Check(g, cx, cy + 2, 56, DARK, 9f);
            Check(g, cx, cy, 56, TEXT, 7f);

            DrawText(g, "Fertig! Volt ist installiert.", fH, TEXT, new RectangleF(LEFT, 334, W - LEFT, 28), Center);
            string sub = launched ? "Volt startet gerade. Viel Spaß beim Zocken!" : "Viel Spaß beim Zocken!";
            DrawText(g, sub, fBody, MUTED, new RectangleF(LEFT + 20, 364, W - LEFT - 40, 22), Center);
            if (optDefault && !opt.Test)
                DrawText(g, "Wähle in den Windows-Einstellungen „Volt“ als Webbrowser aus.", fSmall, MUTED, new RectangleF(LEFT + 20, 388, W - LEFT - 40, 20), Center);

            DrawButton(g, "done", launched ? "Schließen" : "Volt starten", new RectangleF(RCX - 110, 426, 220, 48), true, DoneButton);
        }

        void DoneButton()
        {
            if (!launched) StartVolt();
            forceClose = true;
            Close();
        }

        void DrawError(Graphics g)
        {
            float cx = RCX, cy = 228;
            DrawRing(g, cx, cy, 72, 1, RED, C("#ff8a5c"), false);
            DrawText(g, "!", fTitle, RED, new RectangleF(cx - 40, cy - 40, 80, 80), Center);
            DrawText(g, "Das hat leider nicht geklappt", fH, TEXT, new RectangleF(LEFT, 334, W - LEFT, 28), Center);
            DrawText(g, errorText, fBody, MUTED, new RectangleF(LEFT + 50, 364, W - LEFT - 100, 58), CenterTop);
            DrawButton(g, "retry", "Erneut versuchen", new RectangleF(RCX - 110, 426, 220, 48), true, StartInstall);
            RichLine(g, RCX, 494, fSmall, "Oder den ", new[] { "vollständigen Installer", RELEASES }, " von GitHub laden.");
        }

        // ------------------------------------------------------------------ Installation
        void SetStatus(double t, string st, string de)
        {
            lock (gate) { target = Math.Max(target, t); status = st; detail = de; }
        }

        void Ui(Action a)
        {
            try { if (IsHandleCreated && !IsDisposed) BeginInvoke(a); } catch { }
        }

        void StartInstall()
        {
            if (page == Page.Work) return;
            lock (gate) { target = 0; status = "Verbindung wird hergestellt …"; detail = ""; canCancel = true; }
            shown = 0;
            cancel = false;
            page = Page.Work;
            Invalidate();
            var th = new Thread(Work) { IsBackground = true, Name = "Installieren" };
            th.Start();
        }

        void Work()
        {
            string tmpDir = Path.Combine(Path.GetTempPath(), "Volt-Setup");
            string payload = opt.Payload;
            bool downloaded = false;
            try
            {
                if (payload == null)
                {
                    try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)12288; }
                    catch { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; }

                    SetStatus(0.01, "Neueste Version wird gesucht …", "");
                    string yml = GetString(REL + "latest.yml");
                    string file = Yaml(yml, "path"), sha = Yaml(yml, "sha512"), ver = Yaml(yml, "version") ?? "";
                    long size = 0;
                    long.TryParse(Yaml(yml, "size") ?? "0", out size);
                    if (file == null || sha == null || file.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || !file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                        throw new Exception("Die Versionsinfo auf GitHub ist unvollständig.");
                    Directory.CreateDirectory(tmpDir);
                    payload = Path.Combine(tmpDir, file);
                    downloaded = true;
                    Download(REL + Uri.EscapeDataString(file), payload, sha, ver, size);
                }
                if (cancel) throw new OperationCanceledException();
                Install(payload);
            }
            catch (OperationCanceledException)
            {
                Ui(delegate { page = Page.Choose; Invalidate(); });
            }
            catch (Exception ex)
            {
                string msg = ex is WebException
                    ? "Keine Verbindung zu GitHub. Prüfe deine Internetverbindung und versuche es noch einmal."
                    : ex.Message;
                Console.Error.WriteLine("Fehler: " + ex);
                Ui(delegate { errorText = msg; page = Page.Error; Invalidate(); });
            }
            finally
            {
                if (downloaded) try { if (File.Exists(payload)) File.Delete(payload); } catch { }
            }
        }

        static string Yaml(string yml, string key)
        {
            // erst oberste Ebene, dann eingerückt (für size)
            foreach (bool top in new[] { true, false })
                foreach (var raw in yml.Split('\n'))
                {
                    string line = raw.TrimEnd('\r');
                    string t = top ? line : line.Trim().TrimStart('-', ' ');
                    if (top && (line.StartsWith(" ") || line.StartsWith("\t"))) continue;
                    if (t.StartsWith(key + ":"))
                    {
                        string v = t.Substring(key.Length + 1).Trim().Trim('\'', '"');
                        if (v.Length > 0) return v;
                    }
                }
            return null;
        }

        static HttpWebRequest Req(string url)
        {
            var r = (HttpWebRequest)WebRequest.Create(url);
            r.UserAgent = "Volt-Setup/1.0";
            r.Timeout = 30000;
            r.ReadWriteTimeout = 60000;
            r.AllowAutoRedirect = true;
            return r;
        }

        static string GetString(string url)
        {
            using (var resp = (HttpWebResponse)Req(url).GetResponse())
            using (var rd = new StreamReader(resp.GetResponseStream())) return rd.ReadToEnd();
        }

        void Download(string url, string path, string expectedSha, string ver, long sizeHint)
        {
            string label = string.IsNullOrEmpty(ver) ? "Volt wird heruntergeladen" : "Volt " + ver + " wird heruntergeladen";
            SetStatus(0.02, label, "");
            using (var resp = (HttpWebResponse)Req(url).GetResponse())
            using (var src = resp.GetResponseStream())
            using (var dst = File.Create(path))
            using (var sha = SHA512.Create())
            {
                long total = resp.ContentLength > 0 ? resp.ContentLength : sizeHint;
                var buf = new byte[1 << 17];
                long got = 0, lastBytes = 0;
                var sw = Stopwatch.StartNew();
                double lastT = 0, speed = 0;
                int n;
                while ((n = src.Read(buf, 0, buf.Length)) > 0)
                {
                    if (cancel) throw new OperationCanceledException();
                    dst.Write(buf, 0, n);
                    sha.TransformBlock(buf, 0, n, null, 0);
                    got += n;
                    double t = sw.Elapsed.TotalSeconds;
                    if (t - lastT > 0.25)
                    {
                        double inst = (got - lastBytes) / (t - lastT);
                        speed = speed <= 0 ? inst : speed * 0.8 + inst * 0.2;
                        lastBytes = got; lastT = t;
                        string de = total > 0
                            ? string.Format("{0} von {1} MB · {2:0.0} MB/s", got >> 20, total >> 20, speed / 1048576)
                            : string.Format("{0} MB · {1:0.0} MB/s", got >> 20, speed / 1048576);
                        SetStatus(total > 0 ? 0.02 + 0.78 * got / total : 0.4, label, de);
                    }
                }
                sha.TransformFinalBlock(new byte[0], 0, 0);
                SetStatus(0.80, "Download wird geprüft …", "");
                if (total > 0 && got != total) throw new Exception("Der Download wurde unterbrochen. Bitte versuche es noch einmal.");
                if (Convert.ToBase64String(sha.Hash) != expectedSha)
                    throw new Exception("Die heruntergeladene Datei ist beschädigt (Prüfsumme stimmt nicht). Bitte versuche es noch einmal.");
            }
            SetStatus(0.82, "Download geprüft ✓", "");
        }

        void Install(string payload)
        {
            lock (gate) canCancel = false;
            Ui(delegate { Invalidate(); });
            string dir = opt.Dir ?? chosenDir;
            string args = "/S /currentuser" + (dir != null ? " /D=" + dir : "");
            SetStatus(0.82, "Volt wird installiert …", "Bitte das Fenster nicht schließen.");
            var p = Process.Start(new ProcessStartInfo(payload, args) { UseShellExecute = true });
            if (p == null) throw new Exception("Der Installer konnte nicht gestartet werden.");
            var sw = Stopwatch.StartNew();
            while (!p.WaitForExit(200))
            {
                double t = sw.Elapsed.TotalSeconds;
                SetStatus(0.82 + 0.17 * (1 - Math.Exp(-t / 20.0)), "Volt wird installiert …", "Bitte das Fenster nicht schließen.");
                if (t > 900) throw new Exception("Die Installation dauert ungewöhnlich lange und wurde abgebrochen.");
            }
            if (p.ExitCode != 0)
                throw new Exception("Der Installer ist mit Fehler " + p.ExitCode + " beendet worden. Ist Volt gerade noch geöffnet? Dann schließe es und versuche es noch einmal.");

            string exe = dir != null ? Path.Combine(dir, "Elektron.exe") : FindInstalledExe();
            if (exe == null || !File.Exists(exe)) throw new Exception("Volt wurde nach der Installation nicht gefunden.");

            if (!optDesktop && !opt.Test)
            {
                try
                {
                    string lnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Volt.lnk");
                    if (File.Exists(lnk)) File.Delete(lnk);
                }
                catch { }
            }
            SetStatus(1, "Fertig", "");
            Ui(delegate { installedExe = exe; Finish(); });
        }

        static string FindInstalledExe()
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(REG_CMD))
                {
                    string v = k == null ? null : k.GetValue("") as string;
                    if (!string.IsNullOrEmpty(v))
                    {
                        string exe = v.Trim();
                        if (exe.StartsWith("\"")) exe = exe.Substring(1, Math.Max(0, exe.IndexOf('"', 1) - 1));
                        if (File.Exists(exe)) return exe;
                    }
                }
            }
            catch { }
            return null;
        }

        void Finish()
        {
            page = Page.Done;
            if (!opt.Test)
            {
                if (optStart) StartVolt();
                if (optDefault)
                {
                    try { Process.Start(new ProcessStartInfo("ms-settings:defaultapps?registeredAppUser=Volt") { UseShellExecute = true }); }
                    catch { Open("ms-settings:defaultapps"); }
                }
            }
            Invalidate();
            Activate();
        }

        void StartVolt()
        {
            if (opt.Test || installedExe == null) return;
            try
            {
                Process.Start(new ProcessStartInfo(installedExe) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(installedExe) });
                launched = true;
            }
            catch { }
        }
    }
}
