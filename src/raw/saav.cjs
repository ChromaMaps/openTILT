'use strict'
// Experimental, offline. No displacement, geometry acceptance, or instrument writes.
const fail = msg => { throw new Error(msg) }
const need = (ok,msg) => { if (!ok) fail(msg) }
const number = s => {
  need(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) && Number.isFinite(Number(s)), 'Missing or invalid number')
  return Number(s)
}
function calibration(text, filename) {
  const fields = new Map()
  let section
  const sections=new Set()
  for (const row of text.split(/\r?\n/)) {
    const line = row.trim()
    if (!line || /^[#;]/.test(line)) continue
    if (line.startsWith('[')) { section = line; sections.add(section); continue }
    if (!['[meta]','[factory]','[install]','[field]','[constraints]'].includes(section)) continue
    const [k,...v] = line.split(/\s+/)
    need(!fields.has(k),'Duplicate calibration field '+k)
    fields.set(k,v)
  }
  function vector(k,size) {
    const v = fields.get(k)
    need(v && v.length===size,'Calibration length or missing field '+k)
    return v.map(number)
  }
  function one(k) {
    need(fields.get(k)?.length===1,'Invalid '+k)
    return fields.get(k)[0]
  }
  const n=number(one('segments')), length=number(one('seglen'))
  const legacy=!fields.has('hw') && one('cal_ver1')==='3.7.1' && one('cal_ver2')==='3.7.1'
  need((legacy || one('hw')==='SAAV') && Number.isSafeInteger(n) && n>0 && length===500,'Unsupported array geometry')
  const serials=vector('segnum',n), id=serials[0]
  need(serials.every(x=>Number.isSafeInteger(x)&&x>0)&&new Set(serials).size===n,'Invalid serial sequence')
  need(filename==='SAAV_'+id+'_'+n+'_'+length+'.cal','Calibration name mismatch')
  const versions=[1,2,3].map(i=>one('cal_ver'+i))
  const c={n,id,length,serials,versions,legacy}
  for(const k of ['offsets','gains','misalign','btilt']) c[k]=vector(k,3*n)
  for(const k of ['roll','tchar','class']) c[k]=vector(k,n)
  for(const pair of ['xy','xz','yx','yz','zx','zy','tx','ty','tz','tp'])
    for(const digit of [1,2]) c[pair+digit]=vector(pair+digit,n)
  need(c.gains.every(v=>v>0),'Invalid gain')
  c.options={}
  c.hasConstraints=sections.has('[constraints]')
  c.hardware=fields.has('hw_ver')?one('hw_ver'):null
  for (const k of ['use_2d_roll','azimuth','basepos','constrain','dontuse','ignorelink','roll2','use'])
    if(fields.has(k)) c.options[k]=fields.get(k).map(number)
  return c
}
// The supported logger schema is one physical line per record.
function csv(line) {
  if(!line.includes('"')) return line.split(',')
  const cells=[]
  let i=0
  while(i<=line.length) {
    let v=''
    if(line[i]==='"') {
      i++
      for(;;) {
        const j=line.indexOf('"',i)
        need(j>=0,'Unclosed quote')
        v+=line.slice(i,j);i=j+1
        if(line[i]!=='"') break
        v+='"';i++
      }
      need(i===line.length||line[i]===',','Unexpected text after quote')
    } else {
      const j=line.indexOf(',',i)
      v=line.slice(i,j<0?line.length:j);i+=v.length
      need(!v.includes('"'),'Unexpected quote')
    }
    cells.push(v);i++
  }
  return cells
}
function schema(header,n) {
  const cols=new Map()
  header.forEach((v,i)=>{
    if(/^(SAA\d+_(ACC|TEMP)_VALUES|SERIAL_NUMS|TIMESTAMP$|RECORD$)/.test(v)){
      need(!cols.has(v),'Duplicate column '+v)
      cols.set(v,i)
    }
  })
  const get=k=>{need(cols.has(k),'Missing column '+k);return cols.get(k)}
  const timestamp=get('TIMESTAMP'),record=get('RECORD'),serials=[],values=[]
  if(cols.has('SERIAL_NUMS')) serials.push(get('SERIAL_NUMS'))
  else for(let i=1;i<=n;i++) serials.push(get('SERIAL_NUMS(1,'+i+')'))
  for(let i=1;i<=n;i++) for(let k=1;k<=3;k++) values.push(get('SAA1_ACC_VALUES('+i+','+k+')'))
  for(let i=1;i<=n;i++) values.push(get('SAA1_TEMP_VALUES('+i+')'))
  need(cols.size===2+serials.length+values.length,'Unexpected sensor or serial columns')
  return {timestamp,record,serials,values}
}
function checkStamp(t) {
  need(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(t),'Unsupported time precision')
  const iso=t.replace(' ','T')+'.000Z'
  need(Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString()===iso,'Invalid date or time')
  return t
}
function reader(cal) {
  const records=new Map(),conflicts=new Set(),holds=[],duplicates=[]
  function add(text,source) {
    const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/)
    need(lines.length>=4 && csv(lines[0])[0]==='TOA5','Expected a TOA5 raw file')
    const header=csv(lines[1]),{timestamp,record,serials,values}=schema(header,cal.n)
    for(let i=4;i<lines.length;i++) {
      if(!lines[i].trim())continue
      const ref={source,line:i+1}
      try {
        const row=csv(lines[i])
        need(row.length===header.length,'Field count mismatch')
        need(serials.every((p,j)=>row[p]===String(cal.serials[j])),'Serial or segment order mismatch')
        const stamp=ref.stamp=checkStamp(row[timestamp])
        const seq=ref.record=number(row[record])
        need(Number.isSafeInteger(seq)&&seq>=0,'Invalid record number')
        const data=Float64Array.from(values,p=>number(row[p]))
        for(let j=0;j<3*cal.n;j+=3)
          need(data[j]||data[j+1]||data[j+2],'Zero XYZ triplet')
        need(!conflicts.has(stamp),'Conflicting timestamp')
        const prev=records.get(stamp)
        if(!prev) records.set(stamp,{ref,data})
        else if(data.every((v,k)=>v===prev.data[k])) duplicates.push(ref)
        else {
          records.delete(stamp);conflicts.add(stamp)
          holds.push({...prev.ref,reason:'Conflicting timestamp'})
          fail('Conflicting timestamp')
        }
      }catch(e){holds.push({...ref,reason:e.message})}
    }
  }
  return {add,records,conflicts,holds,duplicates}
}
module.exports={calibration,reader}
// Candidate model for research comparisons only. Counts and temperature stay
// in cable-first order. No roll, bias adjustment, filtering, or position output.
function calibrator(cal) {
  const [first,second,third]=cal.versions
  need(first===second && third==='2.0' && ['3.7.1','3.8.6','3.8.9','3.9.2','4.0','4.5.0','4.5.2','4.5.3.1','4.5.4.1','4.5.4.2'].includes(first),'Unverified calibration version')
  for(const k of ['class','tx1','tx2','ty1','ty2','tz1','tz2']) need(cal[k].every(v=>v===0),'Unsupported '+k)
  return function apply(data) {
    const n=cal.n
    need(data.length===4*n && data.every(Number.isFinite),'Incomplete sensor values')
    const temperature=new Float64Array(n), counts=new Float64Array(3*n)
    for(let j=0;j<n;j++){
      const k=3*j,t=data[3*n+j],d=t-cal.tchar[j]
      const x=data[k]+cal.offsets[k],y=data[k+1]+cal.offsets[k+1],z=data[k+2]+cal.offsets[k+2]
      need(z<0 && (x!==0||y!==0),'Unsupported orientation or undefined weighting')
      temperature[j]=cal.tp1[j]*t+cal.tp2[j]
      const shift=key=>d*(cal[key+'1'][j]*d+cal[key+'2'][j])
      const blend=(p,q,w)=>w*shift(p)+(1-w)*shift(q)
      counts[k]=x-blend('xy','xz',-Math.sqrt(1+z/Math.hypot(x,z)))
      counts[k+1]=y-blend('yx','yz',-Math.sqrt(1+z/Math.hypot(y,z)))
      counts[k+2]=z-blend('zx','zy',1-Math.sqrt(1-x/Math.hypot(x,y)))
    }
    need(temperature.every(Number.isFinite)&&counts.every(Number.isFinite),'Nonfinite result')
    return {counts,temperature}
  }
}
module.exports.calibrator=calibrator
module.exports.csv=csv
