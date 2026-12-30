'use strict'
// Only normalized, explicitly confirmed single-array settings are stored.
function settingsText(id,angle,mode){
 if(!/^[1-9]\d{4,6}$/.test(String(id))||!/^\d+(\.\d+)?$/.test(String(angle))||Number(angle)>=360||
    !['cyclical','unadjusted'].includes(mode))throw Error('Specify the recorded azimuth (0 to under 360 degrees) and adjustment.')
 return ['_XYZ_metr_X1Y1Z1_all','SAA Sernums: '+id,'Reference = FAR: 1','Vertical: 1','is_xz_section: 0',
  'Azimuth Offset: '+angle,id+' absent segments: 0',id+' slaved segments: 0','Antirot SET: False','Bias Shift SET: False',
  'Cyclical Installation SET: '+(mode==='cyclical'?'True':'False'),'Zero-Ends Installation SET: False'].join('\n')
}
function checkBase(input,profile,n){
 const {stamp,data}=profile
 if(!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(stamp)||!Array.isArray(data)||data.length!==4*n||!data.every(Number.isFinite))
   throw Error('Invalid saved baseline. Verify the original history again.')
 if(input.conflicts.has(stamp)||input.holds.some(r=>r.stamp===stamp))throw Error('Saved baseline time is disputed. Resolve the input conflict before continuing.')
 const row=input.records.get(stamp)
 if(!row)return false
 if(row.data.length!==data.length||!data.every((x,i)=>x===row.data[i]))throw Error('The original baseline readings changed. Review the source or forget this setup before reconfiguration.')
 return true
}
function database(method,key,value,dbName="openTILT.rawSetup.v1"){
 return new Promise((resolve,reject)=>{
   const req=indexedDB.open(dbName,1)
   req.onupgradeneeded=()=>req.result.createObjectStore('arrays')
   req.onerror=()=>reject(req.error)
   req.onblocked=()=>reject(Error('Local storage unavailable'))
   req.onsuccess=()=>{
     const db=req.result
     try{
       const tx=db.transaction('arrays',method==='get'||method==='getAllKeys'?'readonly':'readwrite')
       const store=tx.objectStore('arrays')
       const op=method==='put'?store.put(value,key):method==='getAllKeys'?store.getAllKeys():store[method](key)
       tx.oncomplete=()=>resolve(op.result)
       tx.onabort=()=>reject(tx.error||Error('Storage failed'))
     }catch(e){reject(e)}finally{db.close()}
   }
 })
}
module.exports={settingsText,checkBase,database}
