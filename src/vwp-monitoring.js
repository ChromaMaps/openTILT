'use strict'
const VwpMonitoring=(()=>{
  const numeric=v=>String(v??'').trim()!==''&&Number.isFinite(+v)
  function evidence(rows,samples,channel){
    const index=new Map(),summary=new Map()
    for(const s of samples){
      if(s.channelKey!==channel||s.empty||s.issues?.length||!numeric(s.reading))continue
      if(index.has(s.time))index.set(s.time,null)
      else index.set(s.time,s)
    }
    for(const a of rows){
      const s=index.get(a.r.time)
      if(!s||!a.p||a.p.unit!=='B'||a.r.channel||a.state!=='calculated'||!numeric(a.r.reading))continue
      if(!summary.has(a.r.profile))summary.set(a.r.profile,{same:0,different:0})
      const v=summary.get(a.r.profile)
      const temp=numeric(s.tempC)&&numeric(a.r.tempC)
      if(+a.r.reading!==+s.reading||temp&&+s.tempC!==+a.r.tempC)v.different++
      else if(temp)v.same++
    }
    return [...summary].map(([profile,v])=>({profile,...v})).filter(v=>v.same||v.different)
  }
  function diagnose(items){
    const byTime=new Map(),channels=new Map()
    function group(map,id,a){
      if(!map.has(id))map.set(id,[])
      map.get(id).push(a)
    }
    for(const a of items){
      if(a.issues.includes('Conflicting history'))group(byTime,JSON.stringify([a.r.serial,a.r.time]),a)
      if(a.r.channel)group(channels,JSON.stringify([a.r.channel,a.r.time]),a)
      if(a.mismatch&&a.p?.convention==='rst'&&numeric(a.r.reading)){
        const {cf,initial,a:x,b,c,pressureUnit}=a.p,L=+a.r.reading,ref=a.r.reference
        const scale=pressureUnit==='MPa'?1000:1
        if([cf,initial,x,b,c,ref.linear,ref.polynomial].every(Number.isFinite)&&
          Math.abs(scale*cf*(L-initial)-ref.linear)<=1e-6&&
          Math.abs(scale*(x*L**2+b*L+c)-ref.polynomial)<=1e-6)
          a.issues.push('Consistent with reversed linear sign and omitted temperature correction')
      }
    }
    for(const list of channels.values()){
      if(new Set(list.map(a=>a.r.profile)).size>1)for(const a of list){
        a.state='held';a.issues.push('Channel assigned to multiple profiles at this time')
      }
    }
    for(const list of byTime.values()){
      const keys=['profile','reading','hz','tempC','baro','note','loggerKPa','linear','polynomial','head','elevation','depth']
      const changed=keys.filter(k=>new Set(list.map(a=>String(a.r[k]??a.r.reference[k]??''))).size>1)
      for(const a of list)a.issues.push(list.length+' source rows differ in '+changed.join(', ')+
        (a.r.time.endsWith('00:00:00')?' (midnight, check original times)':''))
    }
    return byTime.size
  }
  function series(rows,profile,from='',to=''){
    if(from&&to&&from>to)throw Error('Start date must precede end date.')
    const selected=rows.filter(a=>a.r.profile===profile&&(!from||a.r.time.slice(0,10)>=from)&&(!to||a.r.time.slice(0,10)<=to))
      .sort((a,b)=>a.r.time.localeCompare(b.r.time))
    let gap=true
    const points=[],counts={held:0,reference:0,repeat:0}
    for(const a of selected){
      if(a.state!=='calculated'){
        counts[a.state]++
        if(a.state!=='repeat')gap=true
        continue
      }
      const time=a.r.time
      const ms=Date.parse(time.length===10?time+'T00:00:00Z':time.replace(' ','T')+'Z')
      const pressure=a.actual[a.p.method]
      if(!Number.isFinite(ms)||!Number.isFinite(pressure))throw Error('Invalid series input')
      points.push({time,ms,pressure,head:a.actual.head,elevation:a.actual.elevation,depth:a.actual.depth,
        gap,review:[a.missing.length?'Excel':'',a.r.warning?'Logger':'',Math.abs(a.offset)>1e-6?'C':''].filter(Boolean).join(', ')})
      gap=false
    }
    return {points,counts}
  }
  const metrics=['pressure','elevation','depth']
  function batch(rows,profiles,indices,from='',to=''){
    const chosen=new Map()
    for(const i of indices){
      if(!Number.isInteger(i)||!profiles[i])throw Error('Check the instrument selection.')
      chosen.set(i,[])
    }
    if(!chosen.size)throw Error('Select at least one instrument revision.')
    for(const row of rows)chosen.get(row.r.profile)?.push(row)
    return Array.from(chosen,([i,list])=>{
      const {points,counts}=series(list,i,from,to)
      const latest=points.at(-1),previous=points.at(-2),stats={}
      for(const field of metrics){
        let min=null,max=null,n=0
        for(const pt of points){
          const v=pt[field]
          if(!Number.isFinite(v))continue
          n++
          if(min===null||v<min)min=v
          if(max===null||v>max)max=v
        }
        const last=latest?.[field]??null,prior=previous?.[field]??null
        const delta=Number.isFinite(last)&&Number.isFinite(prior)?last-prior:null
        stats[field]={n,min,max,last,prior,delta}
      }
      return {i,p:profiles[i],points,counts,stats,latest,previous,flags:points.filter(a=>a.review).length}
    })
  }
  function sharedDatum(group){
    const datum=group[0]?.p.datum?.trim()
    return !!datum&&group.every(s=>s.p.datum?.trim()===datum)
  }
  return {series,evidence,diagnose,batch,metrics,sharedDatum}
})()
if(typeof module!=='undefined')module.exports=VwpMonitoring
