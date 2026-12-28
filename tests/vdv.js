// Synthetic values in the layout written by Raw2Data 5.27.0. Paired field checks are kept outside this repository.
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
// Import: template banner, export settings, same guard, same steps, cross-format reimport and save.
async function importChecks() {
  const name='SAAV_800001_4_500.dat', tag='_dXdYZ_metr_allXallYallZ_all_nostamp_norawname_nochunk_head_nosegref'
  const banner=(corr=' cyc,',t=tag)=>'"TOACI1","vdv","ManualInput","12345","","Manual_Input_File","('+t+')(corr:'+corr+')"'
  const info=(edit=s=>s)=>edit(['SAA Sernums: 800001','Reference = FAR: 1','Vertical: 1','Azimuth Offset: 0','is_xz_section: 0','800001 absent segments: 0','800001 slaved segments: 0',tag,
    'Antirot SET: False','Bias Shift SET: False','Cyclical Installation SET: True','Zero-Ends Installation SET: False',''].join('\r\n'))
  const text=file({before:[banner()]}), p=vdv.vdvAtlas(text,name,[info()]), mode='GT500'
  assert.deepEqual([p.datasets.length,p.nOk,p.npoints,p.segMm,p.adjustment,core.atlasProfile(p)],[4,3,5,500,'cyclical','GT500'])
  assert.deepEqual(p.datasets.map(d=>d.ok),g.datasets.map(d=>d.ok))
  assert.deepEqual(p.datasets[3].violations.map(v=>v.segment),g.datasets[3].violations.map(v=>v.segment))
  const steps=vdv.parseVdv(text).records
  p.datasets.forEach((d,i)=>d.x.forEach((x,j)=>assert.equal((j?x-d.x[j-1]:x).toFixed(5),steps[i].raw.dX[j])))
  const add=(h,q)=>core.applyAtlas(h,q,name,mode,q.datasets.map((_,i)=>i)).length
  const partial=core.atlasLog(name,p,mode)
  const select=(m,from,to)=>core.atlasSelection(partial,p,core.atlasPlan(partial,p,name,mode),m,from,to)
  assert.deepEqual(select('day').indices,[0,2])
  core.applyAtlas(partial,p,name,mode,[1])
  const original=partial.surveys[0]
  assert.deepEqual(select('append').indices,[2])
  assert.deepEqual(select('all','2025-03-01','2025-03-01').indices,[0])
  assert.throws(()=>select('all','2025-03-02','2025-03-01'),/Start date/)
  assert.equal(select('all').backfill,1)
  core.applyAtlas(partial,p,name,mode,select('append').indices)
  assert.equal(select('append').indices.length,0)
  core.applyAtlas(partial,p,name,mode,select('all').indices)
  assert.equal(partial.surveys[1],original)
  assert.equal(partial.atlasReview.length,1)
  assert.equal(add(partial,g),0)
  assert.equal(partial.atlasReview.length,1)
  const a=core.atlasLog(name,p,mode), b=core.atlasLog(name,g,mode)
  assert.equal(add(a,p),3); assert.equal(add(b,g),3); assert.equal(a.atlasReview.length,1)
  assert.deepEqual(a.surveys.map(s=>s.data),b.surveys.map(s=>s.data))
  assert.equal(a.surveys[0].atlas.format,'vdv')
  assert.equal(add(a,g),0)
  assert.equal(a.atlasReview.length,1)
  assert.equal(core.surveyWhen(a.surveys[0])===core.surveyWhen(a.surveys[1]),false)
  for(const [h,q] of [[a,p],[a,g],[b,p]]) { const n=core.atlasPlan(h,q,name,mode); assert.deepEqual([n.fresh.length,n.duplicates.length,n.conflicts.length],[0,3,0]) }
  const moved=vdv.vdvAtlas(file({before:[banner()],edit:(r,i)=>{if(i===0)r[4]=(Number(r[4])+0.0002).toFixed(5);return r}}),name,[info()])
  assert.equal(core.atlasPlan(b,moved,name,mode).conflicts.length,1)
  const reopened=core.readGtl(core.writeGtl(a)); assert.equal(core.atlasPlan(reopened,p,name,mode).duplicates.length,3)
  const blank=vdv.vdvAtlas(file({before:[banner()],edit:(r,i)=>{if(i===1)r[3]='';return r}}),name,[info()])
  assert.equal(blank.nOk,2); assert.match(blank.datasets[1].why,/missing/)
  assert.equal(vdv.vdvAtlas(file({before:[banner()],rows:[...frames,frames[0]]}),name,[info()]).nOk,3)
  assert.equal(vdv.vdvAtlas(file({before:[banner()],rows:[...frames,[frames[0][0],frames[1][1],frames[1][2]]]}),name,[info()]).nOk,2)
  const held=(re,t=text,i=[info()],n=name)=>assert.throws(()=>vdv.vdvAtlas(t,n,i),re)
  held(/multiple arrays/,text,[info(s=>s.replace('Sernums: 800001','Sernums: 800002,800001'))])
  const shared=info().split('\r\n').map(line=>{
    if(line.startsWith('SAA Sernums:'))return 'SAA Sernums: 800002,800001'
    if(/^(Reference|Vertical|Azimuth|is_xz|.* SET:)/.test(line)){
      const [k,v]=line.split(': ')
      const other=k==='Reference = FAR'?'0':k==='Cyclical Installation SET'?'False':v
      return k+': '+other+', '+v
    }
    return line
  }).join('\r\n')
  assert.deepEqual(vdv.vdvAtlas(text,name,[shared]).datasets,p.datasets)
  held(/FAR/,text,[shared.replace('800002,800001','800001,800002')])
  held(/repeated/,text,[shared.replace('800002,800001','800001,800001')])
  held(/incomplete/,text,[shared.replace('Offset: 0, 0','Offset: 0')])
  held(/more than one/,text,[shared,info()])
  held(/disagrees/,text,[shared.replace('False, True','True, False')])
  held(/add the saa_export_info/,text,[]); held(/more than one/,text,[info(),info(s=>s+'x')])
  held(/add the saa_export_info/,text,[info(s=>s.replace(/800001/g,'800002'))])
  held(/FAR/,text,[info(s=>s.replace('FAR: 1','FAR: 0'))]); held(/vertical/,text,[info(s=>s.replace('Vertical: 1','Vertical: 0'))])
  held(/azimuth/,text,[info(s=>s.replace('Offset: 0','Offset: 90'))]); held(/slaved/,text,[info(s=>s.replace('slaved segments: 0','slaved segments: 2'))])
  held(/cyclical adjustment/,text,[info(s=>s.replace('Bias Shift SET: False','Bias Shift SET: True'))])
  held(/disagrees/,text,[info(s=>s.replace('Cyclical Installation SET: True','Cyclical Installation SET: False'))])
  held(/metric VDV template/,file({before:[banner(' cyc,',tag.replace('metr','imper'))]})); held(/500 mm/,text,[info()],'SAAV_800001_9_500.dat')
  const one=await vdv.readArrayFile(text,name,[{name:'saa_export_info.txt',size:9,text:async()=>info()}]), two=await vdv.readArrayFile(atlas,name,[])
  assert.deepEqual([one.format,two.format,two.adjustment],['vdv',undefined,'unknown'])
  held(/conflicting/,text,[info(s=>s+'Azimuth Offset: 90')])
  held(/conflicting/,text,[info(s=>s+'Reference = FAR: 0')])
  held(/header/,text.replace('"RECORD"','"OTHER"'))
  const side=s=>[{name:'saa_export_info.txt',size:s.length,text:async()=>s}]
  const xyz=info(s=>s.replace(tag,'_XYZ_metr_X1Y1Z1_all'))
  assert.equal((await vdv.readArrayFile(atlas,name,side(xyz))).orientationVerified,true)
  await assert.rejects(vdv.readArrayFile(atlas,name,side(xyz.replace('Offset: 0','Offset: 90'))),/azimuth/)
  await assert.rejects(vdv.readArrayFile(atlas,name,side(xyz+'Reference = FAR: 0')),/conflicting/)
  for(const [column,value] of [[0,'"bad clock"'],[1,'x'],[2,'1'],[3,'3.200001e0'],[7,'1'],[12,'1']]){
    const bad=vdv.vdvAtlas(file({before:[banner()],edit:(r,i)=>{if(!i)r[column]=value;return r}}),name,[info()])
    assert.equal(bad.datasets.length,4)
    assert.equal(bad.nOk,2)
    assert.equal(bad.datasets[0].sourceLine,3)
    assert.equal(bad.datasets[0].ok,false)
  }
  const before=JSON.stringify(b.surveys)
  assert.equal(add(b,moved),0)
  const reviews=b.atlasReview.length
  assert.equal(b.atlasReview.filter(d=>/conflict/.test(d.why)).length,1)
  assert.equal(add(b,moved),0)
  assert.equal(b.atlasReview.length,reviews)
  assert.equal(JSON.stringify(b.surveys),before)
  assert.ok(core.resultant(a,a.surveys[0],a.surveys[0],{},45).az.every(Number.isNaN))
  const lone=core.readGtl(core.writeGtl(a))
  lone.surveys[0].data[0][0]++
  const check=core.atlasPlan(lone,p,name,mode)
  assert.ok(check.countOnly.has(0))
  assert.ok(check.conflicts.includes(0))
  assert.equal(add(lone,p),0)
  assert.ok(lone.atlasReview.some(d=>/GTL-only/.test(d.why)))
  // Two pairs of steps straddle opposite count boundaries within printed precision.
  const pair=structuredClone(g), alt=structuredClone(p)
  for(const [i,sign] of [[0,1],[1,-1]]){
    pair.datasets[i].x[4]=9.005+sign*0.000005
    alt.datasets[i].x[4]=9.005-sign*0.000005
  }
  const log=core.atlasLog(name,pair,mode)
  add(log,pair)
  const plan=core.atlasPlan(log,alt,name,mode,alt.datasets[1].stamp)
  assert.equal(plan.rounding.span,0.02)
  assert.equal(plan.rounding.baseline,alt.datasets[1].stamp)
  assert.ok(plan.rounding.flags.has(0))
  assert.equal(plan.duplicates.length,3)
  assert.equal(plan.rounding.fallback,false)
  assert.equal(plan.rounding.worst.axis,'A')
  assert.equal(plan.rounding.worst.depth,0)
  assert.deepEqual(plan.rounding.worst.times,frames.slice(0,2).map(f=>f[0]))
  const peak=plan.rounding.peaks.get(0)
  near(Math.abs(peak.incoming-peak.stored),0.02)
  assert.equal(core.atlasPlan(log,alt,name,mode,'unmatched').rounding.fallback,true)
  assert.deepEqual(check.faceChanges.get(0),lone.atlasReview.find(d=>d.faceChanges).faceChanges)
  const face=check.faceChanges.get(0)[0]
  assert.equal(face.depth,0.25)
  assert.equal(face.axis,'A')
  assert.equal(face.stored[0]-face.incoming[0],1)
  const duplicateLog=structuredClone(b)
  duplicateLog.surveys.push(structuredClone(duplicateLog.surveys[0]))
  const ambiguous=core.atlasPlan(duplicateLog,p,name,mode)
  assert.ok(ambiguous.ambiguous.has(p.datasets[0].stamp))
  assert.ok(ambiguous.conflicts.includes(0))
  assert.ok(!ambiguous.duplicates.includes(0))
  held(/conflicting/,text,[info(s=>s+'Reference=FAR: 0')])
  held(/conflicting/,text,[info(s=>s+'Azimuth   Offset: 90')])
  held(/header/,text.replace('TOACI1','OTHER'))
  held(/header/,text.replace('(corr: cyc,)','(corr: cyc,)(corr: rot,)'))
  held(/header/,text.replace('nochunk','chunk'))
  held(/Z order/,file({before:[banner()],edit:r=>r.map((x,j)=>j>=12?String(-Number(x)):x)}))
  const reverse=core.parseAtlas3(atlas.replaceAll('0.50000','-0.50000').replaceAll('1.00000','-1.00000').replaceAll('1.50000','-1.50000').replaceAll('2.00000','-2.00000'))
  assert.equal(core.atlasProfile(reverse),'')
  const boundary=core.parseAtlas3(['0.539996','0.540002'].map((z,i)=>
    '"2026-01-01 00:00:0'+i+'",0,500,1,0,0,0,0,0,'+z).join('\n'))
  assert.deepEqual(boundary.datasets.map(d=>d.ok),[true,false])
  assert.deepEqual(boundary.datasets.map(d=>d.nearLimit[0].segment),[1,1])
}
importChecks().then(()=>console.log('Passed VDV reading, paired comparison, import settings, holds, cross-format reimport and GTL checks.')).catch(e=>{console.error(e);process.exitCode=1})
