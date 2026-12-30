'use strict'
const VwpSimple=(()=>{
  // Extract candidates only. Never import shipped zeros as site observations.
  function certificate(text) {
    const t=text.replaceAll('−','-').replace(/\s+/g,' ')
    const lu=/Linear Unit with K\s*=/.test(t)
    const unique=(re,what)=>{
      const hits=[...t.matchAll(re)]
      if(hits.length!==1)throw Error('Check '+what+' manually. Expected one readable certificate.')
      return hits[0]
    }
    const serial=unique(lu?/\b(100D\d{7})\b/g:/\b(VW\d{6})\b/g,'serial')[1]
    const factors={}
    const units=new Set()
    for(const [name,tag] of Object.entries({cf:lu?'C\\s*f':'CF',tk:lu?'C\\s*T':'Tk',a:'A',b:'B'})){
      const matches=[...t.matchAll(new RegExp('\\b'+tag+'\\s*=\\s*([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[Ee][+-]?\\d+)?)\\s*(kPa|MPa)\\s*/\\s*'+
        (name==='tk'?'°\\s*C':lu?'LU':'\\(?B\\s*unit'),'g'))]
      if(!matches.length||matches.length>1&&!(lu&&name==='tk'&&matches.length===2&&matches[0][1]===matches[1][1])||
        !Number.isFinite(+matches[0][1]))throw Error('Check '+name+' manually.')
      matches.forEach(m=>units.add(m[2]))
      factors[name]=matches[0][1]
    }
    const k=lu?unique(/Linear Unit with K\s*=\s*([0-9.]+)/g,'LU factor')[1]:'1'
    if(units.size!==1||!Number.isFinite(+k)||!(+k>0)) throw Error('Check units manually.')
    return {...factors,k,serial,pressureUnit:[...units][0],convention:lu?'lu':'rst'}
  }
  // Ru is conditional on a supplied total vertical stress, never inferred from elevation alone.
  function stressHistory(rows) {
    const events=rows.map(([from,value,...extra])=>{
      if(extra.length||!/^\d{4}-\d\d-\d\d$/.test(from)||!Number.isFinite(Date.parse(from))||
        new Date(from).toISOString().slice(0,10)!==from||!Number.isFinite(+value)||!(+value>0))
        throw Error('Use an effective date and positive total vertical stress in kPa.')
      return {from,stress:+value}
    }).sort((a,b)=>a.from.localeCompare(b.from))
    if(events.some((r,i)=>i&&events[i-1].from===r.from))throw Error('Duplicate stress date.')
    return (time,pressure)=>{
      const event=events.findLast(e=>e.from<=time.slice(0,10))
      const ru=event&&Number.isFinite(pressure)?pressure/event.stress:null
      return {stress:event?.stress??null,ru:Number.isFinite(ru)?ru:null}
    }
  }
  return {certificate,stressHistory}
})()
if(typeof module!=='undefined')module.exports=VwpSimple
