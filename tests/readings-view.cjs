const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const core=require('../src/core')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
;(async()=>{
 const browser=await chromium.launch({channel:process.env.REPORT_BROWSER||'chrome'})
 try{
  for(const width of [1440,820]){
   const p=await browser.newPage({offline:true,viewport:{width,height:880}})
   p.setDefaultTimeout(4500)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   const h=core.newHoleFromSaa('DEMO',20,500,12500,'Synthetic')
   for(let i=0;i<2;i++){
    const data=Array.from({length:20},(_,j)=>[10+i+j,-j,j*2,j===6?900:-j*2])
    core.addImported(h,{data},'01012025',i?'0600':'0000','demo.csv')
   }
   await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
   assert(await p.isHidden('#btnCorrToggle'))
   await p.evaluate(source=>{
    const dt=new DataTransfer()
    dt.items.add(new File([source],'example.gtl'))
    document.body.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}))
   },core.writeGtl(h))
   await p.click('#btnTools')
   await p.click('#btnCorrToggle')
   await p.waitForSelector('#drawer.show')
   assert.equal(await p.getAttribute('#btnCorrToggle','aria-expanded'),'true')
   assert.equal(await p.evaluate(()=>document.activeElement.id),'closeCorrections')
   assert(await p.locator('#drawer').evaluate(el=>el.scrollWidth<=el.clientWidth))
   const survey=await p.inputValue('#cset')
   await p.click('#closeCorrections')
   assert(await p.isHidden('#drawer'))
   assert.equal(await p.evaluate(()=>document.activeElement.id),'btnCorrToggle')
   await p.keyboard.press('Enter')
   assert.equal(await p.inputValue('#cset'),survey)
   await p.keyboard.press('Enter')
   assert(await p.isHidden('#drawer'))
   await p.click('#btnReadings')
   const grid=p.locator('#e_tbl')
   const snapshot=()=>grid.locator('tr[data-i]').evaluateAll(rows=>rows.map(row=>[
    ...Array.from(row.querySelectorAll('input'),n=>Number(n.value)),
    ...Array.from(row.querySelectorAll('.sum'),n=>Number(n.textContent))
   ]))
   const initial=await snapshot()
   assert.equal(initial.length,20)
   for(const [a,b,c,d,x,y] of initial){assert.equal(a+b,x);assert.equal(c+d,y)}
   assert.equal(initial[6][5],912)
   assert(await grid.locator('tr.flag').count()>0)
   await p.click('#e_prev')
   assert.equal((await snapshot())[0][0],initial[0][0]-1)
   await p.click('#e_next')
   assert.deepEqual(await snapshot(),initial)
   if(process.env.WORKSPACE_SHOTS)await p.screenshot({path:path.join(process.env.WORKSPACE_SHOTS,'grid'+width+'.png')})
   if(!process.env.GRID_BASELINE){
    assert(await p.isHidden('#e_hist'))
    assert(await p.isVisible('#e_status .badc'))
    assert(await p.locator('#e_status').innerText().then(s=>s.includes('flagged')))
    await p.click('#e_diag summary')
    assert(await p.isVisible('#e_hist'))
    assert(await p.isVisible('#e_rev'))
    assert.deepEqual(await snapshot(),initial)
   }
   for(const op of ['factor','switch']){
    await p.click('#e_'+op)
    if(op==='factor'){
     await p.selectOption('#f_sets','all')
     await p.fill('#f_fac','2')
    }else await p.selectOption('#s_sets','all')
    await p.getByRole('button',{name:'Apply',exact:true}).last().click()
    assert.equal((await snapshot())[0][0],op==='factor'?22:0)
    await p.click('#e_undo')
    assert.deepEqual(await snapshot(),initial)
    await p.click('#e_prev')
    assert.equal((await snapshot())[0][0],10)
    await p.click('#e_next')
    assert.deepEqual(await snapshot(),initial)
   }
   // Synchronous changes force both transactions inside the 250 ms debounce.
   await p.evaluate(()=>{
    for(const n of [31,42]){
     const el=document.querySelector('#e_tbl input')
     el.value=String(n)
     el.dispatchEvent(new Event('change'))
    }
   })
   assert.equal((await snapshot())[0][0],42)
   const history=async(id,expected)=>{
    await p.evaluate(id=>document.getElementById(id).click(),id)
    assert.equal((await snapshot())[0][0],expected)
    assert(await p.isDisabled('#e_undo'))
   }
   await history('btnUndo',31)
   await history('btnUndo',11)
   await history('btnRedo',31)
   await history('btnRedo',42)
   assert.deepEqual(errors,[])
   await p.close()
  }
  console.log('Offline survey navigation, checksum sums and diagnostics passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
