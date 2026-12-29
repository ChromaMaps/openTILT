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

// Source and destination counts are separate from probe adjustment fields.
const metric = core.newHoleFromSaa('SYNTH',2,500,12500,'')
metric.header[2] = ''
assert.deepEqual(core.scaleImport(metric,rpp),rpp.raw)
assert.throws(()=>core.addImported(metric,{...rpp,raw:[...rpp.raw,rpp.raw[0]]},'01032020','1200','extra.rpp'),/readings/)
assert.equal(metric.surveys.length,0)
metric.header[11] = '25000'
assert.throws(()=>core.scaleImport(metric,rpp),/25,000/)
const source25 = {...rpp,instrumentConstant:25000}
for (const [countMode,scale] of [['compensate',2],['unchanged',1],['historical',4]]) {
  assert.deepEqual(core.scaleImport(metric,{...source25,countMode})[0],[3,-3,2,-2].map(x=>scale*x))
}
metric.header[11] = '12500'
const zero = core.addImported(metric,{data:[[0,0,0,0],[0,0,0,0]]},'01012020','1200','base')
const current = core.addImported(metric,{data:[[160,-140,210,-190],[0,0,0,0]]},'01022020','1200','second')
assert.deepEqual(core.checksum(current,0),[20,0])
assert.deepEqual(core.checksum(current,1),[20,0])
assert.equal(core.resultant(metric,current,zero,core.newOpt(),0).r[0],5)
const prn = [
  'Hole No. SYNTH  Direction A          Direction B',
  '                    Zone 1    Zone 2    Zone 1    Zone 2',
  '                             .25/.75             .25/.75',
  '01012020 0  0 0  0 0',
  '01022020 1  0 3  0 4'
].join('\n')
const both = core.parseGtiltOut(prn)
assert.deepEqual(both.map(b=>b.dir),[0,1])
assert.equal(both[1].rows[1].rate,null)
assert.equal(both[1].rows[1].disp[1],4)
const compare = b => core.compareReference(metric,zero,core.newOpt(),b)
for (const b of both) {
  const result = compare(b)
  assert.equal(result.matched,2)
  assert.equal(result.zones.length,1)
  assert.equal(result.zones[0].z,1)
  assert.equal(result.zones[0].maxDisp,0)
  assert.equal(result.zones[0].maxRate,null)
}
assert.equal(metric.ranges.length,0)
const outside = compare({...both[0],labels:[null,'0.25/8.5']})
assert.equal(outside.missing,1)
assert.equal(outside.zones.length,0)
const empty = compare({...both[0],rows:both[0].rows.map(r=>({...r,date:'1999-01-01'}))})
assert.equal(empty.zones.length,0)
const single = core.parseGtiltOut('Hole No. SYNTH Direction B\n.25/.75\n01022020 1 4 4')
assert.equal(single[0].rows[0].rate[0],4)
assert.equal(compare(single[0]).zones[0].maxRate,0)
// Classic leaves every rate column empty when its rounded time repeats.
{
  const header = ['Rates based on latest increment','Hole No. SYNTH Direction = Resultant of A and B',
    '                    Zone 1    Zone 1','                    .25/.75']
  const [b] = core.parseGtiltOut([...header,'01012020 0 0 .0000','01022020 1 5 5'].join('\n'))
  assert.equal(b.dir,2)
  assert.equal(compare(b).zones[0].maxDisp,0)
  assert.equal(compare(b).zones[0].maxRate,0)
  const example = ['Rates based on latest increment','Hole No. SYNTH Direction A',
    '                    Zone 1    Zone 2    Zone 1    Zone 2',
    '                    .25/.75   .75/1.25','01012020 .00 0 0 0 0','01012020 .00 2 3']
  const [a] = core.parseGtiltOut(example.join('\n'))
  assert.equal(a.rejected,0)
  assert.deepEqual(a.rows[1].disp,[2,3])
  assert.equal(a.rows[1].rate,null)
  const [daily] = core.parseGtiltOut(['Rates based on 24-hour lookback',...example.slice(1),
    '01012020 .01 2 3','01012020 .02 5 6 2 3'].join('\n'))
  assert.equal(daily.rows.length,3)
  assert.equal(daily.rejected,1)
  assert.equal(daily.rows[1].rate,null)
  assert.deepEqual(daily.rows[2].rate,[2,3])
  const [partial] = core.parseGtiltOut([...example,'01012020 .00 2 3 7','01022020 1 2 3'].join('\n'))
  assert.equal(partial.rejected,2)
  const data={S:[zero,zero],days:[0,.0007],zones:[{a:[0,2],ra:[NaN,2880]}]}
  const check=core.compareOut([a],data)[0]
  assert.equal(check.repeated,1)
  assert.equal(check.zones[0].mismatches,1)
  assert.equal(check.zones[0].maxRate,null)
  data.zones[0].ra[1]=NaN
  assert.equal(core.compareOut([a],data)[0].zones[0].mismatches,0)
  const early={...zero,head:[zero.head[0],'0800'],atlas:{stamp:'2020-01-01 08:00:01'}}
  const late={...zero,head:[zero.head[0],'0800'],atlas:{stamp:'2020-01-01 08:00:25'}}
  const [timed]=core.parseGtiltOut('Hole No. SYNTH Direction B\n.25/.75\n2020-01-01 08:00:25 0.000278 1 3600')
  assert.equal(timed.rows[0].clock,'08:00:25')
  const tt={S:[early,late],days:[0,24/86400],zones:[{b:[0,1],rb:[NaN,3600]}]}
  assert.equal(core.compareOut([timed],tt)[0].zones[0].maxDisp,0)
  assert.equal(core.compareOut([timed],{...tt,S:[early]})[0].matched,0)
  const rounded={...a,rows:a.rows.map(r=>({...r,days:.01}))}
  assert.equal(core.compareOut([rounded],{...data,days:[.006,.009]})[0].zones[0].maxDisp,0)
}
const malformed = core.parseGtiltOut(prn+'\n01032020 2 0 bad 0 4')
assert.equal(malformed[1].rejected,1)
console.log('Passed RPP scaling, checksums, resultant, paired PRN and single-axis rate checks.')

const csvText = `File Type,Digital Inclinometer
Borehole,DEMO-01
Reading Date(m/d/y),01/02/2020,10:15:00
Interval,0.5
Depth Units,meters
Reading Units,meters
Depth,Face A+,Face A-,Face B+,Face B-
-0.5,0.001,-0.001,0.002,-0.002
-1.0,0.003,-0.003,0.004,-0.004`
const csv = core.readRstCsv(csvText)
const log = core.newMetricCsvLog(csv,csv.holeId)
assert.equal(core.holeConst(log),12500)
assert.equal(core.reviewSensitivity(log),false)
const survey = core.addImported(log,csv,csv.date,csv.time,'demo.csv')
assert.deepEqual(survey.data[0],[50,-50,100,-100])
const reopened = core.readGtl(core.writeGtl(log))
assert.deepEqual(reopened.surveys[0].data,survey.data)
assert.equal(core.holeConst(reopened),12500)
reopened.header[11]='25000'
assert.equal(core.reviewSensitivity(reopened),true)
assert.throws(()=>core.scaleImport(reopened,csv),/25,000/)
assert.deepEqual(core.scaleImport(reopened,{...csv,countMode:'native'})[0],[10,-10,20,-20])
assert.deepEqual(core.scaleImport(reopened,{...csv,countMode:'metric'})[0],[100,-100,200,-200])
assert.equal(core.holeConst(reopened),25000)
assert.equal(core.readRpp('INSTR CONST = 25000.0\n0.5 A0 2 B0 3\nA180 -2 B180 -3').instrumentConstant,25000)
assert.throws(()=>core.readRstCsv(csvText.replace('Reading Units,meters','Reading Units,degrees')),/metric/)
assert.throws(()=>core.readRstCsv(csvText.replace('-1.0,','-1.5,')),/irregular/)
assert.throws(()=>core.readRstCsv(csvText.replace('0.003,',',')),/Incomplete/)
assert.throws(()=>core.readRstCsv(csvText.replace('Face B+','Face A+')),/face order/)
console.log('Passed RST metric CSV, sensitivity, round-trip and validation checks.')

const hour = 3600000
const classic = (hours,values) => core.lookbackRate(hours.map(h=>h*hour),values,24)
// At hour 60 the regression through (0,0), (24,1), (48,4) predicts
// 8/3 at hour 36. The current observation must not enter that regression.
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' vs '+b)
near(classic([0,24,48,60],[0,1,4,7])[3],7-8/3)
near(classic([0,12,24,36,48,60],[99,0,1,2,3,4])[5],2)
near(classic([0,24,48],[9,3,8])[2],5)
near(classic([0,36],[3,-3])[1],-4)
near(classic([0,6],[0,2])[1],8)
near(classic([0,12,18],[0,1,4])[2],4.5)
assert.ok(Number.isNaN(classic([0,0,12],[1,3,4])[1]))
assert.ok(Number.isNaN(classic([0,0,12],[1,3,4])[2]))
near(core.lookbackRate([0,6*hour,12*hour],[1,2,4],.001)[2],8)
near(core.lookbackRate([0,6*hour,168*hour],[1,2,15],168)[2],2)
// In native mode the first advancing timestamp uses the mean of tied history.
const nativeDaily = (hours,values) => core.lookbackRate(hours.map(h=>h*hour),values,24,true)
const tied=nativeDaily([0,0,12],[1,3,4])
assert.ok(Number.isNaN(tied[1]))
near(tied[2],2)
// At hour 60, include the point strictly before hour 12 in the fit.
near(nativeDaily([0,12,24,36,48,60],[99,0,1,2,3,4])[5],2)
near(nativeDaily([0,12,24,36,48,60],[0,0,0,0,10,10])[5],6)
near(nativeDaily([0,12,24,36,48,61],[0,0,0,0,10,10])[5],5.75)
const offsetCsv = core.readRstCsv(csvText.replace('-1.0,','-1.5,').replace('-0.5,','-1.0,'))
const depthLog = core.newMetricCsvLog(offsetCsv,'DEMO')
depthLog.header[6]='0.2 m'
assert.deepEqual(core.holePts(depthLog),[0.55,1.05,1.55])
assert.throws(()=>core.addImported(depthLog,csv,csv.date,csv.time,'wrong.csv'),/first depth/)
assert.equal(core.firstReading(depthLog),1)
assert.equal(core.firstReading(log),.5)
assert.equal(core.plotBearing(350,20,'classic'),10)
assert.equal(core.plotBearing(350,-20,'rst'),10)
assert.equal(core.plotBearing(350,10,'absolute'),10)
assert.equal(core.plotBearing(155,'','rst'),'')
assert.equal(core.displayAngle(350,10,'rst'),-20)
for (const mode of ['classic','rst','absolute']) {
  for (const target of [0,1,179,225.25,359]) near(core.plotBearing(22,core.displayAngle(22,target,mode),mode),target)
}
const rotated = core.diffs(log,survey,{delta:core.plotBearing(0,90,'classic')})
near(rotated[0][0],200)
near(rotated[1][0],-100)
console.log('Passed Classic regression, time boundaries, depth references and rotation conventions.')

// Synthetic 3.72 desktop comparison. Values in mm at the ten actual stations.
const twist=core.newMetricCsvLog({...csv,raw:Array(10).fill([])},'TEST')
for (const active of [false,true]) {
  const data=Array.from({length:10},(_,i)=>[500+50*i+(active?10*(i+1)+i%3:0),-500-50*i,active?230+i*i:250,-250])
  core.addImported(twist,{data},active?'01022020':'01012020','1015','test')
}
twist.spiral=Array.from({length:10},(_,i)=>10*i)
const spiralText=core.writeGtl(twist), back=core.readGtl(spiralText)
assert.deepEqual(back.spiral,twist.spiral)
assert.ok(back.scales)
assert.equal(core.writeGtl(back),spiralText)
const reference=[[1.206,1.106,.866,.510,.109,-.307,-.668,-.879,-.884,-.610],
  [4.046,4.246,4.397,4.438,4.333,4.036,3.529,2.843,1.982,1.000]]
for(const axis of [0,1]){
  const cd=core.displacement(back,back.surveys[1],back.surveys[0],axis,{...core.newOpt(),spiral:true}).cum
  assert.deepEqual(cd.map(x=>+x.toFixed(3)),reference[axis])
  for(const factor of [1,2]){
    const st=core.stats(core.checksum(back.surveys[1],axis).map(x=>x*factor))
    const expected=factor===1?[[56,29],[9,27]]:[[112,58],[17,54]]
    assert.deepEqual([Math.round(st.mean),Math.round(st.populationStd)],expected[axis])
    assert.ok(st.std>st.populationStd)
  }
}
back.spiral=null
assert.equal(core.readGtl(core.writeGtl(back)).spiral,undefined)
console.log('Passed spiral coordinates, trailer round-trip and native checksum summaries.')

// Compare four stored faces at each depth using the same synthetic import patterns.
const faces=twist.surveys[1].data
const decimalFaces=faces.map((r,i)=>r.map((v,j)=>(v+(j%2?-1:1)*(i%2?.6:.2))/50000))
const inputCsv={kind:'csv',raw:decimalFaces,interval:.5}
const inputRpp={kind:'rpp',raw:faces,instrumentConstant:25000}
assert.deepEqual(core.scaleImport(twist,inputRpp),faces)
assert.deepEqual(core.scaleImport(twist,inputCsv),faces.map((r,i)=>r.map((v,j)=>v+(i%2?(j%2?-1:1):0))))
const large={...twist,header:twist.header.slice()}
large.header[11]='25000'
assert.deepEqual(core.scaleImport(large,{...inputRpp,countMode:'compensate'}),faces.map(r=>r.map(v=>v*2)))
assert.deepEqual(core.scaleImport(large,{...inputCsv,countMode:'native'}),[
  [102,-100,46,-50],[114,-110,46,-50],[126,-120,47,-50],[138,-130,48,-50],
  [150,-140,49,-50],[163,-150,51,-50],[174,-160,53,-50],[186,-170,56,-50],
  [198,-180,59,-50],[210,-190,62,-50]
])
console.log('Passed 160 synthetic desktop import comparisons.')

// Tabulate start clocks, legacy fields, DST, ordering and both signed axes.
const history = core.newHoleFromSaa('CLOCK',2,500,12500,'Synthetic')
const addClock = (date,time,k) => core.addImported(history,
  {data:rows.map(r=>r.map(n=>n*k))},date,time,'demo.dat')
const refClock = addClock('03092024','1200',0)
refClock.head[1]=''
refClock.head[2]='0942'
const nextClock = addClock('03102024','1200',1)
const legacyClock = addClock('03112024','0800',2)
legacyClock.head[1]='8:5:'
const clocks = core.dtTable(history,refClock,core.newOpt(),[legacyClock,nextClock,refClock],[[0,1]],.001)
assert.deepEqual(clocks.days,[0,1,1+(20*60+5)/1440])
assert.equal(clocks.zones[0].ra[1],3)
assert.equal(clocks.zones[0].rb[1],-1)
console.log('Passed Tabulate start clocks and signed A/B rates.')

// Synthetic Classic file with a reserved scale column, a blank AP slot and drawing records.
const geology = core.readGtl(text)
assert.equal(geology.trailer.indexOf('STRAT=0'),26)
geology.trailer[4]=' 13'
geology.trailer[10]=''
geology.trailer[14]=' .25'
geology.trailer[17]=' .75'
geology.trailer.push('preserved suffix')
geology.stratOut=[
  {x1:-50,y1:-.5,x2:50,y2:-.5,text:''},
  {x1:-40,y1:-.3,x2:0,y2:0,text:'Silt'}
]
const geoText=core.writeGtl(geology), geoCopy=core.readGtl(geoText)
assert.equal(geoCopy.trailer.indexOf('STRAT=1'),26)
assert.equal(geoCopy.gdraw[1].text,'Silt')
assert.deepEqual(geoCopy.ranges,[[.25,.75]])
assert.deepEqual(geoCopy.scales.ap,[null,500])
assert.deepEqual(geoCopy.header,geology.header)
assert.deepEqual(geoCopy.surveys[0].head,geology.surveys[0].head)
assert.equal(geoCopy.trailer.at(-1),'preserved suffix')
assert.equal(core.writeGtl(geoCopy),geoText)
const classicSet=geoCopy.surveys[0]
classicSet.head[3]='Cal_A=1.01 Cal_B=.98 CMP!'
assert.equal(core.absolute(geoCopy,classicSet,0,core.newOpt()).cx[0],3)
assert.equal(core.absolute(geoCopy,classicSet,1,core.newOpt()).cx[0],-1)
classicSet.head[3]='ZA=+10. ZB=-10.'
assert.ok(Math.abs(core.absolute(geoCopy,classicSet,0,core.newOpt()).cx[0]-3.2)<1e-10)
console.log('Passed Classic absolute profiles, drawing positions, headers and reserved scale fields.')

// Native gTILT comparison fixtures use synthetic dates and drawings only.
const desktopOpt={...core.newOpt(),native:true,cmp:false}
function desktopInterval(date){
  const surveys=['1027','1448'].map(time=>({...classicSet,head:[date,time,'','']}))
  return core.dtTable(geoCopy,surveys[0],desktopOpt,surveys,[[0,1]],.001).days[1]
}
assert.equal(desktopInterval('11082024'),185/1024)
assert.equal(desktopInterval('11092024'),186/1024)
assert.equal(desktopInterval('01011990'),185.75/1024)
const rapid=['0000','0001'].map(time=>({...classicSet,head:['01012026',time,'','']}))
const fast=core.dtTable(geoCopy,rapid[0],desktopOpt,rapid,[[0,1]],.001)
assert.ok(Number.isNaN(fast.zones[0].ra[1]))
assert.ok(core.dtTable(geoCopy,rapid[0],core.newOpt(),rapid,[[0,1]],.001).days[1]>0)
geoCopy.stratOut=[{x1:65,y1:499,x2:0,y2:0,placement:'R',a:12,b:15,text:'Clay'}]
const placed=core.readGtl(core.writeGtl(geoCopy)).gdraw[0]
assert.deepEqual([placed.x1,placed.placement,placed.a,placed.b,placed.text],[65,'R',12,15,'Clay'])
const excelText=['INCLINOMETER TIME PLOT COORDINATES','Rates based on latest increment',
  'Hole No. EXAMPLE Direction A','MMDDYYYY\tElapsed\tZone 1\tZone 2\tZone 3\tZone 1\tZone 2\tZone 3',
  '\t\t.2/1.2\t1.2/3.2\t3.2/5.2\t','2020-01-01\t0\t0\t0\t0\t0\t0\t0'].join('\n')
assert.deepEqual(core.parseGtiltOut(excelText)[0].labels,['.2/1.2','1.2/3.2','3.2/5.2'])
console.log('Passed Classic clock transition, duplicate time, placement and Excel column checks.')


// Synthetic processed Atlas_3 cases. No field exports or vendor files.
{
  const name='demo_800001_2_500.dat', mode='GT500'
  const row=(s,x=1,z=0.5)=>'"2024-02-01 10:00:'+s+'",0,500,1,0,0,0,'+x+',2,'+z+',4,6,1,'
  const parse=(...rows)=>core.parseAtlas3(rows.join('\n'))
  const p=parse(row('10'),row('01'),row('13',1,0.4))
  assert.equal(core.atlasProfile(p),mode)
  assert.equal(p.datasets[2].violations.length,2)
  const log=core.atlasLog(name,p,mode)
  const apply=batch=>core.applyAtlas(log,batch,name,mode,batch.datasets.map((_,i)=>i))
  assert.equal(apply(p).length,2)
  assert.deepEqual(log.surveys[0].data[0],[150,-150,-200,200])
  assert.equal(core.surveyWhen(log.surveys[1])-core.surveyWhen(log.surveys[0]),9000)
  assert.equal(log.atlasReview.length,1)
  assert.equal(apply(p).length,0)
  assert.equal(core.atlasPlan(log,parse(row('01',1.00001)),name,mode).conflicts.length,1)
  assert.equal(apply(parse(row('01'),row('22'))).length,1)
  assert.equal(log.atlasReview.length,1)
  assert.equal(parse(row('10'),row('10',2),row('11')).nOk,1)
  assert.equal(parse(row('10'),row('10')).nOk,1)
  assert.equal(parse(row('01'),row('02').replace('02-01','02-31')).nOk,1)
  assert.equal(parse(row('01'),row('02').replace('1,2,0.5',',2,0.5')).nOk,1)
  assert.equal(core.atlasProfile(parse(row('01').replace('500,1','500,0'))),'')
  assert.throws(()=>core.atlasPlan(log,p,'demo_800002_2_500.dat',mode),/serial/)
  assert.throws(()=>core.atlasPlan(log,p,name,'base'),/Incompatible/)
  const reopened=core.readGtl(core.writeGtl(log))
  assert.equal(reopened.header[5],'0.25')
  assert.equal(core.holeInterval(reopened),0.5)
  assert.equal(core.atlasTime(reopened.surveys[0]),'2024-02-01 10:00:01')
  assert.equal(core.atlasPlan(reopened,p,name,mode).duplicates.length,2)
  reopened.surveys.forEach(s=>s.head[s.head.length-2]='')
  assert.equal(core.atlasPlan(reopened,p,name,mode).conflicts.length,2)
  assert.equal(core.holeInterval(core.readGtl(core.writeGtl(reopened))),0.25)
  assert.deepEqual(core.atlasFaces({x:[0,0.01,0.04],y:[0,-0.01,0.02]}),[[1,-2,-1,2],[1,0,1,0]])
  console.log('Passed Classic array precision, timestamp, conflict, review, update and GTL checks.')
}

// Classic SAAV plot and table regression. Times intentionally share a minute.
{
  const rows=['"2025-01-02 10:03:01",0,500,1,0,0,0,0,0,0.5,0,0,1,',
    '"2025-01-02 10:03:10",1,500,1,0,0,0,2,-3,0.5,1,4,1,',
    '"2025-01-02 10:03:12",2,500,1,0,0,0,2,-3,0.3,1,4,1,']
  const p=core.parseAtlas3(rows.join('\n')), log=core.atlasLog('array.dat',p,'GT500')
  const sets=core.applyAtlas(log,p,'array.dat','GT500',[0,1,2])
  const [start,end]=sets, opt={native:true,corr:true}
  assert.equal(sets.length,2)
  assert.deepEqual(core.holePts(log),[0,0.5,1])
  assert.deepEqual(core.holeDepths(log),[0.25,0.75])
  assert.deepEqual(core.absolute(log,end,0,opt).cx,[1,2,0])
  assert.deepEqual(core.absolute(log,end,1,opt).cx,[-4,3,0])
  assert.deepEqual(core.displacement(log,end,start,0,opt).ix,[-1,2,0])
  assert.deepEqual(core.displacement(log,end,start,1,opt).ix,[-7,3,0])
  assert.deepEqual(core.displacement(log,start,end,1,opt).cx,[4,-3,0])
  const ranges=[[0,1],[0,.5],[.5,1]]
  const t=core.dtTable(log,start,opt,[end,start],ranges,.001)
  assert.deepEqual(t.days,[0,9/86400])
  assert.deepEqual(t.zones.map(z=>[z.a[1],z.b[1]]),[[1,-4],[-1,-7],[2,3]])
  assert.equal(t.zones[0].ra[1],9600)
  assert.equal(t.zones[0].rb[1],-38400)
  for (const [dir,rate] of [9600,-38400,Math.hypot(1,4)*9600].entries()) {
    const block={dir,labels:['0/1'],basis:'Rates based on latest increment',rows:[
      {date:'2025-01-02',days:0,disp:[0],rate:[0]},
      {date:'2025-01-02',days:0,disp:[[1,-4,Math.hypot(1,4)][dir]],rate:null}]}
    const check=core.compareReference(log,start,opt,block)
    const r=check.zones[0].rows[1]
    assert.equal(r.sourceSeconds,9)
    assert.equal(r.classicSeconds,0)
    assert(Number.isNaN(r.classicRate))
    assert(r.clockMatch && r.rateMismatch)
    assert(Math.abs(r.jr-rate)<1e-8)
    assert.equal(core.compareReference(log,start,opt,{...block,paired:true}).clockCheck,undefined)
    assert.equal(core.compareReference(log,start,opt,{...block,basis:'Rates based on 24-hour lookback'}).zones[0].rows[1].jr,r.jr)
  }
  for (const b of [-.02,-.03,-.04]) assert.equal(core.azimuthOf(0,b,0),270)
  const minuteLater={...end,head:[...end.head],atlas:{...end.atlas,stamp:'2025-01-02 10:04:01'}}
  minuteLater.head[1]='1004'
  const sample={...log,surveys:[start,minuteLater]}
  const check=core.compareReference(sample,start,opt,{dir:0,labels:['0/1'],basis:'Rates based on latest increment',
    rows:[{date:'2025-01-02',days:0,disp:[0],rate:[0]},
      {date:'2025-01-02',days:0,disp:[1],rate:[512]}]})
  const last=check.zones[0].rows[1]
  assert.equal(last.jr,1440)
  assert.equal(last.classicSeconds,168.75)
  assert.equal(last.classicRate,512)
  assert(last.clockMatch)
  const legacy={...log,dtPrecision:'classic'}
  const classicTable=core.dtTable(legacy,start,opt,[start,end,minuteLater],ranges,.001)
  assert.equal(classicTable.t[0],classicTable.t[1])
  assert(Number.isNaN(classicTable.zones[0].ra[1]))
  assert.equal(classicTable.t[2]-classicTable.t[1],168750)
  assert.deepEqual(classicTable.zones[0].a.slice(0,2),t.zones[0].a)
  const source=core.dtTable({...legacy,dtPrecision:'source'},start,opt,[start,end],ranges,.001)
  assert.deepEqual(source,t)
  const placeholder={...start,head:['000000','']}
  log.surveys.unshift(placeholder)
  assert.equal(core.initialSurvey(log),start)
  assert.equal(core.dtTable(log,start,opt,log.surveys,ranges,.001).S.length,2)
  console.log('Passed SAAV nominal vertices, centres, A/B profiles, DT zones and second-resolution rates.')
}

{
  const log={surveys:[{head:['02292024','8:5:']},{head:['02292024','','0942']}]};
  assert.deepEqual(core.fieldStamp('02292024 8:05'),['02292024','0805']);
  assert.equal(core.hasStamp(log,'02292024','0805'),true);
  assert.equal(core.hasStamp(log,'02292024','0008'),false);
  assert.equal(core.hasStamp(log,'02292024','0000'),false);
  assert.match(core.surveyLabel(log.surveys[1]),/12:00 .*assumed/);
  for(const input of ['02292023 0805','02292024 2400','02292024 1260','02292024','02292024 9:99','02292024 1200 extra'])
    assert.equal(core.fieldStamp(input),null);
  assert.throws(()=>core.addImported(log,csv,'02292024','805','repeat.csv'),/already exists/);
  assert.equal(log.surveys.length,2);
}

{
  const manual=core.readGtl(text)
  const first=manual.surveys[0]
  first.head[1]='9:5:'
  manual.surveys.push({...first,head:[...first.head]})
  manual.surveys[1].head[1]='0905'
  const twice=core.readGtl(core.writeGtl(manual))
  assert.ok(twice.warnings.some(w=>w.includes('repeated survey')))
  assert.equal(twice.surveys.length,2)
  assert.equal(core.readRstCsv(csvText.replace('10:15:00','10:15:99')).time,'')
}

{
  const profile={nativeAtlas500:true,header:{11:'12500'},dtPrecision:'classic'}
  const v=Math.hypot(1,10.73),zone={a:[1],b:[10.73],res:[v]}
  assert.equal(core.dtMillimetres(profile,zone,'res',0),'10.777')
  assert.equal(core.dtMillimetres({...profile,dtPrecision:'source'},zone,'res',0),'10.776')
  assert.equal(core.dtMillimetres({...profile,nativeAtlas500:false},zone,'res',0),'10.776')
  assert.equal(core.dtMillimetres(profile,zone,'a',0),'1.000')
  assert.equal(zone.res[0],v)
}
console.log('Passed survey clock normalization, duplicate review and Classic display checks.')

{
  const demo=core.readGtl(text),pts=core.holePts(demo)
  const mid=(pts[0]+pts[1])/2
  assert.match(core.ambiguousDepths(demo,[[mid,pts[2]]]),/halfway/)
  assert.equal(core.ambiguousDepths(demo,[[pts[0],pts[1]]]),'')
  assert.match(core.ambiguousDepths(demo,[[mid+.001,pts[1]]]),/same point/)
  assert.equal(core.ambiguousDepths(demo,[[mid+.001,pts[2]]]),'')
}

{
  const si=core.readGtl(text)
  si.header[2]='Manual SI'
  si.header[7]='4'
  const points=core.holePts(si)
  assert.deepEqual(points,[.25,.75,1.25,1.75,2.25])
  assert.deepEqual(core.dtBounds(si,[.5,1,1.5,2]),[.25,1.25,1.25,2.25])
  assert.deepEqual(core.dtBounds(si,[.99,1.01]),[.75,1.25])
  assert.equal(core.dtValue(si,[8,6,3,2,0],1,2),3)
  assert.equal(core.levelValue(si,[8,6,3,2,0],{lo:1,hi:2}),3)
  assert.equal(core.rangeThickness(si,1,1.5),0)
  assert.equal(core.nearestIdx(points,1),1)
  assert.deepEqual(core.dtBounds({...si,nativeAtlas500:true},[.25,.75]),[0,.5])
  assert.deepEqual(core.dtBounds({...si,firstDepth:1},[1,1.5]),[.75,1.25])

  const sum=core.classicZoneSum([.13,.1,0],0,2)
  assert.equal(sum,Math.fround(Math.fround(3*Math.fround(.01))+10*Math.fround(.01)))
  assert.equal(core.classicZoneSum([.13,.1,0],2,0),-sum)
  assert.ok(Number.isNaN(core.classicZoneSum([.123,0],0,1)))
  const zone={ra:[NaN,.00124999],rb:[NaN,-.00124999],displayRates:{ra:[NaN,.00125001],rb:[NaN,-.00125001]}}
  assert.equal(core.dtDaily(zone,'ra',0),'')
  assert.equal(core.dtDaily(zone,'ra',1),'0.0013')
  assert.equal(core.dtDaily(zone,'rb',1),'-0.0013')
  assert.equal(core.dtDaily({ra:zone.ra},'ra',1),'0.0012')
  assert.equal(zone.ra[1],.00124999)
  assert.equal(core.dtDaily({...zone,ra:[0,0]},'ra',1),'0.0000')
  assert.equal(core.dtDaily({...zone,ra:[0,1]},'ra',1),'1.0000')
  const arr={...si,nativeAtlas500:true,dtPrecision:'classic'}
  arr.header[7]='2'
  const build=(opt,hr)=>core.dtTable(arr,arr.surveys[0],opt,arr.surveys,[[0,1]],hr).zones[0]
  assert.ok(build({},24).displayRates)
  assert.equal(build({sourceClock:true},24).displayRates,undefined)
  assert.equal(build({},.001).displayRates,undefined)
}
console.log('Passed SI midpoint, collapsed range and signed rate formatting checks.')
