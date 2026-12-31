// Offline GTL drawing exchange, including a desktop-style change on a second visit.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright'),core=require('../src/core')
const sample=core.newHoleFromSaa('GEO57',12,500,12500,'Synthetic')
sample.header[2]='Manual SI'
sample.header[9]='500 m'
for(let i=0;i<2;i++)core.addImported(sample,{data:Array.from({length:12},(_,j)=>[i,-i,j,-j])},'01012025',i?'1200':'0000','test.csv')
const initial=core.writeGtl(sample)
for(const bad of ['STRAT=1\r\n 3junk','STRAT=1\r\n 1000','STRAT=unknown','STRAT=1\r\n 1\r\n1 Infinity 3 4\r\nlabel']){
  const src=initial.replace('STRAT=0',bad),h=core.readGtl(src)
  assert(h.stratBad)
  assert.equal(core.writeGtl(h),src)
}
;(async()=>{
 const b=await chromium.launch({channel:process.env.REPORT_BROWSER||'chrome'})
 try{
  const ctx=await b.newContext({offline:true,viewport:{width:820,height:850}})
  const errors=[]
  ctx.on('weberror',e=>errors.push(e.error().message))
  const open=async src=>{
   const p=await ctx.newPage()
   p.setDefaultTimeout(5000)
   await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
   await p.setInputFiles('#fileGtl',{name:'test.gtl',mimeType:'text/plain',buffer:Buffer.from(src,'latin1')})
   await p.click('[data-cx=geo]')
   return p
  }
  const close=p=>p.locator('.ov .foot button').last().click()
  const save=async p=>{
   const [d]=await Promise.all([p.waitForEvent('download'),p.click('#btnSave')])
   const out=fs.readFileSync(await d.path(),'latin1'),h=core.readGtl(out)
   const base=core.readGtl(initial)
   assert.deepEqual(h.header,base.header)
   assert.deepEqual(h.surveys,base.surveys)
   assert(!h.stratBad)
   await p.close()
   return out
  }
  const p=await open(initial)
  await p.locator('details:has(#s_paste) summary').click()
  await p.fill('#s_paste','0,2,Silt\ninvalid')
  await p.click('#s_pastego')
  assert.equal(await p.locator('[data-k=top]').count(),0)
  await p.fill('#s_paste','0,2,Silt\n2,4,Clay')
  await p.click('#s_pastego')
  const top=p.locator('[data-k=top]').last()
  await top.fill('1')
  await top.blur()
  assert.match(await p.innerText('#s_issue'),/overlap/)
  await top.fill('2')
  await top.blur()
  await p.click('#s_addm')
  await p.fill('[data-k=depth]','3')
  await p.fill('[data-k=text]','Contact')
  await p.selectOption('[data-k=side]','R')
  if(process.env.WORKSPACE_SHOTS)await p.screenshot({path:path.join(process.env.WORKSPACE_SHOTS,'geology820.png')})
  await close(p)
  // U+010A would become a newline if truncated to a single byte.
  let downloaded=false
  p.on('download',()=>{downloaded=true})
  for(const [key,value,warning,restore] of [
    ['text','Contact \u010A','Latin-1','Contact'],
    ['depth','1000000','coordinate width','3']
  ]){
    await p.click('[data-cx=geo]')
    const field=p.locator('[data-k='+key+']')
    await field.fill(value)
    await field.blur()
    assert((await p.innerText('#s_issue')).includes(warning))
    await close(p)
    await p.click('#btnSave')
    await p.getByText(/No GTL files were exported/).waitFor()
    await close(p)
    assert(!downloaded)
    await p.click('[data-cx=geo]')
    await field.fill(restore)
    await field.blur()
    await close(p)
  }
  const one=await save(p),h=core.readGtl(one)
  assert.equal(h.gdraw.length,7)
  assert.deepEqual(h.gdraw.map(d=>d.y1),[500,499,498,497,496,497,497])
  assert.equal(h.gdraw[6].placement,'R')
  const p2=await open(one)
  assert.equal(await p2.locator('[data-k=top]').count(),2)
  await close(p2)
  assert.deepEqual(core.readGtl(await save(p2)).gdraw,h.gdraw)
  const label=h.gdraw[1]
  const edited=one.replace(label.raw.split('\n')[0],core.gdrawLine({...label,a:11}))
  assert.notEqual(edited,one)
  const p3=await open(edited)
  await p3.waitForSelector('#s_conflict')
  await close(p3)
  assert.deepEqual(core.readGtl(await save(p3)).gdraw,core.readGtl(edited).gdraw)
  const p4=await open(initial)
  await p4.waitForSelector('#s_conflict')
  await close(p4)
  assert.equal(core.readGtl(await save(p4)).gdraw.length,0)
  assert.deepEqual(errors,[])
  console.log('Passed GTL layer, panel, native edit, removal, damaged drawing and same-browser checks.')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
