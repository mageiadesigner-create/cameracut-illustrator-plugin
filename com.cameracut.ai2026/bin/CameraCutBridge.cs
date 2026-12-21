using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace CameraCutBridge
{
    internal static class Program
    {
        private const string CameraCutDir = @"C:\Program Files\CameraCutAI";
        private const string CameraCutExe = @"C:\Program Files\CameraCutAI\CameraCutAI.exe";
        private const string CameraCutCfg = @"C:\Program Files\CameraCutAI\CameraCut.cfg";
        private const string QrDotPath    = @"C:\Program Files\CameraCutAI\QRdot.TXT";
        private const string QrTxtPath    = @"C:\Program Files\CameraCutAI\QR.TXT";

        private const uint WM_CAMCUT_SENDJOB  = 0x0464; // WM_USER + 100
        private const uint WM_CAMCUT_SETTINGS = 0x0467; // WM_USER + 103
        private const uint WM_CAMCUT_GETLANG  = 0x0468; // WM_USER + 104
        private const uint WM_CAMCUT_QR       = 0x046D; // WM_USER + 109
        private const uint WM_CAMCUT_ADDMARK  = 0x046E; // WM_USER + 110

        private const uint SEE_MASK_NOCLOSEPROCESS = 0x00000040;
        private const uint SEE_MASK_FLAG_NO_UI     = 0x00000400;
        private const int  SW_SHOW                 = 5;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct SHELLEXECUTEINFO
        {
            public int cbSize;
            public uint fMask;
            public IntPtr hwnd;
            [MarshalAs(UnmanagedType.LPWStr)] public string lpVerb;
            [MarshalAs(UnmanagedType.LPWStr)] public string lpFile;
            [MarshalAs(UnmanagedType.LPWStr)] public string lpParameters;
            [MarshalAs(UnmanagedType.LPWStr)] public string lpDirectory;
            public int nShow;
            public IntPtr hInstApp;
            public IntPtr lpIDList;
            [MarshalAs(UnmanagedType.LPWStr)] public string lpClass;
            public IntPtr hkeyClass;
            public uint dwHotKey;
            public IntPtr hIconOrMonitor;
            public IntPtr hProcess;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr FindWindowW(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr SendMessageW(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool ShellExecuteExW(ref SHELLEXECUTEINFO lpExecInfo);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetPrivateProfileIntW(string lpAppName, string lpKeyName, int nDefault, string lpFileName);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern uint GetPrivateProfileStringW(
            string lpAppName, string lpKeyName, string lpDefault,
            StringBuilder lpReturnedString, uint nSize, string lpFileName);

        [DllImport("kernel32.dll")]
        private static extern ushort GetUserDefaultLangID();

        private static string GetTempJobPath()
        {
            return Path.Combine(Path.GetTempPath(), "skycutexport.job");
        }

        private static IntPtr FindCameraCutWindow()
        {
            IntPtr hwnd = FindWindowW("#32770", "CameraCutAI");
            if (hwnd != IntPtr.Zero && IsWindow(hwnd))
            {
                return hwnd;
            }
            return IntPtr.Zero;
        }

        private static IntPtr FindIllustratorWindow()
        {
            try
            {
                Process[] procs = Process.GetProcessesByName("Illustrator");
                foreach (Process p in procs)
                {
                    if (p.MainWindowHandle != IntPtr.Zero && IsWindow(p.MainWindowHandle))
                    {
                        return p.MainWindowHandle;
                    }
                }
            }
            catch
            {
            }
            return GetForegroundWindow();
        }

        private static IntPtr EnsureCameraCutRunning(out string error)
        {
            error = null;
            IntPtr hwnd = FindCameraCutWindow();
            if (hwnd != IntPtr.Zero)
            {
                return hwnd;
            }

            if (!File.Exists(CameraCutExe))
            {
                error = "CameraCutAI.exe not found at " + CameraCutExe;
                return IntPtr.Zero;
            }

            SHELLEXECUTEINFO sei = new SHELLEXECUTEINFO();
            sei.cbSize = Marshal.SizeOf(typeof(SHELLEXECUTEINFO));
            sei.fMask = SEE_MASK_NOCLOSEPROCESS;
            sei.hwnd = IntPtr.Zero;
            sei.lpVerb = "runas";
            sei.lpFile = CameraCutExe;
            sei.lpParameters = null;
            sei.lpDirectory = CameraCutDir;
            sei.nShow = SW_SHOW;

            if (!ShellExecuteExW(ref sei))
            {
                int errCode = Marshal.GetLastWin32Error();
                error = "Failure to start CameraCut! (Win32 error " + errCode + ")";
                return IntPtr.Zero;
            }

            try
            {
                // Poll up to 15 seconds for CameraCutAI dialog window to appear
                for (int i = 0; i < 100; i++)
                {
                    Thread.Sleep(150);
                    hwnd = FindCameraCutWindow();
                    if (hwnd != IntPtr.Zero)
                    {
                        // Small settle delay for ChangeWindowMessageFilter in OnInitDialog
                        Thread.Sleep(250);
                        return hwnd;
                    }
                    if (sei.hProcess != IntPtr.Zero)
                    {
                        uint wait = WaitForSingleObject(sei.hProcess, 0);
                        if (wait == 0) // WAIT_OBJECT_0: process exited early
                        {
                            break;
                        }
                    }
                }
            }
            finally
            {
                if (sei.hProcess != IntPtr.Zero)
                {
                    CloseHandle(sei.hProcess);
                }
            }

            error = "Failure to start CameraCut!";
            return IntPtr.Zero;
        }

        private static int ReadConfigLangId()
        {
            if (File.Exists(CameraCutCfg))
            {
                StringBuilder sb = new StringBuilder(256);
                GetPrivateProfileStringW("LANGUAGE", "Lan", "NONE", sb, 256, CameraCutCfg);
                string lan = sb.ToString().Trim();
                if (string.Equals(lan, "Chinese", StringComparison.OrdinalIgnoreCase))
                {
                    return 0;
                }
                if (string.Equals(lan, "English", StringComparison.OrdinalIgnoreCase))
                {
                    return 1;
                }
            }
            return GetUserDefaultLangID() == 0x0804 ? 0 : 1;
        }

        private static string ReadMarkConfigJson()
        {
            int subMark    = GetPrivateProfileIntW("MARK", "SubMark",    0, CameraCutCfg);
            int addQRCode  = GetPrivateProfileIntW("MARK", "AddQRCode",  0, CameraCutCfg);
            int pageMark   = GetPrivateProfileIntW("MARK", "PageMark",   0, CameraCutCfg);
            int addPageBox = GetPrivateProfileIntW("MARK", "AddPageBox", 0, CameraCutCfg);
            int wDefault   = GetPrivateProfileIntW("MARK", "Wdefault",   1, CameraCutCfg);
            int bold       = (wDefault == 0) ? 1 : 0; // Matches 0x9cfd inversion in camcutaicc2019_64.aip
            int markSpc    = GetPrivateProfileIntW("MARK", "MarkSpc",   14, CameraCutCfg);
            int mSize      = GetPrivateProfileIntW("MARK", "MSize",     14, CameraCutCfg);
            int exnbs      = GetPrivateProfileIntW("MARK", "Exnbs",      1, CameraCutCfg);
            int eynbs      = GetPrivateProfileIntW("MARK", "Eynbs",      1, CameraCutCfg);
            int textLR     = GetPrivateProfileIntW("MARK", "TextLR",     5, CameraCutCfg);
            int textUD     = GetPrivateProfileIntW("MARK", "TextUD",     7, CameraCutCfg);
            int marktype   = GetPrivateProfileIntW("MARK", "Marktype",   0, CameraCutCfg);

            return string.Format(
                "{{\"subMark\":{0},\"addQRCode\":{1},\"pageMark\":{2},\"addPageBox\":{3},\"wDefault\":{4},\"bold\":{5},\"markSpc\":{6},\"mSize\":{7},\"exnbs\":{8},\"eynbs\":{9},\"textLR\":{10},\"textUD\":{11},\"marktype\":{12}}}",
                subMark, addQRCode, pageMark, addPageBox, wDefault, bold,
                markSpc, mSize, exnbs, eynbs, textLR, textUD, marktype);
        }

        private static string JsonEscape(string s)
        {
            if (s == null) return "";
            StringBuilder sb = new StringBuilder(s.Length + 8);
            foreach (char c in s)
            {
                switch (c)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"':  sb.Append("\\\""); break;
                    case '\r': sb.Append("\\r");  break;
                    case '\n': sb.Append("\\n");  break;
                    case '\t': sb.Append("\\t");  break;
                    default:
                        if (c < 0x20)
                            sb.AppendFormat("\\u{0:x4}", (int)c);
                        else
                            sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        private static string ReadQrFilesJson(out string error)
        {
            error = null;
            if (!File.Exists(QrDotPath))
            {
                error = "read qr file error!";
                return "null";
            }
            if (!File.Exists(QrTxtPath))
            {
                error = "read qr string file error!";
                return "null";
            }

            string[] qrTxtLines = File.ReadAllLines(QrTxtPath, Encoding.Default);
            if (qrTxtLines.Length == 0)
            {
                error = "read qr string file error!";
                return "null";
            }
            string qrStr = qrTxtLines[0].TrimEnd('\r', '\n');

            string[] dotLines = File.ReadAllLines(QrDotPath, Encoding.Default);
            if (dotLines.Length < 2)
            {
                error = "read qr file error!";
                return "null";
            }
            int size;
            if (!int.TryParse(dotLines[0].Trim(), out size) || size < 10)
            {
                error = "read qr file error!";
                return "null";
            }

            StringBuilder rowsSb = new StringBuilder();
            rowsSb.Append("[");
            for (int r = 0; r < size; r++)
            {
                if (r > 0) rowsSb.Append(",");
                string row = (r + 1 < dotLines.Length) ? dotLines[r + 1] : "";
                rowsSb.Append("\"").Append(JsonEscape(row)).Append("\"");
            }
            rowsSb.Append("]");

            return string.Format(
                "{{\"text\":\"{0}\",\"size\":{1},\"rows\":{2}}}",
                JsonEscape(qrStr), size, rowsSb.ToString());
        }

        private static string ExecuteCommand(string[] args)
        {
            if (args.Length == 0)
            {
                return "{\"ok\":false,\"error\":\"Missing command\"}";
            }

            string cmd = args[0].ToLowerInvariant();
            if (cmd == "status")
            {
                bool exeExists = File.Exists(CameraCutExe);
                IntPtr hwnd = FindCameraCutWindow();
                bool running = hwnd != IntPtr.Zero;
                int langId = ReadConfigLangId();
                if (running)
                {
                    IntPtr r = SendMessageW(hwnd, WM_CAMCUT_GETLANG, IntPtr.Zero, IntPtr.Zero);
                    langId = r.ToInt32();
                }
                string langName = langId == 0 ? "Chinese" : "English";
                return string.Format(
                    "{{\"ok\":true,\"exeExists\":{0},\"running\":{1},\"langId\":{2},\"lang\":\"{3}\",\"tempJobPath\":\"{4}\",\"exePath\":\"{5}\",\"config\":{6}}}",
                    exeExists ? "true" : "false",
                    running ? "true" : "false",
                    langId,
                    langName,
                    JsonEscape(GetTempJobPath()),
                    JsonEscape(CameraCutExe),
                    ReadMarkConfigJson());
            }

            if (cmd == "getlang")
            {
                int langId = ReadConfigLangId();
                IntPtr hwnd = FindCameraCutWindow();
                if (hwnd != IntPtr.Zero)
                {
                    langId = SendMessageW(hwnd, WM_CAMCUT_GETLANG, IntPtr.Zero, IntPtr.Zero).ToInt32();
                }
                return string.Format(
                    "{{\"ok\":true,\"langId\":{0},\"lang\":\"{1}\"}}",
                    langId, langId == 0 ? "Chinese" : "English");
            }

            if (cmd == "sendjob")
            {
                int markX = 1000;
                int markY = 1000;
                if (args.Length >= 3)
                {
                    int.TryParse(args[1], out markX);
                    int.TryParse(args[2], out markY);
                }

                string err;
                IntPtr hwnd = EnsureCameraCutRunning(out err);
                if (hwnd == IntPtr.Zero)
                {
                    return string.Format("{{\"ok\":false,\"error\":\"{0}\"}}", JsonEscape(err));
                }

                IntPtr res = SendMessageW(hwnd, WM_CAMCUT_SENDJOB, new IntPtr(markX), new IntPtr(markY));
                SetForegroundWindow(hwnd);
                return string.Format(
                    "{{\"ok\":true,\"result\":{0},\"markX\":{1},\"markY\":{2}}}",
                    res.ToInt64(), markX, markY);
            }

            if (cmd == "addmark")
            {
                string err;
                IntPtr hwnd = EnsureCameraCutRunning(out err);
                if (hwnd == IntPtr.Zero)
                {
                    return string.Format("{{\"ok\":false,\"error\":\"{0}\"}}", JsonEscape(err));
                }

                IntPtr aiHwnd = FindIllustratorWindow();
                IntPtr accepted = SendMessageW(hwnd, WM_CAMCUT_ADDMARK, IntPtr.Zero, aiHwnd);
                if (accepted == IntPtr.Zero)
                {
                    return "{\"ok\":true,\"accepted\":false}";
                }

                string cfgJson = ReadMarkConfigJson();
                int addQRCode = GetPrivateProfileIntW("MARK", "AddQRCode", 0, CameraCutCfg);
                string qrJson = "null";
                string qrErr = null;

                if (addQRCode == 1)
                {
                    IntPtr qrGen = SendMessageW(hwnd, WM_CAMCUT_QR, IntPtr.Zero, IntPtr.Zero);
                    if (qrGen != IntPtr.Zero)
                    {
                        qrJson = ReadQrFilesJson(out qrErr);
                    }
                    // Always notify CameraCutAI to clean up temp QR files, matching 0x874a / 0x87ad
                    SendMessageW(hwnd, WM_CAMCUT_QR, new IntPtr(1), IntPtr.Zero);
                }

                return string.Format(
                    "{{\"ok\":true,\"accepted\":true,\"config\":{0},\"qr\":{1},\"qrError\":{2}}}",
                    cfgJson,
                    qrJson,
                    qrErr == null ? "null" : ("\"" + JsonEscape(qrErr) + "\""));
            }

            if (cmd == "settings")
            {
                string err;
                IntPtr hwnd = EnsureCameraCutRunning(out err);
                if (hwnd == IntPtr.Zero)
                {
                    return string.Format("{{\"ok\":false,\"error\":\"{0}\"}}", JsonEscape(err));
                }

                SendMessageW(hwnd, WM_CAMCUT_SETTINGS, IntPtr.Zero, IntPtr.Zero);
                int langId = SendMessageW(hwnd, WM_CAMCUT_GETLANG, IntPtr.Zero, IntPtr.Zero).ToInt32();
                return string.Format(
                    "{{\"ok\":true,\"langId\":{0},\"lang\":\"{1}\"}}",
                    langId, langId == 0 ? "Chinese" : "English");
            }

            return string.Format("{{\"ok\":false,\"error\":\"Unknown command: {0}\"}}", JsonEscape(cmd));
        }

        [STAThread]
        public static int Main(string[] args)
        {
            try
            {
                string outFile = null;
                List<string> effectiveArgs = new List<string>();

                // Support --cmdfile <file> for ExtendScript File.execute() fallback
                if (args.Length == 0)
                {
                    string defaultCmdFile = Path.Combine(Path.GetTempPath(), "camcut_bridge_cmd.txt");
                    if (File.Exists(defaultCmdFile))
                    {
                        string content = File.ReadAllText(defaultCmdFile, Encoding.UTF8).Trim();
                        try { File.Delete(defaultCmdFile); } catch { }
                        outFile = Path.Combine(Path.GetTempPath(), "camcut_bridge_res.json");
                        if (!string.IsNullOrEmpty(content))
                        {
                            effectiveArgs.AddRange(content.Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries));
                        }
                    }
                }
                else
                {
                    for (int i = 0; i < args.Length; i++)
                    {
                        if (args[i] == "--out" && i + 1 < args.Length)
                        {
                            outFile = args[++i];
                        }
                        else
                        {
                            effectiveArgs.Add(args[i]);
                        }
                    }
                }

                string json = ExecuteCommand(effectiveArgs.ToArray());

                if (!string.IsNullOrEmpty(outFile))
                {
                    string tmpOut = outFile + ".tmp";
                    File.WriteAllText(tmpOut, json, new UTF8Encoding(false));
                    if (File.Exists(outFile))
                    {
                        File.Delete(outFile);
                    }
                    File.Move(tmpOut, outFile);
                }
                else
                {
                    using (Stream stdout = Console.OpenStandardOutput())
                    using (StreamWriter sw = new StreamWriter(stdout, new UTF8Encoding(false)))
                    {
                        sw.WriteLine(json);
                    }
                }

                return 0;
            }
            catch (Exception ex)
            {
                string errJson = string.Format("{{\"ok\":false,\"error\":\"{0}\"}}", JsonEscape(ex.Message));
                try
                {
                    using (Stream stdout = Console.OpenStandardOutput())
                    using (StreamWriter sw = new StreamWriter(stdout, new UTF8Encoding(false)))
                    {
                        sw.WriteLine(errJson);
                    }
                }
                catch { }
                return 1;
            }
        }
    }
}
