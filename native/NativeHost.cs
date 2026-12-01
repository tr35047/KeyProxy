using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class NativeHost
{
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            using (var input = Console.OpenStandardInput())
            using (var output = Console.OpenStandardOutput())
            {
                bool firefox = args.Length > 0 && args[args.Length - 1] == "shift-raw-input@bms-z.local";
                ShiftDiagnosticWindow.RunNative(input, window => IsBrowserWindow(window, firefox),
                    (left, right, altLeft, altRight) => Send(output, String.Format(
                        "{{\"type\":\"state\",\"left\":{0},\"right\":{1},\"altLeft\":{2},\"altRight\":{3}}}",
                        left ? "true" : "false", right ? "true" : "false",
                        altLeft ? "true" : "false", altRight ? "true" : "false")),
                    () => Send(output, "{\"type\":\"inactive\"}"));
            }
            return 0;
        }
        catch (IOException)
        {
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }

    private static bool IsBrowserWindow(IntPtr window, bool firefox)
    {
        uint processId;
        if (GetWindowThreadProcessId(window, out processId) == 0) return false;
        try
        {
            using (var process = Process.GetProcessById((int)processId))
            {
                string name = process.ProcessName.ToLowerInvariant();
                if (firefox) return name == "firefox";
                return name == "chrome" || name == "chromium" || name == "msedge";
            }
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    private static void Send(Stream output, string json)
    {
        byte[] payload = Encoding.UTF8.GetBytes(json);
        byte[] length = BitConverter.GetBytes(payload.Length);
        output.Write(length, 0, length.Length);
        output.Write(payload, 0, payload.Length);
        output.Flush();
    }
}
