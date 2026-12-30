const {calibration,reader}=require('./saav.cjs'),{settings,history}=require('./history.cjs')
let baseline,times,cal,input,info,cfg,model,rows,stamps
const {settingsText,checkBase,database}=require('./profiles.cjs')
const {identify,match}=require('./match.cjs')
const library=require('./library.cjs')
let libraryRows
let suppliedFile,profile,key,calText,dir,auto,restored,prior,storageAvailable,canSave
async function prepare(d){
 const {logs,side,manual}=d
 if(!logs.length)throw Error('Choose raw logs for one array.')
 postMessage({message:'Matching logger serial and segment count…'})
 key=identify(await logs[0].text())
 storageAvailable=!d.demo
 if(!d.demo){
   try{profile=await database('get',key)}catch{storageAvailable=false}
 }
 const supplied=suppliedFile=d.files?.length||d.coeff||d.dir
 let linked
 if(!supplied&&storageAvailable){
   try{linked=await library.link()}catch{throw Error('Cannot access saved folder. Select the current folder or files explicitly.')}
 }
 dir=d.dir||linked||(!supplied&&profile?.dir)||null
 postMessage({expected:key})
 if(!supplied&&!profile&&!dir)throw Error('First use • select the calibration for '+key+' or its folder, then confirm the installation settings.')
 const files=supplied?(d.files||[d.coeff]):(dir?[]:[new File([profile.calText],key)])
 const {cal:matched,file:coeff}=await match(logs,files,dir)
 cal=matched
 calText=await coeff.text()
 if(profile&&profile.calText!==calText)throw Error('Calibration differs from the saved setup. Check the revision. To configure a replacement, forget the existing setup first.')
 if(side&&manual)throw Error('Use the project settings file or the manual setup, not both.')
 if(manual&&!manual.confirmed)throw Error('Confirm all installation conditions before manual setup.')
 if(!manual&&!side&&!profile)throw Error('Choose saa_export_info.txt or enter verified installation settings below.')
 info=side?await side.text():manual?settingsText(cal.id,manual.angle,manual.mode):profile.info
 cfg=settings(info,cal.id)
 if(profile){
   const saved=settings(profile.info,cal.id)
   if(saved.azimuth!==cfg.azimuth||saved.cyclical!==cfg.cyclical)throw Error('Settings disagree with the saved installation. Review the setup before changing it.')
 }
 auto=!!profile&&!side&&!manual&&!d.reference
 prior=new Set(profile?.held||[])
 return coeff
}
function restore(){
 if(!profile)return
 restored=!checkBase(input,profile,cal.n)
 if(restored){
   if(!stamps.length||stamps[0]<=profile.stamp||input.holds.some(h=>!h.stamp))throw Error('Cannot verify the saved baseline against this history. Include the original baseline log.')
   input.records.set(profile.stamp,{ref:{source:0,line:0},data:Float64Array.from(profile.data)})
   stamps.unshift(profile.stamp)
 }
}
async function remember(d){
 if(!storageAvailable||!d.confirmed||!canSave)throw Error('Review the first eligible survey before saving.')
 const first=rows.find(r=>r.kind==='clear'&&!r.held)
 if(!first||first.stamp!==d.stamp||baseline&&cfg.cyclical&&baseline!==first.stamp)throw Error('The baseline must be the first screened survey.')
 const data=Array.from(input.records.get(first.stamp).data)
 const held=[...new Set([...prior,...rows.filter(r=>r.held&&r.stamp!=='-').map(r=>r.stamp)])]
 const record={dir,calText,stamp:first.stamp,data,held,quick:d.quick===true,
   info:settingsText(cal.id,cfg.azimuth,cfg.cyclical?'cyclical':'unadjusted')}
 await database('put',key,record)
 postMessage({remembered:true,key})
}
onmessage=async({data:d})=>{
 try{
 if(d.op==='library'){
   libraryRows=await library.scanLibrary(d,message=>postMessage(message))
 }else if(d.op==='check'){
   await library.examine(libraryRows,d,message=>postMessage(message))
 }else if(d.op==='lookup'){
   postMessage({lookup:identify(await d.log.text())})
 }else if(d.op==='link'){
   if(d.method==='put')await library.link('put',d.dir)
   if(d.method==='delete')await library.link('delete')
   postMessage({folder:await library.link()||null})
 }else if(d.op==='list'||d.op==='forget'){
 if(d.op==='forget')await database('delete',d.key)
 postMessage({keys:await database('getAllKeys')})
 }else if(d.op==='load'){
 const {logs}=d
 const coeff=await prepare(d)
 if(d.reference){
 if(d.reference.name.toLowerCase()!==coeff.name.replace(/\.cal$/i,'.dat').toLowerCase())throw Error('Reference export name must match the calibration array.')
 times=new Set()
 for(const line of (await d.reference.text()).split(/\r?\n/)){
 if(!line.trim()||/^"?(TOACI1|TIMESTAMP)"?,/i.test(line))continue
 const match=/^"?(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)"?,/.exec(line)
 if(!match||times.has(match[1])||!Number.isFinite(Date.parse(match[1].replace(' ','T')+'Z'))||new Date(match[1].replace(' ','T')+'Z').toISOString().slice(0,19).replace('T',' ')!==match[1])throw Error('Invalid or repeated reference time. Omit the optional file to screen raw logs alone.')
 times.add(match[1])
 }
 if(!times.size)throw Error('No reference timestamps.')
 }
 if(!/^_(?:XYZ|dXdYZ)_metr_/im.test(info))throw Error('Confirm metric XYZ or VDV export settings using the original info file.')
 input=reader(cal)
 for(let [i,f] of logs.entries()){
 postMessage({message:'Reading file '+(i+1)+' of '+logs.length})
 input.add(await f.text(),i+1)
 }
 const invalid=new Set(input.holds.map(h=>h.stamp))
 stamps=[...input.records.keys()].filter(t=>!invalid.has(t)).sort()
 restore()
 postMessage({setup:true,auto,restored,savedStamp:profile?.stamp,storageAvailable,usingCopy:!!profile&&!dir&&!d.files?.length,reasons:[...new Set(input.holds.map(h=>h.reason))],match:coeff.name,cfg,id:cal.id,n:cal.n,count:stamps.length,first:stamps[0],last:stamps.at(-1),holds:input.holds.length,duplicates:input.duplicates.length,conflicts:input.conflicts.size,files:logs.map(f=>f.name)})
 }else if(d.op==='remember'){
   try{await remember(d)}catch(e){postMessage({saveFailed:e.message})}
 }else if(d.op==='run'){
 canSave=false
 if(profile&&cfg.cyclical&&profile.stamp!==d.stamp)throw Error('Baseline differs from saved setup.')
 if(profile&&!cfg.cyclical&&stamps[0]!==profile.stamp)throw Error('Earlier surveys change the baseline. Review this installation before continuing.')
 if(!d.confirmed)throw Error('Confirm the installation and baseline.')
 if(cfg.cyclical&&!stamps.includes(d.stamp))throw Error('Baseline must exactly match a valid logger time.')
 baseline=d.stamp;model=history(cal,input,info,d.stamp)
 const ref=r=>r.source===0?'Saved baseline':'File '+r.source+' • line '+r.line
 rows=input.holds.map(h=>({kind:'input',stamp:h.stamp||'—',reason:h.reason,ref:ref(h),held:true}))
 for(let [stamp,{ref:r}] of input.records){
 let record={stamp,matched:times?.has(stamp),ref:ref(r),held:true}
 try{
 const {xyz,held,violations}=model.at(stamp)
 record.held=held
 record.kind=!xyz?'sensor':held?'geometry':'clear';if(!xyz)record.reason='Sensor hold • gravity or raw range'
 else {
 record.reason=held?'Length outside 460–540 mm • segment '+violations.map(v=>v.segment+' ('+v.mm.toFixed(2)+' mm)').join(', '):'Preview'
 record.tip=Array.from(xyz.slice(-3))
 }
 }catch(e){record.kind=cfg.cyclical&&stamp<d.stamp?'early':'other';record.reason=e.message}
 if(prior.has(stamp)&&!record.held){record.held=true;record.kind='other';record.reason='Previously held time • review before reconfiguration'}
 rows.push(record)
 if(rows.length%2000===0)postMessage({message:rows.length+' rows screened'})
 }
 rows.sort((a,b)=>a.stamp.localeCompare(b.stamp))
 const first=rows.find(r=>r.kind==='clear'&&!r.held)
 if(profile&&first?.stamp!==profile.stamp)throw Error('Saved baseline did not pass screening. No plot or export created.')
 canSave=!!first&&(!cfg.cyclical||first.stamp===baseline)&&!restored
 const allowQuick=!restored&&!prior.size&&cfg.azimuth===0&&rows.length>1&&!rows.some(r=>r.held)
 const quick=auto&&profile.quick&&allowQuick
 postMessage({rows,quick,allowQuick,auto,restored,canSave,firstClear:first?.stamp,total:times?.size,duplicates:input.duplicates,conflicts:input.conflicts.size})
 }else if(d.op==='direct'){
 try{
 const output=require('./export.cjs').generate({cal,cfg,rows,model,baseline,format:'gt',referenceOnly:d.referenceOnly,direct:true})
 output.reused=!!profile;output.restored=!!restored;output.cached=!!profile&&!dir&&!suppliedFile
 const holds=rows.filter(r=>r.held).map(r=>({stamp:r.stamp,why:r.reason,sourceLine:r.ref,ok:false,format:'raw',source:output.filename,adjustment:cfg.cyclical?'cyclical':'unadjusted'}))
 postMessage({direct:true,version:d.version,output,holds})
 }catch(e){postMessage({direct:true,version:d.version,failure:e.message})}
 }else if(d.op==='export'){
 try{postMessage({archive:true,version:d.version,...require('./export.cjs').generate({cal,cfg,rows,model,baseline,format:d.format,referenceOnly:d.referenceOnly})})}
 catch(e){postMessage({archive:true,version:d.version,failure:e.message})}
 }else if(d.op==='inspect'){
 const row=rows[d.index]
 if(row.tip)postMessage({profile:model.at(row.stamp).xyz,index:d.index})
 }
 }catch(e){postMessage({error:e.message})}
}
