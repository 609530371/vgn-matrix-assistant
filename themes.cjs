'use strict'
const assert=require('node:assert/strict')
function animation(count,fps,paint){
 const img=Buffer.alloc(18+147*count)
 img.writeUInt16BE(count);img[2]=fps;img.writeUInt16BE(7,3);img.writeUInt16BE(7,5);img[7]=24
 for(let f=0;f<count;f++){
  paint(f,(x,y,rgb)=>{
   assert.ok(x>=0&&x<7&&y>=0&&y<7&&rgb.length===3)
   img.set(rgb,18+147*f+3*(7*y+x))
  })
 }
 return img
}
// Rounded speech bubble, a slow breath, a single blink and a warm four-point glint.
const idle=animation(12,3,(f,put)=>{
 const breath=0.82-0.18*Math.cos(f*Math.PI/6)
 const outline=['.#####.','#.....#','#.....#','#.....#','#.....#','.#####.','.#.....']
 outline.forEach((line,y)=>[...line].forEach((cell,x)=>{
  if(cell!=='#')return
  const k=(x+2*y)/16
  put(x,y,[4,Math.round((165-65*k)*breath),Math.round((104+63*k)*breath)])
 }))
 const eye=[148,253,225]
 for(const x of [2,4]){
  if(f!==9)put(x,2,eye)
  put(x,3,f===9?[84,217,186]:[66,211,184])
 }
 if(f===9){put(1,3,[84,217,186]);put(5,3,[84,217,186])}
 if(f>=3&&f<=7){
  const i=f-3, light=[0,55,135,55,0][i]
  if(light)for(const [x,y] of [[5,0],[4,1],[6,1],[5,2]])put(x,y,[light,Math.round(light*.60),7])
  put(5,1,[[60,34,3],[212,140,30],[255,241,143],[212,140,30],[60,34,3]][i])
 }
})
// Twenty positions, two diametrically opposed comet heads. Half a lap is a full loop.
const orbit=[[1,0],[2,0],[3,0],[4,0],[5,0],[6,1],[6,2],[6,3],[6,4],[6,5],
 [5,6],[4,6],[3,6],[2,6],[1,6],[0,5],[0,4],[0,3],[0,2],[0,1]]
const tail=[[184,255,251],[30,246,219],[0,187,211],[0,111,223],[19,60,173],[38,29,114],[24,14,63],[8,6,22],[0,0,0],[0,0,0]]
function outer(f,put){
 orbit.forEach(([x,y],i)=>put(x,y,tail[(f+22-i)%10]))
}
// Recognize the original one-ring image if it is still in the device slot.
const singleRing=animation(10,10,outer)
// A dark moat separates the two rings. The 3x3 core runs counterclockwise.
const core=[[4,3],[4,2],[3,2],[2,2],[2,3],[2,4],[3,4],[4,4]]
const violet=[[255,119,215],[157,35,247],[53,12,132],[0,0,0]]
const busy=animation(10,10,(f,put)=>{
 outer(f,put)
 // Cross-fade the inner heads over four LEDs in ten frames, including the wrap.
 core.forEach(([x,y],i)=>{
  const phase=(4*f+80-10*i)%40
  const k=Math.floor(phase/10),t=phase%10/10
  put(x,y,violet[k].map((a,ch)=>Math.round((1-t)*a+t*violet[(k+1)%4][ch])))
 })
})
module.exports={idle,busy,singleRing}
