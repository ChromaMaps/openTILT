'use strict'
const {createModel}=require('./geometry.cjs')
const {createReview}=require('./cyclical.cjs')
function check(ok,why){if(!ok)throw Error('Review held: '+why)}
function settings(info,id){
  const lines=info.split(/\r?\n/).map(s=>s.trim())
  function field(key){
    const matches=lines.filter(s=>s.split(':')[0].trim().toLowerCase()===key.toLowerCase()&&s.includes(':'))
    check(matches.length===1,key+' missing or duplicated')
    return matches[0].slice(matches[0].indexOf(':')+1).trim()
  }
  const ids=field('SAA Sernums').split(',').map(s=>s.trim())
  const i=ids.indexOf(String(id))
  check(i>=0&&ids.lastIndexOf(String(id))===i&&ids.every(s=>/^[1-9]\d*$/.test(s)),'array identity')
  function slot(key,re){
    const a=field(key).split(',').map(s=>s.trim())
    check(a.length===ids.length&&a.every(v=>re.test(v)),key+' invalid or misaligned')
    return a[i]
  }
  check(slot('Reference = FAR',/^[01]$/)==='1'&&slot('Vertical',/^[01]$/)==='1'&&slot('is_xz_section',/^[01]$/)==='0','orientation')
  for(const key of ['absent segments','slaved segments'])check(field(id+' '+key)==='0',key)
  const azimuth=Number(slot('Azimuth Offset',/^\d+(?:\.\d+)?$/))
  check(azimuth<360,'azimuth')
  const keys=['Antirot','Bias Shift','Cyclical Installation','Zero-Ends Installation']
  for(const line of lines)if(/\bSET\s*:/i.test(line))check(keys.some(k=>line.toLowerCase().startsWith(k.toLowerCase()+' set:')),'unknown adjustment')
  const flags=keys.filter(k=>slot(k+' SET',/^(true|false)$/i).toLowerCase()==='true')
  const unsupported=flags.filter(k=>k!==keys[2])
  check(!unsupported.length,unsupported.join(', ')+' unsupported')
  return Object.freeze({vertical:true,reference:'FAR',azimuth,cyclical:flags.length===1})
}
// Finish reading all source files before creating this review.
function history(cal,input,info,baselineStamp){
  const cfg=settings(info,cal.id)
  check(cal.length===500,'segment length')
  const apply=createModel(cal,{...cfg,adjustments:false})
  const frames=new Map(input.records)
  const failed=new Set([...input.conflicts,...input.holds.map(h=>h.stamp)])
  function frame(t){
    check(frames.has(t)&&!failed.has(t),'missing, disputed or invalid time')
    return apply(frames.get(t).data)
  }
  let adjust
  if(cfg.cyclical){
    check(typeof baselineStamp==='string'&&baselineStamp.length===19,'baseline required')
    adjust=createReview(frame(baselineStamp),{...cfg,segmentMm:500,baselineConfirmed:true,otherAdjustments:false})
  }
  return {cfg,at(t,existingHold=false){
    check(typeof existingHold==='boolean','invalid hold flag')
    if(adjust)check(t>=baselineStamp,'before confirmed baseline')
    const row=frame(t)
    if(adjust)return adjust({...row,held:existingHold})
    return {researchOnly:true,xyz:row.xyz,held:existingHold||!row.xyz}
  }}
}
module.exports={settings,history}
