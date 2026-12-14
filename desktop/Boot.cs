using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Diagnostics;
using System.Windows.Forms;
using System.Drawing;
[assembly:AssemblyTitle("衣序 YIXU")]
[assembly:AssemblyProduct("衣序 · 开源版")]
[assembly:AssemblyVersion("1.0.0.0")]
class Boot {
 [STAThread] static int Main(string[] args) {
  bool test=args.Length==1 && (args[0]=="--self-test"||args[0]=="--ui-test");
  Application.EnableVisualStyles();
  using(var mutex=new Mutex(false,@"Local\YixuOpen.Desktop.1"+(test?".test":""))){
   try {
    try{if(!mutex.WaitOne(0)){if(!test)MessageBox.Show("衣序已经打开，请切换到衣序窗口。","衣序");return 2;}}catch(AbandonedMutexException){}
    string home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"YixuOpen");
    if(test) home=Path.Combine(Path.GetTempPath(),"YixuOpenTest_"+Guid.NewGuid().ToString("N"));
    string app=Path.Combine(home,"app","VERSION_HASH");
    if(!File.Exists(Path.Combine(app,"ready"))){
     var temp=app;
     Directory.CreateDirectory(temp);
     Form splash=null;
     if(!test){
      splash=new Form{Text="衣序",Width=400,Height=172,StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.None,BackColor=Color.FromArgb(248,240,230)};
      splash.Controls.Add(new Label{Text="衣序   YIXU\r\n\r\n首次启动，正在准备衣橱…",Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,Font=new Font("Microsoft YaHei",14),ForeColor=Color.FromArgb(80,52,41)});
      splash.Show();Application.DoEvents();
     }
     using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip"))
     using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
      foreach(var e in zip.Entries){
       string f=Path.GetFullPath(Path.Combine(temp,e.FullName));
       if(!f.StartsWith(temp+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
       Directory.CreateDirectory(Path.GetDirectoryName(f));e.ExtractToFile(f,true);
       if(splash!=null)Application.DoEvents();
      }
     }
     File.WriteAllText(Path.Combine(temp,"ready"),"1");
     
     if(splash!=null)splash.Dispose();
    }
    var pi=new ProcessStartInfo(Path.Combine(app,"Wardrobe.exe"),test?args[0]:""){UseShellExecute=false,WorkingDirectory=app};
    pi.EnvironmentVariables["YIXU_HOME"]=home;
    using(var ui=Process.Start(pi)){ui.WaitForExit();return ui.ExitCode;}
   }catch(Exception e){if(test)File.WriteAllText(Path.Combine(Path.GetTempPath(),"YixuOpenBootError.txt"),e.ToString());else MessageBox.Show("无法启动衣序。\r\n"+e.Message,"衣序");return 1;}
  }
 }
}