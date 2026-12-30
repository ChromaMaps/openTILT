'use strict'
const assert=require('node:assert/strict')
const c=require('../src/core')
const {dtPrecisionReview}=require('../tools/audit-dt.cjs')
const raw=['2025-01-01 12:00:00','2025-01-01 12:02:00','2025-01-01 12:04:00'].map((t,i)=>
 '"'+t+'",'+i+',500,1,0,0,0,'+(i*8.83)+','+(i*2.67)+',0.5,'+(i*15.77)+','+(i*3.19)+',1,').join('\n')
const p=c.parseAtlas3(raw),name='SAAV_900001_2_500.dat',h=c.atlasLog(name,p,'GT500')
c.applyAtlas(h,p,name,'GT500',[0,1,2])
h.dtPrecision='classic'
const base=h.surveys[0],opt={native:true,corr:true}
const t=c.dtTable(h,base,opt,h.surveys,[[0,1]],.001)
const before=JSON.stringify(t)
const marks=dtPrecisionReview(h,t,base,opt,.001,true)
assert.equal(marks.length,1)
assert.equal(marks[0].ra.length,3)
assert.equal(marks[0].ra[0],false)
assert(Object.values(marks[0]).some(v=>v.some(Boolean)))
assert.equal(JSON.stringify(t),before)
assert.deepEqual(dtPrecisionReview(h,t,base,{...opt,sourceClock:true},.001,true),[])
assert.deepEqual(dtPrecisionReview(h,t,base,opt,168,true),[])

const {coverage,inventory,benchmark}=require('../tools/audit-raw.cjs')
const {settingsText}=require('../src/raw/profiles.cjs')
const settings=settingsText(900001,0,'cyclical')
const flags=['Antirot','Bias Shift','Zero-Ends Installation']
for(let mask=0;mask<8;mask++){
  let text=settings
  flags.forEach((k,i)=>{if(mask&(1<<i))text=text.replace(k+' SET: False',k+' SET: True')})
  const r=inventory([text])
  assert.equal(r.blocked,+!!mask)
  assert.equal(r.cyclical,+!mask)
  assert.deepEqual([r.antirotation,r.biasShift,r.zeroEnds],[mask&1,(mask>>1)&1,mask>>2])
}
const two=settings.split('\n').map(line=>{
  if(line.startsWith('SAA Sernums'))return line+',900002'
  if(line.startsWith('900001'))return line+'\n'+line.replace('900001','900002')
  if(line.startsWith('Antirot'))return line+',True'
  return line.includes(': ')?line+','+line.split(': ')[1]:line
}).join('\n')
assert.deepEqual(inventory([two]),{files:1,invalidFiles:0,slots:2,unadjusted:0,cyclical:1,
  blocked:1,antirotation:1,biasShift:0,zeroEnds:0,otherBlock:0})
assert.equal(inventory([two.replace(',900002',',900001'),'']).invalidFiles,2)
assert.equal(inventory([settings+'\nAnother SET: False',settings+'\nAntirot SET: False',
  two.replace('False,True','False'),settings.replace('FAR: 1','FAR: 0')]).otherBlock,5) // A misaligned two-slot list blocks both arrays.
assert.equal(inventory([settingsText(900001,0,'unadjusted')]).unadjusted,1)

const stamps=Array.from({length:5},(_,i)=>'2025-01-01 00:00:0'+i)
const rows=stamps.map(stamp=>({stamp,ok:false,x:[0,1,2],y:[0,0,0],z:[0,.5,1]}))
const input={records:new Map(stamps.slice(0,4).map(t=>[t,{}])),
  holds:['Conflicting timestamp','Zero XYZ triplet','Missing or invalid number']
    .map((reason,i)=>({reason,stamp:stamps[i+1]}))}
input.holds.push({stamp:stamps[1],reason:'Zero XYZ triplet'})
assert.deepEqual(coverage(rows,input),{matched:1,missing:1,conflict:1,zeroXYZ:1,invalid:1})
assert.throws(()=>coverage([...rows,rows[0]],input),/duplicate/)
const xyz=[0,0,0,1.000004,0,500,2.000008,0,1000]
const model={at(stamp){assert.equal(stamp,stamps[0]);return {xyz,held:true}}}
const stats=benchmark(rows,input,model,2,'vdv')
assert.equal(stats.held,1)
assert.equal(stats.screenDifferences,0)
assert.equal(stats.vertices,3)
assert.equal(stats.outsidePrecision,0)
assert.equal(benchmark(rows,input,model,2,'gt').outsidePrecision,1)
rows[0].ok=true
xyz[8]+=0.006
assert.equal(benchmark(rows,input,model,2,'vdv').outsidePrecision,1)
assert.equal(benchmark(rows,input,model,2,'vdv').screenDifferences,1)
xyz[8]=NaN
assert.throws(()=>benchmark(rows,input,model,2,'gt'),/Nonfinite/)
assert.throws(()=>benchmark(rows,input,model,3,'gt'),/geometry/)
console.log('Passed DT precision, exact-time coverage, adjustment and export benchmark checks.')
