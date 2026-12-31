'use strict'
let project=VwpProject.empty(),historyRows=[],dirty=false
const tell=text=>$('message').textContent=text
const label=p=>[p.id===p.serial?'':p.id,p.serial,p.revision,p.method,p.source].filter(Boolean).join(' / ')
const reason=a=>[...a.issues,a.r.warning,a.missing.length?'Unavailable '+a.missing.join(', '):'',
  Math.abs(a.offset)>1e-6?'Supplied C differs from installation':''].filter(Boolean).join(' | ')
function review(){
  const mode=val('filter'),i=val('profiles')
  const list=historyRows.filter(a=>(!i||a.r.profile===+i)&&(mode==='missing'?a.missing.length:mode==='mismatch'?a.mismatch:a.state===mode))
  $('shown').textContent=list.length+' rows. First 100 shown. Differences are calculated minus Excel. Export for all instruments.'
  const table=$('review')
  table.replaceChildren()
  const head=table.createTHead().insertRow()
  for(const name of ['Serial','Time','Status','kPa','Excel kPa','Δ linear kPa','Δ poly kPa','Δ elevation m','Review','Source']){
    const th=document.createElement('th');th.textContent=name;head.append(th)
  }
  const body=table.createTBody()
  for(const a of list.slice(0,100)){
    const tr=body.insertRow(),m=a.p?.method
    for(const v of [a.r.serial,a.r.time,a.state,a.actual[m],a.r.reference[m],a.diff.linear,a.diff.polynomial,a.diff.elevation,reason(a),a.r.origin])
      cell(tr,Number.isFinite(v)?+v.toFixed(7):v)
  }
}
function render(next,message,changed=true){
  const result=VwpProject.audit(next)
  const conflicts=VwpMonitoring.diagnose(result)
  hideSheet()
  project=next;historyRows=result;dirty=changed
  refreshBatch()
  channelEvidence()
  $('profiles').replaceChildren(new Option('All instruments',''))
  project.profiles.forEach((p,i)=>$('profiles').add(new Option(label(p),i)))
  const counts=['calculated','reference','repeat','held'].map(k=>result.filter(a=>a.state===k).length+' '+k)
  $('totals').textContent=[new Set(project.profiles.map(p=>p.serial)).size+' sensors',project.profiles.length+' profiles',...counts,
    result.filter(a=>a.mismatch).length+' Excel differences',conflicts+' conflicting times'].join(' · ')
  $('suggestion').textContent=''
  tell(message)
  review()
}
function appendBatch(batch){
  const next=VwpProject.merge(project,batch)
  if(next.profiles.length>project.profiles.length&&project.profiles.some(p=>p.serial===batch.profiles[0].serial))
    requireInput(window.confirm('Settings differ for this serial. Save a separate calibration revision and retain existing history?'),'Revision cancelled.')
  const n=next.rows.length-project.rows.length,m=next.profiles.length-project.profiles.length
  render(next,m+' new profiles, '+n+' new source rows. '+(batch.rows.length-n)+' already present. Save the project to keep changes.',dirty||!!(m+n))
}
function suggest(query){
  hideSheet()
  channelEvidence()
  let ids=VwpProject.suggest(project,query)
  if(query.serial&&ids.length){
    ids=ids.filter(i=>{
      const p=project.profiles[i]
      return p.pressureUnit===query.pressureUnit&&p.convention===query.convention&&
        ['k','cf','tk','a','b'].every(k=>p[k]!==''&&+query[k]===p[k])
    })
    if(!ids.length){
      $('profiles').value=''
      $('suggestion').textContent='Serial found but units or factors differ. Review the certificate before saving a new revision.'
      review()
      return
    }
  }
  $('profiles').value=ids.length===1?String(ids[0]):''
  const note=ids.length===1?'Suggested '+label(project.profiles[ids[0]])+'. Verify the match before loading settings.':
    ids.length?'Multiple matches. Select the correct revision.':'No saved match. Check the serial and deployment.'
  $('suggestion').textContent=note
  if(query.channel)$('info').textContent=loggerMessage+' '+note
  review()
}
let loggerMessage='',readingFile=''
$('channel').onchange=()=>{if(!logger)return
  if(!loggerMessage)loggerMessage=$('info').textContent
  $('confirm').checked=false;clear();suggest({channel:val('channel')})
}
$('filter').onchange=review
$('profiles').onchange=review
$('useProfile').onclick=()=>{
  const p=project.profiles[val('profiles')]
  if(!p)return tell('Select one instrument first.')
  const fileName=readingFile,keep=logger,channel=val('channel'),info=$('info').textContent
  if(!window.confirm('Load '+label(p)+'? This replaces calculator inputs and clears pasted readings. A selected logger stays loaded.'))return
  reset()
  if(keep){readingFile=fileName;logger=keep;$('channel').value=channel;$('info').textContent=info}
  source=p.source;loaded=p
  set({kind:p.convention,unit:p.pressureUnit})
  for(const k of ['serial','method','cf','tk','a','b','c','k','zeroMode','initial','initialTempC','temperature','barometric','tipM','groundM','datum','kPaPerM'])$(k).value=p[k]
  $('initialBaro').value=p.initialBaro===''?'':p.initialBaro*({mbar:0.1,MPa:1000,kPa:1}[p.baroUnit]??1)
  $('levels').open=true
  $('cert').textContent=label(p)+'. Check site zero, method and correction choices.'
  clear();channelEvidence();tell('Settings loaded. Review the calculator below.')
}
function saveBlob(name,body){
  const a=document.createElement('a')
  a.download=name;a.href=URL.createObjectURL(new Blob(body))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('saveFile').onclick=()=>{
  saveBlob('openTILT-monitoring.json',[JSON.stringify(project)])
  dirty=false;tell('Download requested. Keep this file private and verify it before closing.')
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}})
$('openFile').onclick=()=>$('json').click()
$('workbooks').onclick=()=>$('xlsx').click()
for(const id of ['json','xlsx'])$(id).onchange=async()=>{
  const files=[...$(id).files]
  $(id).value=''
  if(!files.length)return
  const root=document.querySelector('main')
  root.inert=true
  try{
    if(id==='json'){
      if(!window.confirm('Replace the current project and calculator with this saved project?'))return
      const next=VwpProject.open(JSON.parse(await files[0].text()))
      render(next,'Reopened and recalculated. Verify settings before use.',false);reset();$('fromDate').value='';$('toDate').value=''
    }else{
      let next=project,skipped=[]
      for(const f of files){
        tell('Reading '+f.name)
        const batch=await VwpWorkbook.read(f)
        next=VwpProject.merge(next,batch)
        skipped.push(...batch.unsupported)
      }
      const n=next.rows.length-project.rows.length,m=next.profiles.length-project.profiles.length
      if(window.confirm('Stage '+n+' new source rows and '+m+' profiles from recognized tables only? Check saved values, temperature correction, no air correction, RST supplied C and LU installation zero. Other sheets are excluded.'))
        render(next,n+' rows added. Review differences and held rows. Save your private project.'+(skipped.length?' Skipped '+skipped.join(', '):''),dirty||!!(m+n))
      else tell('Import cancelled.')
    }
  }catch(e){tell('Import stopped. '+e.message)}
  finally{root.inert=false}
}
$('remember').onclick=$('append').onclick=e=>{
  try{
    requireInput(!demoMode&&$('confirm').checked,'Confirm your own settings first.')
    const add=e.currentTarget.id==='append'
    requireInput(!add||pending,'Calculate results first.')
    requireInput(!add||(!val('surface')&&!val('stress')),'Dated surface and stress series are calculator-only. Export these using Results CSV.')
    const p=add?pending.p:settings()
    requireInput(+p.initial>0,'Check installation zero.')
    requireInput(p.method==='linear'?+p.cf:(p.a&&p.b&&(+p.a||+p.b)),'Check the selected coefficients.')
    requireInput(p.temperature!=='apply'||p.initialTempC!==''&&p.tk!=='','Enter temperature inputs.')
    requireInput(p.barometric!=='apply'||+p.initialBaro>0,'Check initial atmospheric pressure.')
    const channel=logger?val('channel'):''
    if(add&&channel&&!window.confirm('Associate this logger channel with '+p.serial+' for this import? Verify deployment dates and channel.'))return
    const rows=add?pending.output.map(({sample:s,r},i)=>{
      const raw=r?.raw||s
      return {serial:p.serial,profile:0,time:s.time||'',reading:raw.reading??'',tempC:raw.tempC??'',hz:raw.hz??'',
        baro:raw.baro??'',channel,loggerKPa:s.loggerKPa??'',record:s.record??'',originalTime:s.originalTime??s.raw?.[0]??s.time??'',
        note:raw.note||s.issues?.join(', ')||(!r?'Check logger record':''),
        warning:s.review?.join(', ')||'',origin:(readingFile?readingFile+' / ':'')+(channel||'manual')+' / '+(s.record??i+1)}
    }):[]
    appendBatch({profiles:[p],rows})
    $('status').textContent=$('message').textContent
    $('project').scrollIntoView()
  }catch(err){$('status').textContent=err.message;tell(err.message)}
}
$('report').onclick=()=>{
  const fields=VwpProject.fields
  const parts=['\uFEFF']
  const line=values=>parts.push(values.map(safe).join(',')+'\r\n')
  line(['Instrument','Serial','Revision','Time','Status','Source','Review','Reading','Unit','Hz','Temp C','Baro kPa','Method','Zero','C offset kPa','Temperature','Barometric','Tip m','Ground m','Datum','Water kPa/m','Logger kPa','Original time','Comparison basis',
    ...['Linear kPa','Polynomial kPa','Head m','Elevation m','Depth m'].flatMap(k=>[k,'Excel '+k,'Delta '+k])])
  for(const a of historyRows){
    const {r,p}=a
    line([p?.id,r.serial,p?.revision,r.time,a.state,r.origin,reason(a),r.reading,p?.unit,r.hz,r.tempC,r.baro,p?.method,p?.zeroMode,a.offset,p?.temperature,p?.barometric,p?.tipM,p?.groundM,p?.datum,p?.kPaPerM,r.loggerKPa,r.originalTime,
      a.historical?'Saved pressure only':'Observation',...fields.flatMap(k=>[a.actual[k],r.reference[k],a.diff[k]])])
  }
  saveBlob('openTILT-comparison.csv',[parts.join('')])
}
