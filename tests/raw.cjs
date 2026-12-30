'use strict'
const assert=require('node:assert/strict')
const {generate}=require('../src/raw/export.cjs')
const {identify}=require('../src/raw/match.cjs')
const {readArrayFile}=require('../src/vdv.js')
const head='"TOA5"\n"SERIAL_NUMS","SAA1_TEMP_VALUES(1)"\nunits\ntype\n900001,15'
assert.equal(identify(head),'SAAV_900001_1_500.cal')
assert.throws(()=>identify(head+'\n900002,16'),/mixed/)
const rows=[0,1,2].map(i=>({kind:i===1?'geometry':'clear',held:i===1,stamp:'2025-01-01 00:0'+i+':00',matched:i!==2}))
const sample={cal:{id:900001,n:2},cfg:{cyclical:true,azimuth:0},rows,baseline:rows[0].stamp,
  model:{at(stamp){assert.notEqual(stamp,rows[1].stamp);return {xyz:Float64Array.of(0,0,0,0,0,500,0,0,1000),held:false}}},
  format:'gt',direct:true}
assert.throws(()=>generate({...sample,rows:rows.slice(1)}),/baseline/)
assert.throws(()=>generate({...sample,format:'both',cfg:{azimuth:90}}),/zero azimuth/)
assert.equal(generate({...sample,referenceOnly:true}).count,1)
const out=generate(sample)
assert.equal(out.count,2)
readArrayFile(out.text,out.filename,[new File([out.info],'saa_export_info.txt')]).then(p=>{
 assert.equal(p.orientationVerified,true)
 assert.equal(p.nOk,2)
 assert.deepEqual(p.datasets.map(d=>d.stamp),[rows[0].stamp,rows[2].stamp])
 console.log('Raw identity, screened transfer, baseline, reference filter and Classic reimport passed.')
}).catch(e=>{console.error(e);process.exitCode=1})
