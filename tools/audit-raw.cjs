'use strict'
// Offline diagnostics only. No records are modified or released for export.
const {settings}=require('../src/raw/history.cjs')

function coverage(datasets,input){
  const reasons=new Map()
  const priority=['invalid','zeroXYZ','conflict']
  for(const {stamp,reason} of input.holds){
    if(!stamp)continue
    const kind=reason==='Conflicting timestamp'?'conflict':
      reason==='Zero XYZ triplet'?'zeroXYZ':'invalid'
    if(!reasons.has(stamp)||priority.indexOf(kind)>priority.indexOf(reasons.get(stamp)))
      reasons.set(stamp,kind)
  }
  const counts={matched:0,missing:0,conflict:0,zeroXYZ:0,invalid:0}
  const seen=new Set()
  for(const {stamp} of datasets){
    if(!stamp||seen.has(stamp))throw Error('Missing or duplicate reference timestamp')
    seen.add(stamp)
    const key=reasons.get(stamp)||(input.records.has(stamp)?'matched':'missing')
    counts[key]++
  }
  return counts
}

// Classify each slot with the converter's own identity, geometry and adjustment
// checks. A blocked slot can increment several adjustment counters.
function inventory(files){
  const counts={files:0,invalidFiles:0,slots:0,unadjusted:0,cyclical:0,blocked:0,
    antirotation:0,biasShift:0,zeroEnds:0,otherBlock:0}
  const names=new Map([['Antirot','antirotation'],['Bias Shift','biasShift'],
    ['Zero-Ends Installation','zeroEnds']])
  for(const info of files){
    counts.files++
    const lines=info.split(/\r?\n/).filter(s=>/^\s*SAA Sernums\s*:/i.test(s))
    const ids=lines[0]?.split(':').slice(1).join(':').split(',').map(s=>s.trim())
    if(lines.length!==1||!ids.every(s=>/^[1-9]\d*$/.test(s))||new Set(ids).size!==ids.length){
      counts.invalidFiles++
      continue
    }
    for(const id of ids){
      counts.slots++
      try{
        counts[settings(info,id).cyclical?'cyclical':'unadjusted']++
      }catch(e){
        if(!e.message.startsWith('Review held: '))throw e
        counts.blocked++
        const flags=/^Review held: (.+) unsupported$/.exec(e.message)?.[1].split(', ')
        if(flags?.every(k=>names.has(k))){
          for(const k of flags)counts[names.get(k)]++
        }else counts.otherBlock++
      }
    }
  }
  return counts
}
// Compare the quantities actually printed. VDV encodes horizontal steps,
// while gTILT prints cumulative coordinates. Parsed Z is in metres.
function benchmark(datasets,input,model,segments,format){
  if(!['gt','vdv'].includes(format)||!Number.isSafeInteger(segments)||segments<1||!datasets.length)
    throw Error('Expected a nonempty gt or vdv reference and segment count')
  const counts=coverage(datasets,input)
  const heldTimes=new Set(input.holds.map(r=>r.stamp))
  const stats={counts,held:0,screenDifferences:0,vertices:0,outsidePrecision:0,maxHorizontalMm:0}
  for(const d of datasets){
    if(!input.records.has(d.stamp)||heldTimes.has(d.stamp))continue
    const {xyz,held}=model.at(d.stamp)
    if(xyz?.length!==3*(segments+1)||typeof d.ok!=='boolean'||typeof held!=='boolean'||
       ['x','y','z'].some(k=>d[k]?.length!==segments+1))throw Error('Invalid geometry or screening status')
    if(held)stats.held++
    if(held===d.ok)stats.screenDifferences++
    let different=false
    for(let j=0;j<=segments;j++){
      stats.vertices++
      for(const [axis,key] of ['x','y','z'].entries()){
        const i=3*j+axis,vertical=axis===2
        const step=!vertical&&format==='vdv'&&j>0
        const actual=xyz[i]-(step?xyz[i-3]:0)
        const reference=(d[key][j]-(step?d[key][j-1]:0))*(vertical?1000:1)
        const error=Math.abs(actual-reference)
        if(!Number.isFinite(error))throw Error('Nonfinite coordinate')
        if(error>(vertical?0.005:0.000005)+1e-9)different=true
        if(!vertical)stats.maxHorizontalMm=Math.max(stats.maxHorizontalMm,Math.abs(xyz[i]-d[key][j]))
      }
    }
    if(different)stats.outsidePrecision++
  }
  return stats
}
module.exports={coverage,inventory,benchmark}

if(require.main===module){
  const files=process.argv.slice(2)
  if(!files.length){
    console.error('Usage: node tools/audit-raw.cjs SETTINGS_FILE [...]')
    process.exitCode=2
  }else{
    try{
      const counts=inventory(files.map(p=>require('node:fs').readFileSync(p,'utf8')))
      console.log(JSON.stringify(counts))
      if(counts.blocked||counts.invalidFiles)process.exitCode=1
    }catch{
      console.error('Could not complete settings audit.')
      process.exitCode=2
    }
  }
}
