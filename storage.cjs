'use strict'
const fs=require('node:fs'), path=require('node:path')
const {read,hash,commands}=require('./matrix.cjs')
const home=path.join(__dirname,'.local')
const lock=path.join(home,'worker.pid'),stop=path.join(home,'stop.request'),status=path.join(home,'status.json')
const native=path.join(home,'node-napi-v4.node')
const digest='f968f970b390dd00796d31b8631e730c54d8540cc45e53f6982692c3f9c8abd0'
const remove=f=>fs.rmSync(f,{force:true})
function running(){
 if(!fs.existsSync(lock))return false
 const pid=Number(fs.readFileSync(lock,'utf8'))
 if(!Number.isSafeInteger(pid)||pid<1)return true
 try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}
}
function acquire(){
 if(running())throw Error('助手正在运行，请先停止。')
 remove(lock)
 fs.writeFileSync(lock,String(process.pid),{flag:'wx'})
}
function matches(d){
 return d.vendorId===0x391d && d.productId===0x2a04 && d.usagePage===0xff60 && d.usage===97
}
function device(){
 if(!fs.existsSync(native)||hash(fs.readFileSync(native))!==digest)throw Error('请先运行 Start.cmd 选 1，安装并检查通信组件。')
 const hid=require(native)
 const list=hid.devices().filter(matches)
 if(list.length!==1)throw Error('需要且仅允许连接一个匹配的 V98 Pro V4 1K 接收器。')
 return new hid.HID(list[0].path)
}
function backups(dir=home){
 return fs.readdirSync(dir).filter(n=>n.startsWith('original-')&&n.endsWith('.bin'))
}
function original(dir=home){
 const files=backups(dir)
 if(files.length!==1)throw Error('请检查 .local 中的原图备份，需要且只能有一份。')
 const buf=fs.readFileSync(path.join(dir,files[0]))
 if(files[0]!=='original-'+hash(buf)+'.bin')throw Error('备份校验失败，已停止。')
 commands(buf)
 return buf
}
function backup(d,dir=home){
 if(backups(dir).length)throw Error('已保留原图，禁止覆盖。')
 const buf=read(d)
 if(!buf.equals(read(d)))throw Error('图案发生变化，请关闭 VHUB 编辑器后重试。')
 fs.writeFileSync(path.join(dir,'original-'+hash(buf)+'.bin'),buf,{flag:'wx',flush:true})
 if(!original(dir).equals(buf))throw Error('无法核对原图。')
 return buf
}
module.exports={home,lock,stop,status,remove,running,acquire,device,matches,backup,backups,original,native,digest}
