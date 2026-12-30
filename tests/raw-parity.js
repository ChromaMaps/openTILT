'use strict'
// Synthetic regression. Manufacturer comparisons are kept outside this repository.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const core=require('../src/core')
const {calibration,reader}=require('../src/raw/saav.cjs')
const {history}=require('../src/raw/history.cjs')
const {generate}=require('../src/raw/export.cjs')
const {createModel}=require('../src/raw/geometry.cjs')
const src=fs.readFileSync(require.resolve('../src/raw/demo.js'),'utf8')
const {meta,name,examples,demoInfo}=vm.runInNewContext(src+';({meta,name,examples,demoInfo})',{File})
const setup={reference:'FAR',vertical:true,azimuth:0,adjustments:false}
const version=v=>meta.replaceAll('4.0',v)
const legacy=version('3.7.1').replace('hw SAAV\nhw_ver 001\n','')
for(const s of [version('3.7.1'),legacy.replace('[meta]','[meta]\nhw_ver 002'),meta.replace('hw_ver 001','hw_ver 002'),version('9.0'),meta.replace('cal_ver2 4.0','cal_ver2 4.5.2'),meta.replace('cal_ver3 2.0','cal_ver3 4.0')]){
 assert.throws(()=>createModel(calibration(s,name),setup),/Unverified/)
}
async function test(){
 const log=await examples().logs[0].text()
 for(const s of [legacy,...['3.8.6','3.8.9','3.9.2','4.0','4.5.0','4.5.2','4.5.3.1','4.5.4.1','4.5.4.2'].map(version)]){
  const cal=calibration(s,name),input=reader(cal)
  input.add(log,1)
  const model=history(cal,input,demoInfo)
  function screen(stamp){try{return model.at(stamp).held}catch(e){assert.match(e.message,/Unsupported orientation/);return true}}
  const rows=[...input.records.keys()].sort().map(stamp=>({stamp,kind:'clear',held:screen(stamp)}))
  const out=generate({cal,cfg:model.cfg,model,rows,format:'gt',direct:true})
  const p=core.parseAtlas3(out.text)
  assert.equal(p.nOk,6)
  assert.deepEqual(p.datasets.map(d=>d.stamp),rows.filter(r=>!r.held).map(r=>r.stamp))
  const h=core.atlasLog(out.filename,p,'GT500')
  core.applyAtlas(h,p,out.filename,'GT500',p.datasets.map((_,i)=>i))
  assert.equal(core.holeInterval(h),0.5)
  assert.equal(h.surveys.length,6)
  for(const axis of [0,1]){
   const t=core.dtTable(h,h.surveys[0],{native:true,corr:true},h.surveys,[[0,1]],.001)
   for(const [i,survey] of h.surveys.entries()){
    const d=core.displacement(h,survey,h.surveys[0],axis)
    assert.equal(d.cum[0],d.inc[0]+d.inc[1])
    assert.equal(t.zones[0][axis?'b':'a'][i],d.cum[0])
   }
  }
 }
 console.log('Passed calibration combinations, screening, Classic reimport and zone checks.')
}
test().catch(e=>{console.error(e);process.exitCode=1})
