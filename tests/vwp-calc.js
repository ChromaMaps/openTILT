'use strict'
const assert=require('node:assert/strict')
const {calculate,compare}=require('../src/vwp-calc')
const profile={id:'example',serial:'001',revision:'r1',source:'workbook',status:'active',
  unit:'B',convention:'rst',method:'linear',pressureUnit:'kPa',cf:0.5,tk:-0.25,
  a:0.0001,b:-0.7,zeroMode:'installation',initial:1000,initialTempC:5,
  baroUnit:'mbar',initialBaro:1000,barometric:'apply',temperature:'apply',
  kPaPerM:10,tipM:40,groundM:45,datum:'local'}
const r={serial:'001',time:'2026-01-01',reading:900,unit:'B',tempC:9,baro:98,baroUnit:'kPa'}
const run=(p={},v={})=>calculate([{...profile,...p}],[{...r,...v}]).readings[0].calculation
const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9)
const original=JSON.stringify([profile,r])
const z=run()
near(z.pressureKPa,51)
near(z.headM,5.1)
near(z.depthM,-0.1)
near(z.elevationM,45.1)
near(run({pressureUnit:'MPa',cf:0.0005,tk:-0.00025},{baro:0.098,baroUnit:'MPa'}).pressureKPa,51)
near(run({},{reading:null,hz:Math.sqrt(900000)}).pressureKPa,51)
const poly={method:'polynomial'}
near(run(poly).pressureKPa,52)
near(run(poly).zero.installationC,600)
near(run({...poly,pressureUnit:'MPa',a:1e-7,b:-0.0007,tk:-0.00025}).pressureKPa,52)
const supplied=run({...poly,c:601,zeroMode:'supplied'})
near(supplied.pressureKPa,53)
near(supplied.zero.offsetKPa,1)
assert(supplied.review.includes('supplied constant differs from installation zero'))
near(run({...poly,c:601}).pressureKPa,52)
near(run(poly,{reading:1000,tempC:5,baro:100}).pressureKPa,0)
near(run(poly,{baro:102}).pressureKPa,48)
near(run({temperature:'omit',barometric:'omit'},{baro:null,tempC:null}).pressureKPa,50)
const lu={convention:'lu',unit:'LU',k:1.0156,cf:-0.5,tk:0.25}
near(run(lu,{unit:'LU'}).pressureKPa,51)
near(run({...lu,...poly},{unit:'LU'}).pressureKPa,52)
near(run({},{reading:1100}).headM,-4.9)
for(const p of [{initial:null},{method:''},{cf:0},{temperature:''},{barometric:''},{convention:'lu'},
  {initialBaro:null},{initialTempC:null},{tk:null},{baroUnit:''},{...poly,zeroMode:''},
  {...poly,zeroMode:'supplied'},{...poly,a:null},{cf:1e308}]) {
  const t=run(p)
  assert(t.issues.length)
  assert.equal(t.pressureKPa,null)
}
for(const v of [{baro:null},{tempC:null}]) assert.equal(run({},v).pressureKPa,null)
for(const v of [{note:'hold'},{serial:'other'},{unit:'LU'}]) assert.equal(run({},v),null)
assert.equal(run({kPaPerM:null}).headM,null)
assert.equal(run({datum:''}).elevationM,null)
assert.equal(run({groundM:null}).depthM,null)
near(run({kPaPerM:9.807}).headM,51/9.807)
near(run({kPaPerM:9.81}).headM,51/9.81)
const next={...profile,revision:'r2',cf:1}
const history=(...rows)=>calculate([profile,next],rows).readings
assert.equal(history(r)[0].calculation,null)
near(history({...r,revision:'r2'})[0].calculation.pressureKPa,101)
const a={...r,revision:'r1'}
assert.equal(history(a,a)[1].calculation,null)
assert(history(a,{...a,reading:880}).every(x=>x.calculation===null))
const row=history(a)[0]
const ref={serial:r.serial,revision:'r1',time:r.time,method:'linear',field:'pressureKPa',source:'sheet',value:51}
assert.equal(compare(row,ref).status,'match')
assert.equal(compare(row,{...ref,value:51.001}).status,'review')
assert.equal(compare(row,{...ref,value:'ERROR'}).status,'unavailable')
assert.equal(compare(row,{...ref,method:'polynomial'}).status,'unavailable')
assert.equal(compare(row,{...ref,field:'depthM',datum:'other'}).status,'unavailable')
assert.throws(()=>compare(row,{...ref,revision:'r2'}))
assert.throws(()=>compare(row,{...ref,time:'2025-01-01'}))
assert.equal(JSON.stringify([profile,r]),original)
console.log('Passed VWP correction signs, zero modes, reference comparisons and hydraulic quantities.')
