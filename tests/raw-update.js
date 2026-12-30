'use strict'
const assert=require('node:assert/strict')
const c=require('../src/core.js'),u=require('../src/raw-update.js')
const name='SAAV_900001_2_500.dat'
function parse(list){
 const p=c.parseAtlas3(list.map(i=>'"2025-01-01 00:00:0'+i+'",'+i+',500,1,0,0,0,'+i+',0,0.5,0,0,1,').join('\n'))
 p.adjustment='cyclical'
 return p
}
const p=parse([0,2]),h=c.atlasLog(name,p,'GT500')
c.applyAtlas(h,p,name,'GT500',[0,1])
h.header[1]='Synthetic'
h.geology=[{depth:0.3,description:'Sand'}]
h.atlasReview=[{stamp:'2025-01-01 00:00:03',why:'prior hold'}]
const logs=[{hole:h},{hole:structuredClone(h)}]
assert.equal(u.candidates(logs,name).length,2)
assert.equal(u.candidates(logs,'SAAV_900002_2_500.dat').length,0)
const input=parse([0,1,2,3,4])
const q=u.plan(h,input,name,[])
assert.deepEqual(q.append,[4])
assert.deepEqual(q.duplicates,[0,2])
assert.deepEqual(q.earlier,[1])
assert.deepEqual(q.blocked,[3])
const original=structuredClone(h)
const {next,added}=u.stage(h,input,name,[])
assert.deepEqual(h,original)
assert.equal(added.length,1)
assert.equal(next.surveys[0],h.surveys[0])
assert.equal(next.surveys[1],h.surveys[1])
assert.deepEqual(next.header,h.header)
assert.deepEqual(next.geology,h.geology)
assert.deepEqual(u.stage(next,input,name,[]).added,[])
assert.throws(()=>u.plan(h,parse([2,4]),name,[]),/original/i)
assert.throws(()=>u.plan(h,{...input,adjustment:'unadjusted'},name,[]),/adjustment/)
assert.throws(()=>u.plan(h,input,'SAAV_900002_2_500.dat',[]),/serial/)
const bad=structuredClone(input)
bad.datasets[2].x[1]+=1
const conflict=u.stage(h,bad,name,[])
assert.equal(conflict.reviewCount,1)
assert.deepEqual(conflict.next.surveys[1],h.surveys[1])
assert.equal(u.stage(conflict.next,bad,name,[]).reviewCount,0)
bad.datasets[0].x[1]+=1
assert.throws(()=>u.plan(h,bad,name,[]),/changed/)
console.log('Raw append, serial, earlier gap, holds, baseline, metadata and conflict checks passed.')
