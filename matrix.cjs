'use strict'
const assert=require('node:assert/strict')
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
function icon(points, color){
 const b=Buffer.alloc(165)
 b.set([0,1,10,0,7,0,7,24])
 for(const [x,y] of points)b.set(color,18+3*(7*y+x))
 return b
}
const icons={
 ...require("./themes.cjs"),
 wait:icon([[3,0],[2,1],[3,1],[4,1],[2,2],[3,2],[4,2],[3,3],[3,4],[3,6]],[230,76,0]),
 done:icon([[0,3],[1,4],[2,5],[3,4],[4,3],[5,2],[6,1]],[0,192,0]),
 error:icon([[1,1],[2,2],[3,3],[4,4],[5,5],[1,5],[2,4],[4,2],[5,1]],[192,0,0]),
}
function validate(header){
 const count=header.readUInt16BE()
 assert.ok(header.length===18 && count>=1 && count<=128 && header[2]>=1 && header[2]<=60 && header.subarray(3).equals(icons.idle.subarray(3,18)), "未知图案格式，请先在 VHUB 应用标准 7×7 图案")
}
const wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms)
function packets(cmd,param,data){
 const count=Math.max(1,Math.ceil(data.length/56))
 const reports=[]
 for(let i=0;i<count;i++){
  const q=Buffer.alloc(64),piece=data.slice(i*56,i*56+56)
  q.set([9,cmd,param,0,count,i,piece.length,...piece])
  if(cmd===12||cmd===140){q.writeUInt16BE(count,2);q.writeUInt16BE(i,4)}
  q[63]=255-(q.reduce((a,b)=>a+b,0)%256)
  reports.push(q)
 }
 return reports
}
function exchange(d,cmd,param,data){
 const parts=[]
 for(const q of packets(cmd,param,data)){
  d.write([...q])
  const end=Date.now()+2500
  for(;;){
   if(Date.now()>end)throw Error('Timeout cmd '+cmd+' part '+q[5])
   const r=Buffer.from(d.readTimeout(180))
   if(r.length!==64||!r.subarray(0,3).equals(q.subarray(0,3))||r[4]!==q[4]||r[5]!==q[5])continue
   // Start ACK has a different body from the request. Validate its header and verify the full frame after End.
   if(cmd===13||cmd===12){
    assert.ok(r.subarray(0,7).equals(q.subarray(0,7)),'Incorrect ACK header')
    if(cmd!==13||data[0]!==67) assert.equal(r.reduce((a,b)=>a+b,0)&255,255,'ACK checksum')
    break
   }
   if((r.reduce((a,b)=>a+b,0)&255)!==255||r[6]>56)throw Error('Invalid response')
   parts.push(r.subarray(7,7+r[6]));break
  }
 }
 return Buffer.concat(parts)
}
function read(d){
 const size=(n,i=0)=>exchange(d,141,6,[67,0,n,i]).readUInt32BE()
 assert.ok(size(0)>=18)
 const header=exchange(d,140,0,Buffer.alloc(18))
 validate(header)
 const count=header.readUInt16BE()
 const chunks=[]
 for(let i=0;i<count;i++){
  const length=i===0?165:147
  assert.equal(size(count,i),length)
  const chunk=exchange(d,140,0,Buffer.alloc(length))
  assert.equal(chunk.length,length)
  if(i===0)assert.ok(chunk.subarray(0,18).equals(header),'图案在读取时变更')
  chunks.push(chunk)
 }
 return Buffer.concat(chunks)
}
function commands(buf){
 validate(buf.subarray(0,18))
 const count=buf.readUInt16BE()
 assert.equal(buf.length,18+147*count)
 const parts=[]
 for(let i=0;i<count;i++){
  parts.push([13,6,[67,0,count,i]])
  parts.push([12,0,buf.subarray(i===0?0:18+147*i,18+147*(i+1))])
 }
 parts.push([13,6,[3,0,count]])
 return parts
}
function save(d,buf){
 const parts=commands(buf),end=parts.pop()
 try{
  for(const cmd of parts)exchange(d,...cmd)
 }finally{
  exchange(d,...end)
 }
 wait(600)
}

module.exports={hash,icons,read,commands,save}
