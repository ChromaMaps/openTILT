// Build a standalone offline preview with the locally installed Apache-2.0 PDF.js distribution.
const fs=require('node:fs'),path=require('node:path')
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8')
const pdf=name=>fs.readFileSync(require.resolve('pdfjs-dist/build/'+name+'.min.mjs')).toString('base64')
const modules=['vwp','vwp-calc','vwp-logger','vwp-simple','vwp-workbook','vwp-project','vwp-monitoring'].map(k=>read('../src/'+k+'.js')).join('\n;\n')
const app=read('vwp-quick.js').replace('/*PDF*/',pdf('pdf')).replace('/*WORKER*/',pdf('pdf.worker'))+'\n;\n'+read('vwp-project.js')+'\n;\n'+read('vwp-monitoring.js')
const license=fs.readFileSync(require.resolve('pdfjs-dist/LICENSE'),'utf8')
const html=read('vwp-quick.html').replace('/*MODULES*/',()=>modules).replace('/*APP*/',()=>app)
fs.writeFileSync(process.argv[2]||'openTILT-VWP.html',html+'\n<!-- PDF.js • Mozilla Foundation • Apache License 2.0\n'+license+'\n-->')
