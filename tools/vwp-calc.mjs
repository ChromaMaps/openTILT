// Local preview only. Emit individual results only when explicitly requested.
import fs from 'node:fs'
import parser from '../src/vwp.js'
import engine from '../src/vwp-calc.js'

const args=process.argv.slice(2)
const details=args[0]==='--details'
if (details) args.shift()
const read=(file,type)=>parser.csv(fs.readFileSync(file,'utf8'),type)
try {
  if (args.length<2) throw Error()
  const profiles=read(args[0],'register')
  const observations=args.slice(1).flatMap(f=>read(f,'readings'))
  if (!profiles.length||!observations.length) throw Error()
  const batch=engine.calculate(profiles,observations)
  const summary={blockedProfiles:batch.entries.filter(e=>e.issues.length).length,
    held:0,repeat:0,missingPressure:0,pressure:0,head:0,elevation:0,depth:0}
  for (const r of batch.readings) {
    if (r.state!=='staged') { summary[r.state]++; continue }
    const z=r.calculation
    if (z.pressureKPa===null) summary.missingPressure++
    else summary.pressure++
    if (z.headM!==null) summary.head++
    if (z.elevationM!==null) summary.elevation++
    if (z.depthM!==null) summary.depth++
  }
  console.log(JSON.stringify(details?{summary,...batch}:summary,null,2))
  if (summary.blockedProfiles||summary.held||summary.missingPressure) process.exitCode=1
} catch {
  console.error('Check input CSVs. Usage: node tools/vwp-calc.mjs [--details] REGISTER.csv READINGS.csv [...]')
  process.exitCode=2
}
