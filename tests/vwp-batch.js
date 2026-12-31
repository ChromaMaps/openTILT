'use strict'
const assert=require('node:assert/strict')
const {batch,sharedDatum}=require('../src/vwp-monitoring')
const profiles=['local','local','other'].map((datum,i)=>({serial:i<2?'S1':'S2',revision:String(i),method:'linear',datum}))
function row(i,day,linear,state='calculated',depth=1){
  return {r:{profile:i,time:'2026-01-0'+day},p:profiles[i],state,missing:[],actual:{linear,depth,elevation:10}}
}
const rows=[row(0,5,90,'held'),row(0,1,0),row(0,2,6),row(0,3,-5,'calculated',null),
  row(0,2,6,'repeat'),row(0,4,42,'reference'),row(1,1,11),row(2,1,8,'held')]
const all=batch(rows,profiles,[0,1,2,0])
assert.equal(all.length,3)
assert.equal(all[0].latest.time,'2026-01-03')
assert.deepEqual(all[0].stats.pressure,{n:3,min:-5,max:6,last:-5,prior:6,delta:-11})
assert.deepEqual(all[0].stats.depth,{n:2,min:1,max:1,last:null,prior:1,delta:null})
assert.deepEqual(all[0].counts,{held:1,repeat:1,reference:1})
assert.equal(all[1].stats.pressure.delta,null)
assert.equal(all[2].stats.pressure.min,null)
assert.equal(all[2].points.length,0)
assert.equal(sharedDatum(all.slice(0,2)),true)
assert.equal(sharedDatum(all),false)
assert.equal(sharedDatum([{p:{datum:''}}]),false)
const one=batch(rows,profiles,[0],'2026-01-02','2026-01-02')[0]
assert.equal(one.stats.pressure.n,1)
assert.equal(one.stats.pressure.prior,null)
assert.throws(()=>batch(rows,profiles,[]))
assert.throws(()=>batch(rows,profiles,[5]))
assert.throws(()=>batch(rows,profiles,[0],'2026-01-05','2026-01-02'))
console.log('Batch ranges, dates, gaps, missing levels, datum and revision isolation passed')
