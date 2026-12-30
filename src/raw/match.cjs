'use strict'
const {csv,calibration}=require('./saav.cjs')
function identify(text){
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/)
 if(lines.length<5||csv(lines[0])[0]!=='TOA5')throw Error('Choose a raw TOA5 log.')
 const header=csv(lines[1])
 const n=header.filter(x=>/^SAA1_TEMP_VALUES\(\d+\)$/.test(x)).length
 const cols=header.map((k,i)=>/^(SERIAL_NUMS|SERIAL_NUMS\(1,1\))$/.test(k)?i:-1).filter(i=>i>=0)
 if(!n||cols.length!==1)throw Error('Missing or ambiguous serial or segment count.')
 const ids=new Set()
 for(let j=4;j<lines.length;j++){
   if(!lines[j].trim())continue
   let row
   try{row=csv(lines[j])}catch{continue}
   const id=row[cols[0]]
   if(row.length===header.length&&/^[1-9]\d{4,6}$/.test(id))ids.add(id)
 }
 if(ids.size!==1)throw Error('Missing or mixed array serials. Choose one array at a time.')
 return 'SAAV_'+[...ids][0]+'_'+n+'_500.cal'
}
async function match(logs,files,dir){
 if(!logs.length)throw Error('Choose raw logs.')
 let name
 for(const file of logs){
   const candidate=identify(await file.text())
   if(name&&name!==candidate)throw Error('Logs disagree on the array or segment count.')
   name=candidate
 }
 let file
 if(dir){
   const hits=[]
   async function optional(open){
     try{return await open()}catch(e){if(e.name!=='NotFoundError')throw Error('Cannot read calibration folder. Select .cal files instead.')}
   }
   async function find(folder){
     const handle=await optional(()=>folder.getFileHandle(name))
     if(handle)hits.push(handle)
   }
   await find(dir)
   const sub=await optional(()=>dir.getDirectoryHandle('Arrays'))
   if(sub)await find(sub)
   if(hits.length!==1)throw Error('Expected one '+name+' in this folder or its Arrays subfolder. Found '+hits.length+'.')
   file=await hits[0].getFile()
 }else{
   const selected=files.filter(f=>f.name.toLowerCase()===name.toLowerCase())
   if(selected.length!==1)throw Error('Expected exactly one '+name+'. Found '+selected.length+'.')
   file=selected[0]
 }
 const cal=calibration(await file.text(),file.name)
 return {cal,file}
}
module.exports={match,identify}
