/* Metric SI review. The two profiles share a baseline, grid, scale and plot bearing. */
const siReview = (() => {
  const blue = '#15486b', teal = '#007870', orange = '#b34314';
  const fmt = x => String(+x.toPrecision(6));
  const label = (x,y,t,size=12,color=blue,anchor='start') =>
    '<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" text-anchor="'+anchor+'">'+esc(t)+'</text>';
  const rect = (x,y,w,h,color) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+color+'"/>';
  const raw = opt => ({ corr:false, cmp:false, spiral:false, delta:opt.delta });
  function validate(h,s,opt) {
    const n = holeN(h), c = parseCorr(s);
    if (isSaaHole(h) || holeUnits(h)!=='M' || !(holeConst(h)>0 && holeInterval(h)>0) ||
        ![holeConst(h),holeK(h),...holePts(h)].every(Number.isFinite)) throw Error('Check metric SI geometry and sensitivity.');
    if (!n || s.data.length!==n || s.data.some(r=>r.length!==4 || !r.every(Number.isFinite)))
      throw Error('Incomplete survey • '+surveyLabel(s));
    if (c.ambiguousCal) throw Error('Ambiguous Cal_A or Cal_B below 0.5. Verify the original calibration before reporting.');
    if (c.cmpTok==='CMQ!') throw Error('Legacy CMQ! may already be corrected. Verify original readings before comparison.');
    if (opt.cmp && c.cmp && !depthPlan(s,holeInterval(h))) throw Error('Check compression pattern for '+surveyLabel(s));
    if (opt.spiral && (!h.spiral || h.spiral.length!==n || !h.spiral.every(Number.isFinite))) throw Error('Check spiral readings.');
    if (!CORR_KEYS.every(k=>Number.isFinite(c[k])) || (opt.corr && (c.CALA<=-1 || c.CALB<=-1)))
      throw Error('Check calibration and correction values.');
  }
  function histogram(q) {
    const {min,max,n} = q.st;
    const width = Math.max(1,Math.ceil((max-min+1)/Math.min(16,Math.ceil(Math.sqrt(n)))));
    const bins = Array.from({length:1+Math.floor((max-min)/width)},(_,i)=>({lo:min+i*width,count:0,flags:0}));
    const flags = new Set(q.flags);
    q.cs.forEach((v,i)=>{const b=bins[Math.floor((v-min)/width)]; b.count++; if(flags.has(i)) b.flags++;});
    return {width,bins};
  }
  function header(h,b,title,sub) {
    return rect(24,20,832,4,teal)+label(32,51,title,21)+label(848,50,holeName(h).slice(0,32),15,blue,'end')+
      label(32,74,sub)+label(848,74,'Initial   '+surveyLabel(b),12,blue,'end')+rect(24,86,832,1,'#94acbd');
  }
  function footer(h,opt) {
    return rect(24,622,832,1,'#94acbd')+label(32,645,'openTILT   /   Metric SI     •     Interval '+holeInterval(h)+' m     •     Probe sensitivity '+holeConst(h)+'     •     Plot rotation '+fmt(opt.delta||0)+'°')+
      label(848,645,'Correction switches     Bias / cal / rot '+(opt.corr?'on':'off')+'    Depth '+(opt.cmp?'on':'off')+'    Spiral '+(opt.spiral?'on':'off'),11,teal,'end');
  }
  function checks(h,s,b,opt) {
    let g=header(h,b,'Raw checksum review',surveyLabel(s)+'    /    Opposing faces added before correction');
    for (const j of [0,1]) {
      const x=44+426*j, q=checkReview(s,j,holeK(h)), st=q.st, {width,bins}=histogram(q), step=360/bins.length;
      const peak=Math.max(...bins.map(v=>v.count));
      g+=label(x,119,'Axis '+'AB'[j]+'    /    '+st.n+' readings',16)+label(x+360,119,q.flags.length+' flagged',13,q.flags.length?orange:teal,'end');
      bins.forEach((v,i)=>{
        const y=308-150*v.count/peak, left=x+i*step;
        g+=rect(left+1,y,step-2,308-y,teal)+rect(left+1,y,step-2,150*v.flags/peak,orange)+label(left+step/2,y-6,v.count,10,blue,'middle');
        if (i%Math.ceil(bins.length/6)===0) g+=label(left,325,fmt(v.lo),10);
      });
      g+=rect(x,308,360,1,blue)+label(x,348,'Bin starts in counts    /    Width '+width+'    /    Orange = flagged',11);
      const rows=[['gTILT mean  /  population SD',Math.round(st.mean)+'  /  '+Math.round(st.populationStd)],['Mean  /  median',fmt(st.mean)+'  /  '+st.median],['Sample SD  /  min … max',(st.n>1?fmt(st.std):'—')+'  /  '+st.min+' … '+st.max],
        ['Flag if distance from median exceeds',fmt(q.thr)],['Largest adjacent change',q.jumps.length?q.jumps[0].jump+' at '+holePts(h)[q.jumps[0].i]+' m':'—']];
      rows.forEach(([a,v],i)=>{const y=378+i*27;g+=rect(x,y-19,360,25,i%2?'#fff':'#eef4f7')+label(x+6,y,a)+label(x+354,y,v,12,blue,'end');});
      g+=label(x,528,'Flagged depths (m)    /    First eight',12,teal)+label(x,545,q.flags.slice(0,8).map(i=>holePts(h)[i]).join(', ')||'None',11);
    }
    return pageWrap(g+label(40,591,'Screening only. Threshold = larger of 3 × axis guide and 6 × scaled median absolute deviation. See CSV for every depth.',12)+footer(h,opt));
  }
  function panels(h,b,opt,title,sub,names,series,legend) {
    const z=holePts(h), da=depthAxis(z,null), F=fullScale(series.flat()), colors=[teal,orange,blue,'#844da4','#926200','#327ac7','#bf3065','#515861'];
    let g=header(h,b,title,sub);
    series.forEach((curves,j)=>{
      const x=66+427*j;
      const fp=framePanel({x,y:142,w:318,h:361,xd:[-F,F],ydom:[da.top,da.bot],yt:da.ticks.map(v=>({v,l:tnum(v)})),xTicks:symTicks(F),xlab:names[j]+'   /   mm',axisId:'si'+j});
      g+=fp.g;
      curves.forEach((v,i)=>{g+=drawSeries(fp,{color:colors[i],width:1.6,marker:i%2?'sq':'circ'},v,z);});
      g+=label(x+159,538,'Depth in metres   /   Bottom fixed',11,blue,'middle');
    });
    legend.forEach((s,i)=>{const x=41+(i%4)*203,y=571+23*Math.floor(i/4);g+=rect(x,y-6,19,3,colors[i])+label(x+25,y,s,11);});
    return pageWrap(g+footer(h,opt));
  }
  function profiles(h,b,sets,opt,P,rst) {
    [b,...sets].forEach(s=>validate(h,s,opt));
    if (!sets.length) throw Error('Tick at least one survey.');
    const pages=[];
    for(let i=0;i<sets.length;i+=8) {
      const group=sets.slice(i,i+8);
      for(const j of [0,1]) {
        if (!rst) pages.push(profilePage({hole:h,base:b,sets:group,opt,col:j,kind:'cd',P:{...P,layout:'both',company:'openTILT',path:'',scales:{},depth:null,elev:false,siNote:'Bottom fixed   |   Bias / calibration / rotation '+(opt.corr?'on':'off')+'   |   Depth '+(opt.cmp?'on':'off')+'   |   Spiral '+(opt.spiral?'on':'off')+'   |   Plot angle '+(opt.delta||0)+'°'}}));
        else pages.push(panels(h,b,opt,(j?'Incremental':'Cumulative')+' displacement','Inclinalysis style    /    '+group.length+' surveys',['Axis A','Axis B'],
          [0,1].map(col=>group.map(s=>displacement(h,s,b,col,opt)[j?'ix':'cx'])),group.map(surveyLabel)));
      }
    }
    return pages;
  }
  function audit(h,s,b,opt) {
    const z=holePts(h), k=holeK(h);
    const states=[b,s].map(t=>{
      validate(h,t,opt);
      const c=parseCorr(t), plan=opt.cmp && depthPlan(t,holeInterval(h)), d=diffs(h,t,opt);
      const held=plan?plan.filter(p=>p.held).length:0;
      return {t,c,plan,d,held};
    });
    const q=[0,1].map(j=>checkReview(s,j,k));
    const profiles=[0,1].map(j=>[raw(opt),opt].map(o=>displacement(h,s,b,j,o)));
    const fields=['reading','depth_m','probe_sensitivity','mm_per_count','plot_deg','spiral_deg','A_sum','B_sum','A_flag','B_flag'];
    for(const key of ['initial','survey']) for(const col of ['A0','A180','B0','B180','source_row','held','strain','ZA','ZB','CALA','CALB','ROTA','ROTB','A_processed','B_processed']) fields.push(key+'_'+col);
    for(const axis of ['A','B']) for(const mode of ['raw','active']) fields.push(axis+'_'+mode+'_inc_mm',axis+'_'+mode+'_cum_mm');
    const flags=q.map(t=>new Set(t.flags));
    const rows=s.data.map((_,i)=>{
      const row=[i+1,z[i],holeConst(h),k,opt.delta||0,opt.spiral?h.spiral[i]:0,...q.map(t=>t.cs[i]),...flags.map(f=>+f.has(i))];
      for(const {t,c,plan,d} of states) {
        const p=plan && plan[i];
        row.push(...t.data[i],p?p.pos+1:i+1,+(!!p && p.held),p?p.strain:0,...['ZA','ZB','CALA','CALB','ROTA','ROTB'].map(key=>opt.corr?c[key]:0),d[0][i],d[1][i]);
      }
      for(const pair of profiles) for(const a of pair) row.push(a.inc[i],a.cum[i]);
      if (!row.every(Number.isFinite)) throw Error('Nonfinite calculation at reading '+(i+1));
      return row;
    });
    let g=header(h,b,'Calculation audit',surveyLabel(s)+'    /    Bottom reference');
    const lines=[
      '01     Sample position and calibration',
      'Source row = reading number − cumulative compression / interval. Interpolate and round each face to whole counts.',
      'A = (A0 − A180 + ZA) × (1 + CalA). Apply the same steps to B. Checksums always use stored values.',
      '02     Orientation',
      'Subtract RotA × unbiased B from A. Add RotB × unbiased A to B. Apply spiral, then negative plot angle.',
      '03     Displacement',
      'K = 1000 × '+holeInterval(h)+' / (4 × '+holeConst(h)+') = '+fmt(k)+' mm/count. Sum increments upward from the fixed bottom.',
      'Increment = K × (survey − initial) for each rotated component. CSV strain is diagnostic only.',
      'Check depth rounding and calibration against independent results. gTILT 3.72 coordinate exports can differ.',
      '04     Active parameters    /    A then B',
      ...states.flatMap(({t,c,plan,held},i)=>[
        (i?'Survey':'Initial')+'     '+surveyLabel(t)+'     •     '+(opt.corr?'Bias '+c.ZA+', '+c.ZB+'     Cal '+c.CALA+', '+c.CALB+'     Rot '+c.ROTA+', '+c.ROTB:'Bias, calibration and rotation off'),
        (plan?'Depth pattern (m)    '+t.head[REMARK1].trim()+'    •    Endpoints held '+held:'No depth correction')+'    •    Unrecognized tokens ignored '+c.other.length]),
      '05     Top displacement (mm)    /    Raw → active',
      profiles.map(([r,a],j)=>'AB'[j]+'    '+fmt(r.cx[0])+' → '+fmt(a.cx[0])).join('           •           ')+'      /      Per-reading values and applied angles in audit CSV.'
    ];
    lines.forEach((v,i)=>{const head=/^0\d /.test(v);g+=label(38,117+i*31,v,head?15:Math.min(12,1280/v.length),head?teal:blue);});
    return {csv:[fields,...rows].map(row=>row.join(',')).join('\r\n'),pages:[
      checks(h,s,b,opt),...[0,1].map(j=>panels(h,b,opt,'Axis '+'AB'[j]+'    /    Cumulative displacement',surveyLabel(s),
        ['Uncorrected','Active settings'],profiles[j].map(p=>[p.cx]),['Same plot rotation and scale'])),pageWrap(g+footer(h,opt))]};
  }
  return {audit,profiles,histogram};
})();
