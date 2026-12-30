let libWorker,libRows=[],libPage=0,libBusy=false,libFolder,libIndex=new Map()
function clearCatalog(){
 libWorker?.terminate()
 libWorker=null;libRows=[];libIndex.clear();libPage=0
 $('libSummary').hidden=true;$('libTable').replaceChildren()
 for(const id of ['libStatus','libDetails','libCounts','libEmpty'])txt(id,'')
 libraryBusy(false)
}
function libraryBusy(value){
 libBusy=value
 for(const id of ['checkSaved','checkAll','linkFolder','unLink','rescan','fromLog'])$(id).disabled=value
 $('stopLib').hidden=!value
 for(const b of $('libTable').querySelectorAll('button'))b.disabled=value
 $('linkFolder').hidden=!directory
 $('unLink').hidden=!libFolder
}
function expectedCalibration(name){
 $('serial').value=name.split('_')[1];$('libFilter').value='all';libPage=0
 txt('libDetails','Required file  '+name)
 renderLibrary()
}
function renderLibrary(){
 if($('libSummary').hidden)return
 const term=$('serial').value.trim().toLowerCase(),filter=$('libFilter').value
 const counts={},view=[]
 for(const r of libRows){
   counts[r.status]=(counts[r.status]||0)+1
   if(!r.name.toLowerCase().includes(term))continue
   const pass=['Checked','Matches saved'].includes(r.status)
   if(filter==='saved'&&!r.saved||filter==='unchecked'&&r.status!=='Unchecked'||filter==='attention'&&(pass||r.status==='Unchecked')||filter==='checked'&&!pass)continue
   view.push(r)
 }
 txt('libCounts',Object.entries(counts).map(([k,v])=>k+' '+v).join('  |  '))
 const pages=Math.max(1,Math.ceil(view.length/12))
 libPage=Math.max(0,Math.min(pages-1,libPage))
 txt('libPage',(libPage+1)+' / '+pages+' ('+view.length+')')
 $('libPrev').disabled=!libPage;$('libNext').disabled=libPage+1>=pages
 txt('libEmpty',view.length?'':'No matches. Check the filter, folder and serial.')
 const body=$('libTable');body.replaceChildren()
 for(const r of view.slice(libPage*12,libPage*12+12)){
   const tr=put(body,'tr','')
   for(const v of [r.id+(r.saved?' (saved)':''),r.n,r.count,r.details?.map(d=>d.versions||'-').join(', ')||'-',r.status])put(tr,'td',v)
   const b=put(put(tr,'td',''),'button','Check')
   b.disabled=libBusy
   b.onclick=()=>libraryRequest({op:'check',index:libIndex.get(r.name)})
 }
}
function libraryRequest(req){
 if(libBusy)return
 if(!libWorker){
   const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}))
   const w=libWorker=new Worker(url);URL.revokeObjectURL(url)
   w.onerror=()=>{clearCatalog();txt('libStatus','Library worker stopped. Scan again.')}
 }
 const fail=msg=>{libraryBusy(false);txt('libStatus',msg)}
 libraryBusy(true)
 if(req.op==='check'||req.op==='library'){txt('libDetails','');txt('libStatus','Reading selection...')}
 libWorker.onmessage=({data:d})=>{
   if(d.error)return fail(d.error)
   if(d.batch){
     for(const r of d.batch)libRows[libIndex.get(r.name)]=r
     txt('libStatus','Checked '+d.done+' of '+d.total)
     if(req.index!=null){
       const r=d.batch[0]
       txt('libDetails',[r.name,r.note,...(r.details||[]).map(f=>[f.where,f.versions,f.reason,f.change].filter(Boolean).join(' '))].join(' | '))
     }
     renderLibrary();return
   }
   if(d.catalog){
     libRows=d.catalog;libIndex=new Map(libRows.map((r,i)=>[r.name,i]))
     $('libSummary').hidden=false
     txt('libStatus',d.matched+' candidates from '+d.total+' calibration files.'+(d.available?'':' Saved setups unavailable.'))
     renderLibrary()
   }else if(d.finished!=null)txt('libStatus','Checked '+d.finished+' entries.')
   else if(d.lookup)expectedCalibration(d.lookup)
   else if('folder' in d){
     libFolder=d.folder
     txt('folderNote',libFolder?'Linked folder  '+libFolder.name+'. Scan selection to request read access.':'No shared folder linked.')
   }
   libraryBusy(false)
   if(req.method==='get'&&$('libSummary').hidden&&(directory||$('coeff').files.length))scanSelection()
 }
 try{libWorker.postMessage(req)}catch(e){fail(e.message)}
}
function selectionChanged(){
 clearCatalog()
 if($('library').open&&(directory||$('coeff').files.length))scanSelection()
}
async function scanSelection(){
 if(!directory&&!$('coeff').files.length&&libFolder){
   try{
     const dir=libFolder
     if(await dir.requestPermission({mode:'read'})!=='granted')throw Error()
     clear();example=false;directory=dir;txt('folderState','Folder selected  '+dir.name)
   }catch{return txt('libStatus','Choose the folder again to grant read access.')}
 }
 clearCatalog()
 libraryRequest({op:'library',dir:directory,files:[...$('coeff').files]})
}
$('library').ontoggle=()=>{
 if(!$('library').open||libBusy)return
 libraryRequest({op:'link',method:'get'})
}
$('pickLib').hidden=$('folder').hidden
$('pickLib').onclick=()=>$('folder').click()
$('pickFiles').onclick=()=>$('coeff').click()
$('rescan').onclick=scanSelection
$('linkFolder').onclick=()=>libraryRequest({op:'link',method:'put',dir:directory})
$('unLink').onclick=()=>libraryRequest({op:'link',method:'delete'})
$('fromLog').onclick=()=>{
 const log=$('logs').files[0]
 if(!log)return txt('libStatus','Select a raw log first.')
 libraryRequest({op:'lookup',log})
}
$('stopLib').onclick=()=>{clearCatalog();txt('libStatus','Stopped. Scan again to restart.')}
$('checkAll').onclick=()=>libraryRequest({op:'check',all:true})
$('checkSaved').onclick=()=>libraryRequest({op:'check'})
$('serial').oninput=$('libFilter').onchange=()=>{libPage=0;txt('libDetails','');renderLibrary()}
$('libPrev').onclick=()=>{libPage--;renderLibrary()}
$('libNext').onclick=()=>{libPage++;renderLibrary()}
