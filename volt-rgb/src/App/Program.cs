namespace VoltRgb;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        // Nur einmal laufen lassen – ein zweiter Start holt das vorhandene Fenster nach vorne
        using var mutex = new Mutex(true, "Elektron.VoltRGB.Single", out var first);
        using var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, "Elektron.VoltRGB.Show");
        if (!first)
        {
            showEvent.Set();
            return;
        }

        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        var hidden = args.Contains("--tray") || Autostart.StartedByWindows();
        var form = new MainForm(hidden);

        var listener = new Thread(() =>
        {
            while (true)
            {
                showEvent.WaitOne();
                try { form.ShowFromOtherInstance(); } catch { return; }
            }
        }) { IsBackground = true };
        listener.Start();

        Application.Run(form);
    }
}
