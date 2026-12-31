'use strict'
function channelEvidence(){
  const box=$('evidence')
  box.textContent=''
  if(!logger||!val('channel'))return
  const list=VwpMonitoring.evidence(historyRows,logger.samples,val('channel'))
  const matches=list.filter(m=>m.same||m.different)
  box.textContent=(matches.length?matches.map(m=>label(project.profiles[m.profile])+' · '+m.same+' exact matches, '+m.different+' differences').join(' | '):
    'No exact time, B and temperature matches with calculated non-logger observations.')+
    ' Check the installation record for this deployment. Matching readings alone cannot verify wiring.'
}
function element(parent,tag,text){
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  parent.append(el)
  return el
}
function plot(parent,points,field,title,group=null){
  const div=element(parent,'div')
  div.className='trend'
  element(div,'h3',title)
  const lines=group||[{points}]
  const all=group?group.flatMap(s=>s.points):points
  const data=all.filter(p=>Number.isFinite(p[field]))
  if(!data.length){element(div,'p','Unavailable for this calibration. Check elevations and datum.');return}
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 760 157')
  svg.setAttribute('aria-label',title);svg.setAttribute('role','img')
  div.append(svg)
  function draw(parent,tag,attrs,text){
    const node=document.createElementNS(svg.namespaceURI,tag)
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v)
    if(text!=null)node.textContent=text
    parent.append(node)
    return node
  }
  const start=Math.min(...lines.map(s=>s.points[0].ms)),end=Math.max(...lines.map(s=>s.points.at(-1).ms))
  let low=Infinity,high=-Infinity
  for(const p of data){low=Math.min(low,p[field]);high=Math.max(high,p[field])}
  const pad=Math.max((high-low)*.08,.002)
  low-=pad;high+=pad
  const x=t=>end===start?405:87+643*(t-start)/(end-start)
  const y=v=>12+112*(field==='depth'?v-low:high-v)/(high-low)
  for(let i=0;i<=4;i++){
    const v=low+(high-low)*i/4
    draw(svg,'line',{x1:87,x2:730,y1:y(v),y2:y(v),stroke:'#d1dfdb'})
    draw(svg,'text',{x:79,y:y(v)+4,'text-anchor':'end'},v.toFixed(3))
  }
  const ticks=end===start?1:5
  for(let i=0;i<ticks;i++){
    const t=start+(end-start)*i/4
    const iso=new Date(t).toISOString()
    const tick=end===start?all[0].time:end-start>=4*86400000?iso.slice(0,10):iso.slice(5,19).replace('T',' ')
    draw(svg,'text',{x:x(t),y:145,'text-anchor':ticks===1?'middle':i===0?'start':i===4?'end':'middle'},tick)
  }
  lines.forEach(({points,p:profile},i)=>{
  const color=group?styles[i][0]:{pressure:'#146556',elevation:'#245c9b',depth:'#8f5224'}[field]
  let path='',move=true
  for(const p of points){
    if(!Number.isFinite(p[field])){move=true;continue}
    path+=(move||p.gap?'M':'L')+x(p.ms)+' '+y(p[field])
    move=false
  }
  draw(svg,'path',{d:path,fill:'none',stroke:color,'stroke-dasharray':group?styles[i][1]:'none','stroke-width':1.6})
  for(const p of data){
    const dot=draw(svg,'circle',{cx:x(p.ms),cy:y(p[field]),r:data.length>200?1.5:2.7,fill:color})
    draw(dot,'title',{},(profile?label(profile)+' / ':'')+p.time+' · '+p[field].toFixed(4))
  }
  })
}
function hideSheet(){
  batchText=''
  $('batchPrint').disabled=$('batchCSV').disabled=true
  $('sheet').hidden=true
  $('printSheet').disabled=true
  $('sheet').replaceChildren()
}
function individual(sheet,p,points,counts){
    const plots=element(sheet,'div')
    plots.className='figurePage'
    element(plots,'strong','openTILT   /   VWP     •     MONITORING REVIEW')
    element(plots,'h2',label(p))
    element(plots,'p',points[0].time+' to '+points.at(-1).time+'   ·   '+points.length+' calculated   ·   Excluded source rows   '+counts.held+' held, '+counts.reference+' pressure only, '+counts.repeat+' repeats')
    const m=v=>Number.isFinite(v)?v+' m':'unavailable'
    element(plots,'p','Tip '+m(p.tipM)+'   ·   Ground '+m(p.groundM)+'   ·   Datum '+(p.datum||'unspecified')+
      '   ·   Water '+(p.kPaPerM||'unspecified')+' kPa/m   ·   Temperature '+p.temperature+'   ·   Barometer '+p.barometric+
      (p.method==='polynomial'?'   ·   C '+p.zeroMode:''))
    plot(plots,points,'pressure','Pore pressure (kPa)')
    plot(plots,points,'elevation','Piezometric elevation (m)')
    plot(plots,points,'depth','Depth below ground (m)   ·   increases downward')
    element(plots,'small','Draft for review. Lines connect available observations. Check deployment, calibration and datum. '+points.filter(a=>a.review).length+' rows flagged. C = polynomial zero offset. Excel = comparison unavailable. Logger = source warning. See comparison CSV.')
    if($('includeTable').checked){
      const scroll=element(sheet,'div')
      scroll.className='scroll'
      const table=element(scroll,'table'),head=table.createTHead()
      const title=element(head.insertRow(),'th',label(p)+'   /   Monitoring readings   ·   Draft for review')
      title.colSpan=6
      const headings=head.insertRow()
      for(const name of ['Reading time','Pressure kPa','Head m','Elevation m','Depth m','Flag'])element(headings,'th',name)
      const body=table.createTBody()
      for(const a of points){
        const row=body.insertRow()
        for(const v of [a.time,a.pressure,a.head,a.elevation,a.depth,a.review])cell(row,Number.isFinite(v)?v.toFixed(3):v)
      }
    }
}
function showSheet(){
  hideSheet()
  const sheet=$('sheet'),idx=val('profiles'),p=project.profiles[idx]
  if(!p)return tell('Select a single instrument and revision first.')
  try{
    const {points,counts}=VwpMonitoring.series(historyRows,+idx,val('fromDate'),val('toDate'))
    if(!points.length)return tell('No calculated readings for this selection. Held and pressure-only rows remain in the comparison CSV.')
    individual(sheet,p,points,counts)
    sheet.hidden=false
    $('printSheet').disabled=false
    tell('Review generated. Select Print to save as PDF.')
    sheet.scrollIntoView({block:'start'})
  }catch(e){tell(e.message)}
}
$('buildSheet').onclick=showSheet
$('printSheet').onclick=()=>{if(!$('sheet').hidden)window.print()}
for(const id of ['fromDate','toDate','includeTable','profiles'])$(id).addEventListener('input',hideSheet)
let batchText=''
const names={pressure:'Pressure kPa',elevation:'Elevation m',depth:'Depth m'}
const styles=[['#126357','none'],['#2b55af','8 3'],['#a44415','2 3'],['#703985','9 3 2 3']]
function batchSelection(){
  return [...$('batchChoices').querySelectorAll('input:checked')].map(el=>Number(el.value))
}
function changedBatch(){
  hideSheet()
  $('commonDatum').checked=false
  $('batchCount').textContent=batchSelection().length+' selected'
}
function refreshBatch(){
  $('batchChoices').replaceChildren()
  project.profiles.forEach((p,i)=>{
    const option=element($('batchChoices'),'label')
    const input=element(option,'input')
    input.type='checkbox';input.value=i
    option.append(' '+label(p))
  })
  changedBatch()
}
function summaryPage(sheet,list,page,total){
  const div=element(sheet,'div')
  div.className='batchPage'
  element(div,'strong','openTILT   /   VWP     •     DRAFT FOR REVIEW')
  element(div,'h2','Monitoring summary   ·   '+page+' of '+total)
  element(div,'p',(val('fromDate')||'First observation')+' through '+(val('toDate')||'last observation')+
    '. Change is latest minus previous. Ranges use calculated readings within these dates.')
  const table=element(div,'table')
  table.className='groupTable'
  const tr=table.createTHead().insertRow()
  for(const text of ['Measure','Latest','Previous','Change','Minimum','Maximum','Count'])element(tr,'th',text)
  for(const s of list){
    const body=table.createTBody(),c=s.counts
    const caption=element(body.insertRow(),'th',label(s.p)+'   ·   '+(s.p.datum||'Datum unavailable'))
    caption.colSpan=7;caption.className='caption'
    element(caption,'span',(s.latest?'Latest '+s.latest.time+'   /   Previous '+(s.previous?.time||'—'):'No calculated observations')+
      '   ·   '+s.flags+' flagged   ·   Excluded '+c.held+' held, '+c.reference+' pressure only, '+c.repeat+' repeats').className='sub'
    for(const k of VwpMonitoring.metrics){
      const row=body.insertRow(),v=s.stats[k]
      cell(row,names[k])
      for(const n of [v.last,v.prior,v.delta,v.min,v.max])cell(row,Number.isFinite(n)?n.toFixed(3):'—')
      cell(row,v.n)
    }
  }
  element(div,'small','Each revision is separate. A dash means no value for that observation. Counts are per measure. Check flagged readings in the comparison CSV. Source rows without a profile are excluded.')
}
function comparisonPage(sheet,list,n){
  const div=element(sheet,'div')
  div.className='batchPage'
  element(div,'strong','openTILT   /   VWP     •     DRAFT FOR REVIEW')
  element(div,'h2','Instrument comparison   ·   Group '+n)
  list.forEach((s,i)=>{
    const line=element(div,'div')
    line.className='keyLine'
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    const path=document.createElementNS(svg.namespaceURI,'path')
    path.setAttribute('d','M0 7H44')
    path.setAttribute('stroke',styles[i][0]);path.setAttribute('stroke-width','3')
    path.setAttribute('stroke-dasharray',styles[i][1])
    svg.append(path);line.append(svg,label(s.p)+'   ·   '+s.points.length+' readings')
  })
  plot(div,null,'pressure','Pore pressure (kPa)',list)
  if($('commonDatum').checked&&VwpMonitoring.sharedDatum(list))
    plot(div,null,'elevation','Piezometric elevation (m)   ·   '+list[0].p.datum,list)
  else element(div,'p','Elevation overlay omitted. Verify a common datum and matching datum labels across this group.')
  plot(div,null,'depth','Depth below each local ground surface (m)   ·   increases downward',list)
  element(div,'small','Recorded times, no resampling. Lines break at held or pressure-only rows. A line between observations does not establish continuous monitoring.')
}
function createBatch(){
  hideSheet()
  try{
    const sheet=$('sheet'),from=val('fromDate'),to=val('toDate')
    const all=VwpMonitoring.batch(historyRows,project.profiles,batchSelection(),from,to)
    const active=all.filter(s=>s.points.length)
    const csv=[['Instrument','Serial','Revision','Method','Datum','From','Through','Latest time','Previous time','Metric','Latest','Previous','Change','Minimum','Maximum','Count','Flagged rows','Held','Pressure only','Repeats']]
    for(const s of all)for(const k of VwpMonitoring.metrics){
      const v=s.stats[k],p=s.p,c=s.counts
      csv.push([p.id,p.serial,p.revision,p.method,p.datum,from,to,s.latest?.time,s.previous?.time,names[k],v.last,v.prior,v.delta,v.min,v.max,v.n,s.flags,c.held,c.reference,c.repeat])
    }
    for(let i=0;i<all.length;i+=5)summaryPage(sheet,all.slice(i,i+5),1+i/5,Math.ceil(all.length/5))
    for(let i=0,n=1;i<active.length;n++){
      const size=active.length-i===5?3:4
      comparisonPage(sheet,active.slice(i,i+size),n)
      i+=size
    }
    if($('batchDetails').checked)for(const s of active)individual(sheet,s.p,s.points,s.counts)
    batchText=csv.map(r=>r.map(safe).join(',')).join('\r\n')
    sheet.hidden=false
    $('batchPrint').disabled=$('batchCSV').disabled=$('printSheet').disabled=false
    tell(all.length+' revisions summarized. '+active.length+' with plots. '+(all.length-active.length)+' without calculated readings.')
    sheet.scrollIntoView({block:'start'})
  }catch(e){hideSheet();tell(e.message)}
}
for(const id of ['allBatch','noneBatch'])$(id).onclick=()=>{
  for(const input of $('batchChoices').querySelectorAll('input'))input.checked=id==='allBatch'
  changedBatch()
}
$('batchChoices').oninput=changedBatch
$('batchDetails').oninput=$('commonDatum').oninput=hideSheet
$('batchRun').onclick=createBatch
$('batchPrint').onclick=()=>{if(batchText&&!$('sheet').hidden)window.print()}
$('batchCSV').onclick=()=>{if(batchText)saveBlob('openTILT-monitoring-summary.csv',['\uFEFF',batchText])}
render(project,'',false)
