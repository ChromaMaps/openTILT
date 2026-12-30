'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const {catalog,describe,inspect,examine}=require('../src/raw/library.cjs')
const src=fs.readFileSync(require.resolve('../src/raw/demo.js'),'utf8').split('const demoInfo')[0]
const {name,meta}=vm.runInNewContext(src+';({name,meta})')
const f={name,text:async()=>meta,kind:'file'}
async function test(){
 const missing='SAAV_900003_2_500.cal'
 const {list,total,matched}=await catalog(null,[f,{name:'other.cal'}],[name,missing])
 assert.equal(total,2)
 assert.equal(matched,1)
 assert.equal(describe(list[1]).status,'Missing')
 assert.equal((await inspect(list[0],meta)).status,'Matches saved')
 assert.equal((await inspect(list[0],meta+'\n')).status,'Changed')
 assert.match((await inspect(list[0],meta.replace('gains 5','gains 4'))).note,/Changed fields/)
 const dir={values:()=>[f],getDirectoryHandle:async()=>({values:()=>[f]})}
 const dup=(await catalog(dir,[],[])).list[0]
 assert.equal((await inspect(dup)).status,'Duplicate')
 const bad={...f,text:async()=>'invalid'}
 const batch=[]
 await examine((await catalog(null,[bad],[])).list,{all:true},m=>batch.push(m))
 assert.equal(batch[0].batch[0].status,'Blocked')
 assert.equal(batch[1].finished,1)
 console.log('Calibration library checks passed')
}
test().catch(e=>{console.error(e);process.exitCode=1})
