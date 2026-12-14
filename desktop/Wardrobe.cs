using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Drawing;
using System.Net;
class Studio {
 static readonly string root=AppDomain.CurrentDomain.BaseDirectory, home=Environment.GetEnvironmentVariable("YIXU_HOME");
 static readonly string token=Guid.NewGuid().ToString("N")+Guid.NewGuid().ToString("N");
 static string endpoint;
 static Process backend;
 static bool test,uiTest; static readonly string launch=Guid.NewGuid().ToString("N");
 static int result=1;
 static void Report(string line){if(test)File.AppendAllText(Path.Combine(Path.GetTempPath(),"YixuOpen-"+(uiTest?"ui":"self")+".txt"),line+Environment.NewLine);}
 static string Get(string path,bool signed=true){
  var req=(HttpWebRequest)WebRequest.Create(endpoint+path);req.Proxy=null;req.Timeout=3500;
  if(signed)req.Headers["X-Yixu-Session"]=token;
  using(var res=req.GetResponse())using(var r=new StreamReader(res.GetResponseStream()))return r.ReadToEnd();
 }
 static void StartServer(){
  var pi=new ProcessStartInfo(Path.Combine(root,"node.exe"),"--preserve-symlinks-main --preserve-symlinks server/server.mjs"){
    UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=root,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true};
  pi.StandardErrorEncoding=System.Text.Encoding.UTF8;
  var env=pi.EnvironmentVariables;
  env["PORT"]=test?"0":"18764";env["YIXU_SESSION"]=token;env["YIXU_LAUNCH"]=launch;
  // Read only the current user's desktop settings. Never inherit project API keys.
  foreach(var name in new[]{"NODE_OPTIONS","NODE_PATH","ZHIPU_API_KEY","DASHSCOPE_API_KEY","DASHSCOPE_BASE_URL","RECOMMEND_MODEL","TRYON_MODEL","AVATAR_MODEL","OUTFIT_VISION_MODEL","TRYON_PROVIDER","TRYON_DAILY_LIMIT","CLIP_PYTHON"})env.Remove(name);
  env["PYTHONUTF8"]="1";
  string settings=Path.Combine(home,"settings.env");
  env["YIXU_ENV"]=settings;
  if(!test&&!File.Exists(settings))File.Copy(Path.Combine(root,"settings.example"),settings);
  var ready=new ManualResetEventSlim(false);
  backend=new Process{StartInfo=pi};
  backend.OutputDataReceived+=(o,e)=>{if(e.Data!=null&&e.Data.StartsWith("YIXU_PORT=")){endpoint="http://127.0.0.1:"+int.Parse(e.Data.Substring(10));ready.Set();}};
  backend.ErrorDataReceived+=(o,e)=>{if(test&&e.Data!=null)Report(e.Data);};
  backend.Start();backend.BeginOutputReadLine();backend.BeginErrorReadLine();
  if(!ready.Wait(12000))throw new Exception("本地服务未能就绪。请检查 18764 端口是否被占用。");
  if(!Get("/api/health").Contains("\"tryon\""))throw new Exception("本地服务响应异常。");
 }

 static void TestLaunch(){
  var cookies=new CookieContainer();
  var req=(HttpWebRequest)WebRequest.Create(endpoint+"/open/"+launch);
  req.Proxy=null; req.Timeout=5000; req.CookieContainer=cookies;
  using(var response=(HttpWebResponse)req.GetResponse()){
   if(response.StatusCode!=HttpStatusCode.OK || response.ResponseUri.AbsolutePath!="/yixu-offline.html")
    throw new Exception("Window launch failed");
  }
  try{Get("/open/"+launch,false);throw new Exception("launch link reused");}
  catch(WebException e){if(((HttpWebResponse)e.Response).StatusCode!=HttpStatusCode.Forbidden)throw;}
  Report("Login cookie accepted; reused link blocked");
 }
 static int Window(){
  string exe=null;
  foreach(var path in new[]{@"Google\Chrome\Application\chrome.exe",@"Microsoft\Edge\Application\msedge.exe"})
   foreach(var target in new[]{Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.ProgramFilesX86,Environment.SpecialFolder.LocalApplicationData}){
    var file=Path.Combine(Environment.GetFolderPath(target),path);if(exe==null&&File.Exists(file))exe=file;
   }
  if(exe==null)throw new Exception("请先安装 Microsoft Edge 或 Google Chrome。");
  var url=endpoint+"/open/"+launch;
  string args="--user-data-dir=\""+Path.Combine(home,"Profile")+"\" --no-first-run --no-default-browser-check --disable-background-mode --disable-background-networking --disable-sync --disable-component-update --disable-features=msEdgeFirstRunExperience,msEdgeStartupBoost --window-size=1420,920 ";
  args+=uiTest?"--headless=new --disable-gpu --dump-dom --virtual-time-budget=10000 "+url:"--app="+url;
  var pi=new ProcessStartInfo(exe,args){UseShellExecute=false,RedirectStandardOutput=uiTest,CreateNoWindow=uiTest};
  using(var child=Process.Start(pi)){
   if(uiTest){
    var html=child.StandardOutput.ReadToEnd();
    Report("HTML length "+html.Length+" form="+html.Contains("id=\"recommend\"")+" cards="+html.Contains("wear-guide")+" nav="+html.Contains("nav-link"));
    return html.Contains("id=\"recommend\"")&&html.Contains("nav-link")?0:1;
   }
   child.WaitForExit();
   if(child.ExitCode!=0)throw new Exception("独立窗口未正常启动或已意外关闭。请确认 Chrome 或 Edge 可用，重新打开衣序。");return 0;
  }
 }
 [STAThread] static int Main(string[] args){
  test=args.Length>0;uiTest=test&&args[0]=="--ui-test";
  try{
   if(test)Report(home);
   StartServer();
   if(test&&!uiTest){
    Report(Get("/api/health"));Report("page="+Get("/yixu-offline.html").Length+" gallery="+Get("/api/inspiration").Length);
    try{Get("/api/health",false);throw new Exception("unsigned request accepted");}catch(WebException e){if(((HttpWebResponse)e.Response).StatusCode!=HttpStatusCode.Forbidden)throw;}
    TestLaunch();Report("PASS");result=0;
   }else result=Window();
  }catch(Exception ex){result=1;if(test)Report(ex.ToString());else MessageBox.Show(ex.Message,"衣序开源版 · 启动失败");}
  finally{if(backend!=null){try{backend.StandardInput.Close();if(!backend.WaitForExit(2500))backend.Kill();}catch{}backend.Dispose();}}
  return result;
 }
}
