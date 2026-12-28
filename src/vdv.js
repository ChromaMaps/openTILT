/* ===================== MEASURAND VDV EXPORT =====================
   Sensor_dX_### and Sensor_dY_### are the step from the previous vertex. Sensor_Z_### is the vertex position.
   parseVdv and compareVdv assume nothing about units, signs or order. vdvAtlas applies the one interpretation that
   matched paired Raw2Data 5.27.0 exports (mm, mm, m, +X, +Y, reference end first) and refuses other settings. */
if (typeof module !== 'undefined') Object.assign(globalThis, (({ parseAtlas3, validateAtlasFrames, atlasEvidence, saaSerialOf }) => ({ parseAtlas3, validateAtlasFrames, atlasEvidence, saaSerialOf }))(require('./core.js')));
const VDV_NAME = /Sensor_(dX|dY|Z)_(\d+)/;
const VDV_UNVERIFIED = ['xy units', 'z units', 'x sign', 'y sign', 'vertex order', 'reference end', 'time zone', 'adjustments', 'baseline'];

function vdvCells(line) {
  const out = []; let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (ch === ',' && !quoted) { out.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  out.push(cell.trim());
  return out;
}
const vdvLines = text => text.replace(/^(\ufeff|\u00ef\u00bb\u00bf)/, '').split(/\r?\n/);
// The header is searched for, because rows before and after it are not documented.
function vdvHeaderLine(lines) {
  return lines.slice(0, 10).findIndex(l => /Sensor_dX_\d/.test(l) && /Sensor_dY_\d/.test(l) && /Sensor_Z_\d/.test(l));
}
const looksLikeVdv = text => vdvHeaderLine(vdvLines(text.slice(0, 1e6))) >= 0;

function vdvStamp(s) {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)$/.exec(s);
  if (!m) return '';
  const t = m[1] + ' ' + m[2], ms = Date.parse(m[1] + 'T' + m[2] + 'Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19).replace('T', ' ') === t ? t : '';
}
const vdvDecimals = s => { const m = /^[-+]?\d*(?:\.(\d*))?$/.exec(s); return m ? (m[1] || '').length : null; };

/* Reads the table and keeps the source text of every value. Nothing is scaled, re-signed, reordered or filled. */
function parseVdv(text, compact=false) {
  const lines = vdvLines(text), at = vdvHeaderLine(lines);
  if (at < 0) throw new Error('No VDV header found. Expected Sensor_dX_###, Sensor_dY_### and Sensor_Z_### columns.');
  const header = vdvCells(lines[at]), cols = { dX: new Map(), dY: new Map(), Z: new Map() }, variants = [], other = [];
  header.forEach((name, i) => {
    const m = VDV_NAME.exec(name);
    if (!m) { other.push(name); return; }
    if (m[0] !== name) variants.push(name);
    const k = Number(m[2]);
    if (cols[m[1]].has(k)) throw new Error('Repeated VDV column ' + m[0] + '. Export one array per file.');
    cols[m[1]].set(k, i);
  });
  const vertices = [...cols.Z.keys()].sort((a, b) => a - b);
  for (const key of ['dX', 'dY'])
    if (cols[key].size !== vertices.length || vertices.some(k => !cols[key].has(k))) throw new Error('VDV ' + key + ' and Z columns do not cover the same vertices.');
  if (vertices.some((k, i) => i && k !== vertices[i - 1] + 1)) throw new Error('VDV vertex numbers are not consecutive.');
  const timeCol = header.findIndex(n => /^timestamp$/i.test(n)), recCol = header.findIndex(n => /^record$/i.test(n));
  if (timeCol < 0) throw new Error('VDV header has no TIMESTAMP column.');

  const records = [], afterHeader = [], decimals = { dX: 0, dY: 0, Z: 0 };
  lines.slice(at + 1).forEach((line, n) => {
    if (!line.trim()) return;
    const cell = vdvCells(line), stamp = vdvStamp(cell[timeCol] || '');
    if (!stamp && !records.length && cell.length < header.length && cell.every(s=>/^(mm|m)?$/i.test(s))) { afterHeader.push(line); return; }
    const r = { line: at + 2 + n, stamp, sourceTime: cell[timeCol] || '', record: recCol < 0 ? null : cell[recCol], ok: false, why: '', raw: {} };
    if (cell.length === header.length + 1 && cell.at(-1) === '') cell.pop();
    let missing = 0, unsupported = false;
    for (const key of ['dX', 'dY', 'Z']) {
      r.raw[key] = vertices.map(k => cell[cols[key].get(k)] ?? '');
      r[key] = r.raw[key].map(s => {
        const v = s === '' ? NaN : Number(s);
        if (!Number.isFinite(v)) { missing++; return NaN; }
        const places=vdvDecimals(s);
        if(places===null)unsupported=true;
        decimals[key] = Math.max(decimals[key], places ?? 0);
        return v;
      });
    }
    if (!stamp) r.why = 'invalid calendar date or time';
    else if (cell.length !== header.length) r.why = cell.length + ' columns instead of ' + header.length;
    else if (missing) r.why = missing + ' missing or non-numeric values';
    else if (unsupported) r.why='unsupported numeric notation';
    else r.ok = true;
    if(compact)delete r.raw;
    records.push(r);
  });
  if (!records.length) throw new Error('The VDV file has a header but no dated records.');
  const seen = new Map();
  for (const r of records) if (r.ok) {
    const prior = seen.get(r.stamp);
    if (!prior) { seen.set(r.stamp, r); continue; }
    const same = ['dX', 'dY', 'Z'].every(k => prior[k].every((v, i) => v === r[k][i]));
    r.ok = false;
    if (same && prior.ok) r.why = 'duplicate time stamp and values';
    else { prior.ok = false; prior.why = r.why = 'conflicting values at the same time stamp'; }
  }
  return { records, vertices, decimals, header, preamble: lines.slice(0, at), afterHeader, variants, other,
    nOk: records.filter(r => r.ok).length, unverified: VDV_UNVERIFIED.slice() };
}

/* ---- paired comparison ----
   g is the parseAtlas3 result for the gTILT-template export. map states the interpretation under test:
     xy, z       multipliers from VDV values to mm and to m
     x, y        +1 or -1
     order       'same' or 'reverse' relative to the gTILT-template vertices
   The bound is printed precision only: half a VDV digit plus two half digits of the gTILT coordinates. */
function vdvBound(places, scale, sourcePlaces) { return 0.5 * 10 ** -places * scale + 10 ** -sourcePlaces + 1e-9; }
const vdvByStamp = list => { const m = new Map(); for (const r of list) { if (!m.has(r.stamp)) m.set(r.stamp, []); m.get(r.stamp).push(r); } return m; };
const vdvGuard = (dx, dy, dz, seg) => { const mm = Math.hypot(dx, dy, dz * 1000); return Math.abs(mm - seg) > Math.max(5, seg * 0.08) ? mm : 0; };

function compareVdv(v, g, map, places = 5) {
  if (!map || !(map.xy > 0) || !(map.z > 0) || ![1, -1].includes(map.x) || ![1, -1].includes(map.y) || !['same', 'reverse'].includes(map.order))
    throw new Error('State the units, signs and vertex order being tested.');
  if (v.vertices.length !== g.npoints) throw new Error(`VDV has ${v.vertices.length} vertices and the gTILT export has ${g.npoints}. Resolve the vertex alignment first.`);
  const N = g.npoints, V = vdvByStamp(v.records), G = vdvByStamp(g.datasets), rows = [], pairs = [];
  const out = { matched: 0, compared: 0, comparedWhileHeld: 0, onlyVdv: [], onlyGtilt: [], ambiguous: [], unreadable: [],
    heldVdv: v.records.filter(r => !r.ok).length, heldGtilt: g.datasets.filter(d => !d.ok).length,
    axes: {}, referenceNonzero: 0, guard: { vdv: 0, gtilt: 0, disagree: [] }, exceptions: rows, grid: [], unverified: v.unverified };
  for (const k of ['dX', 'dY', 'Z']) out.axes[k] = { checks: 0, within: 0, max: 0, worst: null, bound: vdvBound(v.decimals[k], k === 'Z' ? map.z : map.xy, places) };
  for (const s of V.keys()) if (!G.has(s)) out.onlyVdv.push(s || '(invalid time)');
  for (const [stamp, gs] of G) {
    const vs = V.get(stamp);
    if (!vs) { out.onlyGtilt.push(stamp); continue; }
    if (vs.length > 1 || gs.length > 1) { out.ambiguous.push(stamp); continue; }
    out.matched++;
    const r = vs[0], d = gs[0];
    if (!r.ok || !d.x || d.x.length !== N) { out.unreadable.push(stamp); continue; }   // never filled or guessed
    pairs.push([r, d]);
  }
  pairs.sort((a, b) => a[1].stamp < b[1].stamp ? -1 : 1);
  function check(key, stamp, vertex, a, b, raw) {
    const t = out.axes[key], diff = a - b, e = Math.abs(diff);
    t.checks++;
    if (e <= t.bound) t.within++;
    else rows.push({ stamp, quantity: key, vertex, vdv: raw, vdvAsTested: a, gtilt: b, difference: diff });
    if (e > t.max) { t.max = e; t.worst = { stamp, vertex }; }
    return diff;
  }
  pairs.forEach(([r, d], n) => {
    out.compared++; if (!d.ok) out.comparedWhileHeld++;
    const at = i => map.order === 'same' ? i : N - 1 - i;
    const last = pairs.length - 1, time = n === 0 ? 'first' : n === last ? 'latest' : n === last >> 1 ? 'middle' : '';
    if (r.dX[0] || r.dY[0]) out.referenceNonzero++;
    const badV = [], badG = [];
    for (let i = 0; i < N; i++) {
      const j = at(i), z = check('Z', r.stamp, v.vertices[i], r.Z[i] * map.z, d.z[j], r.raw.Z[i]);
      if (!i) continue;
      const p = at(i - 1), gx = d.x[j] - d.x[p], gy = d.y[j] - d.y[p], vx = r.dX[i] * map.xy * map.x, vy = r.dY[i] * map.xy * map.y;
      const ex = check('dX', r.stamp, v.vertices[i], vx, gx, r.raw.dX[i]), ey = check('dY', r.stamp, v.vertices[i], vy, gy, r.raw.dY[i]);
      const mv = vdvGuard(vx, vy, (r.Z[i] - r.Z[i - 1]) * map.z, g.segMm), mg = vdvGuard(gx, gy, d.z[j] - d.z[p], g.segMm);
      const segment = Math.max(j, p);
      if (mv) badV.push(segment); if (mg) badG.push(segment);
      const place = i === 1 ? 'reference end' : i === N - 1 ? 'far from reference' : i === N >> 1 ? 'middle' : '';
      if (time && place) out.grid.push({ time, place, stamp: r.stamp, vertex: v.vertices[i], dX: ex, dY: ey, Z: z });
    }
    if (badV.length) out.guard.vdv++;
    if (badG.length) out.guard.gtilt++;
    // A different result never releases a hold. Both results are listed for review.
    if (badV.sort((a, b) => a - b).join() !== badG.sort((a, b) => a - b).join()) out.guard.disagree.push({ stamp: r.stamp, vdv: badV, gtilt: badG });
  });
  return out;
}

/* Lists how many values each interpretation explains. It does not choose one. Swapped axes are included as a check. */
function screenVdv(v, g) {
  const table = [];
  for (const order of ['same', 'reverse']) for (const xy of [1, 1000]) for (const swap of [false, true]) {
    const tested = swap ? { ...v, records: v.records.map(r => ({ ...r, dX: r.dY, dY: r.dX, raw: { ...r.raw, dX: r.raw.dY, dY: r.raw.dX } })), decimals: { ...v.decimals, dX: v.decimals.dY, dY: v.decimals.dX } } : v;
    for (const sign of [1, -1]) {
      const c = compareVdv(tested, g, { order, xy, z: 1, x: sign, y: sign });
      for (const k of ['dX', 'dY']) table.push({ source: swap ? (k === 'dX' ? 'dY' : 'dX') : k, against: k === 'dX' ? 'X' : 'Y', order, unit: xy === 1 ? 'mm' : 'm', sign, within: c.axes[k].within, checks: c.axes[k].checks });
    }
  }
  return table.sort((a, b) => b.within / b.checks - a.within / a.checks);
}

/* ---- import ----
   The file does not state the reference end, installation or azimuth, so the matching saa_export_info.txt is required.
   Frames are passed through parseAtlas3 to keep one geometry guard, one duplicate rule and one review path. */
function arraySettings(info,serial,fail,multi=false) {
  const lines=info.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const normalize=s=>s.trim().replace(/\s+/g,' ').replace(/\s*=\s*/g,'=').toLowerCase();
  const value=key=>{
    const values=lines.filter(l=>normalize(l.split(':')[0])===normalize(key));
    if(values.length!==1) fail('missing or conflicting '+key+' setting.');
    return values[0].slice(values[0].indexOf(':')+1).trim();
  };
  const ids=value('SAA Sernums').split(',').map(s=>s.trim()),slot=ids.indexOf(serial);
  if(slot<0 || (!multi && ids.length!==1))fail('array serial mismatch.');
  if(ids.some(id=>!/^\d{5,7}$/.test(id)) || new Set(ids).size!==ids.length)fail('invalid or repeated array serial.');
  const field=key=>{
    const cells=value(key).split(',').map(s=>s.trim());
    if(cells.length!==ids.length || cells.some(x=>!x))fail('incomplete '+key+' list for multiple arrays.');
    return cells[slot];
  };
  if(lines.filter(l=>l.startsWith('_')).length!==1)fail('missing or conflicting export format.');
  if(field('Reference = FAR')!=='1') fail('only a FAR reference has been checked.');
  if(field('Vertical')!=='1'||field('is_xz_section')!=='0') fail('only vertical arrays have been checked.');
  if(field('Azimuth Offset')!=='0') fail('only a zero azimuth offset has been checked.');
  for(const k of ['absent','slaved']) if(value(serial+' '+k+' segments')!=='0') fail('absent or slaved segments have not been checked.');
  const set=key=>{
    const flag=field(key+' SET');
    if(!/^(true|false)$/i.test(flag)) fail('unknown adjustment flag.');
    return /^true$/i.test(flag);
  };
  if(set('Antirot')||set('Bias Shift')||set('Zero-Ends Installation')) fail('only the cyclical adjustment has been checked.');
  return set('Cyclical Installation');
}
function vdvSettings(v, name, infos) {
  const fail = why => { throw new Error('VDV import held: ' + why); };
  const serial = saaSerialOf(name), banner = v.preamble.join('\n');
  if (!serial) fail('no array serial in the file name. Keep the name that Raw2Data gave it.');
  if (!/\(_dXdYZ_metr_allXallYallZ_/.test(banner)) fail('this is not the metric VDV template. Export again with the VDV template and metric units.');
  if (v.variants.length || v.vertices[0] !== 1 || v.other.length !== 2 || Object.values(v.decimals).some(n => n > 5)) fail('the columns differ from the tested VDV template.');
  const texts=[...new Set(infos.filter(t=>t.includes('_dXdYZ_metr_allXallYallZ_') &&
    t.split(/\r?\n/).some(l=>/^SAA Sernums:/i.test(l.trim()) &&
      l.slice(l.indexOf(':')+1).split(',').some(id=>id.trim()===serial))))];
  if (!texts.length) fail('add the saa_export_info.txt from the same VDV export. It states the reference end, installation and azimuth.');
  if (texts.length > 1) fail('more than one saa_export_info.txt matches this array. Import one export at a time.');
  if(v.header[0]!=='TIMESTAMP'||v.header[1]!=='RECORD'||v.afterHeader.length) fail('unexpected header or rows before the first record.');
  const notation=texts[0].split(/\r?\n/).map(s=>s.trim()).find(l=>l.startsWith('_'));
  if(v.preamble.filter(l=>l.trim()).length!==1 || vdvCells(banner.trim())[0]!=='TOACI1' ||
     !notation?.startsWith('_dXdYZ_metr_allXallYallZ_') || !banner.includes('('+notation+')') ||
     (banner.match(/\(corr:/gi)||[]).length!==1 || !/\(corr:[^)]*\)/.test(banner))
    fail('the template or adjustment header is missing or disagrees with the settings file.');
  const cyclical = arraySettings(texts[0],serial,fail,true), tags = (/\(corr:([^)]*)\)/.exec(banner)?.[1] || '').split(',').map(t => t.trim()).filter(Boolean).join();
  if (tags !== (cyclical ? 'cyc' : '')) fail('the adjustment in the file header (' + (tags || 'none') + ') disagrees with saa_export_info.txt.');
  return { serial, adjustment: cyclical ? 'cyclical' : 'unadjusted' };
}
function vdvAtlas(text, name, infos) {
  const v = parseVdv(text,true), settings = vdvSettings(v, name, infos);
  for(const r of v.records) {
    if((r.ok||/duplicate|same time stamp/.test(r.why)) && (!/^\d+$/.test(r.record)||r.dX[0]!==0||r.dY[0]!==0||r.Z[0]!==0)) {
      r.ok=false;
      r.why='invalid record number or nonzero reference vertex';
    }
  }
  // Same upper-median acceptance interval without retaining and sorting all segments.
  let total=0,below=0,through=0;
  for(const r of v.records) if(r.ok) for(let i=1;i<r.dX.length;i++){
    const mm=Math.hypot(r.dX[i],r.dY[i],(r.Z[i]-r.Z[i-1])*1000);
    total++;
    if(mm<495)below++;
    if(mm<=505)through++;
  }
  if(!total)throw Error('VDV import held: no complete records.');
  const stated = /_\d{5,7}_(\d+)_(\d+)/.exec(name);
  if (below>Math.floor(total/2) || through<=Math.floor(total/2) || (stated && (Number(stated[2]) !== 500 || Number(stated[1]) !== v.vertices.length - 1)))
    throw new Error('VDV import held: only 500 mm segments have been checked, and the name, column count and geometry must agree.');
  // Whole units of the fifth decimal. Differences of the rebuilt positions return the printed steps exactly.
  const sum=values=>{let n=0;return values.map(x=>(n+=Math.round(x*1e5))/1e5);};
  // Feed numeric frames directly to the same validator used by Atlas_3.
  const frames=v.records.map(r=>{
    const ok=!!(r.ok || (r.stamp && /same time stamp|duplicate/.test(r.why) &&
      ['dX','dY','Z'].every(k=>r[k].every(Number.isFinite))));
    const d={stamp:r.stamp||r.sourceTime,parts:r.stamp?r.stamp.split(/[- :]/).map(Number):null,
      seg:500,ref:1,ok,why:ok?'':r.why};
    if(ok){d.x=sum(r.dX);d.y=sum(r.dY);d.z=r.Z;}
    delete r.dX;delete r.dY;delete r.Z;
    return d;
  });
  const p=validateAtlasFrames(frames);
  if(p.datasets.some(d=>d.ok && d.z.some((z,i)=>i && z<=d.z[i-1])))
    throw Error('VDV import held: Z order does not match the verified vertical FAR reference.');
  p.datasets.forEach((d, i) => {
    const r=v.records[i];
    d.format='vdv';
    if(!r.stamp){d.stamp=r.sourceTime;d.parts=null;d.why=r.why;}
    if(d.why==='contains NaN') d.why=r.why;
    if(!d.ok) d.sourceLine=r.line;
  });
  p.format = 'vdv'; p.adjustment = settings.adjustment;
  return p;
}
// Reads either processed export. Adjustment evidence for the gTILT template keeps its existing check.
async function readArrayFile(text, name, files) {
  const sidecars=files.filter(f=>f.name.toLowerCase()==='saa_export_info.txt');
  if(sidecars.some(f=>f.size>=1e6)) throw Error('Export settings file too large to verify.');
  const infos=await Promise.all(sidecars.map(f=>f.text()));
  if (looksLikeVdv(text)) return vdvAtlas(text,name,infos);
  const p = parseAtlas3(text);
  if(infos.length) {
    const serial=saaSerialOf(name);
    const matches=[...new Set(infos.filter(t=>t.split(/\r?\n/).some(l=>l.trim()==='SAA Sernums: '+serial)&&t.includes('_XYZ_metr_X1Y1Z1_')))];
    const fail=reason=>{throw Error('Array import held: '+reason);};
    if(!serial||matches.length!==1) fail('select one matching gTILT export settings file.');
    if(!/^\s*_XYZ_metr_X1Y1Z1_/m.test(matches[0]))fail('check the gTILT template.');
    const cyclical=arraySettings(matches[0],serial,fail);
    if(p.datasets.some(d=>d.ref!==1)) fail('reference disagrees with FAR settings.');
    p.declaredAdjustment=cyclical?'cyclical':'unadjusted';
    p.orientationVerified=true;
  }
  p.adjustment = await atlasEvidence(p, name, files);
  if(p.declaredAdjustment && p.adjustment!=='unknown' && p.adjustment!==p.declaredAdjustment)
    throw Error('Array import held: processed coordinates disagree with the declared adjustment.');
  return p;
}
if (typeof module !== 'undefined') module.exports = { looksLikeVdv, parseVdv, compareVdv, screenVdv, vdvAtlas, readArrayFile };
