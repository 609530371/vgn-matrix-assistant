'use strict'
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const {home,native,digest}=require('./storage.cjs')
const {hash}=require('./matrix.cjs')
const url='https://registry.npmjs.org/node-hid/-/node-hid-3.5.0.tgz'
const integrity='LUSXYpCX+FTm5RiNRpMT5ZV76cewjbda2zx+KL9zZ15FRLXaxl+R/S7VJjucnQJk8fNhgkb0XjTzKD1jOfgjtw=='
const exe=path.join(__dirname,'VgnDaily.exe')
const sys=path.join(process.env.SystemRoot||'C:\\Windows','System32')
function ps(script){
 return execFileSync(path.join(sys,'WindowsPowerShell','v1.0','powershell.exe'),
  ['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';"+script],
  {cwd:__dirname,windowsHide:true,timeout:100000,stdio:['ignore','pipe','pipe']})
}
function prepare(){
 if(process.platform!=='win32'||process.arch!=='x64'||Number(process.versions.node.split('.')[0])<22)throw Error('需要 Windows x64 和 Node.js 22 或 24 x64。')
 fs.mkdirSync(home,{recursive:true})
 if(!fs.existsSync(native)){
  console.log('正在从 npm 获取 node-hid 3.5.0 并验证完整性…')
  const pkg=path.join(home,'node-hid.tgz')
  ps("Invoke-WebRequest -UseBasicParsing -TimeoutSec 90 -Uri '"+url+"' -OutFile '.local\\node-hid.tgz'")
  if(createHash('sha512').update(fs.readFileSync(pkg)).digest('base64')!==integrity)throw Error('npm 包校验失败。')
  const data=execFileSync(path.join(sys,'tar.exe'),['-xOf',pkg,'package/prebuilds/HID-win32-x64/node-napi-v4.node'],{windowsHide:true})
  if(hash(data)!==digest)throw Error('通信组件校验失败。')
  fs.writeFileSync(native,data,{flag:'wx'})
  fs.unlinkSync(pkg)
 }
 if(hash(fs.readFileSync(native))!==digest)throw Error('通信组件校验失败，请重新解压到新目录。')
 if(!fs.existsSync(exe)){
  const csc=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
  const tmp=path.join(home,'build')
  fs.mkdirSync(tmp,{recursive:true})
  execFileSync(csc,['/nologo','/optimize+','/target:winexe','/out:VgnDaily.exe','VgnDaily.cs'],
   {cwd:__dirname,windowsHide:true,env:{...process.env,TEMP:tmp,TMP:tmp}})
 }
}
function autostart(enabled){
 const init="$file=Join-Path ([Environment]::GetFolderPath('Startup')) 'VGN Matrix Assistant.lnk';"+
  "$app=Join-Path (Get-Location).Path 'VgnDaily.exe';$s=(New-Object -ComObject WScript.Shell).CreateShortcut($file);"+
  "if((Test-Path -LiteralPath $file) -and $s.TargetPath -ne $app){throw 'another installation'};"
 ps(init+(enabled?"$s.TargetPath=$app;$s.WorkingDirectory=(Get-Location).Path;$s.Save()":
  "if(Test-Path -LiteralPath $file){Remove-Item -LiteralPath $file}"))
}
module.exports={prepare,exe,autostart}
