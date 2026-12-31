// Offline report route regression. No external files or production measurements.
'use strict'
const {chromium}=require('playwright')
const path=require('node:path'),fs=require('node:fs')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict'),c=require('../src/core')

function fixture(){
  const h=c.newHoleFromSaa('TEST57',20,500,12500,'Synthetic')
  h.header[2]='Manual SI'
  for(let i=0;i<3;i++){
    const data=Array.from({length:20},(_,j)=>[i*25,-i*25,j-i,j+i])
    c.addImported(h,{data},'0'+(i+1)+'012025','1200','example.csv')
    h.surveys[i].head[5]='Test probe '+i
  }
  h.ranges=[[.25,4.25],[4.25,9.25]];h.rangesDirty=true
  h.stratOut=[
    {x1:0,y1:-4,x2:100,y2:-4,placement:'',a:0,b:0,text:''},
    {x1:7,y1:-2,x2:0,y2:0,placement:'L',a:10,b:0,text:'Silt & sand'},
    {x1:62,y1:-6,x2:0,y2:0,placement:'R',a:11,b:15,text:'Clay, blue'}
  ]
  return c.writeGtl(h)
}
function countPages(pdf){
  const text=pdf.toString('latin1')
  assert(text.startsWith('%PDF-'))
  return (text.match(/\/Type\s*\/Page\b/g)||[]).length
}
// The application's zipStore writes uncompressed local file entries.
function entries(bytes){
  const result=new Map()
  let i=0
  while(bytes.readUInt32LE(i)===0x04034b50){
    assert.equal(bytes.readUInt16LE(i+8),0)
    const size=bytes.readUInt32LE(i+18),n=bytes.readUInt16LE(i+26)
    const name=bytes.toString('utf8',i+30,i+30+n)
    i+=30+n+bytes.readUInt16LE(i+28)
    assert(!result.has(name)&&size>0)
    result.set(name,bytes.subarray(i,i+size));i+=size
  }
  assert.equal(bytes.readUInt32LE(i),0x02014b50)
  return result
}
async function run(){
  const b=await chromium.launch({channel:process.env.REPORT_BROWSER||'msedge'})
  try{
    const ctx=await b.newContext({offline:true})
    await ctx.addInitScript(()=>{window.print=()=>{window.printRequested=true}})
    const p=await ctx.newPage(),errors=[]
    ctx.on('weberror',e=>errors.push(e.error().message))
    p.setDefaultTimeout(6000)
    const source=fixture(),input=c.readGtl(source)
    await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
    await p.setInputFiles('#fileGtl',{name:'demo.gtl',mimeType:'text/plain',buffer:Buffer.from(source,'latin1')})
    await p.click('#btnTools')
    await p.waitForSelector('#btnOut:enabled')
    const button=name=>p.getByRole('button',{name,exact:true}).last().click()
    const close=()=>button('Close')
    async function report(re){
      await p.click('#btnOut')
      await p.locator('.menu').getByText(re).first().click()
    }
    async function download(fn){
      const [dl]=await Promise.all([p.waitForEvent('download',{timeout:15000}),fn()])
      return fs.readFileSync(await dl.path())
    }
    const rows=loc=>loc.locator('tr').evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.textContent)))
    const csvCell=t=>'"'+t.replace(/"/g,'""')+'"'
    const table=p.locator('#tab_body')
    await p.click('#btnTabulate')
    const sizes={profile:42,review:6,read:60,compare:21,stats:6,corr:3,bias:2,
      headers:input.header.length+input.surveys.reduce((n,s)=>n+s.head.length,0),geo:3}
    const seen={}
    for(const [mode,n] of Object.entries(sizes)){
      await p.selectOption('#tab_kind',mode)
      const grid=seen[mode]=await rows(table)
      assert.equal(grid.length,n+1,mode)
      const csv=(await download(()=>button('CSV'))).toString('utf8')
      assert.doesNotMatch(csv,/NaN|Infinity|undefined/)
      assert.equal(csv,grid.map(row=>row.map(csvCell).join(',')).join('\r\n'),mode)
    }
    assert.deepEqual(seen.read[2].slice(2),['0','0','0','1','1','2'])
    assert.deepEqual(seen.geo.slice(1).map(r=>r.slice(5)),[['Both','0','0',''],['L','10','0','Silt & sand'],['R','11','15','Clay, blue']])
    assert.deepEqual(seen.geo.slice(1).map(r=>r[2]),['-4','-2','-6'])
    const [print]=await Promise.all([p.waitForEvent('popup'),button('Print / PDF')])
    await print.waitForFunction(()=>window.printRequested)
    assert.deepEqual(await rows(print.locator('tbody')),seen.geo.slice(1))
    assert.equal(countPages(await print.pdf({preferCSSPageSize:true})),1)
    await print.close();await close()
    await report(/Tables, headers/)
    assert.deepEqual(await rows(table),seen.profile)
    await close()
    await report(/Raw vs corrected/)
    assert.deepEqual(await rows(table),seen.review)
    await close()
    const getCsv=async re=>(await download(()=>report(re))).toString().trim().split(/\r?\n/)
    const results=await getCsv(/Results CSV/)
    assert.equal(results.length,4+3*21)
    assert.match(results[3],/A_incremental_mm,A_cumulative_mm/)
    const times=await getCsv(/Time-history CSV/)
    assert.equal(times.length,6)
    assert.equal(times[2].split(',').length,5)
    await report(/Movement table/)
    await p.selectOption('#m_lv','r0')
    const movement=(await download(()=>button('Download CSV'))).toString().trim().split(/\r?\n/)
    assert.match(movement[3],/rate_since_previous_mm_per_yr/)
    assert.equal(movement.length,6)
    await close()
    await report(/SI profiles/)
    await p.selectOption('#siLayout','qa')
    assert.match((await download(()=>button('Audit CSV'))).toString(),/A_sum,B_sum,A_flag,B_flag/)
    assert(countPages(await download(()=>button('Export PDF')))>=2)
    await close()
    await report(/One-page monitoring/)
    assert.equal(countPages(await download(()=>button('Download PDF'))),1)
    await close()
    await report(/Summary of readings/)
    assert.match((await download(()=>button('Download CSV'))).toString(),/TEST57/)
    assert(entries(await download(()=>button('Download Excel (.xlsx)'))).has('xl/worksheets/sheet1.xml'))
    await close()
    await report(/Slope report package/)
    const files=entries(await download(()=>button('Build report (ZIP)')))
    assert.equal(files.size,3)
    const file=suffix=>[...files].find(([name])=>name.endsWith(suffix))[1]
    assert.equal(countPages(file('_plots.pdf')),2)
    assert.equal(countPages(file('_monitoring_sheets.pdf')),1)
    assert(entries(file('.xlsx')).has('xl/worksheets/sheet1.xml'))
    await close()
    const png=await download(()=>report(/Save plot as PNG/))
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    const copy=c.readGtl((await download(()=>p.click('#btnSave'))).toString('latin1'))
    assert.deepEqual(copy.header,input.header)
    assert.deepEqual(copy.gdraw,input.gdraw)
    assert.deepEqual(copy.surveys.map(s=>[s.head,s.data]),input.surveys.map(s=>[s.head,s.data]))
    assert.deepEqual(errors,[])
    console.log('Passed offline tabulation, geology print, CSV, audit, monitoring, summary, PNG, ZIP and GTL preservation checks.')
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
