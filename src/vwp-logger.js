'use strict'
// Read-only logger adapter. Channel labels identify inputs, never a sensor calibration.
const VwpLogger = ((parser,engine)=>{
  const key=(...parts)=>JSON.stringify(parts)
  const check=(ok,why)=>{if(!ok) throw Error(why)}
  const decimal=s=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(+s)
  const stamp=s=>String(s).replaceAll('/','-').replace('T',' ')
  const valid=s=>typeof s==='string'&&s.length===19&&s[10]===' '&&parser.validTime(s)
  const seconds=s=>Date.parse(s.replace(' ','T')+'Z')/1000
  const missing=s=>/^(?:NAN)?$/i.test(s)
  function campbell(rows) {
    const [[,station,model,logger,,,,table],names,units,processing]=rows
    check(model==='CR300'&&table==='VWP_Table'&&station&&logger,'Unsupported Campbell table or missing identity')
    check(names?.[0]==='TIMESTAMP'&&names[1]==='RECORD'&&units?.[0]==='TS'&&units[1]==='RN'&&
      units.length===names.length&&processing?.length===names.length,'Invalid TOA5 header')
    const channels=new Map()
    names.slice(2).forEach((name,j)=>{
      const m=/^(Bunits|kPa|VW_Temp)\(([1-9]\d*)\)$/.exec(name)
      check(m&&processing[j+2]==='Smp','Unknown channel or sampling method')
      const [,field,id]=m, channel=channels.get(id)||{}
      check(!channel[field],'Duplicate channel')
      check(['',({Bunits:'B Units',kPa:'kPa',VW_Temp:'deg C'})[field]].includes(units[j+2]),'Unexpected channel units')
      channel[field]=j+2
      channels.set(id,channel)
    })
    check(channels.size&&[...channels.values()].every(c=>c.Bunits&&c.VW_Temp&&c.kPa),'Incomplete channel triplet')
    return {format:'TOA5',station,logger,start:4,width:names.length,
      decode(raw){
        return Array.from(channels,([channel,c])=>{
          const reading=raw[c.Bunits],tempC=raw[c.VW_Temp],loggerKPa=raw[c.kPa]
          const empty=missing(reading)&&missing(loggerKPa)
          return {channel,reading,tempC,loggerKPa,empty,issues:[],
            review:loggerKPa && decimal(loggerKPa)&&+loggerKPa===0?['verify logger pressure zero']:[]}
        })
      }}
  }
  function rst(rows) {
    const start=rows.findIndex(r=>r[0]==='UNITS->')+1
    check(start>1&&/^DT2011B\b/.test(rows[0][1]),'Unsupported RST model')
    const header=rows.slice(0,start)
    function field(name) {
      const hits=header.filter(r=>r[0]===name)
      check(hits.length===1&&hits[0][1],'Missing or repeated '+name)
      return hits[0]
    }
    const station=field('Name')[1],logger=field('Serial Number')[1]
    const names=field('TIMESTAMP'),units=header.at(-1)
    check(names.length===15&&names.slice(0,12).join('|')===
      'TIMESTAMP|RECORD|BATTERY|VW 1|Therm 1||||VW 1|Therm 1|LOGGER TEMP|RESET'&&
      names[14]==='STATUS 0x'&&units.slice(2,11).join('|')==='Volts|B Units|deg C||||B Units|Ohms|deg C',
      'Unexpected DT2011B columns or units')
    const types=header.filter(r=>r[7]==='Unit Type')
    check(types.length===1&&types[0][8]==='Disabled','Review logger conversion settings')
    const advertised=field('Number Of Records')[1]
    check(/^\d+$/.test(advertised)&&+advertised===rows.length-start,'Record count mismatch')
    const first=stamp(field('Start Time').slice(1,3).join(' '))
    const clocks=field('Current Time')
    const current=stamp(clocks.slice(1,3).join(' ')),end=stamp(clocks.slice(4,6).join(' '))
    check(valid(first)&&valid(current)&&valid(end)&&end>=first&&clocks[3]==='Logger Time','Invalid logger clocks')
    const interval=field('Current Interval')[1]
    check(field('Sampling Rate')[1]==='FIXED'&&/^\d+:[0-5]?\d:[0-5]?\d$/.test(interval),'Check sampling interval')
    const [h,m,s]=interval.split(':').map(Number),cadence=h*3600+m*60+s
    check(Number.isSafeInteger(cadence)&&cadence>0,'Invalid interval')
    return {format:'DT2011B',station,logger,start,width:15,first,end,cadence,
      clockDifferenceSeconds:seconds(current)-seconds(end),
      decode(raw){
        const issues=[],reading=raw[8],tempC=raw[4]
        if(!decimal(raw[3])||!decimal(reading)||Math.abs(+raw[3]-Number(reading))>0.050001)
          issues.push('check displayed and full B values')
        if(raw[11]!=='0'||!/^0+$/.test(raw[14]))issues.push('reset or status flag')
        return [{channel:'1',reading,tempC,displayB:raw[3],ohms:raw[9],loggerTempC:raw[10],
          battery:raw[2],issues,review:[]}]
      }}
  }

  function parse(input) {
    const rows=parser.csvRows(input)
    const type=rows[0]?.[0]
    check(type==='TOA5'||type==='Model','Unknown logger format')
    const {decode,...info}=type==='TOA5'?campbell(rows):rst(rows)
    check(rows.length>info.start,'Empty logger history')
    const samples=[],gaps=[]
    let previous
    for(const raw of rows.slice(info.start)){
      check(raw.length===info.width,'Wrong logger row width')
      const time=stamp(raw[0]),record=raw[1],problems=[]
      if(!/^\d+$/.test(record)||!Number.isSafeInteger(+record))problems.push('invalid record')
      if(!valid(time)||time.startsWith('2000-01-01 00:00:00')||
         (info.first&&(time<info.first||time>info.end)))problems.push('check timestamp')
      if(!problems.length){
        if(previous){
          const delta=seconds(time)-seconds(previous.time)
          if(delta<0||+record<+previous.record)problems.push('out of order')
          if(+record!==+previous.record+1||info.cadence&&delta!==info.cadence)
            gaps.push({previous,record,time,delta})
        }
        previous={record,time}
      }
      for(const part of decode(raw)){
        const issues=problems.concat(part.issues)
        if(!part.empty){
          if(!decimal(part.reading)||!(+part.reading>0))issues.push('invalid B reading')
          if(!decimal(part.tempC))issues.push('invalid sensor temperature')
        }else issues.push('empty channel')
        const channelKey=key(info.format,info.station,info.logger,part.channel)
        samples.push({...part,channelKey,time,record,raw,issues})
      }
    }
    return {info,header:rows.slice(0,info.start),samples,gaps}
  }

  // A confirmed deployment maps one channel to one revision over [from, until).
  function reconcile(files,mappings,profiles,manual=[],context={}) {
    const barometers=new Map(),surfaces=new Map()
    const present=x=>typeof x==='string'&&!!x.trim()
    for(const b of context.barometers||[]){
      check(present(b.source)&&valid(b.time)&&Number.isFinite(b.value)&&b.value>0&&
        ['kPa','MPa','mbar'].includes(b.unit),'Invalid barometer input')
      const k=key(b.source,b.time)
      check(!barometers.has(k),'Duplicate barometer timestamp')
      barometers.set(k,{...b})
    }
    for(const g of context.ground||[]){
      check(present(g.source)&&present(g.serial)&&present(g.revision)&&present(g.datum)&&
        valid(g.from)&&Number.isFinite(g.groundM),'Invalid ground survey')
      const k=key(g.serial,g.revision)
      if(!surfaces.has(k))surfaces.set(k,[])
      surfaces.get(k).push({...g})
    }
    for(const events of surfaces.values()){
      events.sort((a,b)=>a.from.localeCompare(b.from))
      check(events.every((e,i)=>!i||e.from!==events[i-1].from),'Duplicate ground survey date')
    }
    const records=[],pending=[],seen=new Map()
    for(const m of mappings){
      check(present(m.channelKey)&&present(m.serial)&&present(m.revision)&&m.confirmed===true&&
        (!m.from||valid(m.from))&&(!m.until||valid(m.until))&&
        (!m.from||!m.until||m.from<m.until),'Invalid or unconfirmed deployment')
    }
    files.forEach(({samples},file)=>{
      for(const sample of samples){
        const row={...sample,file,issues:[...sample.issues]}
        records.push(row)
        if(row.empty||!valid(row.time)||row.issues.includes('check timestamp'))continue
        const k=key(row.channelKey,row.time)
        if(!seen.has(k))seen.set(k,[])
        seen.get(k).push(row)
      }
    })
    for(const group of seen.values()){
      const signatures=new Set(group.map(r=>key(r.reading,r.tempC,r.loggerKPa,r.issues)))
      for(const r of group){
        if(signatures.size>1)r.issues.push('conflicting logger samples')
        const hits=mappings.filter(m=>m.channelKey===r.channelKey&&(!m.from||m.from<=r.time)&&(!m.until||r.time<m.until))
        if(hits.length!==1){r.issues.push(hits.length?'ambiguous deployment':'unmapped channel');continue}
        const {serial,revision,barometerSource}=hits[0]
        const barometer=barometers.get(key(barometerSource,r.time))
        if(barometer)r.barometer=barometer
        pending.push({r,observation:{serial,revision,time:r.time,unit:'B',reading:r.reading,
          tempC:r.tempC,baro:barometer?.value,baroUnit:barometer?.unit,source:r.channelKey,note:r.issues.join(', ')}})
      }
    }
    const batch=engine.calculate(profiles,[...manual,...pending.map(p=>p.observation)])
    pending.forEach(({r,observation},i)=>{
      r.result=batch.readings[manual.length+i]
      const z=r.result.calculation
      if(!z||!Number.isFinite(z.elevationM))return
      const events=surfaces.get(key(observation.serial,observation.revision))
      if(!events)return
      // Preserve the register-based depth separately. Never move the installed tip.
      z.registerDepthM=z.depthM
      z.depthM=null
      const survey=events.findLast(g=>g.from<=r.time)
      if(!survey||survey.datum!==z.datum||!Number.isFinite(survey.groundM-z.elevationM)){
        z.review.push('check dated ground survey and datum')
        return
      }
      z.groundSurvey=survey
      z.depthM=survey.groundM-z.elevationM
    })
    return {records,batch}
  }
  return {parse,reconcile}
})(typeof module!=='undefined'?require('./vwp'):VwpImport,
   typeof module!=='undefined'?require('./vwp-calc'):VwpCalc)
if(typeof module!=='undefined')module.exports=VwpLogger
