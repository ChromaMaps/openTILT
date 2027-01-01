/* ===================== PLOTS: GTILT-style SVG pages (880 x 680) ===================== */
const PW = 880, PH = 680, FONT = 'Helvetica,Arial,sans-serif';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');   // quotes too: names and notes go into title="…" attributes
const tnum = v => (Math.abs(v) < 1e-9 ? '0' : String(+(+v).toPrecision(6)));
const VIR = ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b'];
const RED = '#d62728', GREY = '#a0a6af', INK = '#111';
const MARKS = ['sq', 'td', 'plus', 'dia', 'tu', 'circ', 'star'];
function mark(t, x, y, c, r) {
  r = r || 3;
  const f = `fill="none" stroke="${c}" stroke-width="0.9"`;
  switch (t) {
    case 'sq': return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" ${f}/>`;
    case 'td': return `<path d="M${x - r},${y - r}L${x + r},${y - r}L${x},${y + r}Z" ${f}/>`;
    case 'tu': return `<path d="M${x - r},${y + r}L${x + r},${y + r}L${x},${y - r}Z" ${f}/>`;
    case 'dia': return `<path d="M${x},${y - r - 0.5}L${x + r + 0.5},${y}L${x},${y + r + 0.5}L${x - r - 0.5},${y}Z" ${f}/>`;
    case 'plus': return `<path d="M${x - r},${y}H${x + r}M${x},${y - r}V${y + r}" ${f}/>`;
    case 'circ': return `<circle cx="${x}" cy="${y}" r="${r}" ${f}/>`;
    case 'star': return `<path d="M${x - r},${y - r}L${x + r},${y + r}M${x - r},${y + r}L${x + r},${y - r}M${x - r},${y}H${x + r}M${x},${y - r}V${y + r}" ${f}/>`;
    default: return `<path d="M${x - r},${y - r}L${x + r},${y + r}M${x - r},${y + r}L${x + r},${y - r}" ${f}/>`;   // x
  }
}
const hex2 = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const lerpHex = (c1, c2, t) => { const a = hex2(c1), b = hex2(c2); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const YEARCOL = ['#1f77b4', '#ff7f0e', '#2ca02c', '#9467bd', '#8c564b', '#e377c2', '#17becf', '#bcbd22', '#7f7f7f', '#393b79'];
const PALETTES = { gtilt: 'GTILT style: grey lines with symbols, latest red', lastred: 'Latest red, all others grey (no symbols)', grad: 'Gradient: purple to green (viridis), latest red', coolwarm: 'Gradient: blue to orange', rainbow: 'Rainbow: blue to red', greens: 'Gradient: light to dark green', greys: 'Gradient: light grey to black', year: 'One colour per year', custom: 'Custom: pick first and last colours' };
function paletteColor(mode, t, P, set, yearIdx) {
  switch (mode) {
    case 'grad': return VIR[Math.round(t * 6)];
    case 'coolwarm': return lerpHex('#1f4eb4', '#f08a24', t);
    case 'rainbow': return `hsl(${Math.round(240 - 240 * t)},80%,45%)`;
    case 'greens': return lerpHex('#bfe3b4', '#0b4d1c', t);
    case 'greys': return lerpHex('#cfcfcf', '#111111', t);
    case 'year': return YEARCOL[yearIdx % YEARCOL.length];
    case 'custom': return lerpHex(P.colA || '#1f4eb4', P.colB || '#2ca02c', t);
    default: return '#4a4a4a';
  }
}
function setStyles(n, mode, symbolsPref, lw, P, sets) {
  lw = lw || 1; P = P || {};
  const latest = P.latest || RED, other = P.other || GREY, lastOn = P.latestOn !== false;
  const many = n > 14, sym = symbolsPref === 'on' ? true : symbolsPref === 'off' ? false : !many;
  const years = sets ? sets.map(s => { const w = surveyWhen(s); return w ? w.getFullYear() : 0; }) : [], y0 = years.length ? Math.min(...years.filter(Boolean)) : 0;
  return Array.from({ length: n }, (_, i) => {
    const last = i === n - 1 && lastOn;
    if (mode === 'lastred') return last ? { color: latest, width: 2.2 * lw, marker: sym ? 'x' : null } : { color: other, width: lw, opacity: n > 40 ? 0.5 : 0.9, marker: null };
    if (mode === 'gtilt') return last ? { color: latest, width: 1.3 * lw, marker: sym ? 'x' : null } : { color: i === 0 ? '#000' : '#4a4a4a', width: 0.9 * lw, marker: sym ? MARKS[i % MARKS.length] : null };
    const c = paletteColor(mode, i / Math.max(n - 1, 1), P, sets && sets[i], years[i] - y0);
    return last ? { color: latest, width: 2 * lw, marker: sym && symbolsPref === 'on' ? 'x' : null } : { color: c, width: 1.2 * lw, marker: symbolsPref === 'on' ? MARKS[i % MARKS.length] : null };
  });
}
function legendRows(items, mode) {     // items [{label, st, idx}] -> rows [{label, st, idx?}]
  const n = items.length;
  if (mode === 'gtilt') return n <= 34 ? items : items.filter((_, i) => i % Math.ceil(n / 30) === 0 || i === n - 1);
  if (mode === 'lastred') {
    const out = []; if (n > 2) out.push({ label: `Earlier sets (${n - 1})`, st: { color: GREY, width: 1.5 } }); else if (n === 2) out.push(items[0]);
    out.push({ ...items[n - 1], label: 'Latest: ' + items[n - 1].label }); return out;
  }
  if (n <= 10) return items;
  return [items[0], { label: `... ${n - 2} more`, st: { color: 'none' } }, items[n - 1]];
}
function textBlock(h, P, y0) {      // the text GTILT puts at the bottom of every page
  const nm = holeName(h), site = holeSite(h), l3 = (h.header[2] || '').trim(), x = PW / 2;
  let g = '';
  if (P.company) g += `<text x="${x}" y="65" text-anchor="middle" font-size="12">${esc(P.company)}</text>`;
  g += `<text x="${x}" y="${y0}" text-anchor="middle" font-size="11.5">${esc((site ? site + ', ' : '') + 'Inclinometer ' + nm)}</text>`;
  if (l3) g += `<text x="${x}" y="${y0 + 17}" text-anchor="middle" font-size="11.5">${esc(l3)}</text>`;
  if (P.footnote) g += `<text x="${x}" y="${y0 + 34}" text-anchor="middle" font-size="10">${esc(P.footnote)}</text>`;
  if (P.path) g += `<text x="60" y="${PH - 22}" font-size="9">${esc(P.path)}</text>`;
  return g;
}
function pageWrap(inner) { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${PH}" width="${PW}" height="${PH}" font-family="${FONT}" font-size="10" fill="${INK}"><rect width="${PW}" height="${PH}" fill="#fff"/>${inner}</svg>`; }

let _cp = 0;
/* one framed panel with labels on all four sides */
function framePanel(o) {
  const { x, y, w, h, xd, yt, ydom, xTicks, xlab, axisId, depthId } = o, cid = 'cp' + (++_cp);
  const sx = v => x + (v - xd[0]) / (xd[1] - xd[0]) * w, sy = v => y + (v - ydom[0]) / (ydom[1] - ydom[0]) * h;
  let g = `<clipPath id="${cid}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>`;
  g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width="0.8"/>`;
  let lx = '', ly = '';
  for (const t of xTicks) {
    const px = sx(t.v).toFixed(1);
    g += `<path d="M${px},${y}v${t.minor ? 3 : 5}M${px},${y + h}v-${t.minor ? 3 : 5}" stroke="#000" stroke-width="0.7"/>`;
    if (t.minor) continue;
    lx += `<text x="${px}" y="${y - 7}" text-anchor="middle">${t.l}</text><text x="${px}" y="${y + h + 14}" text-anchor="middle">${t.bottom??t.l}</text>`;
  }
  for (const t of yt) {
    const py = sy(t.v).toFixed(1);
    g += `<path d="M${x},${py}h4M${x + w},${py}h-4" stroke="#000" stroke-width="0.7"/>`;
    ly += `<text x="${x - 6}" y="${(+py) + 3.5}" text-anchor="end">${t.l}</text><text x="${x + w + 6}" y="${(+py) + 3.5}" text-anchor="start">${t.l}</text>`;
  }
  g += `<g data-axis="${axisId}" style="cursor:pointer">${lx}<rect x="${x - 4}" y="${y - 22}" width="${w + 8}" height="14" fill="transparent"/><rect x="${x - 4}" y="${y + h + 4}" width="${w + 8}" height="14" fill="transparent"/></g>`;
  g += `<g data-axis="${depthId || 'depth'}" style="cursor:pointer">${ly}<rect x="${x - 34}" y="${y - 4}" width="30" height="${h + 8}" fill="transparent"/><rect x="${x + w + 4}" y="${y - 4}" width="30" height="${h + 8}" fill="transparent"/></g>`;
  if (xd[0] < 0 && xd[1] > 0 && o.zeroLine !== false) g += `<line x1="${sx(0)}" x2="${sx(0)}" y1="${y}" y2="${y + h}" stroke="#bbb" stroke-width="0.6" stroke-dasharray="2 3"/>`;
  g += `<text x="${x + w / 2}" y="${y - 20}" text-anchor="middle" font-size="10">${esc(xlab)}</text>`;
  return { g, sx, sy, cid, x, w, y, h: o.h };
}
function drawSeries(fp, s, X, Y) {
  // Undefined azimuths and unavailable rates split the trace at that depth or time.
  let g = '', start = 0;
  for (let i = 0; i <= X.length; i++) {
    if (i < X.length && Number.isFinite(X[i]) && Number.isFinite(Y[i])) continue;
    if (start < i) g += drawRun(fp, s, X.slice(start, i), Y.slice(start, i));
    start = i + 1;
  }
  return g;
}
function drawRun(fp, s, X, Y) {
  const pts = X.map((v, i) => fp.sx(v).toFixed(1) + ',' + fp.sy(Y[i]).toFixed(1));
  let g = `<g clip-path="url(#${fp.cid})"><polyline fill="none" stroke="${s.color}" stroke-width="${s.width}" ${s.opacity ? `stroke-opacity="${s.opacity}"` : ''} ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" points="${pts.join(' ')}"/>`;
  if (s.marker) for (const p of pts) { const c = p.indexOf(','); g += mark(s.marker, +p.slice(0, c), +p.slice(c + 1), s.color, s.radius ?? (s.last ? 2.8 : 2.6)); }
  return g + '</g>';
}
function bracket(x, y1, y2, color, dir) { return `<path d="M${x - 5 * dir},${y1}H${x}V${y2}H${x - 5 * dir}" fill="none" stroke="${color}" stroke-width="1.3"/>`; }
/* geology / stratigraphy: shaded layers behind the traces, marker lines and notes on top (placement L, R or both) */
const GEOCOL = [[/fill/i, '#b08968'], [/clay/i, '#8fbf8f'], [/silt/i, '#d4c07a'], [/sand/i, '#f3dc82'], [/gravel/i, '#c9a27a'], [/till/i, '#a58f86'], [/shale|mudstone|claystone/i, '#7f8fa6'], [/sandstone/i, '#e0b76b'], [/coal/i, '#555555'], [/bedrock|rock|limestone/i, '#9aa0a6'], [/peat|organic|topsoil/i, '#6b4f3a']];
const geoColor = name => { for (const [re, c] of GEOCOL) if (re.test(name || '')) return c; return '#cfd8dc'; };
function stratUnder(fp, st, left, one) {
  let g = `<g clip-path="url(#${fp.cid})">`;
  for (const L of st.layers || []) {
    const y1 = fp.sy(+L.top), y2 = fp.sy(+L.bot); if (!isFinite(y1) || !isFinite(y2)) continue;
    g += `<rect x="${fp.x}" y="${Math.min(y1, y2)}" width="${fp.w}" height="${Math.abs(y2 - y1)}" fill="${L.color || geoColor(L.name)}" fill-opacity="0.38"/><line x1="${fp.x}" x2="${fp.x + fp.w}" y1="${y1}" y2="${y1}" stroke="#777" stroke-width="0.5" stroke-dasharray="4 2"/>`;
  }
  return g + '</g>';
}
function stratOver(fp, st, left, one) {
  let g = `<g clip-path="url(#${fp.cid})" font-size="9">`;
  if (left || one) for (const L of st.layers || []) {
    const ym = (fp.sy(+L.top) + fp.sy(+L.bot)) / 2; if (!isFinite(ym) || !L.name) continue;
    g += `<text x="${fp.x + 4}" y="${ym + 3}" fill="#222" stroke="#fff" stroke-width="2.4" paint-order="stroke" font-style="italic">${esc(L.name)}</text>`;
  }
  for (const m of st.marks || []) {
    if (m.side === 'L' && !left && !one) continue; if (m.side === 'R' && left && !one) continue;
    const y = fp.sy(+m.depth), c = m.color || '#b00020'; if (!isFinite(y)) continue;
    g += `<line x1="${fp.x}" x2="${fp.x + fp.w}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="1" stroke-dasharray="6 3"/>`;
    if (m.text) g += `<text x="${fp.x + fp.w - 4}" y="${y - 3}" text-anchor="end" fill="${c}" stroke="#fff" stroke-width="2.4" paint-order="stroke">${esc(m.text)}</text>`;
  }
  return g + '</g>';
}
/* GTILT's own drawings from the .gtl (lines and labels), shown on the cumulative displacement plots */
function gdrawOver(fp, items, elev, side, axis) {
  // GTL X is a percentage of the panel width. Direction labels use page units.
  const dep=y=>fp.sy((elev!=='' && Number.isFinite(+elev)?+elev:0)-y);
  const x=v=>fp.x+fp.w*v/100;
  let g='',notes='';
  for(const d of items){
    const p=d.placement||'', note=['A','B','X','Y'].includes(p);
    if((p==='L'||p==='R')&&p!==side)continue;
    if(note && (axis===0?!['A','X'].includes(p):!['B','Y'].includes(p)))continue;
    const color=({15:'#0000ff'})[d.b]||'#111';
    const size=d.a>0?Math.min(d.a,72)*PW/(11*72):10;
    const label=(d.text||'').trim(),y=note?PH*(1-d.y1/2600):dep(d.y1);
    const isText=label && d.x2===0 && d.y2===0;
    if(!note&&!isText)g+=`<line x1="${x(d.x1)}" y1="${y}" x2="${x(d.x2)}" y2="${dep(d.y2)}" stroke="${color}" stroke-width=".65"/>`;
    if(label){
      const txt=`<text x="${x(d.x1)}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${d.x1>=95?'end':'start'}">${esc(label)}</text>`;
      if(note)notes+=txt;else g+=txt;
    }
  }
  return `<g clip-path="url(#${fp.cid})">${g}</g>`+notes;
}
function userFull(P, kind, col) { const v = P.scales && P.scales[kind] && P.scales[kind][col]; return v > 0 ? v : null; }
function fullScale(vals, user) { const f = user || niceFull(Math.max(...vals.map(a => Math.max(...a.map(Math.abs))))); return f; }
const symTicks = F => [-F, -F / 2, 0, F / 2, F].map(v => ({ v, l: tnum(v) }));
const rectTicks = F => [0, F / 4, F / 2, 3 * F / 4, F].map(v => ({ v, l: tnum(v) }));

/* ctx: {hole, base, sets, opt, col, kind:'cd'|'ap'|'res', P:{layout, colorMode, symbols, lw, company, path, refElev, elev, scales, depth}, ghosts} */
function profilePage(ctx) {
  const { hole: h, base, sets, opt, col, kind, P } = ctx, n = sets.length, pts = holePts(h);
  // Automatic limits on standard half-metre manual SI figures only.
  // Keep explicit scales and array geometry unchanged.
  const classicGrid=!isSaaHole(h)&&!h.atlasMode&&holeUnits(h)==='M'&&holeInterval(h)===0.5&&holeOffset(h)===0&&pts[0]===0.25;
  const depth=P.depth || (classicGrid ? [0,Math.ceil(pts.at(-1))] : null);
  const da = depthAxis(pts, depth), cx = [], ix = [];
  const data = sets.map(s => kind === 'ap' ? absolute(h, s, col, opt) : kind === 'res' ? null : displacement(h, s, base, col, opt));
  const res = kind === 'res' ? sets.map(s => resultant(h, s, base, opt, P.azBase)) : null;
  const L = kind === 'res' ? res.map(r => r.r) : data.map(d => d.cx), R = kind === 'res' ? res.map(r => r.az) : data.map(d => d.ix);
  // Classic paired profiles share depth, survey selection and legend, with independent axis scales.
  const paired = P.pair, metric = paired === 'id' ? 'ix' : 'cx';
  if (paired) {
    for (let i=0;i<n;i++) {
      L[i]=data[i][metric];
      R[i]=(kind==='ap' ? absolute(h,sets[i],1,opt) : displacement(h,sets[i],base,1,opt))[metric];
    }
  }
  const ghostL = (ctx.ghosts || []).map(g => g.cx);
  const FL = paired ? fullScale(L,userFull(P,paired,0)) : kind === 'res' ? fullScale(L, userFull(P, 'cd', col)) : fullScale(L.concat(ghostL), userFull(P, kind === 'ap' ? 'ap' : 'cd', col));
  const FR = paired ? fullScale(R,userFull(P,paired,1)) : kind === 'res' ? 360 : fullScale(R, userFull(P, kind === 'ap' ? 'ap' : 'id', col));
  const lay = paired ? 'both' : P.layout || 'both', one = lay !== 'both';
  const geo = one ? [{ x: 110, w: 640, which: lay === 'right' ? 'R' : 'L' }] : [{ x: 90, w: 243, which: 'L' }, { x: 545, w: 245, which: 'R' }];
  const top = 102, hgt = 418, sty = setStyles(n, P.colorMode, P.symbols, P.lw, P, sets);
  const axisLbl = P.elev && P.refElev !== '' && isFinite(+P.refElev) ? d => tnum(+(+P.refElev - d).toFixed(2)) : tnum;
  const span=da.bot-da.top;
  const spacing=span<=8?.5:span<=16?1:null;
  const ticks=spacing?Array.from({length:Math.floor(da.bot/spacing)-Math.ceil(da.top/spacing)+1},(_,i)=>(Math.ceil(da.top/spacing)+i)*spacing):da.ticks;
  const yt = ticks.map(v => ({v,l:!P.elev&&spacing===.5&&v?v.toFixed(1):axisLbl(v)}));
  let g = '';
  const names = { cd: ['Cumulative Displacement', 'Incremental Displacement'], ap: ['Absolute Position', 'Incremental Position'], res: ['Resultant Displacement', 'Azimuth of Displacement (deg)'] }[kind];
  const dirText = kind === 'res' ? '' : 'Direction  ' + 'AB'[col];
  geo.forEach(gp => {
    const left = gp.which === 'L', F = left ? FL : FR, series = left ? L : R;
    const xd = kind === 'res' ? (left ? [0, FL] : [0, 360]) : [-F, F];
    const xt = kind === 'res' ? (left ? rectTicks(FL) : [0, 90, 180, 270, 360].map(v => ({ v, l: String(v) }))) : symTicks(F);
    const fp = framePanel({ x: gp.x, y: top, w: gp.w, h: hgt, xd, ydom: [da.top, da.bot], yt, xTicks: xt, xlab: kind === 'res' ? (left ? 'Displacement (mm)' : 'Azimuth (deg)') : kind==='ap' ? 'Position (mm)' : 'Displacement (mm)', axisId: paired ? paired+(left?0:1) : kind === 'ap' ? 'ap' + col : (left ? 'cd' + col : 'id' + col), depthId: 'depth' });
    g += fp.g;
    if (P.strat) g += stratUnder(fp, P.strat, left, one);
    if (left) for (const gh of (ctx.ghosts || [])) g += drawSeries(fp, { color: '#6fa8dc', width: 1, dash: '3 2', marker: null }, gh.cx, pts);
    sets.forEach((s, i) => { g += drawSeries(fp, { ...sty[i], last: i === n - 1 }, series[i], pts); });
      if (ctx.hoverSurvey) { const hi = sets.indexOf(ctx.hoverSurvey); if (hi >= 0) g += drawSeries(fp, { color:'#fff', width:6.5, marker:null }, series[hi], pts) + drawSeries(fp, { color:'#1f6feb', width:3.2, marker:null }, series[hi], pts); }
    if (P.strat) g += stratOver(fp, P.strat, left, one);
    if (P.gdraw && P.gdraw.length && kind !== 'res') g += gdrawOver(fp, P.gdraw, P.gElev, left?'L':'R',paired?(left?0:1):col);
    if (ctx.hilite !== undefined && ctx.hilite !== null && ctx.hilite !== -1) {
      const iv = holeInterval(h), hl = typeof ctx.hilite === 'number' ? [pts[ctx.hilite] - iv / 2, pts[ctx.hilite] + iv / 2] : [ctx.hilite.lo, ctx.hilite.hi], ya = fp.sy(hl[0]), yb = fp.sy(hl[1]);
      g += `<g clip-path="url(#${fp.cid})"><rect x="${fp.x}" y="${Math.min(ya, yb)}" width="${fp.w}" height="${Math.max(Math.abs(yb - ya), 2)}" fill="#ffd54a" fill-opacity="0.45" stroke="#e0a800" stroke-width="0.8"/></g>`;
    }
    const rs = ctx.ranges || [];
    for (const r of rs) {
      const y1 = fp.sy(pts[dtIndex(h,pts,r[0])]), y2 = fp.sy(pts[dtIndex(h,pts,r[1])]);
      g += bracket(gp.x + gp.w, y1, y2, left ? RED : '#444', 1);
    }
    g += `<text x="${gp.x + gp.w / 2}" y="${top + hgt + 33}" text-anchor="middle" font-size="12">${esc(paired ? names[paired==='id'?1:0] : left ? names[0] : names[1])}</text>`;
    if (dirText) g += `<text x="${gp.x + gp.w / 2}" y="${top + hgt + 49}" text-anchor="middle" font-size="12">${paired ? 'Direction  '+(left?'A':'B') : dirText}</text>`;
    const dl = P.elev ? ['Elev.', '(m)'] : ['Depth', '(m)'];
    if (left || one) g += `<text x="${gp.x - 44}" y="${top + hgt / 2}" text-anchor="middle" font-size="10">${dl[0]}</text><text x="${gp.x - 44}" y="${top + hgt / 2 + 16}" text-anchor="middle" font-size="10">${dl[1]}</text>`;
    else g += `<text x="${gp.x - 46}" y="${top + hgt / 2}" text-anchor="middle" font-size="10">${dl[0]}</text><text x="${gp.x - 46}" y="${top + hgt / 2 + 16}" text-anchor="middle" font-size="10">${dl[1]}</text>`;
  });
  // legend between the panels (or at the right when one panel)
  const setLabel=s=>(atlasTime(s)||surveyShort(s))+(P.report&&!one&&!atlasTime(s)?'  set '+(hole_index(h,s)+1):'');
  const items = sets.map((s, i) => ({ label: setLabel(s) + (hasCorr(s) ? ' *' : ''), st: { ...sty[i] }, idx: s }));
  const rows = P.packageLegend==='all' ? items :
    P.packageLegend==='ends' && items.length>2 ? [items[0], {label:(items.length-2)+' more plotted',st:{color:'none'}}, items[items.length-1]] :
    legendRows(items, P.colorMode), lx = one ? 768 : 357, rh = Math.min(16, 340 / (rows.length + 2));
  const legendSize=Math.min(10,rh*.92),legendWidth=one?63:139;
  const fitLegend=t=>t.length*legendSize*.56>legendWidth?' textLength="'+legendWidth+'" lengthAdjust="spacingAndGlyphs"':'';
  if (one) g = g.replace('</clipPath>', '</clipPath>');
  const lgX = one ? 768 : lx; let ly = top + 6;
  let lg = `<text x="${lgX}" y="${ly + 4}" font-size="10">LEGEND</text>`; ly += rh;
  if(kind!=="ap") lg += `<text x="${lgX}" y="${ly + 4}" font-size="10">Initial</text><text x="${lgX + 44}" y="${ly + 4}" font-size="${legendSize}"${fitLegend(setLabel(base))}>${esc(setLabel(base))}</text>`; ly += rh;
  for (const r of rows) {
    const hit = r.idx ? ` data-set="${hole_index(h, r.idx)}" style="cursor:pointer"` : '';
    lg += `<g${hit}>`;
    if (r.st.color !== 'none') { lg += `<path d="M${lgX + 12},${ly}h22" stroke="${r.st.color}" stroke-width="${Math.min(r.st.width || 1, 2)}" ${r.st.opacity ? `stroke-opacity="${r.st.opacity}"` : ''}/>`; if (r.st.marker) lg += mark(r.st.marker, lgX + 23, ly, r.st.color, 2.8); }
    lg += `<text x="${lgX + 44}" y="${ly + 3.5}" font-size="${legendSize}"${fitLegend(r.label)}>${esc(r.label)}</text><rect x="${lgX}" y="${ly - rh / 2}" width="120" height="${rh}" fill="transparent"/></g>`;
    ly += rh;
  }
  if (!one) g += lg; else g += `<g transform="translate(${one ? -0 : 0},0)">${lg}</g>`;
  const refTxt = P.refElev !== '' && P.refElev != null ? `Ref. Elevation ${P.refElev} m` : 'Ref. Elevation m';
  g += `<text x="${one ? 768 : 365}" y="${top + hgt - 32}" font-size="10">${esc(refTxt)}</text>`;
  if (!paired && P.skew !== '' && P.skew != null && isFinite(+P.skew)) g += `<text x="${one ? 768 : 365}" y="${top + hgt - 19}" font-size="10">${kind === 'res' ? 'Axes rotated: A = azimuth ' + (+P.skew) + '°' : 'Azimuth of ' + 'AB'[col] + ': ' + (((+P.skew + 90 * col) % 360 + 360) % 360) + '°'}</text>`;
  const corrected = sets.some(hasCorr);
  g += textBlock(h, { ...P, footnote: P.siNote || (opt.native?'Classic comparison · Zero shift and rotation · Calibration and depth adjustment off':'') || (kind==='ap' ? (opt.corr ? 'Absolute position · zero shift and rotation enabled · calibration and depth corrections excluded' : 'Absolute position · zero shift and rotation off') : '') || (corrected ? '* Stored corrections (application depends on correction switches)' : '') }, top + hgt + 76);
  return pageWrap(g);
}

/* ---- time pages: DT, SST, rate ---- */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* labelled ticks at least ~130 px apart (like GTILT: e.g. a label every 2 years) plus short unlabelled minor ticks between them */
function timeTicks(lo, hi, wpx) {
  const span = (hi - lo) / 2.63e9, maxL = Math.max(2, Math.floor(wpx / 130));
  if (hi>lo && hi-lo<90*864e5) {
    const interval = [1,2,3,6,12,24,48,72,120,168,336,504,672].map(h=>h*36e5).find(ms=>(hi-lo)/ms<=maxL)||28*864e5;
    const ticks=[];
    for(let x=Math.ceil(lo/interval)*interval;x<=hi;x+=interval){
      const d=new Date(x), clock=interval<864e5?' '+d.toISOString().slice(11,16):'';
      ticks.push({v:x,l:dateLbl(x)+clock});
    }
    return ticks;
  }
  const step = [1, 2, 3, 6, 12, 24, 36, 60, 120, 240].find(s => span / s <= maxL) || 240, minor = step >= 24 ? 12 : step === 12 ? 3 : step === 6 || step === 3 || step === 2 ? 1 : 0;
  const out = [], seen = new Set();
  const start = (m) => { const d = new Date(lo); d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0); if (m >= 12) d.setUTCMonth(0); else d.setUTCMonth(Math.floor(d.getUTCMonth() / m) * m); while (d.getTime() < lo - 1) d.setUTCMonth(d.getUTCMonth() + m); return d; };
  for (const d = start(step); d.getTime() <= hi + 1; d.setUTCMonth(d.getUTCMonth() + step)) { out.push({ v: d.getTime(), l: dateLbl(d.getTime()) }); seen.add(d.getTime()); }
  if (minor) for (const d = start(minor); d.getTime() <= hi + 1; d.setUTCMonth(d.getUTCMonth() + minor)) if (!seen.has(d.getTime())) out.push({ v: d.getTime(), l: '', minor: true });
  return out;
}
const dateLbl = t => { const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
/* ctx: {hole, base, sets (dated), opt, col, kind:'dt'|'sst'|'rate', ranges, P:{colors, rateUnit, scales:{dty,dtx}}} */
function timePage(ctx) {
  const { hole: h, base, opt, col, kind, ranges, P } = ctx, sets = dtSeries(ctx.sets);
  const times = sets.map(plotClock(h,opt,P.rateDays==='prev'));
  const mono = !!P.timeMono;
    const pal = mono ? ['#111111', '#555555', '#888888'] : ['#d62728', '#1f77b4', '#2ca02c'], marks = ['sq', 'tu', 'dia'];
    const patterns = [null, '7 3', '2 3'];
  const cxs = sets.map(s => displacement(h, s, base, col===2?0:col, opt).cx);
  const otherAxis=col===2 ? sets.map(s=>displacement(h,s,base,1,opt).cx) : null;
  const unit = kind === 'dt' ? 'Displ.|(mm)' : kind === 'sst' ? 'Shear strain|(%)' : (P.rateUnit === 'yr' ? 'Rate|(mm/yr)' : 'Rate|(mm/day)');
  const series = ranges.map((r, j) => {
    let v = cxs.map(cx => dtValue(h, cx, r[0], r[1]));
    if(otherAxis) v=v.map((a,i)=>Math.hypot(a,dtValue(h,otherAxis[i],r[0],r[1])));
    if (kind === 'sst') { const th = rangeThickness(h, r[0], r[1]) * 1000; v = v.map(a => th > 0 ? a / th * 100 : NaN); }
    if (kind === 'rate') { v = lookbackRate(times, v, P.rateDays === 'prev' ? 0.001 : (+P.rateDays || 1) * 24, classicLookback(h,opt)); if (P.rateUnit === 'yr') v = v.map(a => a * 365.25); }
    return { r:dtBounds(h,r), v, color: pal[j % 3], marker: marks[j % 3], dash: mono ? patterns[j % 3] : null };
  });
  const allv = series.flatMap(s => s.v.filter(isFinite));
  const AL = ((P.alarms && P.alarms[kind]) || []).filter(a => a.level > 0).map(a => ({ ...a, lv: kind === 'rate' && P.rateUnit === 'yr' ? a.level * 365.25 : a.level })), dmax = allv.length ? Math.max(...allv.map(Math.abs)) : 0;
  const ext = allv.concat(...AL.filter(a => a.lv <= Math.max(dmax * 3, 1e-9) || !allv.length).map(a => [a.lv, -a.lv]));
  let [y0, y1] = ext.length ? niceRange(Math.min(...ext), Math.max(...ext), true) : [-1, 1];
  const ud = P.scales && P.scales.dty; if (kind === 'dt' && ud && isFinite(ud[0]) && isFinite(ud[1]) && ud[0] > ud[1]) { y0 = ud[1]; y1 = ud[0]; }
  const ux = P.scales && P.scales.dtx;
  let tl = times.length ? Math.min(...times) : Date.now() - 3e10, th = times.length ? Math.max(...times) : Date.now();
  if (ux && isFinite(ux[0])) tl = ux[0]; if (ux && isFinite(ux[1])) th = ux[1];
  const D=864e5, spanT=Math.max(th-tl,D),auto=!(ux && isFinite(ux[0]) && isFinite(ux[1]));
  const short=(atlas500(h)||h.atlasMode) && auto && th>tl && th-tl<D;
  const xd=short?[tl,th]:auto?[Math.floor(tl/D)*D, (Math.floor(th/D)+1)*D]:[tl,th];
  const xT = short ? [tl,Math.floor((tl+th)/2000)*1000,th].filter((v,i,a)=>!i||v>a[i-1]).map(v=>({v,l:dateLbl(v)+" "+new Date(v).toISOString().slice(11,19)})) : auto && xd[1]-xd[0]<=7*D ? Array.from({length:(xd[1]-xd[0])/D+1},(_,i)=>({v:xd[0]+i*D,l:dateLbl(xd[0]+i*D)})) : timeTicks(xd[0],xd[1],680);
  const exactBase=(atlas500(h)||h.atlasMode)&&surveyWhen(base);
  const origin=exactBase?dtStamp(base):surveyWhen(base)?Math.floor(dtStamp(base)/D)*D:xd[0];
  for(const tick of xT)tick.bottom=tnum((tick.v-origin)/D);
  const yT = niceTicks(y0, y1, 8).map(v => ({ v, l: tnum(v) }));
  const top = 105, hgt = 418, x = 91, w = 698;
  const fp = framePanel({ x, y: top, w, h: hgt, xd, ydom: [y1, y0], yt: yT, xTicks: xT, xlab: '', axisId: 'dtx', depthId: 'dty', zeroLine: false });
  let g = fp.g;
  if (y0 < 0 && y1 > 0) g += `<line x1="${x}" x2="${x + w}" y1="${fp.sy(0)}" y2="${fp.sy(0)}" stroke="#bbb" stroke-width="0.7" stroke-dasharray="2 3"/>`;
  series.forEach(s => {
    const marker = s.v.filter(Number.isFinite).length <= 80 ? s.marker : null;
    g += drawSeries(fp, { ...s, width: 1.2, marker, radius: 3 }, times, s.v);
  });
  AL.forEach((a, i) => { for (const sg of [1, -1]) { const py = fp.sy(sg * a.lv); if (py < top || py > top + hgt) continue; g += `<line x1="${x}" x2="${x + w}" y1="${py}" y2="${py}" stroke="${a.color || '#c0392b'}" stroke-width="1" stroke-dasharray="7 4" stroke-opacity="${sg > 0 ? 0.9 : 0.5}"/>`; if (sg > 0) g += `<text x="${x + w - 4}" y="${py - 3}" text-anchor="end" font-size="9.5" fill="${a.color || '#c0392b'}">${esc(a.label || 'Level')} ${+(+a.level).toPrecision(3)} ${kind === 'rate' ? (P.rateUnit === 'yr' ? 'mm/yr' : 'mm/day') : 'mm'}</text>`; } });
  const evs = (P.events || []).map(e => ({ t: Date.parse(e.date), text: e.text })).filter(e => isFinite(e.t) && e.t >= xd[0] && e.t <= xd[1]);
  if (P.env && P.env.pts && P.env.pts.length) {
    const ep = P.env.pts.filter(q => q[0] >= xd[0] && q[0] <= xd[1]); if (ep.length > 1) {
      const lo = Math.min(...ep.map(q => q[1])), hi = Math.max(...ep.map(q => q[1])), by = v => top + hgt - 4 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * hgt * 0.28;
      g += `<g clip-path="url(#${fp.cid})"><polyline fill="none" stroke="#4a90c2" stroke-opacity="0.7" stroke-width="1" points="${ep.map(q => fp.sx(q[0]).toFixed(1) + ',' + by(q[1]).toFixed(1)).join(' ')}"/></g><text x="${x + w - 6}" y="${top + hgt - 4 - hgt * 0.3}" text-anchor="end" font-size="9.5" fill="#4a90c2">${esc(P.env.name)} (${tnum(lo)} to ${tnum(hi)})</text>`;
    }
  }
  evs.forEach((e, i) => { const px = fp.sx(e.t).toFixed(1); g += `<line x1="${px}" x2="${px}" y1="${top}" y2="${top + hgt}" stroke="#7b3fa0" stroke-dasharray="5 3" stroke-width="1"/><text transform="translate(${+px - 3},${top + 6}) rotate(90)" font-size="9.5" fill="#7b3fa0" stroke="#fff" stroke-width="2.2" paint-order="stroke">${esc(e.text)}</text>`; });
  const u = unit.split('|');
  g += `<text x="${x - 52}" y="${top + hgt / 2}" text-anchor="middle" font-size="10">${u[0]}</text><text x="${x - 52}" y="${top + hgt / 2 + 14}" text-anchor="middle" font-size="10">${u[1]}</text>`;
  const what = (atlas500(h)?arrayClockLabel(h)+' · ':'') + (kind === 'dt' ? 'Displacements' : kind === 'sst' ? 'Shear strains' : `Rates (${P.rateDays === 'prev' ? 'previous reading' : +P.rateDays === 1 ? 'gTILT Classic 24 h' : P.rateDays + '-day lookback'})`);
  const caption=col===2 ? (atlas500(h)?arrayClockLabel(h)+' · ':'')+(kind==='rate'?'Resultant rate (A and B)':'Resultant displacement (A and B)') : what+' shown are in the '+'AB'[col]+' Direction';
  g += `<text x="${x + w / 2}" y="127" text-anchor="middle" font-size="10.5">${caption}</text>`;
  series.forEach((s, j) => { const ly = top + 74 + j * 24; g += `<path d="M${x + 12},${ly}h22" stroke="${s.color}" stroke-width="1.4" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>` + mark(s.marker, x + 23, ly, s.color, 3) + `<text x="${x + 42}" y="${ly + 3.5}" font-size="10.5">${s.r[0]}/${s.r[1]} m</text>`; });
  g += `<text x="${x + w / 2}" y="${top + hgt + 40}" text-anchor="middle" font-size="12">Days since ${dateLbl(origin)}${exactBase?" "+dtClock(base).label:""}</text>`;
  g += textBlock(h, { ...P, footnote: 'Baseline '+surveyShort(base)+' · '+(opt.native?'Classic comparison · Calibration off':opt.corr?'Corrections on':'Corrections off')+' · Depth correction '+(opt.cmp?'on':'off')+' · Probe sensitivity '+holeConst(h) }, top + hgt + 76);
  return pageWrap(g);
}

// Report tables use the same clocks, selected depth points and display precision as Tabulate.
function dtReportPages(h,base,opt,T,axis,previous) {
  const pages=[], key=['a','b','res'][axis], rate=['ra','rb','rr'][axis];
  const direction=['Direction A','Direction B','Resultant'][axis];
  const basis=previous?'Latest increment':'24-hour lookback';
  const clock=atlas500(h)?arrayClockLabel(h):opt.native&&previous?'Classic clock':'Survey clock';
  const label=(x,y,s,anchor='start',size=11,bold=false,width=0)=>{
    const fit=width && String(s).length*size*.61>width?' textLength="'+width+'" lengthAdjust="spacingAndGlyphs"':'';
    return '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="'+size+'" font-weight="'+(bold?'bold':'normal')+'"'+fit+'>'+esc(String(s))+'</text>';
  };
  const line=y=>'<path d="M36 '+y+'H844" stroke="#333" stroke-width=".8"/>';
  const per=27;
  for(let j=0;j<T.zones.length;j+=3){
    const zones=T.zones.slice(j,j+3),w=536/(2*zones.length);
    const center=k=>308+w*(k+.5),right=k=>308+w*(k+1)-5;
    for(let start=0;start<T.S.length;start+=per){
      const end=Math.min(start+per,T.S.length);
      let g='<g font-family="monospace">'+label(36,40,'INCLINOMETER TIME PLOT COORDINATES','start',15,true)+label(844,40,direction,'end',14,true);
      g+=label(36,62,holeName(h)+'  /  '+holeSite(h),'start',11,true,600)+label(844,62,'Rows '+(start+1)+'-'+end+' of '+T.S.length,'end');
      g+=label(36,81,'Baseline '+surveyLabel(base)+'   |   '+basis+'   |   '+clock,'start',10,false,800)+line(93);
      g+=label(40,131,'Date')+label(122,131,'Start')+label(301,131,'Days','end');
      for(let group=0;group<2;group++){
        g+=label(442+group*268,110,group?'Rate (mm/day)':'Displacement (mm)','middle',11,true);
        zones.forEach((z,k)=>{g+=label(center(k+group*zones.length),131,z.label,'middle',10,false,w-5)});
      }
      g+=line(140);
      for(let i=start;i<end;i++){
        const y=155+(i-start)*17,s=T.S[i];
        g+='<g data-dt-row="'+i+'">';
        if((i-start)%2)g+='<rect x="36" y="'+(y-12)+'" width="808" height="17" fill="#f2f3f4"/>';
        g+=label(40,y,isoDay(surveyWhen(s)))+label(122,y,dtClock(s).label,'start',10,false,92)+label(301,y,T.days[i].toFixed(isSaaHole(h)?6:2),'end',10,false,80);
        for(let group=0;group<2;group++)zones.forEach((z,k)=>{
          const value=group?dtDaily(z,rate,i):dtMillimetres(h,z,key,i);
          g+=label(right(k+group*zones.length),y,value,'end',11,false,w-8);
        });
        g+='</g>';
      }
      g+=line(612)+label(36,630,'Blank rates indicate no prior reading or an undefined interval. Depths are plotted zone limits.','start',10);
      g+=label(36,648,'Sensitivity '+holeConst(h)+'   |   Corrections '+(opt.native?'Classic':opt.corr?'on':'off')+'   |   Depth adjustment '+(opt.cmp?'on':'off')+'   |   Rotation '+(opt.delta||0)+' deg   |   Spiral '+(opt.spiral?'on':'off'),'start',10,false,795);
      pages.push(pageWrap(g+'</g>'));
    }
  }
  return pages;
}
function summaryPages(rows) {
  const pages=[];
  for(let i=0;i<rows.length;i+=30){
    pages.push(tablePage('Monitoring summary   /   Logs '+(i+1)+'-'+Math.min(i+30,rows.length)+' of '+rows.length,
      SUM_HEAD,rows.slice(i,i+30),'Screening values only. Review the processing settings for each log.'));
  }
  return pages;
}

/* a plain table page (summary of several logs) */
function tablePage(title, head, rows, note) {
  const x0 = 24, w = PW - 48, fw = [1.5, 1.2, 1.2].concat(new Array(Math.max(0, head.length - 3)).fill(1)), tot = fw.reduce((a, b) => a + b, 0), cw = fw.map(f => f / tot * w);
  const wrap = (t, n) => { const out = []; let cur = ''; for (const wd of String(t).split(' ')) { if ((cur + ' ' + wd).trim().length > n) { out.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); } out.push(cur); return out; };
  let g = `<text x="${PW / 2}" y="44" text-anchor="middle" font-size="15">${esc(title)}</text>`, y = 80, xx = x0;
  g += `<line x1="${x0}" x2="${x0 + w}" y1="${y - 14}" y2="${y - 14}" stroke="#000"/>`;
  head.forEach((hd, i) => { wrap(hd, Math.max(8, Math.floor(cw[i] / 5.2))).forEach((l, k) => { g += `<text x="${xx + 3}" y="${y + k * 11}" font-size="8.5" font-weight="bold">${esc(l)}</text>`; }); xx += cw[i]; });
  y += 44; g += `<line x1="${x0}" x2="${x0 + w}" y1="${y - 16}" y2="${y - 16}" stroke="#000"/>`;
  rows.forEach((r, ri) => { if (y > PH - 70) return; xx = x0; if (ri % 2) g += `<rect x="${x0}" y="${y - 11}" width="${w}" height="16" fill="#f1f3f6"/>`; r.forEach((v, i) => { const t = String(v), mx = Math.floor(cw[i] / 4.6); g += `<text x="${xx + 3}" y="${y}" font-size="8.5">${esc(t.length > mx ? t.slice(0, mx - 1) + '…' : t)}</text>`; xx += cw[i]; }); y += 16; });
  if (note) g += `<text x="${x0}" y="${PH - 30}" font-size="8.5" fill="#444">${esc(note)}</text>`;
  return pageWrap(g);
}
/* ---- small plots for the readings editor ---- */
function checkPlot(h, s, col, sel, o) {
  o = o || {};
  const W = 230, H = 420, L = 44, R = 10, T = 22, B = 24, pw = W - L - R, ph = H - T - B;
  const r = checkReview(s, col, holeK(h)), cs = r.cs, n = cs.length, med = r.st.median;
  const dev = Math.max(20, ...cs.map(v => Math.abs(v - med))) * 1.15, x0 = med - dev, x1 = med + dev;
  const sx = v => L + (v - x0) / (x1 - x0) * pw, sy = i => T + (i + 0.5) / n * ph, rh = ph / n;
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" font-size="9.5">`;
  g += `<rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="#fff" stroke="#000" stroke-width="0.7"/>`;
  g += `<text x="${L + pw / 2}" y="12" text-anchor="middle" font-size="11">Checksum ${'AB'[col]}  (${'AB'[col]}0 + ${'AB'[col]}180)</text>`;
  if (sel >= 0 && sel < n) g += `<rect x="${L}" y="${T + sel * rh}" width="${pw}" height="${Math.max(rh, 2)}" fill="#ffe08a" fill-opacity="0.8"/>`;
  const nt = niceTicks(x0, x1, 4);
  for (const t of nt) g += `<line x1="${sx(t)}" x2="${sx(t)}" y1="${T}" y2="${T + ph}" stroke="#eee"/><text x="${sx(t)}" y="${T + ph + 12}" text-anchor="middle">${tnum(t)}</text>`;
  g += `<line x1="${sx(med)}" x2="${sx(med)}" y1="${T}" y2="${T + ph}" stroke="#2a6" stroke-dasharray="3 2"/>`;
  g += `<line x1="${sx(med - r.thr)}" x2="${sx(med - r.thr)}" y1="${T}" y2="${T + ph}" stroke="#d99" stroke-dasharray="1 3"/><line x1="${sx(med + r.thr)}" x2="${sx(med + r.thr)}" y1="${T}" y2="${T + ph}" stroke="#d99" stroke-dasharray="1 3"/>`;
  const pz = cs.map((v, i) => `${Math.min(Math.max(sx(v), L), L + pw).toFixed(1)},${sy(i).toFixed(1)}`);
  g += `<polyline fill="none" stroke="#333" stroke-width="1" points="${pz.join(' ')}"/>`;
  cs.forEach((v, i) => { const bad = r.flags.includes(i); g += `<circle cx="${pz[i].split(',')[0]}" cy="${sy(i).toFixed(1)}" r="${bad ? 3 : 1.8}" fill="${bad ? RED : '#333'}"/>`; });
  const step = n > 40 ? 10 : 5;
  for (let i = 0; i < n; i += step) g += `<text x="${L - 4}" y="${sy(i) + 3}" text-anchor="end">${i + 1}</text>`;
  g += `<text x="10" y="${T + ph / 2}" font-size="9.5" transform="rotate(-90 10 ${T + ph / 2})" text-anchor="middle">Reading number</text>`;
  for (let i = 0; i < n; i++) g += `<rect data-row="${i}" x="${L}" y="${T + i * rh}" width="${pw}" height="${rh}" fill="transparent" style="cursor:pointer"/>`;
  return g + '</svg>';
}
function histPlot(h, s, col) {
  const W = 230, H = 120, L = 30, R = 8, T = 18, B = 22, pw = W - L - R, ph = H - T - B, r = checkReview(s, col, holeK(h)), cs = r.cs;
  const lo = Math.min(...cs), hi = Math.max(...cs), nb = 12, bw = (hi - lo) / nb || 1, bins = new Array(nb).fill(0);
  cs.forEach(v => { bins[Math.min(nb - 1, Math.floor((v - lo) / bw))]++; });
  const mx = Math.max(...bins);
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" font-size="9.5"><text x="${L + pw / 2}" y="11" text-anchor="middle" font-size="10.5">Histogram of ${'AB'[col]} checksums</text>`;
  bins.forEach((c, i) => { const bh = c / mx * ph; g += `<rect x="${L + i * pw / nb + 1}" y="${T + ph - bh}" width="${pw / nb - 2}" height="${bh}" fill="#7ea6d8"/>`; });
  g += `<rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="none" stroke="#000" stroke-width="0.7"/>`;
  g += `<text x="${L}" y="${H - 8}">${tnum(lo)}</text><text x="${L + pw}" y="${H - 8}" text-anchor="end">${tnum(hi)}</text><text x="${L - 3}" y="${T + 8}" text-anchor="end">${mx}</text>`;
  return g + '</svg>';
}
function hole_index(h, s) { return h.surveys.indexOf(s); }
/* plan view: path of one level (top of hole or a depth/shear zone) over time, north up, with the movement direction */
function xyPage(ctx) {
  const { hole: h, base, sets, opt, level, P } = ctx, rows = movementTable(h, sets, base, opt, level, P.azBase);
  const pts = [{ e: 0, n: 0, r: null }].concat(rows.map(r => ({ e: r.res * Math.sin((r.az || 0) * Math.PI / 180), n: r.res * Math.cos((r.az || 0) * Math.PI / 180), r })));
  const F = niceFull(Math.max(1e-6, ...pts.map(p => Math.max(Math.abs(p.e), Math.abs(p.n))))), x = 230, y = 102, w = 420, hgt = 418;
  const box = { x, y, w, h: hgt }, xd = [-F, F], T = symTicks(F);
  const fp = framePanel({ x, y, w, h: hgt, xd, ydom: [F, -F], yt: T.map(t => ({ v: t.v, l: t.l })), xTicks: T, xlab: 'East (mm)', axisId: 'cd0', depthId: 'cd0', zeroLine: true });
  let g = fp.g + `<line x1="${x}" x2="${x + w}" y1="${fp.sy(0)}" y2="${fp.sy(0)}" stroke="#bbb" stroke-width="0.6" stroke-dasharray="2 3"/>`;
  const sty = setStyles(rows.length, P.colorMode, 'on', P.lw, P, rows.map(r => r.set));
  g += `<g clip-path="url(#${fp.cid})"><polyline fill="none" stroke="#888" stroke-width="0.8" points="${pts.map(p => fp.sx(p.e).toFixed(1) + ',' + fp.sy(p.n).toFixed(1)).join(' ')}"/>`;
  rows.forEach((r, i) => { const p = pts[i + 1]; g += mark(i === rows.length - 1 ? 'x' : 'circ', +fp.sx(p.e).toFixed(1), +fp.sy(p.n).toFixed(1), sty[i].color, i === rows.length - 1 ? 4 : 2.6); });
  g += mark('sq', +fp.sx(0).toFixed(1), +fp.sy(0).toFixed(1), '#000', 3) + '</g>';
  g += `<text x="${x - 40}" y="${y + hgt / 2}" text-anchor="middle">North</text><text x="${x - 40}" y="${y + hgt / 2 + 14}" text-anchor="middle">(mm)</text>`;
  const last = rows[rows.length - 1];
  g += `<text x="${x + w / 2}" y="${y + hgt + 40}" text-anchor="middle" font-size="12">Plan view of movement: ${esc(levelName(level))}</text>`;
  if (last) g += `<text x="${x + w / 2}" y="${y + hgt + 56}" text-anchor="middle" font-size="11">Net movement ${last.res.toFixed(1)} mm toward ${isNaN(last.az) ? '-' : last.az.toFixed(0) + '° (' + compass(last.az) + ')'} since ${esc(surveyShort(base))}</text>`;
  g += `<text x="${x + w + 70}" y="${y + 6}" font-size="10">Start set (square) at origin</text>`;
  g += textBlock(h, { ...P, footnote: P.azBase === 0 && !P.azKnown ? 'Azimuths are measured from the A direction (set the A0 azimuth in Preferences for compass bearings)' : '' }, y + hgt + 90);
  return pageWrap(g);
}
if (typeof module !== 'undefined') Object.assign(module.exports, { tablePage, geoColor, xyPage, paletteColor, setStyles, profilePage, timePage, checkPlot, histPlot });


