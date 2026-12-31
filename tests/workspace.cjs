// Offline workspace routes. Only synthetic logs are used.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const core = require('../src/core')
function fixture(ranges) {
  const h = core.newHoleFromSaa('DEMO',20,500,12500,'Synthetic')
  for(let i=0;i<3;i++){
    const data=Array.from({length:20},(_,j)=>[(i+1)*(20-j),-(i+1)*(20-j),j*i,-j*i])
    core.addImported(h,{data},'01012025',['0000','0600','1200'][i],'demo.csv')
  }
  h.ranges=ranges;h.rangesDirty=true
  return core.writeGtl(h)
}
async function test(){
  const b=await chromium.launch({channel:process.env.REPORT_BROWSER||'msedge'})
  try {
    for(const width of [1440,820]){
      const p=await b.newPage({offline:true,viewport:{width,height:width===820?720:950},colorScheme:'dark'})
      p.setDefaultTimeout(4500)
      const errors=[]
      p.on('pageerror',e=>errors.push(e.message))
      await p.addInitScript(()=>localStorage.setItem('openTILT.prefs2',JSON.stringify({theme:'dark',rateDays:'prev'})))
      await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
      const snap=async name=>{
        if(process.env.WORKSPACE_SHOTS)await p.screenshot({path:path.join(process.env.WORKSPACE_SHOTS,name+width+'.png')})
      }
      const click=id=>p.locator('#'+id).click()
      await p.waitForSelector('#pickWorkspace')
      assert.equal(await p.locator('[data-dark],#btnTheme,#btnPal,.welcome').count(),0)
      assert.ok(await p.isDisabled('#btnDTTable'))
      assert.ok(await p.isVisible('#btnRaw'))
      await snap('blank')
      const drop=(name,source)=>p.evaluate(({name,source})=>{
        const dataTransfer=new DataTransfer()
        dataTransfer.items.add(new File([source],name,{type:'text/plain'}))
        document.body.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer}))
      },{name,source})
      await drop('unknown.xyz','bad')
      await p.waitForSelector('#banner')
      assert.ok(await p.isDisabled('#btnDTTable'))
      const log=fixture(width===820?[]:[[.25,4.25]])
      if(width===820)await drop('demo.gtl',log)
      else {
        const wait=p.waitForEvent('filechooser')
        await p.focus('#pickWorkspace')
        await p.keyboard.press('Enter')
        await (await wait).setFiles({name:'demo.gtl',mimeType:'text/plain',buffer:Buffer.from(log,'latin1')})
      }
      await p.waitForSelector('#btnDTTable:enabled')
      await snap('plot')
      await click('btnDTTable')
      if(width===820){
        const apply=p.getByRole('button',{name:'Apply',exact:true})
        assert.equal(await p.locator('[data-k=xlo]').count(),0)
        await p.getByRole('button',{name:'Cancel',exact:true}).click()
        assert.deepEqual(await p.evaluate(()=>window.__openTILT.hole.ranges),[])
        await click('btnDTTable')
        await apply.click()
        assert.equal(await p.locator('#t_tbl').count(),0)
        await p.fill('[data-k=r0a]','4.25')
        await p.fill('[data-k=r0b]','0.25')
        await apply.click()
        assert.equal(await p.locator('#t_tbl').count(),0)
        await p.fill('[data-k=r0a]','0.25')
        await p.fill('[data-k=r0b]','4.25')
        await apply.click()
      }
      const table=()=>p.innerText('#t_tbl')
      const initial=await table()
      assert.ok(initial.length>60)
      assert.equal(await p.inputValue('#t_rate'),'prev')
      assert.equal(await p.isChecked('#t_res'),false)
      await snap('table')
      await p.selectOption('#t_rate','24')
      const classic=await table()
      await p.keyboard.press('Escape')
      await p.selectOption('#ptype','dt')
      await click('btnTabulate')
      assert.equal(await table(),classic)
      await p.selectOption('#t_rate','prev')
      assert.equal(await table(),initial)
      await p.keyboard.press('Escape')
      await p.selectOption('#ptype','rdt')
      await click('btnTabulate')
      assert.ok(await p.isChecked('#t_res'))
      await p.keyboard.press('Escape')
      await click('btnDTTable')
      assert.equal(await p.isChecked('#t_res'),false)
      assert.equal(await table(),initial)
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('openTILT.prefs2')).theme),'dark')
      assert.deepEqual(errors,[])
      await p.close()
    }
  } finally {await b.close()}
}
test().then(()=>console.log('Offline shell and DT routes passed')).catch(e=>{console.error(e);process.exitCode=1})
