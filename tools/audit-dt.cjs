'use strict'
const {atlas500,holeK,holePts,dtIndex,displacement,classicZoneSum,
  lookbackRate,dtDaily,dtMillimetres}=require('../src/core')

// Table-only diagnostic. Compare two rounding paths without changing plotted or exported values.
function dtPrecisionReview(h,table,base,opt,hours,resultant){
  if(!atlas500(h)||holeK(h)!==0.01||h.dtPrecision!=='classic'||opt?.sourceClock||![.001,24].includes(hours)||hours===24&&!resultant)return []
  const pts=holePts(h)
  const bounds=table.zones.map(z=>z.r.map(x=>dtIndex(h,pts,x)))
  const review=table.zones.map(()=>({a:[],b:[]}))
  for(let i=0;i<table.S.length;i++)for(let axis=0;axis<2;axis++){
    const cx=displacement(h,table.S[i],base,axis,opt).cx
    bounds.forEach(([lo,hi],j)=>review[j][axis?'b':'a'].push(classicZoneSum(cx,lo,hi)))
  }
  return review.map(({a,b},j)=>{
    const z=table.zones[j],flags={}
    const differing=(values,printed)=>values.map((x,i)=>Number.isFinite(x)&&printed(i)!==''&&+printed(i)!==x)
    const rates=(values,key)=>differing(lookbackRate(table.t,values,hours,true).map(x=>+x.toFixed(4)),i=>dtDaily(z,key,i))
    if(hours===.001){
      flags.ra=rates(a,'ra')
      flags.rb=rates(b,'rb')
    }
    if(resultant){
      const mag=a.map((x,i)=>Math.fround(Math.hypot(x,b[i])))
      flags.res=differing(mag.map(x=>+x.toFixed(3)),i=>dtMillimetres(h,z,'res',i))
      const rounded=z.a.map((x,i)=>!Number.isFinite(mag[i])?NaN:Math.fround(Math.hypot(
        Math.fround(Math.round(x*100)*Math.fround(.01)),
        Math.fround(Math.round(z.b[i]*100)*Math.fround(.01)))))
      const alt=rates(rounded,'rr')
      flags.rr=rates(mag,'rr').map((f,i)=>f||alt[i])
    }
    return flags
  })
}
module.exports={dtPrecisionReview}
