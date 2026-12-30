'use strict'
// Offline staging only. No pressure calculations or implicit calibration approval.
const VwpImport = (() => {
  const registerFields = 'id serial revision source status pressureUnit unit k cf tk a b c initial initialTempC initialBaro baroUnit tipM groundM datum method convention temperature barometric zeroMode kPaPerM'.split(' ')
  const readingFields = 'id serial revision time hz reading unit tempC baro baroUnit note source'.split(' ')
  const text = v => String(v ?? '').trim()
  const key = (...parts) => JSON.stringify(parts)
  const numeric = (v, issues, field) => {
    if (!v) return null
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v) && Number.isFinite(Number(v))) return Number(v)
    issues.push('invalid '+field)
    return null
  }

  function csvRows(input) {
    const rows=[]
    let fields=[], value='', quoted=false, closed=false
    const data=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
    for (let i=0;i<=data.length;i++) {
      const c=data[i] ?? '\n'
      if (quoted) {
        if (c!=='"') value+=c
        else if (data[i+1]==='"') { value+='"'; i++ }
        else { quoted=false; closed=true }
      } else if (c===',' || c==='\n') {
        fields.push(value)
        value=''
        closed=false
        if (c==='\n') {
          if (fields.length>1 || fields[0].trim()) rows.push(fields)
          fields=[]
        }
      } else if (closed) throw Error('Unexpected character after closing quote')
      else if (c==='"') {
        if (value) throw Error('Unexpected quote')
        quoted=true
      } else value+=c
    }
    if (quoted) throw Error('Unclosed quote')
    return rows
  }

  function csv(input, type) {
    const allowed = type==='register' ? registerFields : type==='readings' ? readingFields : null
    if (!allowed) throw Error('Specify register or readings')
    const rows=csvRows(input)
    const headers=(rows.shift()||[]).map(text)
    const required=type==='register'?['id','serial','revision','source']:['serial','time']
    if (headers.some(h=>!allowed.includes(h)) || new Set(headers).size!==headers.length ||
        required.some(h=>!headers.includes(h)) ||
        (type==='readings'&&!headers.includes('hz')&&!headers.includes('reading'))) throw Error('Check CSV headers')
    return rows.map((r,i)=>{
      if (r.length!==headers.length) throw Error('Wrong column count in record '+(i+2))
      return Object.fromEntries(headers.map((h,j)=>[h,r[j]]))
    })
  }

  function row(raw, fields) {
    const issues=[]
    if (Object.keys(raw).some(k=>!fields.includes(k))) issues.push('unknown field')
    const values=Object.fromEntries(fields.map(f=>[f,text(raw[f])]))
    return {raw:{...raw},values,issues,review:[]}
  }
  function group(map,k,item) {
    if (!map.has(k)) map.set(k,[])
    map.get(k).push(item)
  }
  function register(records) {
    const byRevision=new Map()
    const entries=records.map(raw=>{
      const entry=row(raw,registerFields)
      const {values:v,issues,review}=entry
      for (const f of ['id','serial','revision']) if (!v[f]) issues.push('missing '+f)
      if (!['certificate','workbook','manual'].includes(v.source)) issues.push('unknown provenance')
      if (!['active','decommissioned'].includes(v.status)) issues.push('unknown status')
      if (!['kPa','MPa'].includes(v.pressureUnit)) issues.push('unknown pressure unit')
      if (!['B','LU'].includes(v.unit)) issues.push('unknown reading unit')
      for (const f of ['k','cf','tk','a','b','c','initial','initialTempC','initialBaro','tipM','groundM','kPaPerM'])
        v[f]=numeric(v[f],issues,f)
      if (v.unit==='B' && v.k!==null && v.k!==1) issues.push('unexpected B factor')
      if (v.unit==='LU' && !(v.k>0)) issues.push('missing LU factor')
      review.push(v.source==='certificate'?'confirm certificate match':'check calibration source')
      if (v.initial===null || v.initial<=0) review.push('check installation zero')
      if (v.initialTempC===null || v.tk===null) review.push('temperature inputs incomplete')
      if (v.initialBaro===null || !['mbar','kPa','MPa'].includes(v.baroUnit)) review.push('check barometric input')
      if (!v.datum || v.tipM===null || v.groundM===null) review.push('check elevation reference')
      if (!v.convention) review.push('check sign convention')
      if (!['linear','polynomial'].includes(v.method)) review.push('select calibration method')
      else if (v.method==='linear' ? !v.cf : v.a===null || v.b===null) review.push('missing coefficients')
      group(byRevision,key(v.serial,v.revision),entry)
      return entry
    })
    for (const list of byRevision.values()) if (list.length>1)
      for (const entry of list) entry.issues.push('duplicate serial and revision')
    return entries
  }

  function validTime(s) {
    if (!/^\d{4}-\d\d-\d\d(?:[ T]\d\d:\d\d(?::\d\d)?)?$/.test(s)) return false
    const iso=s.replace(' ','T')+(s.length===10?'T00:00:00':s.length===16?':00':'')+'.000Z'
    return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString()===iso
  }

  // Reconcile the whole history on each append, including previously held rows.
  function stage(profiles,records) {
    const entries=register(profiles), bySerial=new Map(), byTime=new Map()
    for (const e of entries) group(bySerial,e.values.serial,e)
    const readings=records.map(raw=>{
      const item=row(raw,readingFields)
      const {values:v,issues,review}=item
      const matches=(bySerial.get(v.serial)||[]).filter(e=>!v.revision||e.values.revision===v.revision)
      const profile=matches.length===1?matches[0]:null
      if (!profile) issues.push(matches.length?'ambiguous revision':'unknown serial or revision')
      else {
        const p=profile.values
        if (profile.issues.length) issues.push('invalid register entry')
        if (p.status!=='active') issues.push('inactive instrument')
        if (v.id && v.id!==p.id) issues.push('instrument mismatch')
        if (v.unit && v.unit!==p.unit) issues.push('unit mismatch')
        item.profile={id:p.id,serial:p.serial,revision:p.revision}
        review.push(...profile.review)
      }
      for (const f of ['hz','reading','tempC','baro']) v[f]=numeric(v[f],issues,f)
      if (v.hz===null && v.reading===null) issues.push('missing observation')
      for (const f of ['hz','reading','baro']) if (v[f]!==null && v[f]<=0) issues.push('nonpositive '+f)
      if (v.reading!==null && !['B','LU'].includes(v.unit)) issues.push('specify reading unit')
      if (v.baro!==null && !['mbar','kPa','MPa'].includes(v.baroUnit)) issues.push('specify barometric unit')
      if (v.tempC===null) review.push('missing temperature')
      if (v.baro===null) review.push('missing barometric reading')
      if (v.note && !/^reading$/i.test(v.note)) issues.push('review source note')
      if (v.hz!==null && profile && !issues.length) {
        const factor=profile.values.unit==='B'?1:profile.values.k
        item.expected=factor*v.hz**2/1000
        if (!Number.isFinite(item.expected)||item.expected<=0||(v.reading!==null && Math.abs(item.expected-v.reading)>1e-8))
          issues.push('check Hz and reported reading')
      }
      if (!validTime(v.time)) issues.push('invalid date or time')
      else if (v.serial) {
        const t=v.time.replace('T',' ')+(v.time.length===16?':00':'')
        group(byTime,key(v.serial,t),item)
      }
      return item
    })
    for (const list of byTime.values()) {
      if (list.length===1) continue
      const signatures=new Set(list.map(({values:v,issues,profile})=>
        key(profile,v.id,v.revision,v.hz,v.reading,v.unit,v.tempC,v.baro,v.baroUnit,v.note,issues)))
      if (signatures.size>1) for (const r of list) r.issues.push('conflicting observations')
      else for (const r of list.slice(1)) r.repeat=true
    }
    for (const r of readings) r.state=r.issues.length?'held':r.repeat?'repeat':'staged'
    return {entries,readings}
  }
  return {register,stage,csv,csvRows,validTime,registerFields:[...registerFields],readingFields:[...readingFields]}
})()
if (typeof module!=='undefined') module.exports=VwpImport
