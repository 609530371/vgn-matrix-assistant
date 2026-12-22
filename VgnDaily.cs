using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Text;

class VgnDaily {
    const string Name = @"Local\VgnMatrixDailyV1";
    static string root = AppDomain.CurrentDomain.BaseDirectory;
    static int session = Process.GetCurrentProcess().SessionId;
    static string node;
    static void State(string s) {
        File.WriteAllText(Path.Combine(root,"launcher.state"),s,Encoding.ASCII);
    }
    static bool Active() {
        bool found=false;
        foreach(var p in Process.GetProcessesByName("codex")) {
            using(p) try {
                if(p.SessionId!=session) continue;
                string path=p.MainModule.FileName;
                if(path.IndexOf(@"\OpenAI.Codex_",StringComparison.OrdinalIgnoreCase)>=0 &&
                   path.EndsWith(@"\app\resources\codex.exe", StringComparison.OrdinalIgnoreCase)) found=true;
            } catch(System.ComponentModel.Win32Exception) {} catch(InvalidOperationException) {}
        }
        return found;
    }
    static string Runtime() {
        if(File.Exists(node))return node;
        // Resolve the installed package on each login, including after Store updates.
        var ps=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
        string cmd=@"Get-AppxPackage OpenAI.CodexPrimaryRuntime* | Sort-Object {[version]$_.Version} -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1";
        var config=new ProcessStartInfo(ps,"-NoProfile -NonInteractive -Command \""+cmd+"\""){
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,WorkingDirectory=root};
        using(var p=Process.Start(config)) {
            node=p.StandardOutput.ReadToEnd().Trim();
            p.WaitForExit();
        }
        if(!File.Exists(node)) node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"nodejs\node.exe");
        if(!File.Exists(node))throw new FileNotFoundException();
        return node;
    }
    static int Main(string[] args) {
        Directory.SetCurrentDirectory(root);
        if(args.Length==1 && args[0]=="check") {
            Console.WriteLine(Active()?"active":"inactive");
            return File.Exists(Runtime())?0:1;
        }
        if(args.Length==1 && args[0]=="stop") {
            EventWaitHandle flag;
            if(!EventWaitHandle.TryOpenExisting(Name+"Stop",out flag))return 0;
            using(flag) flag.Set();
            for(int i=0;i<300;i++) {
                Mutex m;
                if(!Mutex.TryOpenExisting(Name,out m))return 0;
                m.Dispose();Thread.Sleep(100);
            }
            return 1;
        }
        bool first;
        using(var single=new Mutex(true,Name,out first)) {
            if(!first)return 0;
            using(var stop=new EventWaitHandle(false,EventResetMode.ManualReset,Name+"Stop")) {
                Process worker=null;
                string phase="";
                try {
                    while(!stop.WaitOne(0)) {
                        try {
                            if(worker!=null && worker.HasExited) {
                                int result=worker.ExitCode;
                                worker.Dispose();worker=null;
                                if(result==20 || result==21)break;
                                phase="retry";State(phase);stop.WaitOne(30000);continue;
                            }
                            if(Active()) {
                                if(worker==null) {
                                    var cfg=new ProcessStartInfo(Runtime(),"daily.cjs"){
                                        UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=root,RedirectStandardInput=true};
                                    if(stop.WaitOne(0))break;
                                    worker=Process.Start(cfg);
                                    phase="active";State(phase);
                                }
                            } else {
                                if(worker!=null) {
                                    worker.StandardInput.Close();worker.WaitForExit();
                                    worker.Dispose();worker=null;
                                }
                                if(phase!="standby"){phase="standby";State(phase);}
                            }
                        } catch(Exception) {phase="retry";State(phase);stop.WaitOne(30000);}
                        stop.WaitOne(5000);
                    }
                } finally {
                    if(worker!=null) {
                        if(!worker.HasExited){worker.StandardInput.Close();worker.WaitForExit();}
                        worker.Dispose();
                    }
                    State("stopped");
                }
            }
        }
        return 0;
    }
}
