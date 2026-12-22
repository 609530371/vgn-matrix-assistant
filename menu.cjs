'use strict'
const fs=require('node:fs'),{execFileSync,spawn}=require('node:child_process')
const {createInterface}=require('node:readline/promises')
const {setTimeout:delay}=require('node:timers/promises')
const {home,device,backup,original,backups,running,status}=require('./storage.cjs')
const {prepare,exe,autostart}=require('./setup.cjs')
const {icons,read}=require('./matrix.cjs')
const {apply}=require('./daily.cjs')
const states={busy:'双环流水灯',wait:'等待回复',done:'完成',error:'错误',idle:'星光气泡',restore:'备份原图',singleRing:'单环'}
function connected(fn){
 const d=device()
 try{return fn(d)}finally{d.close()}
}
function show(){
 const state=fs.existsSync('launcher.state')?fs.readFileSync('launcher.state','ascii'):'stopped'
 const current=fs.existsSync(status)?JSON.parse(fs.readFileSync(status,'utf8')):{}
 console.log('启动器',({active:'已检测到 Codex',standby:'等待 Codex',retry:'等待重试',stopped:'已停止'})[state])
 console.log('联动进程',running()?'运行中':'未运行','  原图备份',backups().length,'份')
 if(current.at)console.log('上次记录',new Date(current.at).toLocaleString(),current.phase,states[current.screen]||'', '本次应用',current.writes,'次')
}
function stop(){
 if(fs.existsSync(exe)&&fs.existsSync('launcher.state'))execFileSync(exe,['stop'],{windowsHide:true,timeout:35000})
 if(running())throw Error('助手仍在运行，请稍后重试。')
}
async function menu(){
 process.chdir(__dirname)
 fs.mkdirSync(home,{recursive:true})
 const rl=createInterface({input:process.stdin,output:process.stdout})
 const consent=async text=>(await rl.question(text+' 输入 YES 继续，其他输入取消 > ')).trim()==='YES'
 try{
  console.log('\nVGN Matrix Assistant  v1.0.0   ·   Windows x64')
  console.log('仅适用于 V98 Pro V4 1K 的 2.4G 接收器。仅连接这一把键盘，关闭 VHUB 编辑器。')
  console.log('助手会将状态图案保存到设备，存储寿命未知。请保留整个 .local 目录。')
  for(;;){
   console.log('\n1  安装组件并只读检查键盘    2  备份并启动联动\n3  查看状态                  4  停止联动\n5  停止并恢复原图            6  启用登录自启\n7  取消登录自启              0  退出菜单（不停止后台）')
   const option=(await rl.question('选择 > ')).trim()
   try{
    if(option==='0')return
    if(option==='3'){show();continue}
    if(option==='7'){autostart(false);console.log('已取消登录自启。');continue}
    if(option==='4'){stop();show();continue}
    if(option==='6'){
     original()
     if(!fs.existsSync(exe))throw Error('请先选择 1 和 2。')
     if(await consent('登录本账户时自动等待 Codex 并联动。')){autostart(true);console.log('已添加当前用户启动快捷方式。')}
     continue
    }
    if(option==='5'){
     icons.restore=original()
     if(!await consent('将停止联动并把本目录备份的图案写回键盘。'))continue
     stop()
     const target=apply(device,null,'restore',()=>{})
     if(target==='restore')console.log('键盘图案与备份一致。若要永久停用，请另选 7。')
     continue
    }
    if(!['1','2'].includes(option))continue
    if(running())throw Error('助手已在运行，请选择 3 查看，或先用 4 停止。')
    prepare()
    if(option==='1'){
     const b=connected(read)
     console.log('匹配到一个接收器，7×7 图案读取成功。',b.readUInt16BE(),'帧，',b[2],'fps。未写入键盘。')
     continue
    }
    if(!await consent('请确认型号。将备份原图、本地读取 Codex 会话事件，并随状态切换应用图案。'))continue
    connected(d=>{
     icons.restore=backups().length?original():backup(d)
     const b=read(d)
     if(!Object.values(icons).some(v=>v.equals(b)))throw Error('图案已改变，已保留原图。请按 README 处理。')
    })
    const p=spawn(exe,[],{cwd:__dirname,stdio:'ignore',windowsHide:true,detached:true})
    await new Promise((resolve,reject)=>{p.once('spawn',resolve);p.once('error',reject)})
    p.unref()
    await delay(5000)
    if(p.exitCode!==null)console.log('启动器已退出，请检查是否已运行其他副本。')
    show()
   }catch(e){
    console.error(e.message==='changed'?'已保留手动图案，未覆盖。':e.message.slice(0,220))
    console.error('检查键盘是否已唤醒，确认接收器、图案格式与组件安装。详见 README。')
   }
  }
 }finally{rl.close()}
}
menu().catch(e=>{console.error(e.message);process.exitCode=1})
