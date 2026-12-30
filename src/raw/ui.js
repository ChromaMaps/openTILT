const $=id=>document.getElementById(id),txt=(id,s)=>$(id).textContent=s
let worker,rows=[],filtered=[],page=0,example=false,version=0
const put=(parent,tag,value)=>{const e=document.createElement(tag);e.textContent=value;parent.append(e);return e}
function message(s,warn=false){txt('status',s);$('status').className=warn?'warn':''}
function invalidate(){
 version++;$('results').hidden=true;rows=[];filtered=[];$('body').replaceChildren();$('points').replaceChildren();$('duplist').replaceChildren()
}
function clear(){
 $('stamp').readOnly=false;$('reuse').textContent='';
 worker?.terminate();worker=null;$('stamp').disabled=$('ok').disabled=false;invalidate();$('config').hidden=true;$('ok').checked=false;$('stamp').value='';$('run').disabled=false;$('sources').replaceChildren();txt('identity','');txt('range','');message('')
}
function reset(){clearCatalog();$('library').open=false;$('serial').value='';resetManual();clear();forgetDir();for(let key of ['logs','side','coeff','reference'])$(key).value='';example=false}
$('reset').onclick=()=>{reset();resetManual();$('profiles').open=false;$('list').replaceChildren();message('Session cleared. Saved setups are unchanged.')}
for(let key of ['logs','side','coeff','reference'])$(key).onchange=()=>{clear();example=false}
function load(data){
 clear();message('Checking files…')
 const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}))
 worker=new Worker(url);URL.revokeObjectURL(url)
 worker.onerror=()=>{clear();message('Worker stopped. Open the extracted HTML in Chrome or Edge and check file size.',true)}
 worker.onmessage=({data:d})=>{
 if(d.expected){expectedCalibration(d.expected);return}
 if(d.remembered||d.saveFailed)return savedResult(d)
 if(d.direct)return acceptDirect(d)
 if(d.archive)return receive(d)
 if(d.error){$('stamp').disabled=$('ok').disabled=false;message(d.error.startsWith('Review held')?d.error:'Held • '+d.error,true);$('run').disabled=false;return}
 if(d.message){message(d.message);return}
 if(d.setup){
 const c=d.cfg
 txt('match','Matched '+d.match)
 for(let opt of $('format').options)opt.disabled=c.azimuth!==0&&opt.value!=='gt'
 $('format').value=c.azimuth===0?'both':'gt'
 $('openLog').hidden=c.azimuth!==0;txt('az',c.azimuth?'VDV and direct plotting unavailable for nonzero azimuth. The recorded angle is retained.':'')
 message((example?'Synthetic example • ':'')+d.count+' distinct usable times · '+d.holds+' input holds · '+'Conflicting times '+d.conflicts+' · Identical repeats '+d.duplicates,!!d.holds)
 txt('identity','SAAv '+d.id+'  /  '+d.n+' segments  /  FAR  /  '+c.azimuth+'° azimuth  /  '+(c.cyclical?'Cyclical':'Unadjusted'))
 txt('range',d.count?d.first+'  —  '+d.last:'No usable timestamps. Review input holds below.')
 for(let f of d.files)put($('sources'),'li',f)
 $('baseline').hidden=!c.cyclical;$('config').hidden=false;setupProfile(d)
 if(!d.count){$('run').disabled=true;message($('status').textContent+'\n'+d.reasons.join(' · '),true)}
 return
 }
 if(d.rows){
 $('run').disabled=false;$('stamp').disabled=false;$('ok').disabled=false
 rows=d.rows;$('limited').disabled=!d.total;$('limited').checked=!!d.total;$('verified').checked=false;exportState();const h=rows.filter(r=>r.held).length
 $('metrics').replaceChildren()
 for(const [label,val] of [['Preview rows',rows.length-h],['Held rows',h],['Conflicting times',d.conflicts],['Repeats omitted',d.duplicates.length]]){
 const div=put($('metrics'),'div',label);div.className='metric';put(div,'strong',val.toLocaleString('en-US'))
 }
 $('dup').hidden=!d.duplicates.length
 txt('duplist',d.duplicates.slice(0,100).map(r=>'File '+r.source+' line '+r.line+' • '+r.stamp).join(' / ')+(d.duplicates.length>100?' … first 100 shown':''))
 const hits=rows.filter(r=>r.matched&&r.tip)
 txt('overlap',d.total?'At reference times • '+hits.filter(r=>!r.held).length+' preview · '+hits.filter(r=>r.held).length+' geometry holds · '+(d.total-hits.length)+' unavailable of '+d.total+'. Time comparison only.':'')
 for(let o of $('filter').options)if(['matched','extra'].includes(o.value))o.disabled=!d.total
 const groups={geometry:'Geometry',input:'Input',early:'Before baseline',sensor:'Sensor',other:'Other'}
 txt('breakdown',Object.entries(groups).map(([k,l])=>l+' holds '+rows.filter(r=>r.kind===k).length).join('  ·  '))
 txt('warning',h?'Geometry holds flag segments outside 460–540 mm. Conflicts count both source rows. Pre-baseline rows stay separate. Inspect the reasons below.':'No new holds in this screen. Retain any prior holds.')
 $('warning').className=h?'warn':'hint';$('results').hidden=false;$('filter').value='all';filter(); message((example?'Synthetic example • ':'')+'Screening finished. Review the results below.')
 $('results').scrollIntoView({block:'start'});reviewProfile(d);return
 }
 if(d.profile&&rows[d.index]){
 let r=rows[d.index];txt('title',r.stamp);txt('reason',r.reason+' · Vertex 0 is FAR');$('reason').className=r.held?'warn':'hint'
 $('points').replaceChildren()
 for(let k=0;k<d.profile.length;k+=3){
 const tr=put($('points'),'tr','');put(tr,'td',k/3)
 for(let n of d.profile.slice(k,k+3))put(tr,'td',n.toFixed(3))
 }
 $('detail').showModal();$('detail').scrollTop=0
 }
 }
 worker.postMessage({...data,op:'load',demo:example})
}
$('demo').onclick=()=>{reset();example=true;load(examples())}
$('scan').onclick=()=>{example=false;load({logs:[...$('logs').files],files:[...$('coeff').files],dir:directory,manual:manualSettings(),side:$('side').files[0],reference:$('reference').files[0]})}
$('stamp').oninput=()=>{invalidate();$('ok').checked=false}
$('ok').onchange=invalidate
$('run').onclick=()=>{
 invalidate()
 if(!$('ok').checked)return message('Confirm the project settings before previewing.',true)
 $('run').disabled=true;$('stamp').disabled=$('ok').disabled=true
 message('Screening surveys…')
 worker.postMessage({op:'run',confirmed:true,stamp:$('stamp').value.trim()})
}
function filter(){const f=$('filter').value;filtered=rows.map((r,i)=>i).filter(i=>f==='all'||(f==='held'?rows[i].held:['matched','extra'].includes(f)?rows[i].kind==='geometry'&&rows[i].matched===(f==='matched'):rows[i].kind===f));page=0;render()}
function render(){
 const start=page*25;$('body').replaceChildren()
 txt('page',filtered.length?(start+1)+'–'+Math.min(filtered.length,start+25)+' of '+filtered.length:'0 rows')
 $('prev').disabled=!page;$('next').disabled=start+25>=filtered.length
 for(let i of filtered.slice(start,start+25)){
 const r=rows[i],tr=put($('body'),'tr','')
 put(tr,'td',r.stamp);put(tr,'td',r.ref);put(tr,'td',r.reason).className=r.held?'bad':''
 const cell=put(tr,'td',r.tip?'':'—')
 if(r.tip)put(cell,'button','View').onclick=()=>worker.postMessage({op:'inspect',index:i})
 }
}
$('filter').onchange=filter;$('prev').onclick=()=>{page--;render()};$('next').onclick=()=>{page++;render()};$('close').onclick=()=>$('detail').close()
