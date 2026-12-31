'use strict'
const assert=require('node:assert/strict')
const api=require('../src/vwp-monitoring')
function row(time,state='calculated',profile=0){
  return {state,p:{unit:'B',method:'linear'},actual:{linear:20,depth:5,elevation:10},
    r:{time,profile,serial:'demo',tempC:8,reading:900,reference:{}},issues:[],missing:[]}
}
const a=row('2026-01-01 00:00:00'),b=row('2026-01-02 00:00:00','held'),c=row('2026-01-03')
const data=[c,b,a,row(a.r.time,'repeat'),row('2026-01-04','reference'),row('2026-01-05','calculated',1)]
const result=api.series(data,0)
assert.deepEqual(result.counts,{held:1,repeat:1,reference:1})
assert.deepEqual(result.points.map(p=>p.time),[a.r.time,c.r.time])
assert.ok(result.points[1].gap)
assert.equal(api.series(data,0,'2026-01-01','2026-01-01').points.length,1)
assert.throws(()=>api.series(data,0,'2026-01-02','2026-01-01'))
const sample={channelKey:'example',time:a.r.time,reading:900,tempC:8}
assert.deepEqual(api.evidence(data,[sample],'example'),[{profile:0,same:1,different:0}])
assert.deepEqual(api.evidence(data,[sample,sample],'example'),[])
assert.equal(api.evidence(data,[{...sample,tempC:7}],'example')[0].different,1)
assert.deepEqual(api.evidence(data,[sample],'other'),[])
const d=row(a.r.time,'calculated',1)
a.r.channel=d.r.channel='example'
api.diagnose([a,d])
assert.equal(a.state,'held')
assert.equal(d.state,'held')
assert.deepEqual(api.evidence([a,d],[sample],'example'),[])
const e=row('2026-01-06','held')
e.mismatch=true
Object.assign(e.p,{convention:'rst',initial:1000,a:0,b:-0.1,c:100,cf:0.1})
e.r.reference={linear:-10,polynomial:10}
api.diagnose([e])
assert.match(e.issues[0],/reversed linear/)
assert.equal(e.state,'held')
console.log('Monitoring reports, channel evidence and diagnostic holds passed')
