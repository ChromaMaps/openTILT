'use strict'
// Offline comparison preview. Always re-stage the complete history before calculation.
const VwpCalc = ((parser)=>{
  const barScale=new Map([['mbar',0.1],['kPa',1],['MPa',1000]])
  const finite=Number.isFinite
  function evaluate(p,r) {
    const issues=[], review=[...r.review]
    const result={issues,review,method:p.method,convention:p.convention,
      pressureKPa:null,headM:null,elevationM:null,depthM:null}
    const v=r.values, L=v.reading??r.expected, L0=p.initial
    const scale=p.pressureUnit==='MPa'?1000:1
    const rst=p.convention==='rst'
    if (!(rst && p.unit==='B' || p.convention==='lu' && p.unit==='LU'))
      issues.push('confirm convention and unit')
    if (!finite(L)||L<=0||!(L0>0)) issues.push('check reading and installation zero')
    for (const f of ['temperature','barometric']) {
      if (!['apply','omit'].includes(p[f])) issues.push('choose '+f+' correction')
      if (p[f]==='omit') review.push(f+' correction omitted')
    }
    if (p.temperature==='apply' && [p.initialTempC,p.tk,v.tempC].some(x=>!finite(x)))
      issues.push('missing temperature inputs')
    if (p.barometric==='apply' && (!(p.initialBaro>0)||!(v.baro>0)||
        !barScale.has(p.baroUnit)||!barScale.has(v.baroUnit))) issues.push('missing barometric inputs')
    if (p.method==='linear') {
      if (!p.cf) issues.push('missing or zero linear factor')
    } else if (p.method==='polynomial') {
      if (!finite(p.a)||!finite(p.b)||(!p.a&&!p.b)) issues.push('check polynomial coefficients')
      if (!['installation','supplied'].includes(p.zeroMode)) issues.push('choose polynomial zero')
      if (p.zeroMode==='supplied' && !finite(p.c)) issues.push('missing supplied constant')
    } else issues.push('select calibration method')
    if (issues.length) return result

    const temperatureKPa=p.temperature==='apply'?
      (rst?1:-1)*scale*p.tk*(v.tempC-p.initialTempC):0
    const barometricKPa=p.barometric==='apply'?
      p.initialBaro*barScale.get(p.baroUnit)-v.baro*barScale.get(v.baroUnit):0
    let rawKPa
    if (p.method==='linear') rawKPa=scale*p.cf*(rst?L0-L:L-L0)
    else {
      const installationC=-(p.a*L0**2+p.b*L0)
      const appliedC=p.zeroMode==='installation'?installationC:p.c
      const offsetKPa=p.c===null?null:(p.c-installationC)*scale
      if (!finite(installationC)||offsetKPa!==null&&!finite(offsetKPa)) {
        issues.push('invalid polynomial zero')
        return result
      }
      result.zero={mode:p.zeroMode,installationC,suppliedC:p.c,appliedC,unit:p.pressureUnit,offsetKPa}
      if (offsetKPa!==null&&Math.abs(offsetKPa)>1e-6) review.push('supplied constant differs from installation zero')
      rawKPa=scale*(p.a*L**2+p.b*L+appliedC)
    }
    const pressureKPa=rawKPa+temperatureKPa+barometricKPa
    if (![rawKPa,temperatureKPa,barometricKPa,pressureKPa].every(finite)) {
      issues.push('invalid pressure')
      return result
    }
    Object.assign(result,{rawKPa,temperatureKPa,barometricKPa,pressureKPa})
    if (!(p.kPaPerM>0) || !finite(pressureKPa/p.kPaPerM)) {
      review.push('check water unit weight')
      return result
    }
    result.headM=pressureKPa/p.kPaPerM
    if (!p.datum || !finite(p.tipM) || !finite(p.tipM+result.headM)) {
      review.push('check datum and tip elevation')
      return result
    }
    result.datum=p.datum
    result.elevationM=p.tipM+result.headM
    if (finite(p.groundM)&&finite(p.groundM-result.elevationM))
      result.depthM=p.groundM-result.elevationM
    else review.push('check ground elevation')
    return result
  }

  function calculate(profiles,observations) {
    const batch=parser.stage(profiles,observations)
    const profileKey=p=>JSON.stringify([p.serial,p.revision])
    const index=new Map(batch.entries.map(e=>[profileKey(e.values),e.values]))
    for (const r of batch.readings)
      r.calculation=r.state==='staged'?evaluate(index.get(profileKey(r.profile)),r):null
    return batch
  }

  // One comparison per independent source. The caller supplies paired references
  // keyed by the exact staged observation, including its calibration revision.
  function compare(row,reference) {
    const {serial,revision,time,source,field,value}=reference
    if (!source||!serial||!revision||!time||serial!==row.profile?.serial||
        revision!==row.profile?.revision||time!==row.values.time) throw Error('Check reference identity')
    if (!['rawKPa','pressureKPa','headM','elevationM','depthM'].includes(field))
      throw Error('Specify reference quantity in kPa or metres')
    const calc=row.calculation
    const actual=calc?.[field]??null
    const tolerance=1e-6
    const available=finite(value)&&finite(actual)&&
      reference.method===calc.method&&
      (!['elevationM','depthM'].includes(field)||reference.datum===calc.datum)
    const delta=available?actual-value:null
    return {reference:{...reference},actual,delta,tolerance,
      status:!available?'unavailable':Math.abs(delta)<=tolerance?'match':'review'}
  }
  return {calculate,compare}
})(typeof module!=='undefined'?require('./vwp'):VwpImport)
if (typeof module!=='undefined') module.exports=VwpCalc
