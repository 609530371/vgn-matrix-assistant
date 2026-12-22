'use strict'
const fs=require('node:fs'), path=require('node:path'), os=require('node:os')
const {Tail,Turn}=require('./events.cjs')
const {acquire,remove,lock,stop,status,device,original}=require('./storage.cjs')
const {icons,read,save}=require('./matrix.cjs')
const sessions=path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'sessions')
const pattern=/^\d{4}[\\/]\d\d[\\/]\d\d[\\/]rollout-[\dT-]+-[a-f\d-]{36}\.jsonl$/i
const limitWindow=300000

class Sessions {
 constructor(root,now){
  this.root=root;this.started=now;this.streams=new Map()
  this.dirty=new Set();this.rescan=0
 }
 mark(name){
  if(!name){this.rescan=0;return}
  if(pattern.test(name))this.dirty.add(name)
 }
 scan(now){
  if(!this.watcher){
   this.watcher=fs.watch(this.root,{recursive:true},(_,file)=>this.mark(file))
   this.watcher.on('error',()=>{this.close();this.rescan=0})
  }
  for(const f of fs.readdirSync(this.root,{recursive:true}))this.mark(f)
  this.rescan=now+30000
 }
 close(){this.watcher?.close();this.watcher=null}
 poll(now){
  if(now>=this.rescan)this.scan(now)
  for(const name of this.dirty){
   this.dirty.delete(name)
   const file=path.join(this.root,name)
   try {
    const stat=fs.statSync(file)
    let s=this.streams.get(name)
    if(!s || stat.size<s.tail.pos){
     if(stat.mtimeMs<now-600000)continue
     if(!fs.realpathSync(file).startsWith(fs.realpathSync(this.root)+path.sep))continue
     const tail=new Tail(file)
     // Bound the cost of resuming large transcripts. A partial JSON line is ignored.
     tail.pos=Math.max(0,stat.size-4*1024*1024)
     s={tail,turn:new Turn(),last:stat.mtimeMs}
     this.streams.set(name,s)
    }
    if(stat.size>s.tail.pos){
     s.last=now
     s.tail.poll(e=>{
      if(e.time>=this.started-3600000 && e.time<=now+10000)s.turn.consume(e)
     })
    }
   }catch(e){
    if(e.code==='ENOENT'){this.streams.delete(name);continue}
    this.dirty.add(name)
    throw e
   }
  }
  let busy=false,finished='idle',latest=0,wait=false,error=false,active=false
  for(const [name,s] of this.streams){
   if(now-s.last>1800000){this.streams.delete(name);continue}
   const t=s.turn, target=t.target(now)
   if(t.active)active=true
   if(target==='wait')wait=true
   if(target==='busy')busy=true
   if(target==='error')error=true
   if(!t.active && t.until>latest && t.until>=this.started+10000){
    latest=t.until;finished=target
   }
  }
  return wait?'wait':error?'error':busy?'busy':active?'idle':finished
 }
}

class Guard {
 constructor(times=[]){this.times=times.filter(Number.isFinite).slice(-12)}
 plan(now,target,screen){
  this.times=this.times.filter(t=>t>now-limitWindow && t<=now)
  const cooling=this.times.length>=11
  const next=cooling?'idle':target
  const blocked=this.times.length>=12 || now-(this.times.at(-1)??-Infinity)<6000
  return {next,change:!blocked && next!==screen,cooling}
 }
}

function apply(open,screen,target,beforeWrite){
 const d=open()
 try{
  const b=read(d)
  const current=Object.keys(icons).find(k=>icons[k].equals(b))
  if(!current || (screen && current!==screen && current!==target))throw Error('changed')
  if(!target || current===target)return current
  beforeWrite()
  save(d,icons[target])
  if(!read(d).equals(icons[target]))throw Error('verify')
  return target
 }finally{d.close()}
}

function main(){
 try{icons.restore=original();acquire()}catch{process.exitCode=21;return}
 const streams=new Sessions(sessions,Date.now())
 let prev={}
 try{prev=JSON.parse(fs.readFileSync(status,'utf8'))}catch{}
 const guard=new Guard(prev.recent || [])
 let screen=null,writes=0,phase='',retry=0,hold=false,writing=false,closed=false
 function record(next,force=false){
  if(next===phase&&!force)return
  const data={daily:true,mode:closed?'stopped':'running',phase:next,screen,writes,recent:guard.times,at:new Date().toISOString()}
  fs.writeFileSync(status+'.tmp',JSON.stringify(data,null,2)+'\n')
  fs.renameSync(status+'.tmp',status)
  phase=next
 }
 function show(target){
  writing=false
  try{
   const next=apply(device,screen,target,()=>{
    writing=true;guard.times.push(Date.now());record('正在应用',true)
   })
   if(writing)writes++
   screen=next;retry=0;return true
  }catch(e){
   // Do not retry a partial write, or overwrite a manual change.
   if(writing||e.message==='changed'||e.message.includes('未知图案')){
    hold=true;record(writing?'未能核对写入，请检查后重启助手':'用户更换了图案，已暂停')
   }else{retry=Date.now()+20000;record('等待键盘唤醒或重新连接')}
   return false
  }
 }
 let timer
 function shutdown(manual=false){
  if(closed)return
  closed=true;clearTimeout(timer);streams.close()
  try{
   if(!hold && screen && screen!=='idle' && guard.times.length<12)show('idle')
   record(hold?phase:screen==='idle'?'已恢复星光气泡':'未确认气泡，请检查连接',true)
  }finally{
   remove(lock);remove(stop);process.stdin.destroy();process.exitCode=manual?20:0
  }
 }
 function tick(){
  if(closed)return
  if(fs.existsSync(stop))return shutdown(true)
  timer=setTimeout(tick,750)
  if(hold)return
  const now=Date.now()
  let target='idle',missing=false
  try{target=streams.poll(now)}catch{missing=true;streams.rescan=now+10000}
  if(now<retry)return
  if(!screen && !show(null))return
  const plan=guard.plan(Date.now(),target,screen)
  if(plan.change&&!show(plan.next))return
  record(plan.cooling?'冷却中，自动恢复':missing?'等待本机会话':'联动中',plan.change)
 }
 process.stdin.once('end',()=>shutdown())
 process.stdin.on('error',()=>shutdown())
 process.stdin.resume()
 process.once('SIGINT',()=>shutdown(true))
 process.once('SIGTERM',()=>shutdown(true))
 tick()
}
module.exports={Sessions,Guard,apply}
if(require.main===module)main()
