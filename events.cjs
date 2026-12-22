'use strict'
const fs = require('node:fs')
const events = new Set(['task_started','task_complete','turn_aborted','turn_failed','task_failed','error'])
// Never log a raw event, user text, model output or tool arguments.
function metadata(line){
 if(!line.includes('"event_msg"')&&!line.includes('"response_item"'))return
 if(!/task_started|task_complete|turn_aborted|task_failed|turn_failed|request_user_input|send_user_message_question_reply|"error"/.test(line))return
 let v
 try{v=JSON.parse(line)}catch{return}
 const p=v.payload
 if(!p)return
 const time=Date.parse(v.timestamp)
 if(!Number.isFinite(time))return
 if(v.type==='event_msg'&&events.has(p.type)){
  if(p.type==='error'&&p.will_retry)return
  return {kind:p.type,id:p.turn_id,time,failed:['failed','error'].includes(p.status),cancelled:['cancelled','aborted','interrupted'].includes(p.status)}
 }
 if(v.type!=='response_item')return
 if(p.type==='function_call'&&['request_user_input_async','request_user_input'].includes(p.name)&&p.call_id)
  return {kind:'ask',id:p.call_id,time}
 if(p.type==='message'&&p.role==='user'){
  const text=p.content?.[0]?.text
  if(typeof text==='string'&&text.startsWith('<send_user_message_question_reply>')){
   const id=text.match(/call_[\w-]+/)?.[0]
   if(id)return {kind:'reply',id,time}
  }
 }
}
class Tail {
 constructor(file){this.file=file;this.pos=0;this.rest=Buffer.alloc(0)}
 poll(callback){
  const fd=fs.openSync(this.file,'r')
  try{
   const size=fs.fstatSync(fd).size
   if(size<this.pos)throw Error('Rollout replaced')
   while(this.pos<size){
    const b=Buffer.alloc(Math.min(size-this.pos,262144))
    const n=fs.readSync(fd,b,0,b.length,this.pos)
    if(!n)break
    this.pos+=n
    const data=Buffer.concat([this.rest,b.subarray(0,n)])
    let start=0,i
    while((i=data.indexOf(10,start))!==-1){
     const ev=metadata(data.toString('utf8',start,i))
     if(ev)callback(ev)
     start=i+1
    }
    this.rest=Buffer.from(data.subarray(start))
    if(this.rest.length>32*1024*1024)throw Error('Oversized event')
   }
  }finally{fs.closeSync(fd)}
 }
}
class Turn {
 constructor(){this.active=false;this.pending=new Set();this.outcome='idle';this.until=0}
 consume(e){
  if(e.kind==='task_started'){
   this.active=true;this.id=e.id;this.start=e.time;this.pending.clear()
   this.waitSince=0;this.until=0;this.failed=false;this.outcome='idle'
   return
  }
  if(!this.active)return
  if(e.kind==='ask'){if(!this.pending.size)this.waitSince=e.time;this.pending.add(e.id);return}
  if(e.kind==='reply'){this.pending.delete(e.id);return}
  if(e.id&&this.id&&e.id!==this.id)return
  if(e.kind==='error'){
   this.failed=true
   this.errorAt=e.time
   return
  }
  if(!['task_complete','task_failed','turn_failed','turn_aborted'].includes(e.kind))return
  this.active=false;this.pending.clear()
  const cancelled=e.kind==='turn_aborted'||e.cancelled
  const failure=e.failed||e.kind==='task_failed'||e.kind==='turn_failed'
  this.outcome=cancelled?'idle':failure?'error':'done'
  this.until=e.time+10000
 }
 target(now){
  if(!this.active)return now<this.until?this.outcome:'idle'
  if(this.failed&&now-this.errorAt>=4500)return now-this.errorAt<16000?'error':'idle'
  if(this.pending.size&&now-this.waitSince>=1200)return 'wait'
  return now-this.start>=12000?'busy':'idle'
 }
}
module.exports={metadata,Tail,Turn}
