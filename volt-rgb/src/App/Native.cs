using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using Windows.ApplicationModel;
using Windows.ApplicationModel.Activation;

namespace VoltRgb;

/// <summary>
/// Merkt sich, welche Taste gedrückt wird – nur damit das Licht dort startet.
/// Es wird nichts gespeichert und nichts verschickt.
/// </summary>
sealed class KeyHook : IDisposable
{
    delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    struct KBDLLHOOKSTRUCT { public uint vkCode, scanCode, flags, time; public IntPtr dwExtraInfo; }

    [DllImport("user32.dll", SetLastError = true)]
    static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("user32.dll")]
    static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr GetModuleHandle(string? lpModuleName);

    const int WH_KEYBOARD_LL = 13;
    const int WM_KEYDOWN = 0x100, WM_KEYUP = 0x101, WM_SYSKEYDOWN = 0x104, WM_SYSKEYUP = 0x105;

    readonly LowLevelKeyboardProc _proc; // Referenz halten, sonst räumt .NET den Rückruf weg
    IntPtr _hook;
    public event Action<int>? Down;
    public event Action<int>? Up;

    public KeyHook()
    {
        _proc = Callback;
        _hook = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, GetModuleHandle(null), 0);
    }

    public bool Active => _hook != IntPtr.Zero;

    IntPtr Callback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            var info = Marshal.PtrToStructure<KBDLLHOOKSTRUCT>(lParam);
            var vk = (int)info.vkCode;
            if (vk == 0x0D && (info.flags & 1) != 0) vk = Layout.NumpadEnter;
            var msg = (int)wParam;
            try
            {
                if (msg is WM_KEYDOWN or WM_SYSKEYDOWN) Down?.Invoke(vk);
                else if (msg is WM_KEYUP or WM_SYSKEYUP) Up?.Invoke(vk);
            }
            catch { }
        }
        return CallNextHookEx(_hook, nCode, wParam, lParam);
    }

    public void Dispose()
    {
        if (_hook != IntPtr.Zero) UnhookWindowsHookEx(_hook);
        _hook = IntPtr.Zero;
    }
}

/// <summary>Einstellungen in %LOCALAPPDATA%\VoltRGB\settings.json.</summary>
static class SettingsStore
{
    static readonly JsonSerializerOptions Opt = new()
    {
        WriteIndented = true,
        Converters = { new JsonStringEnumConverter() },
    };

    static string FilePath
    {
        get
        {
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VoltRGB");
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "settings.json");
        }
    }

    public static EffectSettings Load()
    {
        try
        {
            if (File.Exists(FilePath))
                return JsonSerializer.Deserialize<EffectSettings>(File.ReadAllText(FilePath), Opt) ?? new EffectSettings();
        }
        catch { }
        return new EffectSettings();
    }

    public static void Save(EffectSettings s)
    {
        try
        {
            var tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(s, Opt));
            File.Move(tmp, FilePath, true);
        }
        catch { }
    }
}

/// <summary>Autostart über das App-Paket (Windows → Einstellungen → Apps → Autostart).</summary>
static class Autostart
{
    const string TaskId = "VoltRgbStartup";

    public static bool StartedByWindows()
    {
        try
        {
            var args = AppInstance.GetActivatedEventArgs();
            return args?.Kind == ActivationKind.StartupTask;
        }
        catch { return false; }
    }

    public static async Task<bool?> SetAsync(bool on)
    {
        try
        {
            var task = await StartupTask.GetAsync(TaskId);
            if (on)
            {
                if (task.State == StartupTaskState.Disabled) await task.RequestEnableAsync();
                return task.State is StartupTaskState.Enabled or StartupTaskState.EnabledByPolicy;
            }
            if (task.State == StartupTaskState.Enabled) task.Disable();
            return false;
        }
        catch { return null; } // ohne App-Paket (z. B. beim Entwickeln)
    }
}

static class Dwm
{
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    /// <summary>Dunkle Titelleiste.</summary>
    public static void DarkTitle(IntPtr hwnd)
    {
        try
        {
            int on = 1;
            if (DwmSetWindowAttribute(hwnd, 20, ref on, 4) != 0) DwmSetWindowAttribute(hwnd, 19, ref on, 4);
            int color = 0x00120E0B; // BGR – fast schwarz
            DwmSetWindowAttribute(hwnd, 35, ref color, 4);
        }
        catch { }
    }
}
