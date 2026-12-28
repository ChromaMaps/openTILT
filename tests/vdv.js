// Synthetic only. These fixtures follow documented column names. The surrounding layout is invented,
// so passing does not show that a real VDV export will read correctly.
const assert=require('node:assert/strict')
const core=require('../src/core.js'), vdv=require('../src/vdv.js')
const N=5, near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b)
const frames=[
  ['2025-03-01 08:15:04',[0,3.2,-1.1,4.6,9.4],[0,-2.4,-5.3,1.7,0.6]],
  ['2025-03-01 08:15:41',[0,3.3,-0.9,5.1,9.2],[0,-2.5,-5.9,1.1,0.2]],   // same minute
  ['2025-03-02 08:15:00',[0,3.4,-0.7,5.6,9.0],[0,-2.6,-6.5,0.5,-0.2]],
  ['2025-03-03 08:15:00',[0,3.5,-0.5,6.1,8.8],[0,-2.7,-7.1,-0.1,-0.6],0.13],  // held: segment 3 is short
]
const zs=short=>Array.from({length:N},(_,i)=>i*0.5-(i>2?short||0:0))
const atlas=frames.map(([t,x,y,s],i)=>'"'+t+'",'+i+',500,1,'+zs(s).map((z,k)=>[x[k],y[k],z].map(v=>v.toFixed(5)).join(',')).join(',')).join('\n')
const id=i=>String(i+1).padStart(3,'0'), diff=a=>a.map((v,i)=>i?v-a[i-1]:0)
function file({grouped=true,sx=1,sy=1,rows=frames,edit=(r)=>r,before=[],after=[]}={}) {
  const ks=[...Array(N).keys()], order=grouped?['dX','dY','Z'].flatMap(q=>ks.map(k=>[q,k])):ks.flatMap(k=>['dX','dY','Z'].map(q=>[q,k]))
  const head=['TIMESTAMP','RECORD',...order.map(([q,k])=>'Sensor_'+q+'_'+id(k))].map(s=>'"'+s+'"').join(',')
  return [...before,head,...after,...rows.map(([t,x,y,s],i)=>{
    const v={dX:diff(x).map(a=>a*sx),dY:diff(y).map(a=>a*sy),Z:zs(s)}
    return edit(['"'+t+'"',i,...order.map(([q,k])=>v[q][k].toFixed(5))],i).join(',')
  })].join('\r\n')
}
const g=core.parseAtlas3(atlas), map={xy:1,z:1,x:1,y:1,order:'same'}
assert.equal(g.nOk,3)

// Reading: column order comes from names, source text and surrounding rows are kept, nothing is declared verified.
{
  const a=vdv.parseVdv(file()), b=vdv.parseVdv(file({grouped:false,before:['"banner","x"'],after:['"","","mm"']}))
  assert.deepEqual(a.records.map(r=>[r.dX,r.dY,r.Z]),b.records.map(r=>[r.dX,r.dY,r.Z]))
  assert.equal(b.preamble.length,1); assert.equal(b.afterHeader.length,1)
  assert.equal(a.records[0].raw.dX[1],'3.20000'); near(a.records[0].dX[2],-4.3)
  assert.equal(a.nOk,4); assert.ok(a.unverified.includes('x sign'))
  assert.equal(vdv.looksLikeVdv(file()),true)
  assert.equal(vdv.looksLikeVdv(atlas),false)
  assert.equal(vdv.looksLikeVdv('"TOA5","L"\n"TIMESTAMP","RECORD","SAA1_ACC_VALUES(1,1)"\n'),false)
  assert.throws(()=>vdv.parseVdv(atlas),/No VDV header/)
  assert.throws(()=>vdv.parseVdv(file().replace('Sensor_dX_003','Sensor_dX_002')),/Repeated/)
  assert.throws(()=>vdv.parseVdv(file().replace('Sensor_dX_003','Other')),/same vertices/)
}
// Missing, short, duplicate and conflicting records are held. Blanks never become zero.
{
  const blank=vdv.parseVdv(file({edit:(r,i)=>{if(i===1)r[3]='';if(i===2)r[4]='NAN';return r}}))
  assert.equal(blank.nOk,2); assert.ok(Number.isNaN(blank.records[1].dX[1]))
  assert.equal(vdv.parseVdv(file({edit:(r,i)=>i===1?r.slice(0,-1):r})).nOk,3)
  assert.equal(vdv.parseVdv(file({rows:[...frames,frames[2]]})).nOk,4)
  const clash=['2025-03-02 08:15:00',frames[0][1],frames[0][2]]
  assert.equal(vdv.parseVdv(file({rows:[...frames,clash]})).nOk,3)
  assert.equal(vdv.parseVdv(file({rows:[...frames,['2025-02-30 08:00:00',...frames[0].slice(1)]]})).nOk,4)
  const c=vdv.compareVdv(blank,g,map); assert.equal(c.unreadable.length,2); assert.equal(c.compared,2)
}
// Pair agreement, separate signs, holds kept, second-resolution matching.
{
  const c=vdv.compareVdv(vdv.parseVdv(file()),g,map)
  assert.equal(c.compared,4); assert.equal(c.comparedWhileHeld,1); assert.equal(c.exceptions.length,0)
  assert.deepEqual([c.axes.dX.checks,c.axes.dY.checks,c.axes.Z.checks],[16,16,20])
  assert.deepEqual([c.guard.vdv,c.guard.gtilt,c.guard.disagree.length],[1,1,0])
  assert.equal(g.nOk,3); assert.equal(c.grid.length,9)
  const flipped=vdv.parseVdv(file({sy:-1})), wrong=vdv.compareVdv(flipped,g,map)
  assert.equal(wrong.axes.dX.within,16); assert.equal(wrong.axes.dY.within,0)
  assert.equal(vdv.compareVdv(flipped,g,{...map,y:-1}).exceptions.length,0)
  const best=vdv.screenVdv(flipped,g).filter(r=>r.within===r.checks)
  assert.deepEqual(best.map(r=>[r.source,r.against,r.order,r.unit,r.sign]).sort(),[['dX','X','same','mm',1],['dY','Y','same','mm',-1]])
  assert.throws(()=>vdv.compareVdv(flipped,g),/State the units/)
}
// A single altered value, unmatched times and repeated times are listed, not corrected.
{
  const c=vdv.compareVdv(vdv.parseVdv(file({edit:(r,i)=>{if(i===2)r[4]=(Number(r[4])+0.0002).toFixed(5);return r}})),g,map)
  assert.equal(c.exceptions.length,1); assert.equal(c.exceptions[0].vertex,3); near(c.exceptions[0].difference,0.0002)
  const extra=['2025-03-09 00:00:00',frames[0][1],frames[0][2]]
  const u=vdv.compareVdv(vdv.parseVdv(file({rows:[...frames.slice(1),frames[2],extra]})),g,map)
  assert.deepEqual([u.onlyVdv.length,u.onlyGtilt.length,u.ambiguous.length,u.compared],[1,1,1,2])
}
// A guard disagreement is reported and leaves the gTILT hold in place.
{
  const c=vdv.compareVdv(vdv.parseVdv(file({rows:frames.map(f=>f.slice(0,3))})),g,map)
  assert.deepEqual(c.guard.disagree,[{stamp:'2025-03-03 08:15:00',vdv:[],gtilt:[3]}])
  assert.equal(g.datasets[3].ok,false)
}
console.log('Passed synthetic VDV reading, holds, paired comparison and guard checks. Real VDV layout remains unverified.')
