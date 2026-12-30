'use strict'
const assert=require('node:assert/strict')
const {parse,reconcile}=require('../src/vwp-logger')
const dat=[
  'TOA5,"Demo, East",CR300,0123,os,program,42,VWP_Table',
  'TIMESTAMP,RECORD,kPa(2),Bunits(1),VW_Temp(2),kPa(1),VW_Temp(1),Bunits(2)',
  'TS,RN,,,,,,',
  ',,Smp,Smp,Smp,Smp,Smp,Smp',
  '2025-01-01 00:00:00,1,NAN,900,-70,0,7,NAN',
  '2025-01-02 00:00:00,2,NAN,900,-70,0,7,NAN'
].join('\r\n')
const csv=[
  'Model,DT2011B Demo','Name,Field','Serial Number,DT00','Sampling Rate,FIXED',
  'Current Interval,12:0:0','Start Time,2025/01/01,00:00:00',
  'Current Time,2025/01/02,01:03:00,Logger Time,2025/01/02,01:00:00',
  'Number Of Records,3',
  'TIMESTAMP,RECORD,BATTERY,VW 1,Therm 1,,,,VW 1,Therm 1,LOGGER TEMP,RESET,USB,RSSI,STATUS 0x',
  ',,,,,,,Unit Type,Disabled, ',
  'UNITS->,,Volts,B Units,deg C,,,,B Units,Ohms,deg C',
  '2025/01/01 00:00:00,1,3.6,900.1,5.1,,,,900.120,7000,13,0,1,0,000',
  '2000/01/01 00:00:00,2,3.6,NAN,NAN,,,,0,0,9999,0,0,0,000',
  '2025/01/02 00:00:00,3,3.6,900.1,5.1,,,,900.120,7000,13,0,1,0,000'
].join('\n')
const t=parse(dat),d=parse(csv)
assert.equal(t.samples.length,4)
assert.equal(t.samples.filter(r=>r.empty).length,2)
assert.equal(t.samples[1].loggerKPa,'0')
assert.equal(t.samples[1].tempC,'7')
assert.equal(d.info.clockDifferenceSeconds,180)
assert.equal(d.gaps.length,1)
assert.equal(d.samples[0].reading,'900.120')
assert.equal(d.samples[0].tempC,'5.1')
assert.equal(d.samples[0].time,'2025-01-01 00:00:00')
assert(d.samples[1].issues.includes('check timestamp'))
assert(parse(csv.replace('900.120','905')).samples[0].issues.length)
assert(parse(csv.replace('0,000','0,001')).samples[0].issues.length)
for(const bad of [dat.replace('Bunits(1)','Bunits(2)'),csv.replace('Disabled','Enabled'),
  csv.replace('Records,3','Records,1'),csv.replace('Ohms','B Units'),dat.replace('Smp','Avg')])
  assert.throws(()=>parse(bad))
const p={id:'tip',serial:'001',revision:'a',status:'active',source:'workbook',method:'linear',
  initial:1000,cf:0.1,unit:'B',convention:'rst',pressureUnit:'kPa',temperature:'omit',
  barometric:'apply',initialBaro:101,baroUnit:'kPa',groundM:60,tipM:50,datum:'local',kPaPerM:10}
const mapping={serial:p.serial,revision:p.revision,confirmed:true,channelKey:t.samples[1].channelKey,barometerSource:'site'}
const context={barometers:[1,3].map(i=>({source:'site',time:t.samples[i].time,value:1010,unit:'mbar'})),
  ground:[{source:'survey',datum:'local',groundM:61,serial:p.serial,revision:p.revision,from:t.samples[3].time}]}
const run=(files,maps=[mapping],ctx=context)=>reconcile(files,maps,[p],[],ctx).batch.readings
assert.equal(run([t],[]).length,0)
assert.equal(run([t],[mapping,mapping]).length,0)
assert.throws(()=>run([t],[{...mapping,confirmed:false}]))
assert.equal(run([t],[{...mapping,until:t.samples[3].time}]).length,1)
assert.equal(run([t],[mapping],{})[0].calculation.pressureKPa,null)
const [a,b]=run([t])
assert.equal(a.calculation.pressureKPa,10)
assert.equal(a.calculation.elevationM,b.calculation.elevationM)
assert.equal(a.calculation.depthM,null)
assert.equal(b.calculation.depthM,10)
assert.equal(b.calculation.registerDepthM,9)
assert.equal(run([t],[mapping],{...context,ground:[{...context.ground[0],datum:'other'}]})[1].calculation.depthM,null)
assert.throws(()=>run([t],[mapping],{barometers:[...context.barometers,...context.barometers]}))
assert.equal(run([t,t]).filter(x=>x.state==='repeat').length,2)
assert(run([t,parse(dat.replaceAll(',900,',',901,'))]).every(x=>x.state==='held'&&!x.calculation))
assert.equal(run([d],[{...mapping,channelKey:d.samples[0].channelKey}]).length,2)
console.log('Passed logger decoding, mapping, conflicts, barometer and dated surface checks.')
