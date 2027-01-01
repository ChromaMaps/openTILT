// Offline monitoring package checks. Only synthetic instrument data.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const core=require('../src/core')
function log(name, sign, ranges=true) {
  const h=core.newHoleFromSaa(name,10,500,12500,'Synthetic')
  for(const [date,n] of [['01012022',0],['02012023',1],['12012023',3],['12012024',2],['01012025',5]]){
    const data=Array.from({length:10},()=>[sign*100*n,0,0,0])
    core.addImported(h,{data},date,'0600','demo.csv')
  }
  h.ranges=ranges?[[.25,4.25]]:[]
  h.rangesDirty=true
  return {name:name+'.gtl',mimeType:'text/plain',buffer:Buffer.from(core.writeGtl(h),'latin1')}
}
;(async()=>{
  const browser=await chromium.launch({channel:process.env.REPORT_BROWSER||'chrome'})
  try{
    for (const width of [1440,820,375]){
      const p=await browser.newPage({offline:true,viewport:{width,height:900}})
      const errors=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.setDefaultTimeout(5500)
      const click=id=>p.click('#'+id)
      const btn=name=>p.getByRole('button',{name,exact:true}).last().click()
      const close=()=>p.locator('.ov .foot').last().getByRole('button',{name:'Close',exact:true}).click()
      const page=async()=>decodeURIComponent((await p.getAttribute('#rp_sheet','src')).split(',').slice(1).join(','))
      const shot=async name=>{
        if(process.env.WORKSPACE_SHOTS)await p.screenshot({animations:'disabled',path:path.join(process.env.WORKSPACE_SHOTS,name+width+'.png')})
      }
      await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
      for(const file of [log('SYN-A',1),log('SYN-B',-1)]){
        await p.setInputFiles('#fileGtl',file)
        await p.waitForFunction(n=>document.querySelector('#hbName')?.textContent===n,file.name.split('.')[0])
      }
      await click('btnTools')
      const prior=await p.innerText('#view')
      await click('btnPackage')
      await click('pkg_all')
      await p.fill('#pkg_heading','Monitoring & review <2024>')
      await p.fill('#pkg_start','7')
      await p.fill('#pkg_from','2023')
      await p.fill('#pkg_to','2024')
      await p.selectOption('#pkg_axes','AB')
      await p.selectOption('#pkg_pick','year')
      await p.selectOption('#pkg_legend','all')
      await p.locator('#packageForm ~ details summary').click()
      await p.fill('#pkg_name','Yearly')
      await click('pkg_save')
      await p.fill('#pkg_start','39')
      await click('pkg_load')
      assert.equal(await p.inputValue('#pkg_start'),'7')
      assert(!JSON.stringify(await p.evaluate(()=>localStorage.getItem('openTILT.monitoringLayouts.1'))).includes('SYN-'))
      await p.locator('#packageForm ~ details summary').click()
      await btn('Check selection')
      assert.match(await p.innerText('#pkg_notes'),/2 profiles.*4 dated surveys/)
      await shot('setup')
      await btn('Preview figures')
      for(let i=0;i<8;i++){
        if(i)await click('rp_next')
        const svg=await page()
        assert(svg.includes('Figure '+(7+i)+' '), 'figure sequence')
        assert(svg.includes('Monitoring &amp; review &lt;2024&gt;'))
        assert(svg.includes(i<4?'SYN-A':'SYN-B'))
        assert(!svg.includes('2025'))
        const axis=i%4<2?'A':'B'
        if(i%2===0){
          assert(svg.includes('Cumulative Displacement')&&svg.includes('Incremental Displacement'))
          assert.equal(svg.split('Direction  '+axis).length,3)
        }else assert(svg.includes(axis+' Direction'))
        if(i===0)await shot('preview')
      }
      if(width===1440){
        const [dl]=await Promise.all([p.waitForEvent('download'),btn('Download PDF')])
        assert.match(fs.readFileSync(await dl.path()).toString('latin1'),/\/Count\s+8\b/)
        if(process.env.WORKSPACE_SHOTS)await dl.saveAs(path.join(process.env.WORKSPACE_SHOTS,'eight.pdf'))
      }
      await close()
      await p.selectOption('#pkg_pick','all')
      await p.selectOption('#pkg_legend','ends')
      await btn('Preview figures')
      assert((await page()).includes('1 more plotted'))
      await close()
      await p.fill('#pkg_start','0')
      await btn('Annual comparison')
      const rows=await p.locator('.ov table tbody tr').evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.innerText)))
      // Eight half-metre intervals, 0.01 mm/count. A reverses 100 counts over 366 days.
      const reversal=rows.find(row=>row[0]==='SYN-A'&&row[2]==='2024')
      assert(reversal)
      assert.equal(+reversal[5],366)
      assert.equal(+reversal[6],-8)
      assert.equal(reversal[8],(8*365.25/366).toFixed(3))
      assert.equal(reversal[9],(-8*365/366).toFixed(3))
      const [csv]=await Promise.all([p.waitForEvent('download'),btn('Download CSV')])
      assert(fs.readFileSync(await csv.path(),'utf8').includes(reversal[9]))
      await close()
      await p.fill('#pkg_start','7')
      await p.fill('#pkg_from','2026')
      await btn('Preview figures')
      assert.equal(await p.locator('#rp_sheet').count(),0)
      await close()
      assert.equal(await p.innerText('#view'),prior)
      assert.equal(await p.innerText('#hbName'),'SYN-B')
      await click('btnFigures')
      await btn('Build package')
      assert.equal(await p.locator('#pkg_logs input:checked').count(),1)
      await p.locator('#packageForm ~ details summary').click()
      await click('pkg_load')
      assert.equal(await p.inputValue('#pkg_heading'),'Monitoring & review <2024>')
      await close()
      await close()
      await p.setInputFiles('#fileGtl',log('INCOMPLETE',1,false))
      await p.waitForFunction(()=>document.querySelector('#hbName')?.textContent==='INCOMPLETE')
      await click('btnPackage')
      await click('pkg_all')
      await btn('Preview figures')
      assert.match(await p.innerText('#pkg_notes'),/INCOMPLETE.*range/i)
      assert.equal(await p.locator('#rp_sheet').count(),0)
      assert.deepEqual(errors,[])
      await p.close()
    }
    console.log('Offline monitoring packages passed at three widths')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
