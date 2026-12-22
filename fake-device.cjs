const assert=require('node:assert/strict')
const {icons}=require('./matrix.cjs')
class Fake {
 constructor(){ this.slot=Buffer.from(icons.done); this.changes=0 }
 write(data){
  const r=Buffer.from(data)
  assert.equal(r.length,64)
  assert.equal(data.reduce((a,b)=>a+b,0)&255,255)
  const cmd=r[1],pos=r[5]*56
  if(cmd===141){
   this.meta=r[9]===0;this.frame=r[10]
   r.writeUInt32BE(this.frame===0?165:147,7)
  }else if(cmd===140){
   assert.equal(r[3],this.meta?1:3)
   const offset=this.frame===0?0:18+147*this.frame;this.slot.copy(r,7,offset+pos,offset+pos+r[6])
  }else if(cmd===13 && r[7]===67){
   this.frame=r[10];if(this.frame===0)this.next=Buffer.alloc(18+147*r[9])
   r[7]=0
   this.response=r
   return
  }else if(cmd===12){
   r.copy(this.next,pos+(this.frame===0?0:18+147*this.frame),7,7+r[6])
  }else if(cmd===13 && r[7]===3){
   this.changes++
   this.slot=this.next
  }else throw Error('unexpected')
  r[63]=255-(r.subarray(0,63).reduce((a,b)=>a+b,0)&255)
  this.response=r
 }
 readTimeout(){return this.response}
}

module.exports=Fake
