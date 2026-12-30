let activeSetup,firstClear
function manualSettings(){
 return $('manualOn').checked?{angle:$('angle').value.trim(),mode:$('mode').value,confirmed:$('conditions').checked}:null
}
function resetManual(){
 $('manualOn').checked=$('conditions').checked=false
 $('angle').value=$('mode').value=''
 $('manual').open=false
}
for(const k of ['angle','mode','conditions','manualOn'])$(k).oninput=()=>{
 clear();example=false
 if(k!=='conditions')$('conditions').checked=false
}
function setupProfile(d){
 activeSetup=d
 $('stamp').readOnly=!!d.savedStamp
 if(d.savedStamp){
   $('stamp').value=d.savedStamp
   txt('reuse','Saved baseline '+d.savedStamp+(d.restored?' • restored from this device':' • verified against the log')+
   (d.usingCopy?' • using saved calibration copy':' • calibration file verified'))
 }
 if(d.auto&&d.count){
   $('run').disabled=true
   $('stamp').disabled=$('ok').disabled=true
   message('Screening with verified saved settings…')
   worker.postMessage({op:'run',confirmed:true,stamp:d.savedStamp})
 }
}
function reviewProfile(d){
 firstClear=d.firstClear
 $('pin').checked=$('quick').checked=false
 $('quick').disabled=!d.allowQuick
 txt('quickNote',d.allowQuick?'':'Automatic plotting needs at least two surveys, zero azimuth, no prior or current holds and the original baseline in the log.')
 $('remember').disabled=true
 $('rememberBox').hidden=!d.canSave||!activeSetup.storageAvailable
 txt('savedSetup','')
 txt('firstClear','Original baseline • '+(firstClear||'Unavailable'))
 const notes=[]
 if(!activeSetup.storageAvailable&&!example)notes.push('Local storage unavailable. Use manual setup for this session.')
 if(d.restored)notes.push('The saved baseline was added to this history. Check the installation and time gap before use. It will be included in plots and exports.')
 if(activeSetup.usingCopy)notes.push('Using the saved calibration copy. If the calibration has changed, select the current file before continuing.')
 if(d.auto&&!d.quick)notes.push('Saved setup applied. Review holds and gaps, then choose Open in openTILT.')
 $('repeatNotice').hidden=!notes.length
 txt('repeatNotice',notes.join(' '))
 if(d.quick){
   action='plot'
   worker.postMessage({op:'direct',version:++version,referenceOnly:false})
 }
}
$('pin').onchange=()=>{$('remember').disabled=!$('pin').checked}
$('remember').onclick=()=>{
 if(!worker||!$('pin').checked||!firstClear)return
 $('remember').disabled=true
 txt('savedSetup','Saving…')
 worker.postMessage({op:'remember',stamp:firstClear,confirmed:true,quick:$('quick').checked})
}
function savedResult(d){
 if(d.remembered)clearCatalog()
 txt('savedSetup',d.saveFailed?'Could not save locally. '+d.saveFailed:'Saved for raw drops • '+d.key)
 $('pin').checked=false
 if($('profiles').open)listProfiles()
}
function listProfiles(key){
 const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}))
 const mgr=new Worker(url)
 URL.revokeObjectURL(url)
 mgr.onmessage=({data})=>{
   mgr.terminate()
   const list=$('list')
   list.replaceChildren()
   if(!data.keys)return txt('list','Local setup storage unavailable.')
   if(!data.keys.length)return txt('list','No saved setups.')
   for(const id of data.keys){
     const line=put(list,'p',id+'  ')
     const button=put(line,'button','Forget setup')
     button.onclick=()=>{
       if(!confirm('Forget '+id+' and its saved baseline on this device? This closes the current review.'))return
       reset();listProfiles(id)
     }
   }
 }
 mgr.postMessage(key?{op:'forget',key}:{op:'list'})
}
$('profiles').ontoggle=()=>{if($('profiles').open)listProfiles()}
