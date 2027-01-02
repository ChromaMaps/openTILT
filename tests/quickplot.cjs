// Offline menu and keyboard navigation regression using an invented two-survey log.
const assert = require('node:assert/strict')
const {chromium} = require('playwright')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const core = require('../src/core')
;(async()=>{
  const b = await chromium.launch({channel:process.env.REPORT_BROWSER || 'chrome'})
  try {
    for(const width of [1440,820,375]){
      const p = await b.newPage({offline:true,viewport:{width,height:900}})
      p.setDefaultTimeout(4000)
      const errors = []
      p.on('pageerror',e=>errors.push(e.message))
      await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
      assert(await p.isDisabled('#btnDTPlot'))
      const h = core.newHoleFromSaa('DEMO',10,500,12500,'Synthetic')
      for(let i=0;i<2;i++){
        const data = Array.from({length:10},(_,j)=>[10+i*(10-j)*18+j,-j,j*2+i*40,-j*2])
        core.addImported(h,{data},i?'06012025':'01012025','0600','demo.csv')
      }
      h.ranges=[[.25,4.25]]
      h.rangesDirty=true
      await p.locator('#fileGtl').setInputFiles({name:'example.gtl',mimeType:'text/plain',buffer:Buffer.from(core.writeGtl(h),'latin1')})
      const key = k=>p.keyboard.press(k)
      const bounds = async selector=>{
        const box = await p.locator(selector).boundingBox()
        assert(box && box.x>=0 && box.y>=0 && box.x+box.width<=width && box.y+box.height<=680)
      }
      const shot=async name=>{
        if(process.env.WORKSPACE_SHOTS) await p.screenshot({animations:'disabled',path:path.join(process.env.WORKSPACE_SHOTS,name+width+'.png')})
      }

      await bounds('#btnRaw')
      await bounds('#btnPackage')
      await bounds('#btnFigures')
      await bounds('#btnDTPlot')
      for(const id of ['btnAnalyze','btnMore','btnReadings','btnCorrToggle','btnOut']){
        assert(await p.isHidden('#'+id))
      }
      const preview=async axis=>{
        await p.click('#btnFigures')
        await p.waitForSelector('#rp_sheet')
        const page=async()=>decodeURIComponent((await p.getAttribute('#rp_sheet','src')).split(',').slice(1).join(','))
        const profile=await page()
        assert.match(profile,/Cumulative Displacement/)
        assert.match(profile,/Incremental Displacement/)
        assert.equal(profile.split('Direction  '+axis).length,3)
        assert.equal(await p.innerText('#rp_count'),'Page 1 of 2')
        await p.click('#rp_next')
        assert.match((await page()).replace(/\s+/g,' '),new RegExp(axis+' Direction'))
        assert.equal(await p.innerText('#rp_count'),'Page 2 of 2')
        if(width===820 && axis==='A'){
          const [download]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Download PDF',exact:true}).click()])
          const pdf=require('node:fs').readFileSync(await download.path()).toString('latin1')
          assert(pdf.startsWith('%PDF'))
          assert.match(pdf,/\/Count\s+2\b/)
          if(process.env.WORKSPACE_SHOTS)await download.saveAs(path.join(process.env.WORKSPACE_SHOTS,'example.pdf'))
        }
        await key('Escape')
        await p.waitForSelector('#rp_sheet',{state:'detached'})
      }
      await preview('A')
      await bounds('#btnDTTable')
      await shot('profileNew')
      await p.click('#dirSeg [data-d="1"]')
      await p.focus('#btnDTPlot')
      await key('Enter')
      assert.equal(await p.inputValue('#ptype'),'dt:B')
      assert.equal(await p.getAttribute('#btnDTPlot','aria-pressed'),'true')
      assert(await p.locator('#dirSeg [data-d="1"].on').count())
      await p.waitForSelector('#view svg')
      await shot('dtNew')
      await preview('B')
      await p.fill('#r0b','4.75')
      await p.click('#btnFigures')
      assert.equal(await p.locator('#rp_sheet').count(),0)
      assert.match(await p.innerText('.ov .dlg:visible'),/apply/i)
      await key('Escape')
      assert.equal(await p.evaluate(()=>document.activeElement.id),'r0b')
      await p.click('#btnProfile')
      await p.getByRole('button',{name:'Cancel',exact:true}).click()
      assert.equal(await p.inputValue('#r0b'),'4.75')
      assert.equal(await p.inputValue('#ptype'),'dt:B')
      await p.fill('#r0b','4.25')
      await p.click('#btnProfile')
      assert.equal(await p.inputValue('#ptype'),'cd:B')
      assert.equal(await p.getAttribute('#btnProfile','aria-pressed'),'true')
      await p.selectOption('#ptype','rdt')
      assert.equal(await p.getAttribute('#btnDTPlot','aria-pressed'),'false')
      await p.click('#btnDTPlot')
      assert.equal(await p.inputValue('#ptype'),'dt:B')
      assert.match(await p.innerText('#view'), /B Direction/i)
      await p.fill('#r0a','')
      await p.fill('#r0b','')
      await p.click('#btnRanges')
      await p.click('#btnFigures')
      assert.equal(await p.locator('#rp_sheet').count(),0)
      assert.match(await p.innerText('.ov .dlg:visible'),/enter a depth range/i)
      await key('Escape')
      assert.equal(await p.evaluate(()=>document.activeElement.id),'r0a')
      assert.deepEqual(errors,[])
      await p.close()
    }
  } finally { await b.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
