// Rebuild the offline converter after editing src/raw. No external dependencies.
const fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'../src')
const read=name=>fs.readFileSync(path.join(root,'raw',name),'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n')
let worker='const modules={},require=k=>modules[k];\n'
for(const k of ['saav','geometry','cyclical','history','match','export','profiles','library']){
  worker+=';(()=>{const module={exports:{}};\n'+read(k+'.cjs')+'\nmodules["./'+k+'.cjs"]=module.exports})();\n'
}
worker+=read('worker.js')
const script='const workerCode='+JSON.stringify(worker)+';\n'+['demo.js','ui.js','controls.js','profiles.js','library.js'].map(read).join('\n')
const doc=read('template.html').replace('/*SCRIPT*/',()=>script)
fs.writeFileSync(path.join(root,'raw-preview.js'),'const rawPreviewDocument='+JSON.stringify(doc)+';\n')
