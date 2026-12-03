// Launcher.cs — Aplikasi Desktop Windows mandiri untuk STEAL A PC (tanpa jendela konsol, server lokal otomatis, jendela game khusus).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace StealAPC3D
{
    internal static class Program
    {
        private static volatile bool _running = true;
        private static string _rootDir;

        private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".htm",  "text/html; charset=utf-8" },
            { ".css",  "text/css; charset=utf-8" },
            { ".js",   "application/javascript; charset=utf-8" },
            { ".mjs",  "application/javascript; charset=utf-8" },
            { ".json", "application/json; charset=utf-8" },
            { ".ico",  "image/x-icon" },
            { ".png",  "image/png" },
            { ".jpg",  "image/jpeg" },
            { ".jpeg", "image/jpeg" },
            { ".svg",  "image/svg+xml" },
            { ".webp", "image/webp" },
            { ".wasm", "application/wasm" },
            { ".glb",  "model/gltf-binary" },
            { ".gltf", "model/gltf+json" },
            { ".txt",  "text/plain; charset=utf-8" }
        };

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            bool createdNew;
            using (var mutex = new Mutex(true, "StealAPC3D_Standalone_App_Mutex", out createdNew))
            {
                if (!createdNew)
                {
                    MessageBox.Show(
                        "STEAL A PC sudah sedang berjalan!",
                        "STEAL A PC",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information
                    );
                    return;
                }

                _rootDir = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory);
                if (!File.Exists(Path.Combine(_rootDir, "index.html")))
                {
                    MessageBox.Show(
                        "File index.html tidak ditemukan di folder:\n" + _rootDir + "\n\nPastikan StealAPC3D.exe berada di folder game yang sama dengan index.html.",
                        "STEAL A PC",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                TcpListener listener = StartServer();
                if (listener == null)
                {
                    MessageBox.Show(
                        "Gagal memulai server lokal untuk menjalankan game.",
                        "STEAL A PC",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                int port = ((IPEndPoint)listener.LocalEndpoint).Port;
                string url = "http://127.0.0.1:" + port + "/index.html";

                var serverThread = new Thread(() => ServeLoop(listener)) { IsBackground = true };
                serverThread.Start();

                try
                {
                    string browser = FindAppBrowser();
                    if (!string.IsNullOrEmpty(browser))
                    {
                        string profileDir = Path.Combine(
                            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                            "StealAPC3D",
                            "AppProfile"
                        );
                        Directory.CreateDirectory(profileDir);

                        var psi = new ProcessStartInfo
                        {
                            FileName = browser,
                            Arguments = string.Format(
                                "--app=\"{0}\" --user-data-dir=\"{1}\" --start-maximized --no-first-run --no-default-browser-check --disable-background-mode --disable-features=TranslateUI,msEdgeStartupBoost",
                                url,
                                profileDir
                            ),
                            UseShellExecute = false,
                            WorkingDirectory = _rootDir
                        };

                        using (var proc = Process.Start(psi))
                        {
                            if (proc != null)
                            {
                                proc.WaitForExit();
                            }
                        }
                    }
                    else
                    {
                        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                        MessageBox.Show(
                            "Game dibuka di browser default.\nKlik OK setelah selesai bermain untuk menutup server lokal.",
                            "STEAL A PC",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Information
                        );
                    }
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "Terjadi kesalahan saat membuka aplikasi:\n" + ex.Message,
                        "STEAL A PC",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
                finally
                {
                    _running = false;
                    try { listener.Stop(); } catch { }
                }
            }
        }

        private static TcpListener StartServer()
        {
            // Gunakan port tetap 48731 agar save game (localStorage) selalu tersimpan permanen!
            int[] preferredPorts = { 48731, 48732, 48733, 48734, 48735, 0 };
            foreach (int p in preferredPorts)
            {
                try
                {
                    var l = new TcpListener(IPAddress.Loopback, p);
                    l.Start();
                    return l;
                }
                catch
                {
                    // Coba port berikutnya
                }
            }
            return null;
        }

        private static string FindAppBrowser()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates =
            {
                Path.Combine(pf86, "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(pf, "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(pf, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(pf86, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(local, "Google\\Chrome\\Application\\chrome.exe")
            };

            foreach (string path in candidates)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
            }
            return null;
        }

        private static void ServeLoop(TcpListener listener)
        {
            while (_running)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
                }
                catch
                {
                    if (!_running) break;
                }
            }
        }

        private static void HandleClient(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 4000;
                    client.SendTimeout = 4000;
                    using (NetworkStream stream = client.GetStream())
                    using (var reader = new StreamReader(stream, Encoding.ASCII, false, 1024, true))
                    {
                        string reqLine = reader.ReadLine();
                        if (string.IsNullOrEmpty(reqLine)) return;

                        // Baca sisa header HTTP sampai baris kosong
                        string line;
                        while (!string.IsNullOrEmpty(line = reader.ReadLine())) { }

                        string[] parts = reqLine.Split(' ');
                        if (parts.Length < 2) return;
                        string method = parts[0].ToUpperInvariant();
                        string rawUrl = parts[1];

                        int qIdx = rawUrl.IndexOf('?');
                        if (qIdx >= 0) rawUrl = rawUrl.Substring(0, qIdx);
                        rawUrl = Uri.UnescapeDataString(rawUrl);
                        if (string.IsNullOrEmpty(rawUrl) || rawUrl == "/") rawUrl = "/index.html";

                        string relPath = rawUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
                        string fullPath = Path.GetFullPath(Path.Combine(_rootDir, relPath));

                        if (!fullPath.StartsWith(_rootDir, StringComparison.OrdinalIgnoreCase) || !File.Exists(fullPath))
                        {
                            byte[] notFound = Encoding.UTF8.GetBytes("404 Not Found");
                            SendResponse(stream, "404 Not Found", "text/plain; charset=utf-8", notFound, method == "HEAD");
                            return;
                        }

                        string ext = Path.GetExtension(fullPath);
                        string mime;
                        if (!MimeTypes.TryGetValue(ext, out mime)) mime = "application/octet-stream";

                        byte[] body = File.ReadAllBytes(fullPath);
                        SendResponse(stream, "200 OK", mime, body, method == "HEAD");
                    }
                }
                catch
                {
                    // Koneksi dibatalkan browser — aman diabaikan
                }
            }
        }

        private static void SendResponse(NetworkStream stream, string status, string contentType, byte[] body, bool headOnly)
        {
            string headers =
                "HTTP/1.1 " + status + "\r\n" +
                "Content-Type: " + contentType + "\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n";

            byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (!headOnly && body.Length > 0)
            {
                stream.Write(body, 0, body.Length);
            }
            stream.Flush();
        }
    }
}
