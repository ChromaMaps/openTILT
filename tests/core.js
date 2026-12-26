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
