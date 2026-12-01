param([switch]$Bridge)

$ErrorActionPreference = 'Stop'

if (-not ('ShiftDiagnosticWindow' -as [type])) {
    Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public sealed class ShiftDiagnosticWindow : Form
{
    private const int WmInput = 0x00FF;
    private const int WmInputDeviceChange = 0x00FE;
    private const int DeviceRemoved = 2;
    private const uint RidInput = 0x10000003;
    private const uint RidevRemove = 0x00000001;
    private const uint RidevInputSink = 0x00000100;
    private const uint RidevDevNotify = 0x00002000;
    private const uint RimTypeKeyboard = 1;
    private const ushort KeyBreak = 0x0001;
    private const ushort KeyE0 = 0x0002;
    private const ushort KeyE1 = 0x0004;
    private static readonly string[] KeyNames = { "左 Shift", "右 Shift", "左 Alt", "右 Alt" };

    [StructLayout(LayoutKind.Sequential)]
    private struct RawInputDevice
    {
        public ushort UsagePage;
        public ushort Usage;
        public uint Flags;
        public IntPtr Target;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RawInputHeader
    {
        public uint Type;
        public uint Size;
        public IntPtr Device;
        public IntPtr Param;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RawKeyboard
    {
        public ushort MakeCode;
        public ushort Flags;
        public ushort Reserved;
        public ushort VirtualKey;
        public uint Message;
        public uint ExtraInformation;
    }

    // RAWINPUT reserves space for its largest fixed payload, RAWMOUSE.
    [StructLayout(LayoutKind.Explicit, Size = 24)]
    private struct RawInputPayload
    {
        [FieldOffset(0)] public RawKeyboard Keyboard;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RawInput
    {
        public RawInputHeader Header;
        public RawInputPayload Payload;
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool RegisterRawInputDevices(RawInputDevice[] devices, uint count, uint size);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint GetRawInputData(IntPtr input, uint command, out RawInput data, ref uint size, uint headerSize);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    private static readonly uint HeaderSize = (uint)Marshal.SizeOf(typeof(RawInputHeader));
    private static readonly uint KeyboardPacketSize = HeaderSize + (uint)Marshal.SizeOf(typeof(RawKeyboard));
    private static readonly uint BufferSize = (uint)Marshal.SizeOf(typeof(RawInput));
    private static readonly uint DeviceSize = (uint)Marshal.SizeOf(typeof(RawInputDevice));
    private readonly HashSet<IntPtr>[] keyDevices = Array.ConvertAll(KeyNames, name => new HashSet<IntPtr>());
    private readonly Label[] keyLabels;
    private readonly ListBox log = new ListBox { Dock = DockStyle.Fill, HorizontalScrollbar = true };
    private bool registered;
    private bool active;
    private readonly bool bridge;
    private Action<int, bool, bool, bool, bool> bridgeState = (id, left, right, altLeft, altRight) =>
        Console.WriteLine("state {0} {1} {2} {3} {4}", id, left ? 1 : 0, right ? 1 : 0, altLeft ? 1 : 0, altRight ? 1 : 0);
    private Action<int> bridgeUnfocused = id => Console.WriteLine("unfocused {0}", id);
    private Func<IntPtr, bool> acceptsWindow = handle => handle != IntPtr.Zero;
    private IntPtr browserWindow;
    private int streamId;

    public static void Run(bool bridge)
    {
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
        Application.EnableVisualStyles();
        using (var window = new ShiftDiagnosticWindow(bridge))
        {
            if (bridge) window.RunBridge();
            else Application.Run(window);
        }
    }

    public static void RunNative(Stream input, Func<IntPtr, bool> acceptsWindow,
        Action<bool, bool, bool, bool> publishState, Action publishUnfocused)
    {
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
        using (var window = new ShiftDiagnosticWindow(true))
        {
            window.acceptsWindow = acceptsWindow;
            window.bridgeState = (id, left, right, altLeft, altRight) => publishState(left, right, altLeft, altRight);
            window.bridgeUnfocused = id =>
            {
                publishUnfocused();
                Application.ExitThread();
            };
            window.RunInputLoop(() => input.ReadByte(), () => window.SetBridgeStream(1));
        }
    }

    private ShiftDiagnosticWindow(bool bridge)
    {
        this.bridge = bridge;
        if (bridge) return;

        Text = "Shift / Alt 测试 · Windows";
        keyLabels = Array.ConvertAll(KeyNames, name => KeyLabel());
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(480, 300);
        MinimumSize = new Size(380, 255);
        AutoScaleMode = AutoScaleMode.Dpi;

        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(12), ColumnCount = 2, RowCount = 4 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 50));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 50));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 42));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        var logTitle = new Label { Text = "原始输入", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft };
        var clear = new Button { Text = "清空", Anchor = AnchorStyles.Right };
        clear.Click += delegate { log.Items.Clear(); };
        log.AccessibleName = logTitle.Text;
        for (int index = 0; index < keyLabels.Length; index++)
            layout.Controls.Add(keyLabels[index], index % 2, index / 2);
        layout.Controls.Add(logTitle, 0, 2);
        layout.Controls.Add(clear, 1, 2);
        layout.Controls.Add(log, 0, 3);
        layout.SetColumnSpan(log, 2);
        Controls.Add(layout);
        RenderKeys();
    }

    private void RunBridge()
    {
        RunInputLoop(ReadBridgeCommands, () => Console.WriteLine("ready"));
    }

    private void RunInputLoop(Action read, Action start)
    {
        // A hidden form owns WM_INPUT while the browser is in the foreground.
        var handle = Handle;
        var reader = new Thread(() =>
        {
            try { read(); }
            catch (IOException) { }
            finally
            {
                try { BeginInvoke((Action)Application.ExitThread); }
                catch (InvalidOperationException) { }
            }
        }) { IsBackground = true };
        using (var timer = new System.Windows.Forms.Timer { Interval = 50 })
        {
            timer.Tick += delegate { CheckBrowserFocus(); };
            timer.Start();
            // Start inside the message loop so a rejected window can exit it immediately.
            BeginInvoke(start);
            reader.Start();
            Application.Run();
        }
    }

    private void ReadBridgeCommands()
    {
        string command;
        while ((command = Console.ReadLine()) != null)
        {
            int id;
            if (!int.TryParse(command, out id) || id < 0) continue;
            BeginInvoke((Action)(() => SetBridgeStream(id)));
        }
    }

    private void SetBridgeStream(int id)
    {
        ClearKeys();
        streamId = id;
        browserWindow = id == 0 ? IntPtr.Zero : GetForegroundWindow();
        if (!acceptsWindow(browserWindow))
        {
            browserWindow = IntPtr.Zero;
            UnregisterKeyboard();
            if (id != 0) bridgeUnfocused(id);
            return;
        }

        if (!registered) EnableRawInput(RidevDevNotify | RidevInputSink);
        PublishBridgeState();
    }

    private bool CheckBrowserFocus()
    {
        if (streamId == 0 || browserWindow == IntPtr.Zero) return false;
        if (GetForegroundWindow() == browserWindow) return true;
        UnregisterKeyboard();
        ClearKeys();
        browserWindow = IntPtr.Zero;
        bridgeUnfocused(streamId);
        return false;
    }

    private void PublishBridgeState()
    {
        bridgeState(streamId, keyDevices[0].Count != 0, keyDevices[1].Count != 0,
            keyDevices[2].Count != 0, keyDevices[3].Count != 0);
    }

    private static Label KeyLabel()
    {
        return new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter };
    }

    private static bool RegisterKeyboard(uint flags, IntPtr target)
    {
        var keyboard = new RawInputDevice { UsagePage = 1, Usage = 6, Flags = flags, Target = target };
        return RegisterRawInputDevices(new[] { keyboard }, 1, DeviceSize);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        if (!bridge) EnableRawInput(RidevDevNotify);
    }

    private void EnableRawInput(uint flags)
    {
        registered = RegisterKeyboard(flags, Handle);
        if (!registered)
            throw new Win32Exception(Marshal.GetLastWin32Error(), "无法启用原始输入");
    }

    private void UnregisterKeyboard()
    {
        if (!registered) return;
        if (RegisterKeyboard(RidevRemove, IntPtr.Zero)) registered = false;
    }

    protected override void OnHandleDestroyed(EventArgs e)
    {
        UnregisterKeyboard();
        base.OnHandleDestroyed(e);
    }

    protected override void OnActivated(EventArgs e)
    {
        active = true;
        base.OnActivated(e);
    }

    protected override void OnDeactivate(EventArgs e)
    {
        active = false;
        if (!bridge && Array.Exists(keyDevices, devices => devices.Count != 0))
        {
            ClearKeys();
            RenderKeys();
            AddEntry("窗口失焦");
        }
        base.OnDeactivate(e);
    }

    protected override void WndProc(ref Message message)
    {
        if (message.Msg == WmInput && (bridge ? CheckBrowserFocus() : active))
            ReadKeyboard(message.LParam);
        if (message.Msg == WmInputDeviceChange && message.WParam == (IntPtr)DeviceRemoved)
        {
            bool removed = false;
            foreach (var devices in keyDevices) removed |= devices.Remove(message.LParam);
            if (removed)
            {
                if (bridge) PublishBridgeState();
                else
                {
                    RenderKeys();
                    AddEntry("键盘断开");
                }
            }
        }
        base.WndProc(ref message);
    }

    private void ReadKeyboard(IntPtr input)
    {
        RawInput data;
        uint size = BufferSize;
        uint bytesRead = GetRawInputData(input, RidInput, out data, ref size, HeaderSize);
        if (bytesRead < KeyboardPacketSize || bytesRead > BufferSize || data.Header.Type != RimTypeKeyboard)
            return;

        HandleKeyboard(data.Header.Device, data.Payload.Keyboard);
    }

    private void HandleKeyboard(IntPtr device, RawKeyboard key)
    {
        if (key.VirtualKey >= 0xFF) return;
        int index = KeyIndex(key.MakeCode, key.Flags);
        if (index < 0) return;

        bool isDown = (key.Flags & KeyBreak) == 0;
        var devices = keyDevices[index];
        bool wasDown = devices.Count != 0;
        if (isDown) devices.Add(device);
        else devices.Remove(device);
        if (bridge)
        {
            if (wasDown != (devices.Count != 0)) PublishBridgeState();
        }
        else
        {
            RenderKeys();
            int scanCode = ScanCode(key.MakeCode, key.Flags);
            AddEntry(String.Format("{0} {1} · 0x{2:X2}", KeyNames[index], isDown ? "按下" : "松开", scanCode));
        }
    }

    private static int ScanCode(ushort makeCode, ushort flags)
    {
        return (flags & KeyE0) != 0 ? 0xE000 | makeCode : makeCode;
    }

    private static int KeyIndex(ushort makeCode, ushort flags)
    {
        if ((flags & KeyE1) != 0) return -1;
        switch (ScanCode(makeCode, flags))
        {
            case 0x2A: return 0;
            case 0x36: return 1;
            case 0x38: return 2;
            case 0xE038: return 3;
            default: return -1;
        }
    }

    private void ClearKeys()
    {
        foreach (var devices in keyDevices) devices.Clear();
    }

    private void RenderKeys()
    {
        for (int index = 0; index < keyLabels.Length; index++)
            RenderKey(keyLabels[index], KeyNames[index], keyDevices[index].Count != 0);
    }

    private static void RenderKey(Label label, string name, bool isDown)
    {
        label.Text = name + "\n" + (isDown ? "按下中" : "已松开");
        label.BackColor = isDown ? Color.PaleGreen : SystemColors.ControlLight;
    }

    private void AddEntry(string text)
    {
        log.Items.Insert(0, DateTime.Now.ToString("HH:mm:ss.fff") + "  " + text);
        if (log.Items.Count > 150) log.Items.RemoveAt(log.Items.Count - 1);
    }
}
"@
}

[ShiftDiagnosticWindow]::Run($Bridge.IsPresent)
