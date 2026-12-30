'use strict'
const table=Uint32Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1
 return n>>>0
})
// Uncompressed ZIP. Local-only, with separate directories for same-named exports.
function zip(entries){
 const parts=[],directory=[],encode=s=>new TextEncoder().encode(s)
 const word=(...numbers)=>Uint8Array.from(numbers.flatMap(n=>[n&255,(n>>>8)&255]))
 const long=n=>word(n,n>>>16)
 let offset=0,size=0
 for(const [name,body] of entries){
   const file=encode(name),content=encode(body)
   if(content.length+offset>=0xffffffff)throw Error('Archive too large. Use a smaller history.')
   let crc=-1
   for(const byte of content)crc=(crc>>>8)^table[(crc^byte)&255]
   const fields=[word(20,0,0,0,33),long(~crc),long(content.length),long(content.length),word(file.length,0)]
   parts.push(long(0x04034b50),...fields,file,content)
   directory.push(long(0x02014b50),word(20),...fields,word(0,0,0),long(0),long(offset),file)
   offset+=30+file.length+content.length
   size+=46+file.length
 }
 return new Blob([...parts,...directory,long(0x06054b50),word(0,0,entries.length,entries.length),long(size),long(offset),word(0)],{type:'application/zip'})
}
function generate({cal,cfg,rows,model,baseline,format,referenceOnly,direct}){
 if(!['both','gt','vdv'].includes(format))throw Error('Select an export format.')
 const gt=format!=='vdv',vd=format!=='gt'
 if(vd&&cfg.azimuth!==0)throw Error('VDV requires zero azimuth for this preview.')
 const eligible=rows.filter(r=>r.kind==='clear'&&!r.held&&(!referenceOnly||r.matched))
 if(!eligible.length)throw Error('No eligible surveys.')
 if(cfg.cyclical&&eligible[0].stamp!==baseline)throw Error('Original cyclical baseline is excluded. Export blocked to prevent a silent baseline change.')
 const filename='SAAV_'+cal.id+'_'+cal.n+'_500.dat'
 const v='_dXdYZ_metr_allXallYallZ_all_nostamp_norawname_nochunk_head_nosegref'
 const g='_XYZ_metr_X1Y1Z1_all_nostamp_norawname_nochunk_nohead_segref'
 const join=a=>a.join('\r\n')+'\r\n'
 const info=notation=>join(['openTILT research export','SAA Sernums: '+cal.id,'Reference = FAR: 1','Vertical: 1','Azimuth Offset: '+cfg.azimuth,'is_xz_section: 0',cal.id+' absent segments: 0',cal.id+' slaved segments: 0',notation,'Antirot SET: False','Bias Shift SET: False','Cyclical Installation SET: '+(cfg.cyclical?'True':'False'),'Zero-Ends Installation SET: False'])
 const gl=[],vl=['"TOACI1","vdv","ManualInput","12345","","Manual_Input_File","('+v+')(corr: '+(cfg.cyclical?'cyc,':'')+')"',
 ['TIMESTAMP','RECORD',...['dX','dY','Z'].flatMap(k=>Array.from({length:cal.n+1},(_,j)=>'Sensor_'+k+'_'+String(j+1).padStart(3,'0')))].map(k=>JSON.stringify(k)).join(',')]
 let previous='',below=0,through=0,total=0
 for(const [i,r] of eligible.entries()){
   if(r.stamp<=previous)throw Error('Duplicate or unordered times.')
   previous=r.stamp
   const {xyz,held}=model.at(r.stamp)
   if(held||!xyz||xyz.length!==3*(cal.n+1)||!xyz.every(Number.isFinite))throw Error('Invalid or held survey.')
   const lead=['"'+r.stamp+'"',i],a=[...lead,500,1],dx=[],dy=[],z=[]
   const fixed=n=>n.toFixed(5)
   for(let j=0;j<xyz.length;j+=3){
     const h=fixed(xyz[j+2]/1000)
     if(gt)a.push(fixed(xyz[j]),fixed(xyz[j+1]),h)
     if(vd){dx.push(fixed(xyz[j]-(j?xyz[j-3]:0)));dy.push(fixed(xyz[j+1]-(j?xyz[j-2]:0)));z.push(h)}
     if(!j)continue
     const dz=1000*(Number(h)-Number(fixed(xyz[j-1]/1000)))
     const check=(x,y)=>{
       const length=Math.hypot(x,y,dz)
       if(!Number.isFinite(length)||Math.abs(length-500)>40)throw Error('Printed geometry crosses a hold boundary at '+r.stamp+'. No file written.')
       return length
     }
     if(gt)check(a.at(-3)-a.at(-6),a.at(-2)-a.at(-5))
     if(vd){const length=check(dx.at(-1),dy.at(-1));below+=+(length<495);through+=+(length<=505);total++}
   }
   if(gt)gl.push(a.join(',')+',')
   if(vd)vl.push([...lead,...dx,...dy,...z].join(','))
 }
 if(vd&&(below>Math.floor(total/2)||through<=Math.floor(total/2)))throw Error('VDV median segment length outside 495–505 mm. Try gTILT only.')
 if(direct) return {filename,text:join(gl),info:info(g),count:eligible.length}
 const files=[]
 if(gt)files.push(['gTILT/'+filename,join(gl)],['gTILT/saa_export_info.txt',info(g)])
 if(vd)files.push(['VDV/'+filename,join(vl)],['VDV/saa_export_info.txt',info(v)])
 files.push(['REVIEW.txt',join(['openTILT offline research preview. Verify before monitoring use.','First exported logger time '+eligible[0].stamp,'Last exported logger time '+previous,'Surveys per format '+eligible.length,'Screened rows excluded '+(rows.length-eligible.length),'Reference time filter '+!!referenceOnly,'Source timestamps unchanged. Record numbers restart at zero.','Gaps may change downstream baselines or rates. Review all previous holds.','Extract each format separately. Keep its settings with the data.'])])
 return {blob:zip(files),count:eligible.length,name:'openTILT-'+cal.id+'-'+format+'.zip'}
}
module.exports={generate,zip}
