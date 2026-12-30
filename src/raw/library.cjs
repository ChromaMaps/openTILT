'use strict'
const {calibration}=require('./saav.cjs')
const {createModel}=require('./geometry.cjs')
const {database}=require('./profiles.cjs')
const pattern=/^SAAV_([1-9]\d{4,6})_([1-9]\d*)_500\.cal$/i
const folderStore='openTILT.calibrationLibrary.v1'
const link=(method='get',handle)=>database(method,'folder',handle,folderStore)
async function catalog(dir,files,saved){
  const entries=new Map()
  let total=0,matched=0
  function entry(name){
    const key=name.toLowerCase()
    if(!entries.has(key)){
      const [,id,n]=pattern.exec(name)
      entries.set(key,{name:'SAAV_'+id+'_'+n+'_500.cal',id,n:Number(n),hits:[],saved:false})
    }
    return entries.get(key)
  }
  function add(f,where){
    if(!/\.cal$/i.test(f.name))return
    total++
    if(!pattern.test(f.name))return
    entry(f.name).hits.push({file:f,where})
    matched++
  }
  if(dir){
    async function scan(d,label){
      for await(const f of d.values())if(f.kind==='file')add(f,label)
    }
    await scan(dir,'Selected folder')
    let sub
    try{sub=await dir.getDirectoryHandle('Arrays')}catch(e){if(e.name!=='NotFoundError')throw e}
    if(sub)await scan(sub,'Arrays')
  }else for(const f of files)add(f,'Selected files')
  for(const key of saved)if(pattern.test(key))entry(key).saved=true
  const list=[...entries.values()].sort((a,b)=>Number(a.id)-Number(b.id)||a.n-b.n)
  return {list,total,matched}
}
function describe(entry){
  const {name,id,n,saved,hits}=entry
  return {name,id,n,saved,count:hits.length,status:hits.length===0?'Missing':hits.length>1?'Duplicate':'Unchecked'}
}
function differences(current,previous){
  const changed=[]
  for(const k of Object.keys(current)){
    if(JSON.stringify(current[k])!==JSON.stringify(previous[k]))changed.push(k)
  }
  return changed
}
async function inspect(entry,previous){
  const summary=describe(entry)
  if(!summary.count)return {...summary,note:'Missing from selection. Retrieve by serial in SAASuite or choose another folder.'}
  let old,first,diverged=false
  if(previous)try{old=calibration(previous,entry.name)}catch{}
  const details=[]
  for(const {file,where} of entry.hits){
    let versions='',change='',reason='',text,parsed
    try{
      const f=file.getFile?await file.getFile():file
      text=await f.text()
      if(first===undefined)first=text
      else if(first!==text)diverged=true
      parsed=calibration(text,f.name)
      versions=parsed.versions.join(' / ')
      if(previous!==undefined&&previous!==text){
        const fields=old?differences(parsed,old):null
        change=fields?fields.length?'Changed fields • '+fields.join(', '):'File text changed, parsed values match':'Saved copy cannot be compared'
      }
      createModel(parsed,{reference:'FAR',vertical:true,azimuth:0,adjustments:false})
    }catch(e){reason=e.message||'Unable to read calibration'}
    details.push({where,versions,change,reason})
  }
  const one=details[0]
  if(details.length>1)return {...summary,details,note:'Multiple matches • '+(details.some(d=>d.reason)?'one or more failed checks':diverged?'different contents':'identical contents')+'. Select only the verified file.'}
  const status=one.reason?'Blocked':one.change?'Changed':previous!==undefined?'Matches saved':'Checked'
  return {...summary,details,status,note:one.reason||one.change||(previous!==undefined?'Same file text as the saved installation.':'Supported calibration format. Confirm the installation before converting.')}
}
async function scanLibrary(d,send){
  let saved=[],available=true
  try{saved=await database('getAllKeys')}catch{available=false}
  if(!d.dir&&!d.files.length)throw Error('Choose a calibration folder or select .cal files to scan.')
  const {list,total,matched}=await catalog(d.dir,d.files,saved)
  send({catalog:list.map(describe),total,matched,available})
  return list
}
async function examine(list,d,send){
  if(!list)throw Error('Scan the current selection first.')
  const selected=d.index==null?list.filter(e=>d.all||e.saved):[list[d.index]]
  let done=0,batch=[]
  for(const entry of selected){
    const previous=entry.saved?await database('get',entry.name):undefined
    if(entry.saved&&!previous)throw Error('Saved setups changed. Scan again.')
    batch.push(await inspect(entry,previous?.calText))
    done++
    if(batch.length===30||done===selected.length){
      send({batch,done,total:selected.length})
      batch=[]
    }
  }
  send({finished:done})
}
module.exports={link,catalog,describe,inspect,scanLibrary,examine}
