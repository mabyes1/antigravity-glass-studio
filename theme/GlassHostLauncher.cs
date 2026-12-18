// Silent zero-console-flash supervisor for Antigravity Glass Studio theme-host.mjs.
// Compiled with /target:winexe so Windows Task Scheduler never flashes a console window.
using System;
using System.Diagnostics;
using System.IO;
using System.Text;

internal static class GlassHostLauncher {
    [STAThread]
    private static int Main(string[] args) {
        string themeDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        string hostScript = Path.Combine(themeDir, "theme-host.mjs");
        if (!File.Exists(hostScript)) return 2;

        string runtimeDir = Path.Combine(themeDir, ".runtime");
        Directory.CreateDirectory(runtimeDir);

        string port = "9233";
        if (args.Length > 0 && !string.IsNullOrWhiteSpace(args[0])) {
            port = args[0].Trim();
        } else {
            string envPort = Environment.GetEnvironmentVariable("ANTIGRAVITY_GLASS_CDP_PORT");
            if (!string.IsNullOrWhiteSpace(envPort)) port = envPort.Trim();
        }

        string nodeExe = FindNode();
        if (string.IsNullOrEmpty(nodeExe)) return 3;

        string stdoutLog = Path.Combine(runtimeDir, "host-stdout.log");
        string stderrLog = Path.Combine(runtimeDir, "host-stderr.log");

        var psi = new ProcessStartInfo {
            FileName = nodeExe,
            Arguments = "\"" + hostScript + "\"",
            WorkingDirectory = themeDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        psi.EnvironmentVariables["ANTIGRAVITY_GLASS_CDP_PORT"] = port;

        try {
            using (var proc = Process.Start(psi)) {
                if (proc == null) return 4;
                object logLock = new object();
                File.WriteAllText(stdoutLog, "", Encoding.UTF8);
                File.WriteAllText(stderrLog, "", Encoding.UTF8);

                proc.OutputDataReceived += (s, e) => {
                    if (e.Data == null) return;
                    lock (logLock) {
                        try { File.AppendAllText(stdoutLog, e.Data + Environment.NewLine, Encoding.UTF8); } catch { }
                    }
                };
                proc.ErrorDataReceived += (s, e) => {
                    if (e.Data == null) return;
                    lock (logLock) {
                        try { File.AppendAllText(stderrLog, e.Data + Environment.NewLine, Encoding.UTF8); } catch { }
                    }
                };
                proc.BeginOutputReadLine();
                proc.BeginErrorReadLine();
                proc.WaitForExit();
                return proc.ExitCode;
            }
        } catch {
            return 5;
        }
    }

    private static string FindNode() {
        string[] candidates = {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "nodejs", "node.exe")
        };
        foreach (string c in candidates) {
            if (File.Exists(c)) return c;
        }
        string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string dir in pathEnv.Split(';')) {
            if (string.IsNullOrWhiteSpace(dir)) continue;
            try {
                string full = Path.Combine(dir.Trim().Trim('"'), "node.exe");
                if (File.Exists(full)) return full;
            } catch { }
        }
        return "node.exe";
    }
}
