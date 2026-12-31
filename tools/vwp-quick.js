'use strict'
const $=id=>document.getElementById(id),val=id=>$(id).value.trim()
let loaded=null,pending=null,demoMode=false,logger=null,source='manual',csv=''
const pdfLib=async()=>{
  const url=base64=>URL.createObjectURL(new Blob([Uint8Array.fromBase64(base64)],{type:'text/javascript'}))
  const lib=await import(url('/*PDF*/'))
  lib.GlobalWorkerOptions.workerSrc=url('/*WORKER*/')
  return lib
}
let pdfEngine
function clear(){
  pending=null
  $('output').hidden=true
  $('status').textContent=''
  csv=''
  $('linear').hidden=val('method')!=='linear'
  $('polynomial').hidden=!$('linear').hidden
  $('lu').hidden=val('kind')!=='lu'
  $('bar').hidden=val('barometric')!=='apply'
  $('typed').hidden=!!logger
  $('picker').hidden=!logger
  $('evidence').hidden=!logger
  $('manual').hidden=!logger
}
document.addEventListener('input',e=>{
  if(e.target.id==='data')readingFile=''
  if(e.target.closest('#project'))return
  if(['serial','kind','unit','a','b','c','cf','tk','k'].includes(e.target.id)){
    source='manual'
    if(e.target.id==='serial')loaded=null
    $('cert').textContent='Manual or edited calibration. Review all factors.'
  }
  if(e.target.id!=='confirm')$('confirm').checked=false
  clear()
})
function set(data){for(const [k,v] of Object.entries(data))$(k).value=v}
function reset(){
  readingFile='';loaded=null;demoMode=false;$('suggestion').textContent=''
  for(const el of document.querySelectorAll('input,select,textarea')){
    if(el.closest('#project'))continue
    el.disabled=false
    if(el.tagName==='SELECT')el.selectedIndex=0
    else if(el.type==='checkbox')el.checked=false
    else el.value=el.defaultValue
  }
  logger=null
  source='manual'
  $('cert').textContent='Enter your calibration factors or choose a PDF.'
  $('info').textContent='Paste observations or choose a file.'
  clear()
}
$('reset').onclick=reset
$('demo').onclick=()=>{
  reset()
  demoMode=true
  set({serial:'DEMO-01',unit:'kPa',cf:'0.12',tk:'-0.02',initial:1000,initialTempC:8,
    temperature:'apply',barometric:'apply',initialBaro:100,tipM:620,groundM:650,datum:'Local',
    data:'2026-01-01, 900, 8, 100\n2026-02-01, 890, 9, 99\n2026-03-01, 875, 8, 100'})
  $('levels').open=true
  $('cert').textContent='Synthetic example. Clear before entering field data.'
  $('confirm').checked=true
  clear()
  $('run').click()
  document.querySelectorAll('input,select,textarea,#load,#manual').forEach(el=>{if(!el.closest('#project'))el.disabled=true})
  $('cert').textContent='Synthetic example. Select Clear to start a new calculation.'
}
$('upload').onclick=()=>$('pdf').click()
$('load').onclick=()=>$('file').click()
$('manual').onclick=()=>{
  readingFile='';logger=null
  $('confirm').checked=false
  $('info').textContent='Manual observations'
  clear()
}
for(const id of ['pdf','file'])$(id).onchange=async()=>{
  const f=$(id).files[0]
  if(!f)return
  $(id).value=''
  const isPDF=id==='pdf', msg=$(isPDF?'cert':'info')
  if(isPDF)reset()
  else {logger=null;$('data').value='';$('format').value='';$('format').selectedIndex=0;$('confirm').checked=false;clear()}
  msg.textContent='Reading file…'
  const inputs=[...document.querySelectorAll('input,select,textarea,button')]
  inputs.forEach(i=>i.disabled=true)
  try{
    if(isPDF){
      pdfEngine??=await pdfLib()
      const task=pdfEngine.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false})
      try{
        const doc=await task.promise
        if(doc.numPages!==1)throw Error('Use a single-page certificate.')
        const text=(await(await doc.getPage(1)).getTextContent()).items.map(i=>i.str).join(' ')
        const {serial,pressureUnit,convention,...factors}=VwpSimple.certificate(text)
        set({...factors,serial,unit:pressureUnit,kind:convention})
        source='certificate'
        suggest({serial,pressureUnit,convention,...factors})
        msg.textContent='Extracted from '+f.name+'. Check all factors and enter site readings.'
      }finally{await task.destroy()}
    }else{
      readingFile=f.name
      const text=(await f.text()).replace(/^\uFEFF/,'')
      if(/^"?(TOA5|Model)"?,/.test(text)){
        const file=VwpLogger.parse(text)
        const channels=new Map()
        for(const r of file.samples)if(!r.empty)channels.set(r.channelKey,r.channel)
        if(!channels.size)throw Error('No populated channels.')
        $('channel').replaceChildren(new Option('Choose a channel',''))
        for(const [k,v] of channels)$('channel').add(new Option(file.info.station+' / '+file.info.logger+' / channel '+v,k))
        logger=file
        loggerMessage=''
        $('evidence').textContent=''
        msg.textContent=file.info.format+' • '+file.gaps.length+' sequence warnings. '+
          (file.info.clockDifferenceSeconds===undefined?'': 'Computer minus logger clock '+file.info.clockDifferenceSeconds+' s. ')+
          'Original times retained. Uses B readings only.'
      }else{
        $('data').value=text
        msg.textContent='Check the column order and reading format. Remove headers.'
      }
    }
  }catch(e){msg.textContent='Review required. '+e.message+' Enter values manually if needed.'}
  finally{inputs.forEach(i=>i.disabled=false);clear()}
}
function rows(id){
  const text=val(id)
  if(!text)return []
  return VwpImport.csvRows(text.replaceAll('\t',',')).map(r=>r.map(s=>s.trim()))
}
function requireInput(test,msg){if(!test)throw Error(msg)}
function date(s){return s.length===10?s+' 00:00:00':s.replace('T',' ')+(s.length===16?':00':'')}
function number(s){requireInput(s&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(+s),'Check time series values.');return +s}
function cell(row,v){row.insertCell().textContent=v??'—'}
function safe(v){
  let s=String(v??'')
  if(typeof v!=='number'&&/^\s*[=+@\-\t\r]/.test(s))s="'"+s
  return '"'+s.replaceAll('"','""')+'"'
}
function settings(){
    const serial=val('serial'),revision='session',convention=val('kind'),unit=convention==='rst'?'B':'LU'
    const p={serial,id:loaded?.serial===serial?loaded.id:serial,revision,source,status:'active',pressureUnit:val('unit'),unit,convention,
      method:val('method'),temperature:val('temperature'),barometric:val('barometric'),zeroMode:val('zeroMode'),
      baroUnit:'kPa',k:unit==='B'?1:val('k')}
    for(const id of ['cf','tk','a','b','c','initial','initialTempC','initialBaro','tipM','groundM','datum','kPaPerM'])p[id]=val(id)
    requireInput(serial&&p.pressureUnit&&p.initial&&p.temperature&&p.barometric,'Enter serial, units, installation zero and both correction choices.')
    if(p.method==='polynomial'&&p.zeroMode==='supplied')requireInput(p.c,'Enter supplied C.')
    if(p.barometric==='omit'){p.initialBaro=loaded?.initialBaro??'';p.baroUnit=loaded?.baroUnit??''}
    const entry=VwpImport.register([p])[0]
    requireInput(!entry.issues.length,entry.issues.join(', '))
    return p
}
$('run').onclick=()=>{
  clear()
  try{
    requireInput($('confirm').checked,'Check your inputs and tick the confirmation box.')
    const p=settings(),{serial,revision,unit}=p
    const barometers=rows('air').map(([time,value,...more])=>{
      requireInput(!more.length&&time.length>=16,'Use a full time for each barometer observation.')
      return {time:date(time),value:number(value),unit:'kPa',source:'external'}
    })
    const ground=rows('surface').map(([time,value,...more])=>{
      requireInput(!more.length&&time.length===10,'Provide ground surveys by date.')
      return {serial,revision,from:date(time),groundM:number(value),datum:p.datum,source:'survey'}
    })
    const stress=VwpSimple.stressHistory(rows('stress'))
    let samples
    if(logger){
      requireInput(unit==='B'&&val('channel'),'Choose a logger channel and matching B-unit profile.')
      samples=logger.samples.filter(r=>r.channelKey===val('channel'))

    }else{
      samples=rows('data').map(([time,value,tempC='',baro='',...more])=>{
        requireInput(!more.length&&time&&value,'Check the four input columns.')
        requireInput(/^\d{4}-\d\d-\d\d(?:[ T]\d\d:\d\d(?::\d\d)?)?$/.test(time),'Check date and time format.')
        requireInput(!barometers.length||time.length>10,'Include observation times to pair external barometers.')
        return {time:time.length===10?time:date(time),originalTime:time,value,tempC,baro}
      })
    }
    requireInput(samples.length,'Enter at least one observation.')
    const air=new Map()
    for(const b of barometers){
      requireInput(!air.has(b.time)&&VwpImport.validTime(b.time)&&b.value>0,'Invalid or duplicate barometer observation.')
      air.set(b.time,b.value)
    }
    let output
    if(logger){
      const files=[{samples}]
      const maps=[{serial,revision,channelKey:val('channel'),confirmed:true,barometerSource:'external'}]
      output=VwpLogger.reconcile(files,maps,[p],[],{ground,barometers}).records.map(r=>({sample:r,r:r.result}))
    }else{
      const manual=samples.map(s=>{
        const extra=air.get(s.time)
        requireInput(!(s.baro&&extra!==undefined&&+s.baro!==extra),'Conflicting barometer values.')
        return {time:s.time,serial,revision,unit,tempC:s.tempC,baro:s.baro||extra,baroUnit:'kPa',[val('format')]:s.value}
      })
      const batch=VwpCalc.calculate([p],manual)
      const events=ground.sort((a,b)=>a.from.localeCompare(b.from))
      requireInput(events.every((e,i)=>VwpImport.validTime(e.from)&&(!i||e.from!==events[i-1].from)),'Check ground dates.')
      output=batch.readings.map((r,i)=>{
        const z=r.calculation
        if(events.length&&Number.isFinite(z?.elevationM)){
          const survey=events.findLast(e=>e.from<=date(r.values.time))
          z.depthM=survey?survey.groundM-z.elevationM:null
          z.groundSurvey=survey
        }
        return {r,sample:samples[i]}
      })
    }
    const headings=['Time','B / LU','°C','kPa','Head m','Elevation m','Depth m','Ru','Review']
    const lines=[headings.concat(['Serial','Method','Datum','Hz','Air kPa','Temperature correction kPa','Air correction kPa','Stress kPa','Ground m','Source','Logger kPa','Original time','Record','Reading unit','Water kPa/m'])]
    const table=$('table')
    table.replaceChildren()
    const head=table.createTHead().insertRow()
    for(const name of headings){const th=document.createElement('th');th.textContent=name;head.append(th)}
    const body=table.createTBody()
    let valid=0,last=null
    const fmt=v=>Number.isFinite(v)?v.toFixed(3):v??'—'
    for(const {sample:s,r} of output){
      const z=r?.calculation, v=r?.values
      const ok=Number.isFinite(z?.pressureKPa)
      const {ru,stress:load}=stress(s.time,z?.pressureKPa)
      const reason=ok?[val('tipM')&&!Number.isFinite(z.elevationM)?'Check datum':'',!Number.isFinite(z.headM)?'Check water unit weight':'',val('stress')&&!Number.isFinite(ru)?'No stress coverage':'',
        val('surface')&&!Number.isFinite(z.depthM)?'No ground coverage':'',...(s.review||[])].filter(Boolean).join(' · '):
        [...(s.issues||[]),...(r?.issues||[]),...(z?.issues||[]),r?.repeat?'Repeat':''].filter(Boolean).join(' · ')||'Held'
      const values=[s.time,v?.reading??r?.expected??s.reading,v?.tempC??s.tempC,z?.pressureKPa,z?.headM,z?.elevationM,z?.depthM,ru,reason]
      lines.push(values.concat([serial,p.method,p.datum,v?.hz,v?.baro,z?.temperatureKPa,z?.barometricKPa,load,z?.groundSurvey?.groundM??(ground.length?'':p.groundM),s.channelKey||'manual',s.loggerKPa,s.raw?.[0]??s.originalTime??s.time,s.record,unit,p.kPaPerM]))
      if(ok){valid++;if(!last||s.time>last[0])last=values}
      if(lines.length<=201){const row=body.insertRow();values.forEach(v=>cell(row,fmt(v)))}
    }
    $('summary').textContent=serial+' • '+valid+' of '+output.length+' calculated • '+p.method+' • Temperature '+p.temperature+' • Barometric '+p.barometric+
       (last?' • Latest calculated '+last[0]:'')+(output.length>200?' • First 200 shown, all rows in CSV':'')
    $('metrics').replaceChildren()
    if(last)headings.slice(3,8).forEach((label,i)=>{
      const div=document.createElement('div'),strong=document.createElement('strong')
      div.textContent=label==='kPa'?'Pressure kPa':label
      strong.textContent=fmt(last[i+3])
      div.append(strong);$('metrics').append(div)
    })
    csv=lines.map(row=>row.map(safe).join(',')).join('\r\n')
    pending={p,output}
    $('output').hidden=false
    $('status').textContent=valid?'Results ready below.':'No pressure results. Check the Review column.'
    $('output').scrollIntoView({block:'nearest'})
  }catch(e){$('status').textContent=e.message}
}
$('save').onclick=()=>{
  if(!csv)return
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
  a.download='openTILT-VWP.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
