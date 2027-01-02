let directory=null
function forgetDir(){directory=null;txt('folderState','Select one or more .cal files, or choose their folder.')}
$('folder').hidden=!window.showDirectoryPicker
$('folder').onclick=async()=>{
 try{
 const dir=await window.showDirectoryPicker({mode:'read'})
 clear();example=false;directory=dir;$('coeff').value='';selectionChanged()
 txt('folderState','Folder selected • '+dir.name+' (including Arrays)')
 }catch(e){if(e.name!=='AbortError')message('Folder access unavailable. Select .cal files instead.',true)}
}
$('coeff').addEventListener('change',()=>{forgetDir();selectionChanged()})
function exportState(){
 const valid=rows.filter(r=>r.kind==='clear'&&!r.held&&(!$('limited').checked||r.matched))
 $('save').disabled=!valid.length||!$('verified').checked
 $('openLog').disabled=$('native').disabled=$('save').disabled
 txt('scope',valid.length+' surveys per format • '+(rows.length-valid.length)+' screened rows excluded. Table filters do not change the export.')
 txt('saved','')
}
for(const k of ['format','limited','verified'])$(k).onchange=()=>{version++;exportState()}
$('save').onclick=()=>{
 if(!$('verified').checked||!worker)return
 $('save').disabled=true;txt('saved','Preparing archive…')
 worker.postMessage({op:'export',version:++version,format:$('format').value,referenceOnly:$('limited').checked})
}
function receive(d){
 if(d.version!==version)return
 $('save').disabled=false
 if(d.failure){txt('saved',d.failure);return}
 let link=document.createElement('a')
 link.href=URL.createObjectURL(d.blob);link.download=d.name;link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 txt('saved','Prepared '+d.name+' • '+d.count+' surveys per format. Extract before importing.')
}
let action
function requestDirect(type){
 if(!worker||!$('verified').checked)return
 action=type
 $('openLog').disabled=$('native').disabled=true
 txt('saved','Checking screened coordinates…')
 worker.postMessage({op:'direct',version:++version,referenceOnly:$('limited').checked})
}
$('openLog').onclick=()=>requestDirect('plot')
$('native').onclick=()=>requestDirect('native')
async function acceptDirect(d){
 if(d.version!==version)return
 exportState()
 if(d.failure)return txt('saved',d.failure)
 const {text,filename,count}=d.output
 if(action==='native'){
   const a=document.createElement('a')
   a.download=filename
   a.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}))
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),60000)
   txt('saved','Prepared '+filename+' • '+count+' surveys. Use Atlas_3 in gTILT.')
 }else{
   try{await window.previewLog(d.output,d.holds)}
   catch(e){txt('saved','Held • '+e.message)}
 }
}
window.receiveRaw=function(bundle){
 for(const [id,files] of Object.entries(bundle)){
   const dt=new DataTransfer()
   for(const f of files)dt.items.add(f)
   $(id).files=dt.files
 }
 if(bundle.logs.length)$('scan').click()
}
const rawDrop=$('rawDrop')
rawDrop.addEventListener('dragover',e=>{e.preventDefault();rawDrop.classList.add('drag')})
rawDrop.addEventListener('dragleave',()=>rawDrop.classList.remove('drag'))
rawDrop.addEventListener('drop',e=>{
 e.preventDefault()
 e.stopPropagation()
 rawDrop.classList.remove('drag')
 const files=Array.from(e.dataTransfer.files)
 if(!files.length||files.some(f=>!/[.]dat$/i.test(f.name))){
   message('Drop raw .dat files only. Choose calibration and settings below.')
   return
 }
 const input=$('logs')
 if(input.disabled)return
 input.files=e.dataTransfer.files
 input.dispatchEvent(new Event('change',{bubbles:true}))
 input.focus()
})
window.addEventListener('dragover',e=>e.preventDefault())
window.addEventListener('drop',e=>{
 if(e.target.type==='file')return
 e.preventDefault()
 message('Drop files on their individual input boxes, or return to the workspace to drop a whole set.')
})
