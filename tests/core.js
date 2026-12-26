const assert = require('node:assert/strict')
const core = require('../src/core.js')

// Fictional three-point array. The lower segment moves +1 mm in X,
// the upper moves +2 mm in X and -1 mm in Y.
const points = {x:[0,1,3], y:[0,0,-1]}
const rows = core.saaToReadings(points,12500,500,true)
assert.deepEqual(rows, [[100,-100,-50,50],[50,-50,0,0]])
assert.deepEqual(core.saaToReadings(points,12500,500,false), [...rows].reverse())
const h = core.newHoleFromSaa('DEMO',2,500,12500,'Synthetic')
core.addImported(h,{data:rows},'01012020','1200','demo.dat')
const text = core.writeGtl(h)
const parsed = core.readGtl(text)
assert.deepEqual(parsed.surveys[0].data,rows)
assert.equal(core.writeGtl(parsed),text)
assert.equal(core.holeInterval(parsed),0.5)
const bad = text.split('\r\n')
bad[5] = '0'
assert.throws(()=>core.readGtl(bad.join('\r\n')), /header/)
assert.throws(()=>core.addImported(h,{data:[]},'01022020','1200','empty.dat'),/readings/)
console.log('Passed synthetic axis, order, GTL round-trip and invalid input checks.')

const rpp = core.readRpp([
  'SENSITIVITY FACTOR A = +0', 'SENSITIVITY FACTOR B = +1',
  '+0.5 A0 +00003 B0 +00002','A180 -3 B180 -2','1 A0 2 B0 4','A180 -2 B180 -4'
].join('\n'))
parsed.surveys[0].head[3] = 'CALA=.005 CALB=-.002'
parsed.surveys[0].head[5] = 'DEMO-OLD'
assert.deepEqual(rpp.raw[0],[3,-3,2,-2])
const added = core.addImported(parsed,rpp,'01022020','1200','demo.rpp')
assert.deepEqual(added.sensitivity,['+0','+1'])
assert.equal(added.head[5],'')
assert.equal(core.parseCorr(added).CALA,0)
assert.equal(core.parseCorr(added).CALB,0)
const copy = core.readGtl(core.writeGtl(parsed))
assert.equal(core.parseCorr(copy.surveys[0]).CALA,.005)
assert.equal(core.parseCorr(copy.surveys[0]).CALB,-.002)
assert.equal(core.holeConst(copy),12500)
assert.equal(copy.surveys[1].head[3],'')
const lines = text.split('\r\n')
lines[28] = '  ' + lines[28].trim().replace(/\s+/g,'   ')
const spaced = lines.join('\r\n')
const sample = core.readGtl(spaced)
assert.equal(core.writeGtl(sample),spaced)
sample.surveys[0].data[0][0] = 321
assert.equal(core.readGtl(core.writeGtl(sample)).surveys[0].data[0][0],321)
console.log('Passed sensitivity separation, correction isolation and GTL spacing checks.')
