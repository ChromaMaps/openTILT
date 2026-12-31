'use strict'
// Read cached values only. Do not execute formulas, macros or external links.
const VwpWorkbook=(()=>{
  const txt=v=>String(v??'').trim()
  const norm=v=>txt(v).toLowerCase().replace(/\s+/g,' ')
  const serial=v=>txt(v).replace(/^VW\s+(?=\d+$)/i,'VW')
  const has=(r,col,re)=>re.test(norm(r[col]))
  function stamp(v,epoch){
    if(typeof v!=='number'||v<1||v>2958465)return txt(v)
    const ms=(epoch?Date.UTC(1904,0,1):Date.UTC(1899,11,30))+Math.round(v*86400)*1000
    return new Date(ms).toISOString().slice(0,19).replace('T',' ').replace(/ 00:00:00$/,'')
  }
  function extract(sheets,name,epoch=false){
    const profiles=[],rows=[],unsupported=[]
    const reg=new Map()
    function profile(id,sn,tip,ground,fields){
      const p={id:txt(id),serial:serial(sn),source:'workbook',status:'active',unit:'B',convention:'rst',
        method:'polynomial',pressureUnit:'kPa',temperature:'apply',barometric:'omit',zeroMode:'supplied',
        datum:'Workbook local',tipM:tip??'',groundM:ground??'',kPaPerM:9.807,k:1,...fields}
      for(const k of Object.keys(p))if(p[k]==null)p[k]=''
      if(!p.id||!p.serial||!['cf','a','b','c','initial','initialTempC','tk'].every(k=>Number.isFinite(p[k]))||p.initial<=0)return null
      const hash=JSON.stringify(p)
      if(!reg.has(hash)){reg.set(hash,profiles.length);profiles.push(p)}
      return reg.get(hash)
    }
    function add(sheet,n,idx,sn,time,reading,tempC,note,reference,hz,channel=''){
      rows.push({profile:idx,serial:serial(sn),time:stamp(time,epoch),reading:reading??'',tempC:tempC??'',
        hz:hz==='-'?'':hz??'',note:txt(note),expected:Object.keys(reference).join(','),
        reference:Object.fromEntries(Object.entries(reference).filter(([,v])=>v!=null)),origin:[name,sheet,n,channel].join(' / ')})
    }
    const summary=new Map()
    for(const {data:d} of sheets){
      if(!has(d[2]||{},'B',/vw serial/)||!has(d[2],'S',/li/)||!has(d[3]||{},'M',/kpa/))continue
      for(const [n,r] of Object.entries(d)){
        if(+n<4||!r.A||!r.B||!/^VW\s*\d+$/i.test(txt(r.B)))continue
        const idx=profile(r.A,r.B,r.I,r.F,{a:r.M,b:r.N,c:r.O,cf:r.P,tk:r.R,initial:r.S,initialTempC:r.T,
          initialBaro:r.U,baroUnit:'mbar',kPaPerM:9.81,datum:'masl'})
        const k=serial(r.B)
        summary.set(k,summary.has(k)?null:idx)
      }
    }
    for(const {data:d,title} of sheets){
      const first=d[1]||{},second=d[2]||{},third=d[3]||{}
      const sn=txt(first.A).match(/\bVW\s*\d+\b/i)
      if(sn&&has(second,'A',/^date$/)&&has(second,'C',/b reading/)&&has(first,'O',/linear calibration/)&&has(third,'E',/kpa/)){
        const idx=profile(txt(first.A).split(/RST/i)[0],sn[0],third.L,second.L,{cf:first.P,initial:second.P,initialTempC:third.P,
          tk:d[5]?.P,a:d[7]?.P,b:d[8]?.P,c:d[9]?.P})
        for(const [n,r] of Object.entries(d))if(+n>=4&&r.A!=null)
          add(title,n,idx,sn[0],r.A,r.C,r.D,'',{linear:r.E,polynomial:r.F,head:r.G,depth:r.H,elevation:r.I},r.B)
      }else if(has(first,'B',/vwp serial/)&&has(first,'H',/date/)&&has(first,'M',/linear.*kpa/)&&has(first,'K',/^l /)){
        const lu=has(first,'U',/^l0$/)&&has(first,'W',/^ct$/)&&has(first,'O',/pc.*linear/)
        const rst=has(first,'Q',/^t0$/)&&has(first,'R',/^tk$/)&&has(first,'S',/^l0$/)
        if(!lu&&!rst){unsupported.push(title);continue}
        for(const [n,r] of Object.entries(d)){
          if(+n<2||!r.B)continue
          const idx=profile(r.A,r.B,r.G,r.E,lu?{unit:'LU',convention:'lu',k:1.0156,method:'linear',initialTempC:r.S,
            initial:r.U,cf:r.V,tk:r.W,a:r.X,b:r.Y,c:r.Z,kPaPerM:9.81,zeroMode:'installation'}:
            {initialTempC:r.Q,tk:r.R,initial:r.S,cf:r.T,a:r.U,b:r.V,c:r.W})
          add(title,n,idx,r.B,r.H,r.K,r.L,r.I,lu?{linear:r.O,polynomial:r.P,depth:r.Q,elevation:r.R}:
            {linear:r.M,polynomial:r.N,depth:r.O,elevation:r.P},r.J)
        }
      }else if(has(third,'A',/reading timestamp/)&&has(third,'E',/vw reading/)&&has(third,'K',/vw reading/)){
        for(const [col,b,t,p,h,e] of [['D','E','D','F','G','H'],['J','K','J','L','M','N']]){
          const id=serial(second[col]),idx=summary.get(id)??null
          for(const [n,r] of Object.entries(d)){
            if(+n<5||[r[b],r[p],r[e]].every(v=>v==null||v===''))continue
            const time=stamp(r.A,epoch)
            add(title,n,idx,id,time.length===10?time+' 00:00:00':time,r[b],r[t],
              !has(second,p,/polynomial/)?'confirm method':'',{polynomial:r[p],head:r[h],elevation:r[e]},null,b)
          }
        }
      }
    }
    if(!rows.length)throw Error('No supported monitoring tables. Use the manual or logger input.')
    return {profiles,rows,unsupported}
  }

  const table=Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1
    return n
  })
  function crc(bytes){
    let n=-1
    for(const b of bytes)n=table[(n^b)&255]^(n>>>8)
    return (~n)>>>0
  }
  async function read(file){
    if(file.size>40000000)throw Error('Workbook exceeds preview size limit.')
    const buf=await file.arrayBuffer(),v=new DataView(buf),u=i=>v.getUint32(i,true),s=i=>v.getUint16(i,true)
    const entries=new Map(),decoder=new TextDecoder()
    let end=buf.byteLength-22
    while(end>=0&&end>buf.byteLength-65558&&u(end)!==0x06054b50)end--
    if(end<0||u(end)!==0x06054b50)throw Error('Invalid XLSX archive')
    for(let i=0,j=u(end+16);i<s(end+10);i++){
      if(u(j)!==0x02014b50)throw Error('Invalid entry')
      const name=decoder.decode(new Uint8Array(buf,j+46,s(j+28)))
      if(entries.has(name))throw Error('Duplicate archive entry')
      entries.set(name,j)
      j+=46+s(j+28)+s(j+30)+s(j+32)
    }
    let bytes=0
    async function xml(path){
      const j=entries.get(path)
      if(j===undefined)throw Error('Incomplete workbook')
      const size=u(j+24),offset=u(j+42)
      if(size>48000000||(bytes+=size)>180000000)throw Error('Sheet too large for monitoring preview.')
      if(u(offset)!==0x04034b50||![0,8].includes(s(j+10))||s(j+8)&1)throw Error('Unsupported workbook archive')
      const start=offset+30+s(offset+26)+s(offset+28)
      let stream=new Blob([new Uint8Array(buf,start,u(j+20))]).stream()
      if(s(j+10))stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))
      const result=new Uint8Array(size)
      let pos=0
      for await(const chunk of stream){result.set(chunk,pos);pos+=chunk.length}
      const data=decoder.decode(result)
      if(pos!==size||crc(result)!==u(j+16))throw Error('Damaged workbook')

      if(/<!DOCTYPE/i.test(data))throw Error('Unsupported XML')
      const doc=new DOMParser().parseFromString(data,'application/xml')
      if(doc.querySelector('parsererror'))throw Error('Unreadable XML')
      return doc
    }
    const workbook=await xml('xl/workbook.xml')
    const rel=await xml('xl/_rels/workbook.xml.rels')
    const texts=n=>Array.from(n.getElementsByTagName('t'),t=>t.textContent).join('')
    const strings=entries.has('xl/sharedStrings.xml')?Array.from((await xml('xl/sharedStrings.xml')).getElementsByTagName('si'),texts):[]
    const sheets=[]
    for(const node of workbook.getElementsByTagName('sheet')){
      const link=Array.from(rel.getElementsByTagName('Relationship')).find(x=>x.getAttribute('Id')===node.getAttribute('r:id'))
      const target=link?.getAttribute('Target')?.replace(/^\/xl\//,'')
      if(!/^worksheets\/sheet\d+\.xml$/.test(target))continue
      const doc=await xml('xl/'+target),data={}
      for(const cell of doc.getElementsByTagName('c')){
        const ref=/^([A-Z]+)(\d+)$/.exec(cell.getAttribute('r'))
        if(!ref)continue
        const t=cell.getAttribute('t'),raw=cell.getElementsByTagName('v')[0]?.textContent
        if(t!=='inlineStr'&&(raw==null||raw===''))continue
        const value=t==='s'?strings[+raw]:t==='inlineStr'?texts(cell):!t||t==='n'?Number(raw):raw
        ;(data[ref[2]]??={})[ref[1]]=value
      }
      sheets.push({title:node.getAttribute('name'),data})
    }
    return extract(sheets,file.name,/^(1|true)$/.test(workbook.querySelector('workbookPr')?.getAttribute('date1904')))
  }
  return {read,extract}
})()
if(typeof module!=='undefined')module.exports=VwpWorkbook
