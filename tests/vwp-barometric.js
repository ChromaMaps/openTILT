'use strict'
// Synthetic physical check. At constant water head, pressure at the sealed
// sensor rises by the atmospheric increment in this idealized open column.
const assert=require('node:assert/strict')
const {calculate}=require('../src/vwp-calc')
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8)
const scales={MPa:1000,kPa:1,mbar:0.1}
let n=0
for (const method of ['linear','polynomial'])
for (const pressureUnit of ['kPa','MPa'])
for (const baroUnit of Object.keys(scales))
for (const currentUnit of Object.keys(scales))
for (const step of [-2,0,2]) {
  const scale=scales[pressureUnit]
  const p={id:'test',serial:'sample',revision:'one',status:'active',source:'manual',
    convention:'rst',unit:'B',method,pressureUnit,initial:1000,temperature:'omit',
    cf:1/scale,a:0.001/scale,b:-3/scale,zeroMode:'installation',barometric:'apply',
    initialBaro:100/scales[baroUnit],baroUnit,kPaPerM:9.81}
  const raw=25+step
  const reading=method==='linear'?1000-raw:(3-Math.sqrt(1+0.004*raw))/0.002
  const r={serial:p.serial,time:'2025-01-01',unit:'B',reading,
    baro:(100+step)/scales[currentUnit],baroUnit:currentUnit}
  const run=(profile,observation)=>calculate([profile],[observation]).readings[0].calculation
  const z=run(p,r)
  near(z.rawKPa,raw)
  near(z.barometricKPa,-step)
  near(z.pressureKPa,25)
  near(z.headM,25/9.81)
  near(z.rawKPa+step-z.pressureKPa,2*step)
  near(run({...p,barometric:'omit'},r).pressureKPa,raw)
  assert.equal(run({...p,barometric:''},r).pressureKPa,null)
  assert.equal(run(p,{...r,baro:null}).pressureKPa,null)
  n++
}
console.log('Passed '+n+' VWP sign, unit and correction-policy combinations.')
