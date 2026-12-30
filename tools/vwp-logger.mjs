// Local, read-only inventory. No calibration assignment or pressure calculation.
import fs from 'node:fs'
import logger from '../src/vwp-logger.js'
const files=process.argv.slice(2)
if(!files.length){
  console.error('Usage: node tools/vwp-logger.mjs FILE.dat FILE.csv [...]')
  process.exitCode=2
}
for(const [i,path] of files.entries()){
  try{
    const {info,samples,gaps}=logger.parse(fs.readFileSync(path,'utf8'))
    const candidates=samples.filter(s=>!s.issues.length)
    const empty=samples.filter(s=>s.empty).length
    const held=samples.length-empty-candidates.length
    console.log(JSON.stringify({file:i+1,format:info.format,channels:new Set(candidates.map(s=>s.channelKey)).size,
      candidates:candidates.length,empty,held,sequenceWarnings:gaps.length,clockDifferenceSeconds:info.clockDifferenceSeconds}))
    if(held||gaps.length) process.exitCode=Math.max(process.exitCode||0,1)
  }catch{
    console.error('File '+(i+1)+' could not be read or has an unsupported layout.')
    process.exitCode=2
  }
}
