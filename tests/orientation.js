const assert=require('node:assert/strict')
const c=require('../src/core.js')
const {parseVdv}=require('../src/vdv.js')
const {compareOrientation}=require('../tools/check-orientation.cjs')

// Explicit, asymmetric fixtures. A sign error can preserve every magnitude.
const far=[[[0,0,0],[3,4,.5],[5,9,1]],[[0,0,0],[4,2,.5],[9,6,1]]]
const near=[[[0,0,0],[-2,-5,-.5],[-5,-9,-1]],[[0,0,0],[-5,-4,-.5],[-9,-6,-1]]]
const left=[[[0,0,0],[-4,3,.5],[-9,5,1]],[[0,0,0],[-2,4,.5],[-6,9,1]]]
const right=[[[0,0,0],[4,-3,.5],[9,-5,1]],[[0,0,0],[2,-4,.5],[6,-9,1]]]
const stamp=i=>'"2025-01-01 12:00:0'+i+'"'
const fmt=x=>x.toFixed(5)
const g=(rows,flag=1)=>c.parseAtlas3(rows.map((r,i)=>[stamp(i),i,500,flag,...r.flat().map(fmt)].join(',')).join('\n'))
function v(rows){
  const header=['TIMESTAMP','RECORD',...['dX','dY','Z'].flatMap(k=>['001','002','003'].map(j=>'Sensor_'+k+'_'+j))]
  return parseVdv([header,...rows.map((r,i)=>[stamp(i),i,...[0,1,2].flatMap(k=>r.map((p,j)=>fmt(p[k]-(j&&k!==2?r[j-1][k]:0))))])].map(r=>r.join(',')).join('\n'))
}
for(const [mode,rows,turn,zSign] of [['control',far,0,1],['near',near,0,1],['rot90',right,-90,1]]){
  const out=compareOrientation(mode,g(far),g(rows,mode==='near'?0:1),v(rows))
  assert.equal(out.consistent,true)
  assert.equal(out.matches[0].turn,turn)
  assert.equal(out.matches[0].zSign,zSign)
  assert.equal(out.maxResultantMm,0)
}
assert.equal(c.atlasProfile(g(near,0)),'')
assert.throws(()=>compareOrientation('near',g(far),g(near),v(near)),/reference/)
assert.equal(compareOrientation('rot90',g(far),g(right),v(left)).consistent,false)
// A magnitude match alone cannot establish either the turn or the vertical sign.
const opposite=compareOrientation('rot90',g(far),g(left),v(left))
assert.equal(opposite.maxResultantMm,0)
assert.equal(opposite.consistent,false)
const wrongZ=near.map(r=>r.map(([x,y,z])=>[x,y,-z]))
assert.equal(compareOrientation('near',g(far),g(wrongZ,0),v(wrongZ)).consistent,false)
const inverted=right.map(r=>r.map(([x,y,z])=>[x,y,-z]))
assert.equal(compareOrientation('rot90',g(far),g(inverted),v(inverted)).consistent,false)
const heldFar=[...far,[[0,0,0],[3,4,.3],[5,9,.8]]]
const heldNear=[...near,[[0,0,0],[-2,-5,-.5],[-5,-9,-.8]]]
const guarded=compareOrientation('near',g(heldFar),g(heldNear,0),v(heldNear))
assert.equal(guarded.held,1)
assert.equal(guarded.eligible,2)
assert.equal(guarded.consistent,true)
heldNear[2][1][2]=-.3
assert.equal(compareOrientation('near',g(heldFar),g(heldNear,0),v(heldNear)).consistent,false)
const mirror=far.map(r=>r.map(([x,y,z])=>[y,x,z]))
const flipped=compareOrientation('rot90',g(far),g(mirror),v(mirror))
assert.equal(flipped.maxResultantMm,0)
assert.equal(flipped.consistent,false)
const wrongTime=g(left)
wrongTime.datasets[0].stamp=wrongTime.datasets[1].stamp
assert.throws(()=>compareOrientation('rot90',g(far),wrongTime,v(left)),/Ambiguous/)
const zero=far.map(r=>r.map(([,,z])=>[0,0,z]))
assert.equal(compareOrientation('rot90',g(zero),g(zero),v(zero)).consistent,false)
const log=c.atlasLog('demo',g(far),'GT500')
c.applyAtlas(log,g(far),'demo','GT500',[0,1])
const result=c.resultant(log,log.surveys[1],log.surveys[0],{native:true,corr:true},0)
assert.deepEqual(result.A,[4,1,0])
assert.deepEqual(result.B,[3,2,0])
assert.equal(result.r[0],5)
assert.ok(Math.abs(result.az[0]-36.86989765)<1e-7)
assert.ok(Number.isNaN(result.az[2]))
console.log('Passed synthetic orientation, reversed end, signed quarter turns and resultant checks.')
