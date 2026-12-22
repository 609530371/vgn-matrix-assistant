'use strict'
// Render directly from the two RGB888 animation payloads, without opening the keyboard.
const fs=require('node:fs')
const {icons:{idle,busy,wait,done,error}}=require('./matrix.cjs')
const assert=require('node:assert/strict')
let W,H=208,parts=[],images
function bytes(...x){parts.push(Buffer.from(x))}
function u16(n){return [n&255,n>>8]}
function string(x){parts.push(Buffer.from(x,'ascii'))}
function render(time){
 const pal=[],ids=new Map(),pixels=Buffer.alloc(W*H)
 function rgb(...c){
  const key=c.join(',')
  if(!ids.has(key)){ids.set(key,pal.length/3);pal.push(...c)}
  return ids.get(key)
 }
 const base=[13,17,25]
 const bg=rgb(...base),rim=rgb(47,57,70),pad=rgb(26,33,44)
 function rounded(x,y,w,h,r,index){
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const dx=Math.max(r-i,0,i-w+1+r),dy=Math.max(r-j,0,j-h+1+r)
   if(dx*dx+dy*dy<=(r+.25)**2)pixels[(y+j)*W+x+i]=index
  }
 }
 for(const [k,buf] of images.entries()){
  const x0=11+206*k,y0=11,frame=Math.floor(time*buf[2]/30)%buf.readUInt16BE()
  rounded(x0,y0,186,186,22,rim)
  rounded(x0+1,y0+1,184,184,21,bg)
  for(let i=0;i<49;i++){
   const start=18+frame*147+3*i,x=x0+13+(i%7)*23,y=y0+13+Math.floor(i/7)*23
   const c=[...buf.slice(start,start+3)]
   if(Math.max(...c)===0){rounded(x+1,y+1,18,18,4,pad);continue}
   const mix=(f)=>rgb(...c.map((v,i)=>Math.round(base[i]*(1-f)+v*f)))
   rounded(x-2,y-2,24,24,7,mix(.10));rounded(x,y,20,20,5,mix(.24))
   rounded(x+1,y+1,18,18,4,mix(.92));rounded(x+2,y+2,16,16,3,mix(1))
  }
 }
 assert.ok(pal.length<=768)
 return [pixels,Buffer.concat([Buffer.from(pal),Buffer.alloc(768-pal.length)])]
}
function encode(pixels){
 let a=[],bits=0,n=0
 function emit(code){
  bits|=code<<n;n+=9
  while(n>=8){a.push(bits&255);bits>>>=8;n-=8}
 }
 let d=new Map(),next=258,head=pixels[0]
 emit(256)
 for(const col of pixels.subarray(1)){
  const key=head*256+col
  if(d.has(key)){head=d.get(key);continue}
  emit(head)
  if(next>=510){emit(256);next=258;d.clear()}else d.set(key,next++)
  head=col
 }
 emit(head);emit(257)
 if(n)a.push(bits)
 bytes(8)
 for(let i=0;i<a.length;i+=255){
  const block=a.slice(i,i+255);bytes(block.length,...block)
 }
 bytes(0)
}
function gif(name,list,times){
images=list;W=list.length*206+2;parts=[]
string('GIF89a');bytes(...u16(W),...u16(H),0x70,0,0,0x21,0xff,11);string('NETSCAPE2.0');bytes(3,1,0,0,0)
const frames=times
for(let i=0;i<frames.length-1;i++){
 const [pixels,pal]=render(frames[i])
 const delay=Math.round(frames[i+1]*10/3)-Math.round(frames[i]*10/3)
 bytes(33,249,4,4,...u16(delay),0,0,44,0,0,0,0,...u16(W),...u16(H),135)
 parts.push(pal);encode(pixels)
}
bytes(59);fs.writeFileSync(__dirname+'/'+name,Buffer.concat(parts))
}
gif('idle-work.gif',[idle,busy],Array.from({length:121},(_,t)=>t).filter(t=>t%3===0||t%10===0))
gif('alerts.gif',[wait,done,error],[0,30])
