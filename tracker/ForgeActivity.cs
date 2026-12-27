using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Globalization;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

// Windows desktop app. No hooks, window titles, process list or input content.
static class ForgeActivity {
    const string Endpoint = "https://pmzvjimjnmejjxkpzcvs.supabase.co/rest/v1/pc_daily";
    const string ApiKey = "sb_publishable_fKui_BBcDFL3PXMiJR3b7w_KpNXQVdw";
    static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ForgeActivity");
    static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Romance Standard Time");
    static string Today() { return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Zone).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture); }

    [StructLayout(LayoutKind.Sequential)]
    struct LastInput { public uint Size, Tick; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput input);
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern bool GetUserObjectInformation(IntPtr handle, int index, StringBuilder name, int size, out int needed);

    static bool Active() {
        LastInput input = new LastInput { Size = 8 };
        if (!GetLastInputInfo(ref input) || unchecked((uint)Environment.TickCount - input.Tick) >= 300000) return false;
        IntPtr desktop = OpenInputDesktop(0, false, 1);
        if (desktop == IntPtr.Zero) return false;
        try {
            int needed;
            var name = new StringBuilder(128);
            return GetUserObjectInformation(desktop, 2, name, 256, out needed) && name.ToString() == "Default";
        } finally { CloseDesktop(desktop); }
    }

    static int Read(string path) {
        return File.Exists(path) ? int.Parse(File.ReadAllText(path), CultureInfo.InvariantCulture) : 0;
    }
    static void Save(string path, int seconds) {
        File.WriteAllText(path+".tmp", seconds.ToString(CultureInfo.InvariantCulture));
        if (File.Exists(path)) File.Replace(path+".tmp", path, null);
        else File.Move(path+".tmp", path);
    }
    static void Sync(string today) {
        foreach (string path in Directory.GetFiles(Root, "????-??-??.seconds")) {
            string day = Path.GetFileNameWithoutExtension(path);
            if (string.CompareOrdinal(day,today) >= 0 || File.Exists(path+".sent")) continue;
            var request = (HttpWebRequest)WebRequest.Create(Endpoint);
            request.Method = "POST";
            request.Timeout = 8000;
            request.ReadWriteTimeout = 8000;
            request.AllowAutoRedirect = false;
            request.ContentType = "application/json";
            request.Headers["apikey"] = ApiKey;
            request.Headers["Prefer"] = "resolution=ignore-duplicates,return=minimal";
            request.Headers["x-forge-writer"] = Encoding.UTF8.GetString(ProtectedData.Unprotect(
                File.ReadAllBytes(Path.Combine(Root,"writer.dpapi")), null, DataProtectionScope.CurrentUser));
            int minutes = Math.Min(1500,(Read(path)+30)/60);
            byte[] data = Encoding.UTF8.GetBytes(string.Format(CultureInfo.InvariantCulture,
                "{{\"day\":\"{0}\",\"minutes\":{1}}}", day, minutes));
            request.ContentLength = data.Length;
            using (var stream = request.GetRequestStream()) stream.Write(data,0,data.Length);
            using (var response = (HttpWebResponse)request.GetResponse()) {
                if (response.StatusCode == HttpStatusCode.Created) File.WriteAllText(path+".sent","");
            }
        }
    }

    static void Main() {
        Directory.CreateDirectory(Root);
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        bool first;
        using (var mutex = new Mutex(true, "Local\\ForgeActivityDaily", out first)) {
            if (!first) return;
            var watch = Stopwatch.StartNew();
            string day = Today();
            bool active = Active();
            DateTime nextSync = DateTime.MinValue;
            while (true) {
                try {
                    string now = Today();
                    bool current = Active();
                    int delta = (int)Math.Round(watch.Elapsed.TotalSeconds);
                    watch.Restart();
                    string path = Path.Combine(Root,now+".seconds");
                    if (day != now) nextSync = DateTime.MinValue;
                    if (day == now && active && current && delta > 0 && delta <= 30)
                        Save(path, Read(path)+delta);
                    else if (!File.Exists(path)) Save(path,0);
                    day = now;
                    active = current;
                    if (DateTime.UtcNow >= nextSync) {
                        nextSync = DateTime.UtcNow.AddMinutes(15);
                        Sync(day);
                    }
                } catch (Exception ex) {
                    try { File.WriteAllText(Path.Combine(Root,"last-error.log"),ex.Message); } catch (IOException) {}
                }
                Thread.Sleep(15000);
            }
        }
    }
}
