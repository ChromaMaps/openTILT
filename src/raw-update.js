// A raw update never uses a filename similarity or the currently selected log.
const rawUpdates = (() => {
  const core = typeof module !== 'undefined' ? require('./core.js') :
    {saaSerialOf,atlasPlan,atlasTime,applyAtlas}
  function serials(h){
    return new Set(h.surveys.map(s=>/^SAA(\d+)$/i.exec((s.head[5]||'').trim())?.[1]).filter(Boolean))
  }
  function candidates(logs,name){
    const id=core.saaSerialOf(name)
    if(!id)throw Error('Missing array serial.')
    return logs.filter(L=>serials(L.hole).has(id))
  }
  function plan(h,p,name,incoming){
    const id=core.saaSerialOf(name), ids=serials(h)
    if(!id||ids.size!==1||!ids.has(id)||h.atlasMode!=='GT500')throw Error('No unique Classic serial match.')
    const stored=h.surveys.map(core.atlasTime)
    if(!stored.length||stored.some(t=>!t)||new Set(stored).size!==stored.length||
       h.surveys.some(s=>!s.atlas||s.atlas.mode!=='GT500'||s.atlas.adjustment!==p.adjustment||
       (s.head[5]||'').trim().toUpperCase()!=='SAA'+id))
      throw Error('Need a consistent Classic project with original XYZ, exact times and matching adjustments.')
    const compare=core.atlasPlan(h,p,name,'GT500')
    const stamps=stored.slice().sort(),cutoff=stamps.at(-1)
    const anchor=p.datasets.findIndex(d=>d.stamp===stamps[0])
    if(anchor!==0||!compare.duplicates.includes(anchor))
      throw Error('Original survey missing or changed. Check the baseline and installation before updating.')
    const held=new Set([...(h.atlasReview||[]),...incoming].map(r=>r.stamp))
    const append=[],earlier=[],blocked=[]
    for(const i of compare.fresh){
      const t=p.datasets[i].stamp
      if(held.has(t))blocked.push(i)
      else if(t<=cutoff)earlier.push(i)
      else append.push(i)
    }
    return {cutoff,append,earlier,blocked,conflicts:compare.conflicts,duplicates:compare.duplicates}
  }
  function stage(h,p,name,incoming){
    const q=plan(h,p,name,incoming)
    // Stage on a new list, preserving the identity of existing surveys and plot selections.
    const next={...h,surveys:h.surveys.slice(),atlasReview:[...(h.atlasReview||[])]}
    const added=core.applyAtlas(next,p,name,'GT500',q.append)
    if(added.length!==q.append.length)throw Error('The update changed during review.')
    const key=r=>JSON.stringify([r.source,r.stamp,r.why,r.sourceLine])
    const seen=new Set(next.atlasReview.map(key))
    for(const r of incoming){
      const k=key(r)
      if(!seen.has(k)){next.atlasReview.push(r);seen.add(k)}
    }
    return {next,added,reviewCount:next.atlasReview.length-(h.atlasReview||[]).length}
  }
  return {candidates,plan,stage}
})()
if(typeof module!=='undefined')module.exports=rawUpdates
