'use strict'
const assert=require('node:assert/strict')
const {Sessions,Guard,apply}=require('./daily.cjs')
const {icons}=require('./matrix.cjs'), Fake=require('./fake-device.cjs')
const path=require('node:path'),fs=require('node:fs')
fs.mkdirSync(path.join(__dirname,".local"),{recursive:true})
const root=fs.mkdtempSync(path.join(__dirname,'.local','sample-'))
const now=Date.now()
const dir=path.join(root,'2026','09','17')
fs.mkdirSync(dir,{recursive:true})
const file=n=>path.join(dir,'rollout-2026-09-17T01-02-03-00000000-0000-0000-0000-00000000000'+n+'.jsonl')
const write=(n,type,time,fields={})=>fs.appendFileSync(file(n),JSON.stringify({timestamp:new Date(now+time).toISOString(),type:type==='function_call'?'response_item':'event_msg',payload:{type,...fields}})+'\n')
const s=new Sessions(root,now)
async function test(){
 write(1,'task_started',-18000)
 write(1,'task_complete',-1000)
 assert.equal(s.poll(now),'idle')
 write(2,'task_started',100)
 for(let i=0;!s.dirty.size && i<40;i++)await new Promise(r=>setTimeout(r,50))
 assert.ok(s.dirty.size)
 assert.equal(s.poll(now+5000),'idle')
 assert.equal(s.poll(now+13000),'busy')
 write(1,'task_started',14000)
 write(1,'function_call',15000,{name:'request_user_input_async',call_id:'call_0'})
 s.mark(path.relative(root,file(1)))
 assert.equal(s.poll(now+17000),'wait')
 write(1,'turn_aborted',17500);s.mark(path.relative(root,file(1)))
 assert.equal(s.poll(now+18000),'busy')
 write(2,'task_complete',19000);s.mark(path.relative(root,file(2)))
 assert.equal(s.poll(now+20000),'done')
 assert.equal(s.poll(now+30000),'idle')
 write(2,'task_started',3700000);s.mark(path.relative(root,file(2)))
 assert.equal(s.poll(now+3713000),'busy')
 const g=new Guard([])
 let state='idle',changes=0,cooled=false
 for(let i=0;i<7200000;i+=1000){
  const plan=g.plan(now+i,state==='idle'?'busy':'idle',state)
  if(plan.change){g.times.push(now+i);changes++;state=plan.next}
  assert.ok(g.times.length<=12)
  if(plan.cooling)cooled=true
 }
 assert.ok(cooled && changes>15)
 const d=new Fake();d.close=()=>{}
 d.slot[70]^=1
 const open=()=>d
 const {backup,original,matches}=require('./storage.cjs')
 const id={vendorId:0x391d,productId:0x2a04,usagePage:0xff60,usage:97}
 assert.ok(matches(id))
 for(const k of Object.keys(id))assert.ok(!matches({...id,[k]:id[k]+1}))
 backup(d,root);icons.restore=original(root)
 assert.deepEqual(icons.restore,d.slot)
 assert.throws(()=>backup(d,root))
 const fileName=path.join(root,fs.readdirSync(root).find(n=>n.endsWith('.bin')))
 fs.appendFileSync(fileName,'x')
 assert.throws(()=>original(root),/校验/)
 fs.unlinkSync(fileName)
 let writes=0
 const change=()=>writes++
 assert.equal(apply(open,null,null,change),'restore')
 assert.equal(apply(open,'restore','busy',change),'busy')
 assert.equal(apply(open,'busy','busy',change),'busy')
 assert.equal(apply(open,'busy','idle',change),'idle')
 assert.ok(d.slot.equals(icons.idle))
 assert.equal(apply(open,'idle','restore',change),'restore')
 assert.deepEqual(d.slot,icons.restore)
 d.slot[25]^=1
 assert.throws(()=>apply(open,'restore','busy',change),/changed/)
 assert.equal(writes,3)
 console.log('PASS: file events, concurrent sessions, 2h simulation, cooldown recovery, write check, idle restore, manual image protection')
}
test().finally(()=>{s.close();for(const n of [1,2])fs.rmSync(file(n),{force:true});for(const p of [dir,path.dirname(dir),path.dirname(path.dirname(dir)),root])fs.rmdirSync(p)})
