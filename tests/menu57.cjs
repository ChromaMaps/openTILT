// Offline menu and keyboard navigation regression using an invented two-survey log.
const assert = require('node:assert/strict')
const {chromium} = require('playwright')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const core = require('../src/core')
const reports = [
  'Plot PDF (choose pages)', 'Batch plot PDF (all open logs)', 'Save plot as PNG', 'Print',
  'SI profiles and audit PDF', 'One-page monitoring sheet', 'Slope report package (ZIP)',
  'Summary of readings table', 'Tables, headers and checksums', 'Raw vs corrected by zone',
  'Displacement-time table', 'Movement table', 'Results CSV (ticked surveys)', 'Time-history CSV (DT ranges)'
]
const advanced = [
  'Site overview (all open holes)', 'Candidate movement zones', 'Probe sensitivity (Cal_A / Cal_B)',
  'Readings and checksums', 'Corrections panel (bias, rotation, calibration)', 'Probe bias helper',
  'Casing spiral', 'Compare with GTILT output', 'Calculation audit', 'Corrections report', 'Compare logs'
]
;(async()=>{
  const b = await chromium.launch({channel:process.env.REPORT_BROWSER || 'chrome'})
  try {
    for(const width of [1440,820,375]){
      const p = await b.newPage({offline:true,viewport:{width,height:680}})
      p.setDefaultTimeout(4000)
      const errors = []
      p.on('pageerror',e=>errors.push(e.message))
      await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
      const h = core.newHoleFromSaa('DEMO',10,500,12500,'Synthetic')
      for(let i=0;i<2;i++){
        const data = Array.from({length:10},(_,j)=>[10+i+j,-j,j*2,-j*2])
        core.addImported(h,{data},'01012025',i?'0600':'0000','demo.csv')
      }
      h.ranges=[[.25,4.25]]
      h.rangesDirty=true
      await p.locator('#fileGtl').setInputFiles({name:'example.gtl',mimeType:'text/plain',buffer:Buffer.from(core.writeGtl(h),'latin1')})
      const key = k=>p.keyboard.press(k)
      const focus = ()=>p.evaluate(()=>document.activeElement.id || document.activeElement.textContent)
      const bounds = async selector=>{
        const box = await p.locator(selector).boundingBox()
        assert(box && box.x>=0 && box.y>=0 && box.x+box.width<=width && box.y+box.height<=680)
      }
      const shot=async name=>{
        if(process.env.WORKSPACE_SHOTS) await p.screenshot({path:path.join(process.env.WORKSPACE_SHOTS,name+width+'.png')})
      }
      await p.click('#btnTools')
      await p.click('#btnAnalyze')
      await bounds('.menu')
      assert.equal(await focus(),'Monitoring summary')
      assert.equal(await p.getByRole('menuitem').count(),6)
      await key('End')
      await key('ArrowRight')
      await bounds('.menu.sub')
      const labels=await p.locator('.menu.sub [role=menuitem]').allTextContents()
      assert.deepEqual(labels.filter(x=>x!=='Back'),advanced)
      assert.equal(await focus(),labels[0])
      await shot('analyze')
      await key('Escape')
      assert.equal(await p.locator('.menu.sub').count(),0)
      assert.match(await focus(),/^Advanced/)
      await key('ArrowRight')
      await key('End')
      assert.equal(await focus(),'Compare logs')
      await key('ArrowLeft')
      await key('Escape')
      assert.equal(await focus(),'btnAnalyze')
      assert.equal(await p.locator('.menu').count(),0)
      await p.click('#btnAnalyze')
      await p.locator('.hassub').click()
      await p.getByRole('menuitem',{name:'Readings and checksums'}).click()
      await p.waitForSelector('#e_tbl')
      await p.getByRole('button',{name:'Close',exact:true}).last().click()
      await p.click('#btnOut')
      await bounds('.menu')
      assert.deepEqual(await p.getByRole('menuitem').allTextContents(),reports)
      await shot('reports')
      await key('End')
      const csv = p.waitForEvent('download')
      await key('Enter')
      assert.match((await csv).suggestedFilename(),/_time\.csv$/)
      await p.click('#btnOut')
      await p.getByRole('menuitem',{name:'Displacement-time table'}).click()
      await p.waitForSelector('#t_tbl')
      assert.deepEqual(errors,[])
      await p.close()
    }
    console.log('Passed offline Analyze, Report, keyboard navigation and time CSV at three widths.')
  } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
