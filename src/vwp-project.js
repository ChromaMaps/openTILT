'use strict'
const VwpProject=((imp,calc)=>{
  const schema='openTILT-monitoring-1',empty=()=>({schema,profiles:[],rows:[]})
  const fields=['linear','polynomial','head','elevation','depth']
  const finite=Number.isFinite,key=(...args)=>JSON.stringify(args)
  const check=ok=>{if(!ok)throw Error('Invalid monitoring project or profile. Check serial, factors and source.')}
  const scalar=x=>typeof x==='string'||finite(x)
  const flat=o=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.values(o).every(scalar)
  function profile(raw){
    check(flat(raw))
    const entry=imp.register([{...raw,revision:'new'}])[0]
    check(!entry.issues.length)
    const p=entry.values
    check(['rst','lu'].includes(p.convention)&&['linear','polynomial'].includes(p.method)&&
      ['apply','omit'].includes(p.temperature)&&['apply','omit'].includes(p.barometric)&&
      ['installation','supplied'].includes(p.zeroMode)&&p.initial>0)
    if(p.barometric==='omit'&&p.initialBaro===null)p.baroUnit=''
    return Object.fromEntries(Object.entries(p).map(([k,v])=>[k,v??'']))
  }
  function merge(project,batch){
    const profiles=project.profiles.slice(),rows=project.rows.slice()
    const ids=new Map(profiles.map((p,i)=>[key(profile(p)),i]))
    const map=batch.profiles.map(raw=>{
      const p=profile(raw),id=key(p)
      if(!ids.has(id)){
        ids.set(id,profiles.length)
        p.revision='r'+(1+profiles.filter(q=>p.serial===q.serial).length)
        profiles.push(p)
      }
      return ids.get(id)
    })
    const seen=new Set(rows.map(r=>key(r)))
    for(const raw of batch.rows){
      const {reference={},profile:i,...rest}=raw
      check(flat(rest)&&flat(reference)&&Object.keys(reference).every(k=>fields.includes(k)))
      check(['origin','time','serial'].every(k=>typeof rest[k]==='string'))
      check(i===null||Number.isInteger(i)&&map[i]!=null&&profiles[map[i]].serial===rest.serial)
      check(Object.keys(rest).every(k=>['origin','time','serial','note','reading','hz','tempC','baro','channel',
        'loggerKPa','record','originalTime','expected','warning'].includes(k)))
      check(rest.expected===undefined||typeof rest.expected==='string')
      const r={...rest,profile:i===null?null:map[i],reference}
      const id=key(r)
      if(!seen.has(id)){rows.push(r);seen.add(id)}
    }
    return {schema,profiles,rows}
  }
  function open(data){
    check(data?.schema===schema&&Array.isArray(data.rows)&&Array.isArray(data.profiles))
    const project=merge(empty(),data)
    check(project.profiles.length===data.profiles.length&&project.profiles.every((p,i)=>p.revision===data.profiles[i].revision))
    return project
  }
  function suggest(project,{serial,channel}){
    const hits=new Set()
    if(channel)for(const r of project.rows)if(r.channel===channel&&r.profile!==null)hits.add(r.profile)
    if(serial)project.profiles.forEach((p,i)=>{if(p.serial===serial)hits.add(i)})
    return [...hits]
  }
  function audit(project){
    const groups=new Map(),out=[]
    for(const r of project.rows){
      const p=project.profiles[r.profile],ref=r.reference,issues=[],diff={},missing=[],actual={}
      const hasRaw=[r.reading,r.hz].some(x=>String(x??'').trim())
      const historical=!hasRaw&&finite(ref[p?.method])
      if(!p)issues.push('Check calibration')
      if(!imp.validTime(r.time))issues.push('Check time')
      if(r.note&&!/^reading$/i.test(r.note))issues.push(r.note)
      if(!hasRaw&&!historical)issues.push('Missing reading or saved pressure')
      let offset
      if(p&&hasRaw&&!issues.length){
        const {serial,revision,unit}=p
        const obs={serial,revision,unit,time:r.time,reading:r.reading,hz:r.hz,tempC:r.tempC,baro:r.baro,baroUnit:'kPa'}
        const run=method=>calc.calculate([{...p,method}],[obs]).readings[0]
        const a=run(p.method),z=a.calculation
        issues.push(...a.issues,...(z?.issues||[]))
        if(finite(z?.pressureKPa)){
          actual[p.method]=z.pressureKPa
          offset=z.zero?.offsetKPa
          Object.assign(actual,{head:z.headM,elevation:z.elevationM,depth:z.depthM})
          const alt=p.method==='linear'?'polynomial':'linear'
          if(alt in ref)actual[alt]=run(alt).calculation?.pressureKPa
        }else issues.push('No pressure')
      }else if(historical&&!issues.length&&p.kPaPerM>0){
        actual.head=ref[p.method]/p.kPaPerM
        if(finite(p.tipM)&&p.datum)actual.elevation=p.tipM+actual.head
        if(finite(actual.elevation)&&finite(p.groundM))actual.depth=p.groundM-actual.elevation
      }
      for(const k of fields){
        if(!(k in ref)&&!r.expected?.split(',').includes(k))continue
        if(historical&&k===p.method)continue
        if(!finite(ref[k])||!finite(actual[k]))missing.push(k)
        else diff[k]=actual[k]-ref[k]
      }
      const item={r,p,issues,actual,diff,missing,offset,historical,
        mismatch:Object.values(diff).some(d=>Math.abs(d)>1e-6),state:issues.length?'held':historical?'reference':'calculated'}
      out.push(item)
      if(!r.serial||!imp.validTime(r.time))continue
      const id=key(r.serial,r.time.replace('T',' ')+(r.time.length===16?':00':''))
      if(!groups.has(id))groups.set(id,[])
      groups.get(id).push(item)
    }
    for(const list of groups.values()){
      if(list.length<2)continue
      const signatures=new Set(list.map(({r})=>key(r.profile,...['reading','hz','tempC','baro','note'].map(k=>String(r[k]??'')))))
      const conflict=signatures.size>1||[...fields,'loggerKPa'].some(k=>{
        const values=list.map(({r})=>k==='loggerKPa'&&String(r[k]??'').trim()?Number(r[k]):r.reference[k]).filter(finite)
        return values.length>1&&Math.max(...values)-Math.min(...values)>1e-6
      })
      if(conflict)for(const a of list){a.state='held';a.issues.push('Conflicting history')}
      else for(const a of list.slice(1))if(a.state!=='held')a.state='repeat'
    }
    for(const item of out)if(item.mismatch){
      item.issues.push('Excel difference')
      item.state='held'
    }
    return out
  }
  return {empty,merge,open,suggest,audit,fields}
})(typeof module!=='undefined'?require('./vwp'):VwpImport,typeof module!=='undefined'?require('./vwp-calc'):VwpCalc)
if(typeof module!=='undefined')module.exports=VwpProject
