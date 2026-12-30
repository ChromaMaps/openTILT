'use strict'
const assert=require('node:assert/strict')
const {register,stage,csv}=require('../src/vwp')
const p={id:'Demo, A',serial:'0001',revision:'v1',source:'workbook',status:'active',
  pressureUnit:'MPa',unit:'B',k:1,cf:'1e-5',initial:900,initialTempC:0}
const r={serial:'0001',time:'2024-02-29 10:12',reading:'1000',unit:'B',hz:'1000',tempC:0}
function one(changes={},profiles=[p]) {
  return stage(profiles,[{...r,...changes}]).readings[0]
}
const raw=JSON.stringify([p,r])
assert.deepEqual(csv('\uFEFFid,serial,revision,source\r\n"Demo, A",0001,v1,workbook\r\n','register'),
  [{id:p.id,serial:'0001',revision:'v1',source:'workbook'}])
assert.equal(csv('serial,time,hz,note\n0001,2025-01-01,100,"a""b,\nc"','readings')[0].note,'a"b,\nc')
for (const bad of ['serial,time,hz,hz','serial,time,pressure','serial,hz','serial,time,hz\na,b',
  'serial,time,hz\na,b,"1','serial,time,hz\na,b,"1"x']) assert.throws(()=>csv(bad,'readings'))
assert.equal(one().state,'staged')
assert.equal(one().values.tempC,0)
assert.equal(one().values.baro,null)
assert.equal(one().raw.hz,'1000')
assert(one().review.includes('check calibration source'))
assert.equal(register([p])[0].values.cf,0.00001)
for (const change of [{serial:'1'},{revision:'v2'},{id:'elsewhere'},{time:'2023-02-29'},
  {time:'01/02/2025'},{time:'2024-01-01 24:00'},{unit:''},{unit:'LU'},{hz:'1,23'},
  {reading:999},{reading:0},{tempC:'--'},{baro:101},{hz:'Infinity'},{hz:'1e200'},
  {reading:'',hz:''},{note:'Initial, do not use'},{note:'possible error'}])
  assert.equal(one(change).state,'held')
for (const change of [{status:'decommissioned'},{pressureUnit:''},{source:'guess'},{k:1.02},
  {unit:'LU',k:''},{tk:'NaN'},{serial:''}]) assert.equal(one({},[{...p,...change}]).state,'held')
const lu={...p,k:1.0156,unit:'LU',revision:'v2'}
assert(Math.abs(one({reading:'',unit:''},[lu]).expected-1015.6)<1e-9)
assert.equal(one({reading:1015.6,unit:'LU'},[lu]).state,'staged')
assert.equal(one({},[p,lu]).state,'held')
assert.equal(one({revision:'v1'},[p,lu]).state,'staged')
assert.equal(one({},[p,p]).state,'held')
const same={...r,time:'2024-02-29T10:12:00',source:'archive'}
const states=rows=>stage([p],rows).readings.map(x=>x.state)
assert.deepEqual(states([r,same]),['staged','repeat'])
assert.deepEqual(states([r,same,{...r,tempC:1},r]),Array(4).fill('held'))
assert.deepEqual(states([r,{...same,note:'withheld'}]),['held','held'])
assert.equal(JSON.stringify([p,r]),raw)
console.log('Passed VWP register, CSV, unit, source-note, revision and conflict checks.')
