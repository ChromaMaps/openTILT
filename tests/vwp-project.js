'use strict'
const assert=require('node:assert/strict')
const project=require('../src/vwp-project')
const workbook=require('../src/vwp-workbook')
const data={
  1:{A:'Example RST No VW123456',O:'Linear calibration factor',P:0.1},
  2:{A:'Date',C:'B Reading',P:1000,L:500},
  3:{E:'kPa',P:10,L:480},
  4:{A:46023,C:900,D:10,E:10,F:11,G:11/9.807,H:20-11/9.807,I:480+11/9.807},
  5:{P:0.1},7:{P:0},8:{P:-0.1},9:{P:101}
}
const batch=name=>workbook.extract([{title:'Instrument',data}],name)
const add=(p,b)=>project.merge(p,b)
const save=p=>project.open(JSON.parse(JSON.stringify(p)))
const p=save(add(project.empty(),batch('first')))
assert.equal(project.audit(p)[0].actual.polynomial,11)
assert.equal(project.audit(p)[0].actual.linear,10)
assert.deepEqual(add(p,batch('first')),p)
const next=add(p,batch('second'))
assert.deepEqual(project.audit(next).map(a=>a.state),['calculated','repeat'])
const other=batch('third')
other.profiles[0].c=102
const changed=save(add(next,other))
assert.equal(changed.profiles.length,2)
assert.ok(project.audit(changed).every(a=>a.state==='held'))
assert.equal(project.audit(changed)[2].diff.polynomial,1)
assert.deepEqual(project.suggest(changed,{serial:'VW123456'}),[0,1])
const ref=batch('ref')
ref.rows[0].reading=''
ref.rows[0].channel='exact'
const history=save(add(project.empty(),ref))
const a=project.audit(history)[0]
assert.equal(a.state,'reference')
assert.equal(a.actual.polynomial,undefined)
assert.equal(a.diff.head,0)
assert.deepEqual(project.suggest(history,{channel:'exact'}),[0])
assert.deepEqual(project.suggest(history,{channel:'other'}),[])
const diff=batch('incorrect')
diff.rows[0].reference.linear=-10
assert.equal(project.audit(add(project.empty(),diff))[0].state,'held')
const error=batch('missing')
error.rows[0].reference.elevation='#REF!'
assert.deepEqual(project.audit(add(project.empty(),error))[0].missing,['elevation'])
assert.throws(()=>project.open({...next,schema:'other'}))
assert.throws(()=>project.open({...next,rows:[{...next.rows[0],profile:4}]}))
assert.throws(()=>workbook.extract([],'unsupported'))
console.log('Monitoring projects, conflicts, saved values and calibration revisions passed')
