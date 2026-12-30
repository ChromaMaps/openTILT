// Read local files only. Print counts without filenames, identifiers or readings.
import fs from 'node:fs'
import vwp from '../src/vwp.js'
const files=process.argv.slice(2)
const read=(path,type)=>vwp.csv(fs.readFileSync(path,'utf8'),type)
if (files.length===1 && ['--register','--readings'].includes(files[0])) {
  console.log((files[0]==='--register'?vwp.registerFields:vwp.readingFields).join(','))
} else if (files.length<2) {
  console.error('Usage: node tools/vwp-stage.mjs REGISTER.csv READINGS.csv [...]')
  process.exitCode=2
} else {
  try {
    const profiles=read(files[0],'register')
    const source=files.slice(1).flatMap(f=>read(f,'readings'))
    if (!profiles.length||!source.length) throw Error()
    const {entries,readings}=vwp.stage(profiles,source)
    const result={profiles:entries.length,blockedProfiles:entries.filter(e=>e.issues.length).length,
      staged:0,repeat:0,held:0,issues:{},review:{}}
    for (const row of readings) result[row.state]++
    for (const row of [...entries,...readings]) for (const category of ['issues','review']) {
      for (const reason of row[category]) result[category][reason]=(result[category][reason]||0)+1
    }
    console.log(JSON.stringify(result,null,2))
    if (result.held||result.blockedProfiles) process.exitCode=1
  } catch {
    console.error('Unable to stage inputs. Check files, headers, CSV quoting and record counts.')
    process.exitCode=2
  }
}
