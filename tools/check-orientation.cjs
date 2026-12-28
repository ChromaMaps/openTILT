// Offline reference comparison only. This tool cannot enable an import mapping.
// node tools/check-orientation.cjs near|rot90|control FAR.dat candidate.dat candidate-VDV.dat
const fs = require('node:fs')
const { parseAtlas3 } = require('../src/core.js')
const { parseVdv, compareVdv } = require('../src/vdv.js')

function compareOrientation(mode, reference, candidate, vdv) {
  if (!['control', 'near', 'rot90'].includes(mode)) throw Error('Specify control, near or rot90.')
  const n = reference.npoints - 1
  if (n < 2 || candidate.npoints !== n + 1) throw Error('Different or insufficient segment counts.')
  function index(p, ref) {
    const byTime = new Map()
    for (const d of p.datasets) {
      if (d.ref !== ref || d.seg !== 500) throw Error('Unexpected reference flag or spacing.')
      if (byTime.has(d.stamp) || (!d.ok && !d.violations?.length) || d.x?.length !== n+1)
        throw Error('Ambiguous or unreadable survey.')
      if (d.x[0] || d.y[0] || d.z[0]) throw Error('Nonzero reference vertex.')
      byTime.set(d.stamp,d)
    }
    return byTime
  }
  const far = index(reference,1), other = index(candidate,mode==='near'?0:1)
  if (far.size !== other.size || [...far.keys()].some(t=>!other.has(t))) throw Error('Survey times differ.')
  const pair = compareVdv(vdv,candidate,{xy:1,z:1,x:1,y:1,order:'same'})
  const failures = pair.exceptions.length + pair.ambiguous.length + pair.unreadable.length +
    pair.onlyVdv.length + pair.onlyGtilt.length + pair.referenceNonzero + pair.guard.disagree.length
  // Rebase before rotation, allowing for three five-decimal printed
  // coordinates (two endpoints of the reference and one candidate vertex).
  const models = []
  for (const reverse of [false,true]) for (const zSign of [1,-1])
    for (const turn of [0,90,-90,180]) models.push({reverse,zSign,turn,errors:0,maxXYmm:0,maxZm:0})
  let held=0, holdDisagreements=0, vertices=0, maxResultantMm=0
  const rows = [...far.keys()].sort().map(t=>[far.get(t),other.get(t)])
  const valid = rows.filter(([a,b])=>a.ok && b.ok)
  const base = valid[0]
  if (valid.length<2) throw Error('Need two eligible survey times.')
  const reversed = mode==='near'
  function relative(d,axis,j,rev) { return d[axis][rev?n-j:j]-d[axis][rev?n:0] }
  for (const [a,b] of rows) {
    const badA=a.violations.map(v=>reversed?n+1-v.segment:v.segment).sort((x,y)=>x-y)
    const badB=b.violations.map(v=>v.segment)
    if (badA.join()!==badB.join()) holdDisagreements++
    if (!a.ok || !b.ok) { held++; continue }
    for(let j=0;j<=n;j++){
      vertices++
      for(const m of models) {
        let x=relative(a,'x',j,m.reverse), y=relative(a,'y',j,m.reverse)
        const z=relative(a,'z',j,m.reverse)*m.zSign
        if(m.turn===90) [x,y]=[-y,x]
        if(m.turn===-90) [x,y]=[y,-x]
        if(m.turn===180) [x,y]=[-x,-y]
        const xy=Math.max(Math.abs(x-b.x[j]),Math.abs(y-b.y[j])), dz=Math.abs(z-b.z[j])
        m.maxXYmm=Math.max(m.maxXYmm,xy)
        m.maxZm=Math.max(m.maxZm,dz)
        if(xy>0.000015001 || dz>0.000015001) m.errors++
      }
      // Compare displacements relative to each file's fixed end and the same
      // first eligible survey. Absolute position alone cannot verify a DT plot.
      const delta=k=>relative(a,k,j,reversed)-relative(base[0],k,j,reversed)
      const magA=Math.hypot(delta('x'),delta('y'))
      const magB=Math.hypot(b.x[j]-base[1].x[j],b.y[j]-base[1].y[j])
      maxResultantMm=Math.max(maxResultantMm,Math.abs(magA-magB))
    }
  }
  const matches=models.filter(m=>!m.errors), m=matches[0]
  // Raw2Data positive azimuth is clockwise. NEAR reverses vertex order
  // and translates all three coordinates, retaining the signed Z difference.
  const consistent=matches.length===1 && m.reverse===reversed &&
    m.turn===(mode==='rot90'?-90:0) && m.zSign===1 &&
    !failures && !holdDisagreements && maxResultantMm<=Math.SQRT2*0.000030002
  return {mode,surveys:rows.length,held,eligible:valid.length,vertices,holdDisagreements,
    templateFailures:failures,maxResultantMm,matches,best:models.sort((a,b)=>a.errors-b.errors)[0],consistent}
}
module.exports={compareOrientation}
if(require.main===module){
  const [mode,...paths]=process.argv.slice(2)
  if(paths.length!==3) throw Error('Expected mode, FAR gTILT, candidate gTILT and candidate VDV.')
  const [a,b,v]=paths.map(p=>fs.readFileSync(p,'latin1'))
  const result=compareOrientation(mode,parseAtlas3(a),parseAtlas3(b),parseVdv(v))
  console.log(JSON.stringify(result,null,2))
  if(!result.consistent) process.exitCode=1
}
