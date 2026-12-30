'use strict'
const assert=require('node:assert/strict')
const {settingsText,checkBase}=require('../src/raw/profiles.cjs')
const {settings}=require('../src/raw/history.cjs')
for(const mode of ['cyclical','unadjusted']){
 const info=settingsText(900001,'0',mode)
 assert.deepEqual(settings(info,900001),{cyclical:mode==='cyclical',azimuth:0,reference:'FAR',vertical:true})
 assert.throws(()=>settings(info,900002))
}
for(const a of ['',-1,360,Infinity,NaN])assert.throws(()=>settingsText(900001,a,'unadjusted'))
assert.throws(()=>settingsText(900001,0,'unknown'))
const stamp='2025-05-01 12:30:00',data=[1,2,3,4,5,6,7,8],saved={stamp,data}
const input={records:new Map(),holds:[],conflicts:new Set()}
assert.equal(checkBase(input,saved,2),false)
input.records.set(stamp,{data:Float64Array.from(data)})
assert.equal(checkBase(input,saved,2),true)
assert.throws(()=>checkBase(input,saved,3))
input.records.get(stamp).data[1]++
assert.throws(()=>checkBase(input,saved,2),/changed/)
input.records.clear()
input.conflicts.add(stamp)
assert.throws(()=>checkBase(input,saved,2),/disputed/)
input.conflicts.clear()
input.holds.push({stamp})
assert.throws(()=>checkBase(input,saved,2),/disputed/)
console.log('Saved installation, baseline identity, conflicts and adjustment checks passed.')
