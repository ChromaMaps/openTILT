
const RST_METRIC_INSTRUMENT = 25000;
const RST_METRIC_SENSITIVITY = RST_METRIC_INSTRUMENT / 2; // K × sin(30°), applied once
const SAA_C_DEFAULT = 12500;   // GTILT Plus convention for SAA data: 12500 units for a 30 degree tilt
const HEAD_LINES = 13;
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function bytesToText(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; }
function textToBytes(s) { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; }

/* survey time: subheader line 2 (start time). Older GTILT/DM2PC sets leave it blank and put the time in line 3 (finish time).
   Text that is not a plain hhmm number (e.g. "9:9:") counts as no time. */
function startMinute(value) {
  const raw=String(value??'').trim(), colon=/^(\d{1,2}):(\d{1,2}):?$/.exec(raw);
  const n=colon ? +colon[1]*100 + +colon[2] : /^\d{1,4}$/.test(raw) ? +raw : NaN;
  return n<2400 && n%100<60 ? String(n).padStart(4,'0') : '';
}
function surveyTime(s) { return startMinute(s.head[1]); }
function fieldStamp(input) {
  const parts=String(input).trim().split(/\s+/), date=parts[0], time=startMinute(parts[1]);
  if(parts.length!==2 || !time || !surveyWhen({head:[date,time]}))return null;
  return [date,time];
}
function surveyWhen(s) {
  const d = (s.head[0] || '').trim();
  if (!/^\d{8}$/.test(d)) return null;
  const m = +d.slice(0, 2), day = +d.slice(2, 4), y = +d.slice(4);
  const dt = new Date(y, m - 1, day);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== day) return null;
  const t = parseInt(surveyTime(s) || '1200', 10);
  if (!isNaN(t) && t % 100 < 60 && t < 2400) {
    const hh = Math.floor(t / 100), mm = t % 100;
    dt.setHours(hh, mm, Number(atlasTime(s).slice(-2)));
    /* daylight-saving gap (e.g. 02:00-02:59 on the spring-forward day): that wall time does not exist locally and JS would
       move it an hour on, onto real readings. SAA loggers often keep standard time, so such readings are real: place them
       in the last minute before the gap, in order, so they stay distinct. Labels are built from the stored text, not from this. */
    if (dt.getHours() !== hh && dt.getDate() === day) { const g = new Date(y, m - 1, day, hh - 1, 59, 0); g.setSeconds(Math.min(59, mm)); return g; }
  }
  return dt;
}
const pad2 = n => String(n).padStart(2, '0');
function surveyShort(s) { const w = surveyWhen(s); return w ? `${w.getDate()} ${MONTHS[w.getMonth()]} ${w.getFullYear()}` : `invalid date '${s.head[0].trim()}'`; }
function surveyLabel(s) { const w = surveyWhen(s); if (!w) return `[invalid date '${s.head[0].trim()}'] ${s.head[1].trim()}`; return surveyShort(s)+"  "+dtClock(s).label; }
function surveySerial(s) { return s.head.length > 5 ? s.head[5].trim() : ''; }

const holeName = h => h.header[0].trim();
const holeSite = h => h.header[3].trim();
const holeUnits = h => h.header[4].trim().toUpperCase();
const holeInterval = h => atlas500(h) ? 0.5 : parseFloat(h.header[5]);
const holeOffset = h => { const v = parseFloat(h.header[6]); return isNaN(v) && /^\s*m?\s*$/i.test(h.header[6] || '') ? 0 : v; };   // GTILT leaves it as "m" when the top offset is zero
const holeN = h => parseInt(h.header[7].trim().split(/\s+/)[0], 10);
const holeConst = h => parseFloat(h.header[11]);
const hdrElev = h => { const m = /^\s*(-?\d+(?:\.\d+)?)\s*m?\s*$/i.exec(h.header[9] || ''); return m ? m[1] : ''; };   // GTILT header line 10: reference elevation, e.g. "100.000m"
const holeK = h => holeInterval(h) * 1000 / (4 * holeConst(h));   // mm per count of (A+ - A-)

function isDataLine(l) { const t = l.trim().split(/\s+/); return t.length === 4 && t.every(x => /^-?\d+$/.test(x)); }


const isMarkLine = l => l !== undefined && l.trim().length <= 1 && !isDataLine(l);
const looksLikeDate = l => /^\s*\d{6,8}\s*$/.test(l || '');
function readGtl(text) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(nl);
  if (lines.length < HEAD_LINES + 2 || !isMarkLine(lines[HEAD_LINES]) || !looksLikeDate(lines[HEAD_LINES + 1]))
    throw new Error('This does not look like a GTILT .gtl file (no survey after the 13 header lines).');
  const h = { header: lines.slice(0, HEAD_LINES), surveys: [], trailer: [], newline: nl, warnings: [], ranges: [], rangesDirty: false };
  if (!(holeInterval(h) > 0)) throw Error('Invalid reading interval in GTL header. Verify spacing against the field records.');
  if (!(holeN(h) > 0) || !(holeConst(h) > 0) || isNaN(holeOffset(h)))
    throw new Error('Could not read the numbers in the .gtl header.');
  let sp = lines.findIndex(l => l.startsWith('SPIRAL='));
  if (sp < 0) throw new Error('No "SPIRAL=" trailer found; the file looks truncated.');
  h.trailer = lines.slice(sp);
  /* survey starts: every "*" line, plus "T"/blank mark lines that follow the last reading of a survey and precede a date.
     Within a survey the readings are the trailing 4-number lines (as before), so odd comment lines cannot break it. */
  const n = holeN(h), marks = {}, starts = [];
  for (let i = HEAD_LINES; i < sp; i++) {
    const l = lines[i];
    if (l.trim() === '*' || (i === HEAD_LINES) || (isMarkLine(l) && looksLikeDate(lines[i + 1]) && isDataLine(lines[i - 1]))) starts.push(i);
  }
  starts.push(sp);
  for (let k = 0; k + 1 < starts.length; k++) {
    const mark = lines[starts[k]], block = lines.slice(starts[k] + 1, starts[k + 1]);
    let e = block.length; while (e > 0 && block[e - 1].trim() === '') e--;          // stray blank lines after the readings
    let j = e; while (j > 0 && isDataLine(block[j - 1])) j--;
    const s = { head: block.slice(0, j), data: block.slice(j, e).map(l => l.trim().split(/\s+/).map(Number)) };
    // Preserve unusual spacing in unedited GTL rows, including after other surveys change.
    s.sourceRows = block.slice(j, e).map((line, i) => line === fmtRow(s.data[i]) ? null : line);
    if (e < block.length) s.post = block.slice(e);
    if (mark !== '*') { s.mark = mark; const mk = mark.trim() || '(blank)'; marks[mk] = (marks[mk] || 0) + 1; }
    if (s.data.length !== n) h.warnings.push(`Survey ${surveyLabel(s)} has ${s.data.length} readings, header says ${n}.`);
    h.surveys.push(s);
  }
  if (!h.surveys.length) throw new Error('No surveys found in this .gtl file.');
  h.marks = marks;
  const declared = parseInt(lines[12].trim().split(/\s+/)[0], 10);
  const marker=h.surveys.map(s=>/^OT3 (GT500|base|top) /.exec(s.head.at(-2)||'')?.[1]).find(Boolean);
  if(marker) {
    h.atlasMode=marker;
    if(marker==='GT500' && parseFloat(h.header[5])===0.25 && holeConst(h)===12500 && holeUnits(h)==='M') h.nativeAtlas500=true;
  }
  if (declared !== h.surveys.length) h.warnings.push(`Header says ${declared} surveys but ${h.surveys.length} were found.`);
  const bad = h.surveys.filter(s => !surveyWhen(s));
  const times=new Set();
  let unknown=0, repeated=0;
  for(const survey of h.surveys) {
    if(!surveyWhen(survey))continue;
    if(!surveyTime(survey)){unknown++;continue;}
    const stamp=dtStamp(survey);
    if(times.has(stamp))repeated++;
    times.add(stamp);
  }
  if(unknown)h.warnings.push(unknown+' survey(s) with missing or invalid start times. Noon is assumed for DT. Verify before using rates.');
  if(repeated)h.warnings.push(repeated+' repeated survey start(s) retained. Review timestamps before comparing rates.');
  for (const s of bad.slice(0, 5)) h.warnings.push(`A survey has the date field '${s.head[0].trim()}' (time ${s.head[1].trim()}), which is not a valid MMDDYYYY date. Use the "Fix date" button next to it in the list.`);
  if (bad.length > 5) h.warnings.push(`...and ${bad.length - 5} more surveys with invalid dates.`);
  if (holeUnits(h) !== 'M') h.warnings.push(`Units are "${holeUnits(h)}". Only metric files have been verified.`);
  const block = spiralBlock(h);
  if (block) {
    h.spiral = block.values;
    h.warnings.push('GTL spiral angles loaded. Enable spiral correction in Corrections to apply them.');
  } else if (h.trailer[0].trim() !== 'SPIRAL=0') {
    h.warnings.push('Unrecognized spiral block preserved without applying a correction. Check the original file.');
  }
  parseTrailer(h); parseStrat(h);
  h.fileScales = h.scales ? JSON.parse(JSON.stringify(h.scales)) : null;
  h.scalesDirty = false;
  return h;
}

/* GTILT "Draw" items, kept after STRAT=N in the trailer (learned from a file GTILT saved with one line and one label):
     STRAT=1 /  2  / per item: "x1 y1 x2 y2 a b" (10-wide numbers, 3 decimals; two integers) then a text line.
   x is in plot millimetres, y on the plot's depth axis (negative depth, or elevation when the header has one).
   A label has x2 = y2 = 0 and its text; a line has empty text. The two integers are 0 in every file seen so far. */
function parseStrat(h) {
  h.gdraw = []; h.stratBad = false; h.stratAt = h.trailer.findIndex(l => /^STRAT=/.test(l));
  if (h.stratAt < 0) return;
  const flag = h.trailer[h.stratAt].trim();
  if (flag === 'STRAT=0') return;
  const count = (h.trailer[h.stratAt + 1] || '').trim(), n = Number(count);
  if (flag !== 'STRAT=1' || !/^\d+$/.test(count) || !Number.isSafeInteger(n) || !(n > 0)) { h.stratBad = true; return; }
  /* a block that does not read cleanly is never rewritten (stratBad), so GTILT's own drawings cannot be lost */
  if (h.stratAt + 1 + 2 * n >= h.trailer.length) { h.stratBad = true; return; }
  for (let k = 0, i = h.stratAt + 2; k < n && i < h.trailer.length; k++, i += 2) {
    const row=h.trailer[i], fixed=[0,10,20,30].map(j=>row.slice(j,j+10).trim());
    const v = row.length>=40 && fixed.every(x=>x && Number.isFinite(+x)) ?
      [...fixed.map(Number),Number(row.slice(43,48)),Number(row.slice(48))] : row.trim().split(/\s+/).map(Number);
    const placement=row.length>=43 ? row.slice(42,43).trim().toUpperCase() : '';
    if (v.length < 4 || v.slice(0, 4).some(x=>!Number.isFinite(x))) { h.gdraw = []; h.stratBad = true; return; }
    h.gdraw.push({ placement, x1: v[0], y1: v[1], x2: v[2], y2: v[3], a: v[4] || 0, b: v[5] || 0, text: h.trailer[i + 1] || '', raw: h.trailer[i] + '\n' + (h.trailer[i + 1] || '') });
  }
}
const gnum = v => (+v).toFixed(3).padStart(10);
const gdrawLine = d => `${gnum(d.x1)}${gnum(d.y1)}${gnum(d.x2)}${gnum(d.y2)}  ${d.placement||' '}${String(d.a | 0).padStart(5)}${String(d.b | 0).padStart(3)}`;
const gdrawKey = d => d.raw || gdrawLine(d) + '\n' + (d.text || '');
function fmtRow(r) { return r.map(v => v < 0 ? String(v) : ' ' + v).join(' ') + ' '; }
function fmtNum(x) { let s = String(x); if (s.startsWith('0.')) s = s.slice(1); else if (s.startsWith('-0.')) s = '-' + s.slice(2); return s.startsWith('-') ? s : ' ' + s; }
// gTILT Plus 3.72 writes twelve subheader lines and one cumulative angle per station.
function spiralBlock(h) {
  const t = h.trailer;
  if (t[0].trim() !== 'SPIRAL=1' || t[6]?.trim().toUpperCase() !== 'SPIRAL') return null;
  let end = 13;
  while (end < t.length && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(t[end].trim()) && end < 13 + holeN(h)) end++;
  if (end !== 13 + holeN(h) || !t[end]?.trim()) return null;
  const values = t.slice(13,end).map(Number);
  return values.every(Number.isFinite) ? {values,end} : null;
}
function valueLineIdx(h) {
  const idx = [];
  const block = spiralBlock(h);
  if (!block && h.trailer[0].trim() !== 'SPIRAL=0') return idx;
  // Native scales occupy fixed slots. Blank AP scales and extra plot fields are legal.
  const start = block ? block.end+1 : 2;
  if (/^STRAT=/.test(h.trailer[start+24] || '') || (h.trailer[start+24]==='' && /^STRAT=/.test(h.trailer[start+25] || '')))
    return [0,1,4,5,8,9,12,13,14,15,16,17,18,19].map(i=>start+i);
  for (let i = start; i < h.trailer.length; i++) { const t = h.trailer[i].trim(); if (t.startsWith('STRAT')) break; if (t !== '') idx.push(i); }
  return idx;
}

/* Trailer values (14 non-blank lines after SPIRAL=/name): CD A,B | ID A,B | AP A,B | DT range tops x3 | DT range bottoms x3 | DT y max,min */
function parseTrailer(h) {
  const idx = valueLineIdx(h);
  h.scales = null; h.ranges = [];
  if (idx.length !== 14) return;
  const v = idx.map(i => Number.isFinite(parseFloat(h.trailer[i])) ? parseFloat(h.trailer[i]) : null);
  h.scales = { cd: [v[0], v[1]], id: [v[2], v[3]], ap: [v[4], v[5]], dty: [v[12], v[13]] };
  for (let i = 0; i < 3; i++) if (v[9+i] !== null && v[6+i] !== null && Math.abs(v[9 + i] - v[6 + i]) > 1e-9) h.ranges.push([v[6 + i], v[9 + i]]);
}
function writeGtl(h) {
  const trailer = h.trailer.slice();
  const idx = valueLineIdx(h);
  if (idx.length === 14) {
    if (h.rangesDirty) {
      const rs = h.ranges.slice(0, 3); while (rs.length < 3) rs.push([0.1, 0.1]);
      const vals = rs.map(r => r[0]).concat(rs.map(r => r[1]));
      for (let i = 0; i < 6; i++) trailer[idx[6 + i]] = fmtNum(vals[i]);
    }
    if (h.scalesDirty && h.fileScales) {
      const f = h.fileScales, vals = [f.cd[0], f.cd[1], f.id[0], f.id[1], f.ap[0], f.ap[1]];
      for (let i = 0; i < 6; i++) if (Number.isFinite(vals[i])) trailer[idx[i]] = fmtNum(vals[i]);
      for(let j=0;j<2;j++) if(Number.isFinite(f.dty[j])) trailer[idx[12+j]] = fmtNum(f.dty[j]);
    }
  }
  const original = spiralBlock(h);
  if (h.spiral) {
    if (h.spiral.length !== holeN(h) || !h.spiral.every(Number.isFinite))
      throw Error('Check spiral angles against the number of readings before saving.');
    if (!original && trailer[0].trim() !== 'SPIRAL=0') throw Error('Cannot replace an unrecognized spiral block.');
    if (!original || h.spiral.some((v,i)=>v!==original.values[i])) {
      const meta = original ? trailer.slice(1,13) : [h.surveys[0].head[0],'',h.surveys[0].head[1],'','','SPIRAL','','','','','',''];
      trailer.splice(0,original ? original.end : 1,'SPIRAL=1',...meta,...h.spiral.map(v=>' '+v));
    }
  } else if (original && h.spiral === null) trailer.splice(0,original.end,'SPIRAL=0');
  const header = h.header.slice();
  if (h.surveys.length && holeN(h) !== h.surveys[0].data.length && h.surveys.every(x => x.data.length === h.surveys[0].data.length)) header[7] = header[7].replace(/^\s*\d+/, ' ' + h.surveys[0].data.length);
  if (parseInt(header[12].trim(), 10) !== h.surveys.length) header[12] = ' ' + h.surveys.length + ' ';
  const out = header.slice();
  for (const s of h.surveys) { out.push(s.mark !== undefined ? s.mark : '*'); out.push(...s.head); s.data.forEach((r, i) => {
    const line = s.sourceRows && s.sourceRows[i];
    out.push(line && isDataLine(line) && r.length === 4 && line.trim().split(/\s+/).every((v,k) => Number(v) === r[k]) ? line : fmtRow(r));
  }); if (s.post) out.push(...s.post); }
  /* drawings to write (set by the app when geology is saved for GTILT); otherwise the STRAT block is written back as read */
  const stratStart = trailer.findIndex(l=>/^STRAT=/.test(l));
  const firstScale = trailer[0].trim()==='SPIRAL=0' ? 2 : trailer[6]?.trim()==='SPIRAL' ? 14+holeN(h) : -1;
  // Repair the extra blank slot in early openTILT files when exporting drawings.
  if (firstScale>=0 && stratStart===firstScale+25 && trailer[stratStart-1]==='' &&
      (h.stratOut || h.gdraw?.length)) trailer.splice(stratStart-1,1);
  if (h.stratOut) {
    if(h.stratBad) throw Error('Cannot replace an unreadable drawing block.');
    const at = trailer.findIndex(l => /^STRAT=/.test(l)), tail = [];
    if (h.stratOut.length) { tail.push('STRAT=1', ' ' + h.stratOut.length + ' '); for (const d of h.stratOut) { const r = (d.raw || (gdrawLine(d) + '\n' + (d.text || ''))).split('\n'); tail.push(r[0], r[1] || ''); } }
    else tail.push('STRAT=0');
    tail.push('');
    if (at >= 0) {
      const count = trailer[at].trim()==='STRAT=0' ? 1 : 2 + 2*Number(trailer[at+1]);
      if (!Number.isInteger(count) || count<1 || at+count>trailer.length) throw Error('Check drawing block length.');
      if (at+count<trailer.length) tail.pop();
      trailer.splice(at,count,...tail);
    } else { if (trailer[trailer.length - 1] === '') trailer.pop(); trailer.push(...tail); }
  }
  out.push(...trailer);
  return out.join(h.newline);
}

/* ---- importers: RST .rpp and .csv ---- */
function readRpp(text) {
  const lines = text.split(/\r?\n/);
  const meta = {}, rows = []; let pending = null;
  const A = /^\s*([+-]?\d+(?:\.\d+)?)\s+A0\s+([+-]?\d+)\s+B0\s+([+-]?\d+)\s*$/, B = /^\s*A180\s+([+-]?\d+)\s+B180\s+([+-]?\d+)\s*$/;
  for (const ln of lines) {
    let m = A.exec(ln);
    if (m) { pending = [parseFloat(m[1]), +m[2], +m[3]]; continue; }
    m = B.exec(ln);
    if (m && pending) { rows.push([Math.abs(pending[0]), pending[1], +m[1], pending[2], +m[2]]); pending = null; continue; }
    const e = ln.indexOf('=');
    if (e > 0) meta[ln.slice(0, e).trim().toUpperCase()] = ln.slice(e + 1).trim();
  }
  if (!rows.length) throw new Error('No readings found. Is this an RST .rpp file?');
  rows.sort((a, b) => a[0] - b[0]);
  const raw = rows.map(r => r.slice(1));
  // Preserve source counts until a destination log supplies the storage convention.
  const data = raw.map(r => r.slice());
  const warnings = [];
  for (const k of ['ROTATIONAL CORR A', 'ROTATIONAL CORR B'])
    if (Math.abs(parseFloat(meta[k] || '0')) > 0) warnings.push(k + ' is ' + meta[k] + '; this app does not apply it.');
  const sensitivity = ['A','B'].map(axis => meta['SENSITIVITY FACTOR ' + axis] || null);
  const [a,b] = sensitivity;
  if (!a || !b || ![a,b].every(v => Number(v) === 12500))
    warnings.push('Check RPP sensitivity A ' + (a || 'missing') + ', B ' + (b || 'missing') + '. No automatic calibration correction. Review Probe sensitivity.');
  let date = '', time = '';
  const m = /^(\d{1,2}):(\d{1,2}):[0-5]\d\s+(\d+)\s+(\w+)\s+(\d{4})/.exec(meta['TIME'] || '');
  if (m) { const mi = MONTHS.findIndex(x => x.toLowerCase() === m[4].slice(0, 3).toLowerCase()); if (mi >= 0) { date = pad2(mi + 1) + pad2(+m[3]) + m[5]; time = startMinute(m[1]+":"+m[2]); } }
  return { data, raw, kind: 'rpp', instrumentConstant: Number(meta['INSTR CONST']) || null, sensitivity, date, time, serial: (meta['PROBE SER #'] || '').trim(), holeId: (meta['HOLE #'] || '').trim(), site: (meta['PROJECT'] || '').trim(), warnings };
}
function readRstCsv(text) {
  const lines = text.split(/\r?\n/);
  let date = '', time = '', serial = '', reel = '', holeId = '', site = '', interval = NaN, units = '', depthUnits = ''; const rows = [], warnings = []; let inData = false;
  for (const ln of lines) {
    const p = ln.split(',').map(x => x.trim());
    if (!p[0]) continue;
    if (/^File Type$/i.test(p[0]) && /spiral/i.test(p[1] || '')) throw new Error('This is an RST spiral (probe twist) survey, not inclinometer readings, so it cannot be added as a survey. Use a validated GTL spiral block or enter cumulative angles in Corrections.');
    if (/^Depth$/i.test(p[0]) && p.length >= 5 && /face/i.test(p[1])) {
      if (p.slice(1,5).join(',').replace(/\s/g,'').toLowerCase() !== 'facea+,facea-,faceb+,faceb-') throw new Error('Unexpected CSV face order. Expected A+, A-, B+, B-.');
      inData = true; continue;
    }
    if (inData) {
      const v = p.slice(0,5).map(t => t === '' ? NaN : Number(t));
      if (v.length !== 5 || !v.every(Number.isFinite)) throw new Error('Incomplete or invalid CSV reading. Check all four faces.');
      rows.push([Math.abs(v[0]), ...v.slice(1)]); continue;
    }
    if (p[0].startsWith('Reading Date') && p.length >= 3) {
      const d = p[1].split('/'), t = p[2].split(':');
      if (d.length === 3 && t.length >= 2) { date = pad2(+d[0]) + pad2(+d[1]) + d[2]; time = t.length===2 || (t.length===3 && /^[0-5]\d$/.test(t[2])) ? startMinute(t[0]+":"+t[1]) : ""; }
    } else if (p[0].startsWith('Probe Serial')) serial = (p[1] || '').slice(0, 6);   // GTILT keeps the first 6 characters
    else if (p[0].startsWith('Reel Serial')) reel = (p[1] || '').slice(0, 6);
    else if (/^Borehole/i.test(p[0]) && p[1]) holeId = p[1];
    else if (/^Site/i.test(p[0]) && p[1]) site = p[1];
    else if (/^Interval$/i.test(p[0])) interval = parseFloat(p[1]);
    else if (/^Depth Units$/i.test(p[0])) depthUnits = (p[1] || '').toLowerCase();
    else if (/^Reading Units$/i.test(p[0])) units = (p[1] || '').toLowerCase();
    else if (p[0].startsWith('Offset Correction') && Math.abs(parseFloat(p[1])) > 0) warnings.push(`Offset Correction is ${p[1]}; this app does not apply it.`);
  }
  if (!rows.length) throw new Error('No readings found. Is this an RST .csv file?');
  rows.sort((a, b) => a[0] - b[0]);
  const raw = rows.map(r => r.slice(1));
  const metric = u => /^(m|meters?|metres?)$/.test(u);
  if (!metric(units) || !metric(depthUnits)) throw new Error('Expected metric depth and reading units. Export an RST displacement CSV in metres.');
  if (!Number.isFinite(interval) || !(interval > 0)) throw new Error('Missing or invalid CSV interval.');
  const depths = rows.map(r => r[0]);
  if (depths.some((d,i) => i && Math.abs(d-depths[i-1]-interval) > 1e-6)) throw new Error('Missing, duplicate or irregular CSV depths.');
  const data = raw.map(r => r.slice());
  return { data, raw, kind: 'csv', depths, interval, units, date, time, serial, reel, holeId, site, warnings };
}

function newMetricCsvLog(imp, name) {
  if (imp.kind !== 'csv' || imp.interval !== 0.5 || !(imp.depths[0]>0))
    throw new Error('New metric logs require a positive first depth and 0.5 m spacing. Open a matching GTL for other setups.');
  const h = newHoleFromSaa(name,imp.raw.length,500,RST_METRIC_SENSITIVITY,imp.site);
  h.header[2] = 'RST digital inclinometer';
  if (imp.depths[0] !== imp.interval) h.firstDepth = imp.depths[0];
  return h;
}
function reviewSensitivity(h) {
  return holeUnits(h) === 'M' && !isSaaHole(h) && holeConst(h) === RST_METRIC_INSTRUMENT;
}
function scaleImport(h, imp) {
  if (!imp.raw || !imp.kind) return imp.data;
  if (reviewSensitivity(h)) {
    const factors = imp.kind === 'rpp' ? {compensate:2, unchanged:1, historical:4} : {native:10000, metric:2*holeConst(h)/imp.interval};
    const factor = factors[imp.countMode];
    if (!Number.isFinite(factor) || holeInterval(h)!==0.5 ||
        (imp.kind==='rpp' && imp.instrumentConstant!==25000))
      throw Error('Verify the 25,000 sensitivity and select an import scale for a 0.5 m log. RPP requires instrument constant 25,000.');
    return imp.raw.map(row=>row.map(v=>Math.round(v*factor)));
  }
  const C = holeConst(h), L = holeInterval(h);
  if (imp.kind === 'rpp') {
    // Storage conversion is independent of the RPP sensitivity fields.
    const factor = C === 12500 && L === 0.5 && holeUnits(h) === 'M' ? 1 : 2 * C / 12500;
    return imp.raw.map(r => r.map(v => Math.round(v * factor)));
  }
  const Lf = imp.interval > 0 ? imp.interval : L;
  return imp.raw.map(r => r.map(v => Math.round(v * 2 * C / Lf)));
}
function addImported(h, imp, date, time, name) {
  if(imp.kind==='csv'||imp.kind==='rpp'){
    const stamp=fieldStamp(date+' '+time);
    if(!stamp)throw Error('Check the survey date and start time (MMDDYYYY HHMM).');
    [date,time]=stamp;
    if(hasStamp(h,date,time))throw Error('Start time already exists. Compare the readings before importing.');
  }
  if (imp.raw && imp.kind) {
    if (reviewSensitivity(h) && imp.warnings) imp.warnings.push('Review sensitivity 25,000. Import scale choice: '+(imp.countMode || 'none'));
    if (imp.kind === 'rpp' && imp.warnings) {
      const known = holeUnits(h) === 'M' && holeInterval(h) === 0.5 && [12500,25000].includes(holeConst(h));
      if (!known) imp.warnings.push('Unverified RPP storage convention. Compare counts in gTILT before using this survey.');
    }
    if (imp.kind === 'csv' && (holeUnits(h) !== 'M' || isSaaHole(h))) throw new Error('CSV requires a metric inclinometer log.');
    if (imp.kind === 'csv' && imp.depths && Math.abs(imp.depths[0]-firstReading(h)) > 1e-6)
      throw new Error('CSV first depth differs from the shallowest reading in Main header. Review the depth reference.');
    if (imp.kind === 'csv' && imp.interval > 0 && Math.abs(imp.interval - holeInterval(h)) > 1e-6)
      throw new Error(`${name} has a ${imp.interval} m reading interval but this hole uses ${holeInterval(h)} m.`);
    imp = Object.assign({}, imp, { data: scaleImport(h, imp) });
  }
  if (imp.raw && imp.kind === 'csv' && imp.data.length > holeN(h) && imp.data.length - holeN(h) <= 4) {
    // Keep top readings when trimming extra rows.
    const extra = imp.data.length - holeN(h);
    imp = Object.assign({}, imp, { data: imp.data.slice(0, holeN(h)) });
    if (imp.warnings) imp.warnings.push(`${extra} extra reading${extra > 1 ? 's' : ''} at the bottom of the file ${extra > 1 ? 'were' : 'was'} left out (this hole has ${holeN(h)}), as GTILT does.`);
  }
  if (imp.data.length !== holeN(h)) throw new Error(`${name} has ${imp.data.length} readings but this hole has ${holeN(h)}.`);
  if (imp.raw && imp.kind && imp.warnings && h.surveys.length) {
    // guard against a wrong conversion factor: compare the face sums with the latest survey
    const prev = h.surveys[h.surveys.length - 1].data, med = a => { a = a.filter(x => x > 0).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
    const m0 = med(prev.map(r => Math.abs(r[0] - r[1]) + Math.abs(r[2] - r[3]))), m1 = med(imp.data.map(r => Math.abs(r[0] - r[1]) + Math.abs(r[2] - r[3])));
    if (m0 > 0 && m1 > 0 && (m1 / m0 > 1.6 || m1 / m0 < 0.62)) imp.warnings.push(`The readings are about ${(m1 / m0).toFixed(1)}× the size of the previous survey's. Check the probe, the file type and the hole constant (${holeConst(h)}) before using this survey.`);
  }
  const tpl = h.surveys.length ? h.surveys[h.surveys.length - 1].head : null;
  // .csv: a clean header like GTILT writes (date, time, probe, reel); other kinds copy the last survey's header as before
  const head = imp.kind === 'atlas' ? new Array(14).fill('') : imp.kind === 'csv' ? new Array(tpl && tpl.length >= 8 ? tpl.length : 14).fill('')
    : tpl ? tpl.slice() : ['', '', '', '', '', '', '', '', '', '', '', 'CN', '', ''];
  const s = { head, data: imp.data };
  if (imp.kind === 'rpp') {
    if (head.length < 8) throw new Error('Survey header is too short for a safe RPP import.');
    if (head[CORR_FIELD.idx].trim() && imp.warnings) imp.warnings.push('Prior survey corrections were not inherited. Review the new survey separately.');
    head[CORR_FIELD.idx] = '';
    head[5] = imp.serial || '';
    s.sensitivity = imp.sensitivity || null;
  }
  s.head[0] = date; s.head[1] = time;
  if (s.head.length > 5 && imp.serial) s.head[5] = imp.serial;
  if (imp.kind === 'csv' && s.head.length > 6) s.head[6] = imp.reel || '';
  if (imp.desc && s.head.length > 12) s.head[s.head.length - 2] = imp.desc;
  s.head[s.head.length - 1] = 'This set imported from ' + name + (imp.countMode && reviewSensitivity(h) ? ' [' + imp.countMode + ']' : '');
  h.surveys.push(s);
  return s;
}

/* ---- Measurand SAA data (SAASuite "Atlas_3" .dat files) ----
   Each dataset: "YYYY-MM-DD hh:mm:ss",index,segment_mm,flag, then x,y,z (mm,mm,m) for every point of the
   string. Conversion follows Mitre's note "Importing Measurand SAA data into Gtilt Plus": the difference in
   x (or y) between neighbouring points is the tilt of one segment, stored as an A0/A180 (B0/B180) pair,
   using 12500 units for a 30 degree tilt unless the hole already has its own constant. */
const SAA_RAW_MSG = 'This is raw datalogger output (a Campbell TOA5 table of accelerometer counts), not SAA coordinates. ' +
  'It has to be processed in Measurand SAASuite first (which needs that array\'s calibration file) and exported as an ' +
  'Atlas_3 .dat file. That processed file is what openTILT imports.';
const stripBom = t => t.replace(/^(\ufeff|\u00ef\u00bb\u00bf)/, '');   // UTF-8 byte-order mark (read as text or as bytes)
const looksLikeAtlas3 = text => /^\s*"\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}"\s*,/.test(stripBom(text.slice(0, 300)));
const looksLikeRawSaa = text => { const h = text.slice(0, 1500); return /^\s*"?TOA5/.test(h) || /ACC_VALUES/.test(h); };

// The Classic Atlas_3 profile is deliberately narrow. Do not infer it from a first depth alone.
// Only uncompressed little-endian MAT v5 Cartesian exports. Unknown layouts fail closed.
function atlasMat(buffer) {
  const view=new DataView(buffer), result=Object.create(null), u=i=>view.getUint32(i,true);
  const check=ok=>{if(!ok) throw Error('Unsupported processed reference');};
  check(view.getUint16(126,true)===0x4d49);
  let pos=128;
  function tag(limit) {
    const code=u(pos), small=code>>>16, n=small||u(pos+4), start=pos+(small?4:8);
    pos+=small?8:8+8*Math.ceil(n/8);
    check((!small||n<=4)&&pos<=limit);
    return new Uint8Array(buffer,start,n);
  }
  const str=a=>new TextDecoder().decode(a).split('\0')[0];
  function load(limit,level) {
    check(level<12 && u(pos)===14);
    const end=pos+8+u(pos+4);
    check(end<=limit);
    pos+=8;
    const type=tag(end)[0], dims=tag(end);
    check(dims.length>=8);
    const count=u(dims.byteOffset)*u(dims.byteOffset+4), key=str(tag(end));
    let v;
    if(type===1) {
      check(count<=4096);
      v=Array.from({length:count},()=>load(end,level+1));
    } else if(type===2) {
      check(count===1);
      const step=u(tag(end).byteOffset), names=tag(end);
      check(step>0 && names.length%step===0 && names.length/step<4096);
      v=Object.create(null);
      for(let j=0;j<names.length;j+=step)v[str(names.subarray(j,j+step))]=load(end,level+1);
    } else if(count) {
      const bytes=tag(end);
      if(type===6) {
        check(bytes.length===8*count);
        v=new Float64Array(buffer,bytes.byteOffset,count);
      } else v=bytes;
    }
    pos=end;
    if(!level)result[key]=v;
    return v;
  }
  while(pos<buffer.byteLength)load(buffer.byteLength,0);
  return result;
}
const atlasSidecars=['saa_export_info.txt','saacr_raw2data_processing.log','arrayadjustmentssaa.mat',
  'multi_saa_allcart.mat','multi_saa_allcart_no_adjustments.mat'];
async function atlasEvidence(p,name,files) {
  const serial=saaSerialOf(name);
  if(!serial || !atlasProfile(p))return 'unknown';
  try {
    const refs=atlasSidecars.map(n=>files.filter(f=>f.name.toLowerCase()===n));
    if(refs.some(a=>a.length!==1||a[0].size>128*1024*1024))return 'unknown';
    const [a,b,c,d,e]=refs.map(r=>r[0]), info=await a.text(), log=await b.text();
    const flags=atlasMat(await c.arrayBuffer()).corrections;
    if(!info.split(/\r?\n/).some(l=>l.trim()==='SAA Sernums: '+serial) ||
       !/Reference = FAR: 1\b/.test(info) || !/Vertical: 1\b/.test(info) ||
       !/Azimuth Offset: 0\r?$/m.test(info) || !info.includes('_XYZ_metr_X1Y1Z1_') ||
       !/Cyclical Installation SET:\s*True/i.test(info) || flags.cyclical_enabled[0]!==1 ||
       flags.cyclical_set[0]!==1 || !/Applying cyclical adjustment/i.test(log))return 'unknown';
    async function match(f) {
      const m=atlasMat(await f.arrayBuffer()).ArrayCartesian[0].cart_data, n=p.datasets.length;
      if(m.ms.length!==n || !['x','y','z'].every(k=>m[k].length===n*p.npoints))return false;
      return p.datasets.every((r,i)=>m.ms[i]===Date.parse(r.stamp.replace(' ','T')+'Z')-Date.UTC(1980,0,1) &&
        ['x','y','z'].every(k=>r[k]?.length===p.npoints && r[k].every((v,j)=>
          Math.abs(v-m[k][i+j*n]/(k==='z'?1000:1))<=0.000005001)));
    }
    const adjusted=await match(d), original=await match(e);
    return adjusted===original?'unknown':adjusted?'cyclical':'unadjusted';
  } catch { return 'unknown'; }
}

function atlas500(h) {
  return h?.nativeAtlas500===true;
}
function atlasTime(s) {
  const t=s.atlas?.stamp || (s.head.at(-2)||'').trim().match(/^OT3(?: GT500| top| base)? (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)$/)?.[1];
  if (!t || !/^\d{4}-\d\d-\d\d \d\d:\d\d:[0-5]\d$/.test(t)) return '';
  return t.slice(5,7)+t.slice(8,10)+t.slice(0,4)===s.head[0].trim() &&
    t.slice(11,13)+t.slice(14,16)===s.head[1].trim().padStart(4,'0') ? t : '';
}
function atlasFaces(d) {
  const even = x => { const lo=Math.floor(x); return x-lo===0.5 ? lo+Math.abs(lo%2) : Math.round(x); };
  function pair(a,b,sign) {
    const net=even(sign*100*(Math.fround(a)-Math.fround(b)));
    const back=-even(net/2);
    return [net+back||0,back||0];
  }
  return d.x.slice(1).map((_,i)=>{
    const j=d.x.length-1-i;
    return [...pair(d.x[j],d.x[j-1],1), ...pair(d.y[j],d.y[j-1],-1)];
  });
}
function atlasProfile(p) {
  return p.segMm===500 && p.datasets.every(d=>d.ref===1 && d.seg===500 &&
    (!d.ok || (d.x[0]===0 && d.y[0]===0 && d.z[0]===0 && d.z.every((z,i)=>!i||z>d.z[i-1])))) ? 'GT500' : '';
}
function atlasLog(name,p,mode) {
  const h=newHoleFromSaa(fileStem(name),p.npoints-1,p.segMm,SAA_C_DEFAULT,'Measurand SAA');
  if (mode==='GT500') {
    if(!atlasProfile(p)) throw Error('Classic requires a FAR reference and 500 mm segments.');
    h.header[2]='';
    h.nativeAtlas500=true;
    h.header[5]='0.25';
  }
  h.atlasMode=mode;
  return h;
}
function sameAtlas(a,b) {
  // A VDV frame is rebuilt from rounded steps. Against the other export, compare each step at printed precision.
  if ((a.format||'')!==(b.format||'')) {
    const near=k=>a[k]?.length===b[k]?.length && b[k].every((v,i)=>!i || Math.abs((v-b[k][i-1])-(a[k][i]-a[k][i-1]))<=0.000015001);
    return a.ref===b.ref && a.seg===b.seg && near('x') && near('y') && a.z?.length===b.z?.length && b.z.every((v,i)=>Math.abs(v-a.z[i])<=0.000010001);
  }
  return a.ref===b.ref && a.seg===b.seg && ['x','y','z'].every(k=>a[k]?.length===b[k].length && b[k].every((v,i)=>a[k][i]===v));
}
// Compare Classic positions in integer hundredths of a millimetre. A change of
// baseline subtracts two rounding errors, so a one-count match is not a bound.
function atlasRounding(pairs,baseline) {
  if(!pairs.length)return null;
  const ref=pairs.find(r=>r.stamp===baseline)||pairs.reduce((a,b)=>a.stamp<b.stamp?a:b);
  const low=[],high=[],flags=new Map(),peaks=new Map();
  let span=0,peak=0,changed=0,worst=null;
  for(const row of pairs){
    let ax=0,ay=0,bx=0,by=0,u=0,v=0,w=0,z=0,max=0,point=null;
    for(let j=row.a.length-1;j>=0;j--){
      const net=(r,k)=>r[j][k]-r[j][k+1];
      ax+=net(row.a,0);ay+=net(row.a,2);bx+=net(row.b,0);by+=net(row.b,2);
      u+=net(ref.a,0);v+=net(ref.a,2);w+=net(ref.b,0);z+=net(ref.b,2);
      const dx=ax-bx,dy=ay-by;
      for(const [k,e] of [[2*j,dx],[2*j+1,dy]]){
        if(!low[k]||e<low[k].e)low[k]={e,stamp:row.stamp};
        if(!high[k]||e>high[k].e)high[k]={e,stamp:row.stamp};
        if(high[k].e-low[k].e>span){
          span=high[k].e-low[k].e;
          worst={axis:k%2?'B':'A',depth:j/2,times:[low[k].stamp,high[k].stamp].sort()};
        }
      }
      const compare=(axis,stored,incoming)=>{
        const error=Math.abs(stored-incoming);
        if(error>max){
          max=error;
          point={axis,depth:j/2,stored:stored/100,incoming:incoming/100};
        }
      };
      compare('A',ax-u,bx-w);
      compare('B',ay-v,by-z);
      compare('resultant',Math.hypot(ax-u,ay-v),Math.hypot(bx-w,by-z));
    }
    if(max>1e-8){changed++;peaks.set(row.index,point);}
    if(max>1+1e-8)flags.set(row.index,max/100);
    peak=Math.max(peak,max);
  }
  return {baseline:ref.stamp,fallback:ref.stamp!==baseline,count:pairs.length,changed,span:span/100,peak:peak/100,flags,peaks,worst};
}
// Retain the actual face values for human reconciliation. Even a one-count
// difference could be an edit when only a GTL remains.
function atlasFaceChanges(saved,incoming) {
  const changes=[];
  saved.forEach((row,j)=>{
    for(const k of [0,2]){
      const next=incoming[j];
      if(row[k]===next[k]&&row[k+1]===next[k+1])continue;
      changes.push({axis:k?'B':'A',depth:j/2+0.25,stored:row.slice(k,k+2),incoming:next.slice(k,k+2)});
    }
  });
  return changes;
}
function atlasPlan(h,p,name,mode,baseline) {
  const pairs=[],countOnly=new Set(),faceChanges=new Map(),ambiguous=new Set();
  const serial=saaSerialOf(name), exact=new Map(), minutes=new Set(), unknownDays=new Set(), fresh=[], conflicts=[], duplicates=[];
  if (!['GT500','top','base'].includes(mode) || (mode==='GT500' && !atlasProfile(p))) throw Error('Confirm an import convention for this array.');
  if (h) {
    if (!isSaaHole(h) || atlas500(h)!==(mode==='GT500') || (h.atlasMode && h.atlasMode!==mode) ||
        holeUnits(h)!=='M' || holeN(h)!==p.npoints-1 || Math.abs(holeInterval(h)*1000-p.segMm)>0.001 ||
        holeConst(h)!==12500) throw Error('Incompatible array, mapping, spacing or sensitivity. Open a separate log.');
    const ids=new Set(h.surveys.map(s=>/^SAA(\d+)$/i.exec((s.head[5]||'').trim())?.[1]).filter(Boolean));
    if (/^\d{5,7}$/.test(holeName(h))) ids.add(holeName(h));
    if (serial && ids.size && (ids.size!==1 || !ids.has(serial))) throw Error('Array serial mismatch.');
    for (const s of h.surveys) {
      const t=atlasTime(s);
      if (t) {
        if(exact.has(t))ambiguous.add(t);
        exact.set(t,s);
      }
      else if(surveyTime(s)) minutes.add(s.head[0].trim()+surveyTime(s));
      else unknownDays.add(s.head[0].trim());
    }
  }
  p.datasets.forEach((d,i)=>{
    if(!d.ok)return;
    const prev=exact.get(d.stamp), st=saaStamp(d);
    if(ambiguous.has(d.stamp)){conflicts.push(i);return;}
    if(prev) {
      const cross=prev.atlas && (prev.atlas.format||'')!==(d.format||'');
      const rows=atlasRows(cross?prev.atlas:d,mode,p.segMm);
      const same=(!prev.atlas || sameAtlas(prev.atlas,d)) && JSON.stringify(prev.data)===JSON.stringify(rows);
      if(mode==='GT500' && same && cross)
        pairs.push({index:i,stamp:d.stamp,a:rows,b:atlasFaces(d)});
      if(mode==='GT500' && !same && rows.length===prev.data.length)
        faceChanges.set(i,atlasFaceChanges(prev.data,cross?atlasFaces(d):rows));
      if(mode==='GT500' && !prev.atlas && !same && rows.length===prev.data.length &&
        rows.every((r,j)=>r.every((x,k)=>Math.abs(x-prev.data[j][k])<=1) &&
          [0,2].every(k=>Math.abs(r[k]-r[k+1]-prev.data[j][k]+prev.data[j][k+1])<=1))) countOnly.add(i);
      (same?duplicates:conflicts).push(i);
    } else if(unknownDays.has(st.date)||minutes.has(st.date+st.time)) conflicts.push(i);
    else fresh.push(i);
  });
  fresh.sort((a,b)=>p.datasets[a].stamp.localeCompare(p.datasets[b].stamp));
  return {fresh,duplicates,conflicts,countOnly,faceChanges,ambiguous,rounding:atlasRounding(pairs,baseline)};
}
// Slice only eligible, previously unseen surveys. Reviews stay independent
// of the selection. Compare source clocks in UTC to avoid local DST shifts.
function atlasSelection(h,p,plan,mode='all',from='',to='') {
  if(from && to && from>to) throw Error('Start date must precede or equal end date.');
  let cutoff=-Infinity;
  const days=new Set();
  for(const s of h?.surveys||[]) {
    if(!surveyWhen(s))continue;
    const t=dtStamp(s);
    if(!Number.isFinite(t))continue;
    cutoff=Math.max(cutoff,t);
    days.add(new Date(t).toISOString().slice(0,10));
  }
  const stamp=i=>p.datasets[i].stamp;
  const later=i=>Date.parse(stamp(i).replace(' ','T')+'Z')>cutoff;
  const candidates=plan.fresh.filter(i=>{
    const day=stamp(i).slice(0,10);
    return (!from||day>=from)&&(!to||day<=to);
  });
  let indices=candidates;
  if(mode==='append') indices=candidates.filter(later);
  else if(mode==='latest') indices=candidates.slice(-1);
  else if(mode==='day') indices=candidates.filter(i=>{
    const day=stamp(i).slice(0,10);
    if(days.has(day))return false;
    days.add(day);
    return true;
  });
  else if(mode!=='all') throw Error('Unknown survey selection.');
  const newer=indices.filter(later).length;
  return {indices,newer,backfill:indices.length-newer,omitted:plan.fresh.length-indices.length,
    first:indices.length?stamp(indices[0]):'',last:indices.length?stamp(indices.at(-1)):'',
    cutoff:Number.isFinite(cutoff)?new Date(cutoff).toISOString().slice(0,19).replace('T',' '):''};
}
function atlasPending(h,p,name,plan) {
  const conflicts=new Set(plan.conflicts);
  const geometry=new Map();
  for(const d of h.atlasReview||[])if(d.violations?.length)geometry.set(d.stamp,d);
  const key=d=>JSON.stringify([d.source,d.format,d.stamp,d.why,d.adjustment,d.ref,d.seg,d.x,d.y,d.z,d.sourceLine,d.faceChanges]);
  const seen=new Set((h.atlasReview||[]).map(key)),pending=[];
  p.datasets.forEach((d,i)=>{
    if(d.ok&&!conflicts.has(i))return;
    // Paired templates can describe the same held survey. Keep the original
    // evidence when the coordinates and every failing segment agree.
    const prior=geometry.get(d.stamp);
    if(prior && prior.source===name && prior.format!==d.format && d.violations?.length &&
       prior.violations.map(v=>v.segment).join()===d.violations.map(v=>v.segment).join() &&
       sameAtlas(prior,d))return;
    const why=plan.ambiguous.has(d.stamp)?'multiple stored surveys with this timestamp':
      plan.countOnly.has(i)?'GTL-only conflict within one count. Reopen the original project to verify':
      conflicts.has(i)?'conflict with existing survey':d.why;
    const review={...d,ok:false,why,source:name,adjustment:p.adjustment||'unknown'};
    if(plan.faceChanges.has(i))review.faceChanges=plan.faceChanges.get(i);
    const id=key(review);
    if(!seen.has(id)){seen.add(id);pending.push(review);}
  });
  return pending;
}
function atlasRows(d,mode,seg) {
  return mode==='GT500'?atlasFaces(d):saaToReadings(d,12500,seg,mode==='base');
}
function applyAtlas(h,p,name,mode,indices) {
  const plan=atlasPlan(h,p,name,mode), selected=new Set(indices), serial=saaSerialOf(name);
  const added=[];
  for(const i of plan.fresh) if(selected.has(i)) {
    const d=p.datasets[i], st=saaStamp(d);
    const s=addImported(h,{kind:'atlas',data:atlasRows(d,mode,p.segMm),serial:serial?'SAA'+serial:'',
      desc:'OT3 '+mode+' '+d.stamp},st.date,st.time,name);
    s.atlas={...d,mode,source:name,adjustment:p.adjustment||'unknown'};
    added.push(s);
  }
  const pending=atlasPending(h,p,name,plan);
  if(pending.length)h.atlasReview=[...(h.atlasReview||[]),...pending];
  if(added.length) {
    h.atlasMode=mode;
    h.atlasReview ||= [];
    sortSurveys(h);
  }
  return added;
}

function parseAtlas3(text) {
  if (looksLikeRawSaa(text)) { const e = new Error(SAA_RAW_MSG); e.raw = true; throw e; }
  const recs = [];
  for (const ln of stripBom(text).split(/\r?\n/)) {
    const t = ln.trim(); if (!t) continue;
    if (t[0] === '"') recs.push(t);
    else if (recs.length) { const k = recs.length - 1; recs[k] += (recs[k].endsWith(',') ? '' : ',') + t; }
  }
  if (!recs.length || !looksLikeAtlas3(recs[0]))
    throw new Error('No SAA datasets found. openTILT reads Measurand Atlas_3 .dat files, where each dataset starts with a quoted "YYYY-MM-DD hh:mm:ss" time stamp.');
  const ds = [];
  for (const r of recs) {
    const tok = r.split(',').map(s => s.trim());
    const m = /^"(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})"$/.exec(tok[0]);
    const d = { stamp: m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : tok[0], parts: m ? m.slice(1, 7).map(Number) : null, seg: parseFloat(tok[2]), ok: false, why: '' };
    d.seg=Number(tok[2]);
    d.ref= /^(0|1)$/.test(tok[3]) ? Number(tok[3]) : null;
    if(tok.at(-1)==='') tok.pop();
    const vals = tok.slice(4).map(s=>s===''?NaN:Number(s));
    if (!m) d.why = 'unreadable time stamp';
    else if (!Number.isFinite(Date.parse(d.stamp.replace(' ','T')+'Z')) || new Date(d.stamp.replace(' ','T')+'Z').toISOString().slice(0,19).replace('T',' ')!==d.stamp) d.why='invalid calendar date or time';
    else if (vals.length < 6 || vals.length % 3) d.why = 'incomplete coordinates';
    else if (vals.some(v => !isFinite(v))) d.why = 'contains NaN';
    else { d.x = vals.filter((_, i) => i % 3 === 0); d.y = vals.filter((_, i) => i % 3 === 1); d.z = vals.filter((_, i) => i % 3 === 2); d.ok = true; }
    ds.push(d);
  }
  return validateAtlasFrames(ds);
}
function validateAtlasFrames(ds) {
  const good = ds.filter(d => d.ok);
  if (!good.length) throw new Error('None of the datasets in this file could be read (' + ds[0].why + ').');
  const cnt = {}; good.forEach(d => { cnt[d.x.length] = (cnt[d.x.length] || 0) + 1; });
  const npoints = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  ds.forEach(d => { if (d.ok && d.x.length !== npoints) { d.ok = false; d.why = `${d.x.length} points instead of ${npoints}`; } });
  const seen = new Map();
  for (const d of ds) if (d.ok) {
    const prior = seen.get(d.stamp);
    if (!prior) { seen.set(d.stamp,d); continue; }
    d.ok=false;
    if (prior.ok && sameAtlas(prior,d)) d.why='duplicate time stamp and coordinates';
    else { prior.ok=false; prior.why=d.why='conflicting coordinates at the same time stamp'; }
  }
  if (!ds.some(d=>d.ok)) throw Error('Conflicting datasets at the same time stamp. Review the source file.');
  let seg = NaN;
  const withSeg = ds.find(d => d.ok && d.seg >= 50 && d.seg <= 5000);
  if (withSeg) seg = withSeg.seg;
  else {
    const z = ds.find(d => d.ok).z, dz = [];
    for (let i = 1; i < z.length; i++) dz.push(Math.abs(z[i] - z[i - 1]) * 1000);
    dz.sort((a, b) => a - b);
    const med = dz[Math.floor(dz.length / 2)], std = [100, 150, 250, 300, 500, 600, 1000, 1500, 2000, 3000];
    const near = std.reduce((a, b) => Math.abs(b - med) < Math.abs(a - med) ? b : a);
    seg = Math.abs(near - med) / near < 0.03 ? near : Math.round(med);
  }
  // Validate full 3-D segment lengths. Vertical Z spacing alone is shorter on inclined segments.
  const geometry = d => {
    const lengths = [];
    for (let i = 1; i < d.x.length; i++) lengths.push(Math.hypot(d.x[i]-d.x[i-1], d.y[i]-d.y[i-1], (d.z[i]-d.z[i-1])*1000));
    return lengths;
  };
  for (const d of ds) if (d.ok) {
    const lens = geometry(d), bad = lens.findIndex(v => !Number.isFinite(v) || Math.abs(v-seg) > Math.max(5, seg*0.08));
    d.violations=lens.flatMap((v,i)=>!Number.isFinite(v)||Math.abs(v-seg)>Math.max(5,seg*0.08)?[{segment:i+1,mm:v}]:[]);
    // For five-decimal XYZ exports the Z difference alone can move by
    // 0.01 mm at print precision. Report proximity without moving the guard.
    if(seg===500){
      const close=lens.flatMap((mm,i)=>Math.abs(Math.abs(mm-500)-40)<=0.010001?[{segment:i+1,mm}]:[]);
      if(close.length)d.nearLimit=close;
    }
    if (bad >= 0) { d.ok = false; d.why = `segment ${bad+1} has ${lens[bad].toFixed(1)} mm 3D length (expected ${seg} mm)`; }
    else if (Math.abs(d.seg-seg) > 0.01*seg && Number.isFinite(d.seg)) { d.ok = false; d.why = `declared interval ${d.seg} mm differs from ${seg} mm`; }
  }
  if (!ds.some(d => d.ok) && !ds.some(d=>d.violations?.length)) throw new Error('SAA geometry validation failed: coordinate spacing disagrees with the segment length.');
  return { datasets: ds, npoints, segMm: seg, nOk: ds.filter(d => d.ok).length };
}
/* One dataset -> rows [A0, A180, B0, B180], top segment first (the order used in .gtl surveys).
     V22: for SAAV top-origin coordinates, use lower-minus-upper coordinate change so the synthetic A/B signs match GTILT displacement orientation. */
function saaToReadings(d, C, Lmm, firstIsBase) {
  const n = d.x.length - 1, rows = new Array(n);
  for (let i = 0; i < n; i++) {
    let dx, dy;
    if (firstIsBase) { const j = n - i; dx = d.x[j] - d.x[j - 1]; dy = d.y[j] - d.y[j - 1]; }
    else { dx = d.x[i + 1] - d.x[i]; dy = d.y[i + 1] - d.y[i]; }
    const Da = Math.round(4 * C * dx / Lmm), Db = Math.round(4 * C * dy / Lmm);   // A0 - A180 (B0 - B180)
    const a0 = Math.floor(Da / 2), b0 = Math.floor(Db / 2);
    rows[i] = [a0, a0 - Da, b0, b0 - Db];
  }
  return rows;
}
function saaStamp(d) { const p = d.parts; return { date: pad2(p[1]) + pad2(p[2]) + p[0], time: pad2(p[3]) + pad2(p[4]) }; }
function newHoleFromSaa(name, n, Lmm, C, site) {
  const h = {
    header: [name, '', 'Imported from Measurand SAA data', site || '', 'M', String(+(Lmm / 1000).toFixed(4)), '0 m',
      ' ' + n + '    ..' + ' '.repeat(21), 'M', 'm', '', String(C), ' 0 '],
    surveys: [],
    trailer: ['SPIRAL=0', name, ' 60', ' 60', '', '', ' 30', ' 30', '', '', ' 500', ' 500', '', '',
      ' .1', ' .1', ' .1', ' .1', ' .1', ' .1', ' 30', '-30', '', '', '', '', 'STRAT=0', ''],
    newline: '\r\n', warnings: [], ranges: [], rangesDirty: false
  };
  parseTrailer(h); h.fileScales = JSON.parse(JSON.stringify(h.scales)); h.scalesDirty = false; h.scalesDefault = true;   // placeholder scales: not applied to the plots, replaced on save
  return h;
}


/* ---- corrections: stored GTILT-style as text in the subheader "Corrections" field ----
   ZA=10 ZB=-3 ROTA=.009 ROTB=0 CALA=.01 CALB=0 CMP!   (CMP! switches casing compression on; its pattern lives in Remarks1) */

const CORR_FIELD = { idx: 3 };              // Corrections = subheader line 4
const REMARK1 = 12;
const CORR_KEYS = ['ZA', 'ZB', 'ROTA', 'ROTB', 'CALA', 'CALB'];
function parseCorr(s) {
  const txt = (s.head[CORR_FIELD.idx] || ''), c = { ZA: 0, ZB: 0, ROTA: 0, ROTB: 0, CALA: 0, CALB: 0, cmp: false, other: [] };
  for (const tok of txt.trim().split(/[\s,;]+/).filter(Boolean)) {
    const m = /^([A-Za-z_]+)=([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)$/.exec(tok);   // GTILT writes ZA=-5. (trailing point)
    const key = m ? m[1].toUpperCase().replace('CAL_', 'CAL') : '';
    if (m && CORR_KEYS.includes(key)) {
      // Native Cal_A / Cal_B are multipliers. Legacy openTILT CALA / CALB are deltas.
      const v = Number(m[2]);
      const native = /^Cal_[AB]$/i.test(m[1]);
      // Early previews allowed a small signed adjustment even with an underscore.
      if (native && Math.abs(v) < 0.5) c.ambiguousCal = true;
      c[key] = native && Math.abs(v) >= 0.5 ? +(v - 1).toFixed(12) : v;
    }
    else if (/^CM[PQ]!$/i.test(tok)) { c.cmp = true; c.cmpTok = tok.toUpperCase(); }   // keep GTILT's own token (CMP! or CMQ!) when written back
    else c.other.push(tok);
  }
  return c;
}
const trimNum = v => String(+(+v).toFixed(6));
function corrString(c) {
  const t = [];
  
  const sg = v => (v < 0 ? '-' : '+');
  const rot = v => { let a = Math.abs(v).toFixed(6).replace(/0+$/, ''); const d = a.split('.')[1] || ''; if (d.length < 4) a = Math.abs(v).toFixed(4); return sg(v) + a.replace(/^0\./, '.'); };
  const zz = v => { const a = Math.abs(v); return sg(v) + (Number.isInteger(+a.toFixed(6)) ? Math.round(a) + '.' : trimNum(a).replace(/^0\./, '.')); };
  const NAME = { ROTA: 'RotA', ROTB: 'RotB', ZA: 'ZA', ZB: 'ZB' };
  const nz = v => +Math.abs(v).toFixed(6) > 0;   // values that round to nothing are not written (no "ZA=-0.")
  for (const k of ['ROTA', 'ROTB', 'ZA', 'ZB']) if (nz(c[k])) t.push(`${NAME[k]}=${k[0] === 'R' ? rot(c[k]) : zz(c[k])}`);
  for (const k of ['CALA', 'CALB']) if (nz(c[k])) t.push(`Cal_${k[3]}=${trimNum(1+c[k])}`);
  if (c.cmp) t.push(c.cmpTok || 'CMP!');
  return t.concat(c.other || []).join('   ');
}
function setCorr(s, c) { while (s.head.length <= CORR_FIELD.idx) s.head.push(''); s.head[CORR_FIELD.idx] = corrString(c); }
const hasCorr = s => { const c = parseCorr(s); return CORR_KEYS.some(k => Math.abs(c[k]) > 1e-12) || c.cmp; };
/* compression pattern "r1,s1,r2,s2,..." (reading numbers from 1, compression in hole units) */
function parsePattern(txt) {
  if (!/^[\s\d.,+-]+$/.test(txt || '') || !/\d/.test(txt)) return null;
  const v = txt.split(',').map(x => x.trim() ? Number(x) : NaN);
  if (!v.every(Number.isFinite) || v.length > 18 || v.length % 2) return null;
  const pts = v[0] === 1 ? [] : [[1, 0]];
  for (let i = 0; i < v.length; i += 2) {
    if (!Number.isInteger(v[i]) || v[i] < 1 || (i && v[i] <= v[i-2])) return null;
    pts.push([v[i], v[i+1]]);
  }
  return pts;
}

function spiralValues(values, interpolate) {
  const v = values.map(x => Number(String(x).trim()));
  if (!v.every(Number.isFinite)) throw Error('Enter finite spiral angles in degrees.');
  if (!interpolate) return v;
  if (v[0]) throw Error('Interpolation requires zero twist at the shallowest reading.');
  const points = [[1,0]];
  v.forEach((x,i) => { if (x) points.push([i+1,x]); });
  if (points.length < 2) throw Error('Enter a nonzero twist below the first reading.');
  return v.map((_,i) => compressionAt(points,i+1));
}

// A positive settlement moves the source sample up the cable.
// Keep the original grid and identify endpoints requiring a held value.
function depthPlan(s, iv) {
  const c = parseCorr(s);
  if (!c.cmp || c.cmpTok === 'CMQ!') return null;
  const pts = patternOf(s), n = s.data.length;
  if (!pts || pts[pts.length-1][0] > n || !(iv > 0)) return null;
  // In 3.72 a missing row 1 holds the first offset from row 2 to the first knot.
  const explicit = Number(s.head[REMARK1].split(',')[0]) === 1;
  const knots = explicit ? pts : pts.slice(1);
  const offsets = s.data.map((_,i) => !i && !explicit ? 0 : compressionAt(knots,i+1));
  if (!offsets.every(Number.isFinite)) return null;
  const plan = offsets.map((offset,i) => {
    const pos = i - offset / iv;
    const strain = i ? (offset - offsets[i-1]) / iv : 0;
    return { offset, strain, pos: Math.max(0, Math.min(n-1,pos)), held: pos < 0 || pos > n-1 };
  });
  return plan.every(p => Number.isFinite(p.pos) && Number.isFinite(p.strain)) ? plan : null;
}
const patternOf = s => parsePattern((s.head[REMARK1] || '').trim());
function compressionAt(pts, r) {          // r = reading number from 1
  if (r <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (r <= pts[i][0]) { const [r0, s0] = pts[i - 1], [r1, s1] = pts[i]; return r1 === r0 ? s1 : s0 + (s1 - s0) * (r - r0) / (r1 - r0); }
  return pts[pts.length - 1][1];
}
function averageSurveys(list, label) {
  const n = list[0].data.length, data = [];
  for (let i = 0; i < n; i++) data.push([0, 1, 2, 3].map(j => Math.round(list.reduce((a, s) => a + s.data[i][j], 0) / list.length)));
  const head = list[list.length - 1].head.slice(); head[head.length - 1] = label || `Average of ${list.length} sets`;
  return { head, data };
}
const sortSurveys = h => { const t = s => surveyWhen(s) ? dtStamp(s) : atlas500(h) && s.head[0].trim()==='000000' ? -Infinity : Infinity; h.surveys = h.surveys.map((s, i) => [s, i]).sort((a, b) => (t(a[0]) - t(b[0])) || a[1] - b[1]).map(x => x[0]); };
function combineHoles(h, other) {         // File/Combine: add the other file's sets that are not already present
  if (holeN(other) !== holeN(h)) throw new Error(`The other file has ${holeN(other)} readings per set, this one has ${holeN(h)}.`);
  const key = s => s.head[0].trim() + s.head[1].trim() + s.data.map(r => r.join(',')).join(';');
  const have = new Set(h.surveys.map(key)); let added = 0;
  for (const s of other.surveys) if (!have.has(key(s))) { h.surveys.push(s); added++; }
  sortSurveys(h); return added;
}

/* ---- field-file intake: decide which hole a new reading file belongs to ---- */
const normId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const fileStem = n => String(n || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
const esc_re = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const saaSerialOf = name => ((/_(\d{5,7})_/.exec(name) || /(?:^|[^0-9])(\d{5,7})(?:[^0-9]|$)/.exec(name)) || [])[1] || '';

function importSources(h) {
  const out = new Set();
  for (const s of h.surveys) for (const l of s.head) { const m = /imported from\s+(.+?)\s*$/i.exec(l || ''); if (m) { const st = fileStem(m[1]).replace(/\(\d+\)$/, '').replace(/^BH(?=\d)/i, ''); if (normId(st).length >= 4) out.add(normId(st)); } }
  return [...out];
}
/* cands: [{i, name, stem, n, serials:[...]}]; info: {name, holeId, serial, n}; aliases: {key: holeName} */
function matchField(info, cands, aliases) {
  aliases = aliases || {}; const stem = fileStem(info.name), low = String(info.name).toLowerCase();
  const sizeOk = c => !info.n || c.n === info.n, pool = cands.filter(sizeOk), usePool = pool.length ? pool : cands;
  const keys = []; if (info.kind === 'saa') { const sr = saaSerialOf(info.name); if (sr) keys.push('saa' + sr); } keys.push(normId(stem));
  for (const k of keys) { const a = aliases[k]; if (a) { const c = cands.find(x => x.name === a); if (c) return { i: c.i, how: 'remembered mapping', ok: true, sized: sizeOk(c) }; } }
  if (info.holeId) { const id = normId(info.holeId), c = cands.filter(x => normId(x.name) === id || normId(x.stem) === id);
    if (!c.length) { const e = cands.filter(x => (x.srcs || []).includes(id)); if (e.length === 1) return { i: e[0].i, how: 'earlier imports from ' + info.holeId + ' files', ok: true, sized: sizeOk(e[0]) }; } if (c.length === 1) return { i: c[0].i, how: 'hole ID in the file', ok: true, sized: sizeOk(c[0]) }; if (c.length > 1) { const d = c.filter(sizeOk); if (d.length === 1) return { i: d[0].i, how: 'hole ID in the file', ok: true, sized: true }; return { i: -1, how: 'several logs share this hole ID', amb: c.map(x => x.i) }; } }
  const has = (nm) => nm.length >= 2 && new RegExp('(^|[^a-z0-9])' + esc_re(nm.toLowerCase()) + '([^a-z0-9]|$)').test(low);
  const narrow = h => (h.length > 1 && h.filter(sizeOk).length >= 1 ? h.filter(sizeOk) : h);
  let hits = cands.filter(c => has(c.name) || has(c.stem)); hits = narrow(hits);
  if (!hits.length) { const ns = normId(stem); hits = cands.filter(c => { const a = normId(c.name), b = normId(c.stem); return (a.length >= 4 && ns.includes(a)) || (b.length >= 4 && ns.includes(b)); }); } hits = narrow(hits);
  if (hits.length > 1) { const L = Math.max(...hits.map(c => Math.max(c.name.length, c.stem.length))); const best = hits.filter(c => Math.max(c.name.length, c.stem.length) === L); if (best.length === 1) hits = best; }
  if (hits.length === 1) return { i: hits[0].i, how: 'file name', ok: true, sized: sizeOk(hits[0]) };
  if (hits.length > 1) return { i: -1, how: 'file name fits several logs', amb: hits.map(c => c.i) };
  if (info.kind === 'saa') { const sr = saaSerialOf(info.name) || info.serial; if (sr) { const c = usePool.filter(x => (x.serials || []).some(s => s.replace(/\D/g, '') === sr.replace(/\D/g, ''))); if (c.length === 1) return { i: c[0].i, how: 'SAA serial number', ok: true, sized: sizeOk(c[0]) }; } }
  return { i: -1, how: 'no match' };
}
/* same wall-clock date and minute (compared as text, so daylight-saving changes cannot merge two readings) */
function hasStamp(h,date,time) {
  const stamp=fieldStamp(date+' '+time);
  return !!stamp && h.surveys.some(s=>s.head[0].trim()===stamp[0] && surveyTime(s)===stamp[1]);
}
/* minimal ZIP writer (stored, no compression): files = [{name, bytes:Uint8Array}] */
const CRC_T = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0; const u16 = v => [v & 255, v >> 8 & 255], u32 = v => [v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255];
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.bytes), sz = f.bytes.length;
    const lh = Uint8Array.from([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, ...u16(dt), ...u16(dd), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), 0, 0]);
    parts.push(lh, nm, f.bytes);
    cen.push(Uint8Array.from([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, ...u16(dt), ...u16(dd), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), nm);
    off += lh.length + nm.length + sz;
  }
  let cs = 0; for (const c of cen) cs += c.length;
  const end = Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cs), ...u32(off), 0, 0]);
  const all = [...parts, ...cen, end]; let tot = 0; for (const a of all) tot += a.length; const out = new Uint8Array(tot); let p = 0; for (const a of all) { out.set(a, p); p += a.length; } return out;
}
if (typeof module !== 'undefined') module.exports = { atlasEvidence, atlasSidecars, validateAtlasFrames, atlasSelection, atlasPlan, atlasFaces, atlasLog, atlasProfile, applyAtlas, atlasTime, atlas500, newMetricCsvLog, reviewSensitivity, parseStrat, gdrawLine, surveyTime, fieldStamp, normId, fileStem, saaSerialOf, matchField, hasStamp, zipStore, crc32, readGtl, writeGtl, readRpp, readRstCsv, addImported, scaleImport, importSources, holeN, holeConst, holeInterval, holeOffset, holeName, holeSite, holeK, surveyLabel, surveyShort, surveyWhen, bytesToText, textToBytes, parseAtlas3, saaToReadings, saaStamp, newHoleFromSaa, looksLikeAtlas3, looksLikeRawSaa, SAA_C_DEFAULT, parseCorr, corrString, setCorr, hasCorr, parsePattern, patternOf, compressionAt, averageSurveys, sortSurveys, combineHoles, parseTrailer, CORR_FIELD, REMARK1 };

/* ===================== CALCULATIONS (GTILT conventions) ===================== */
const newOpt = () => ({ corr: true, cmp: true, spiral: false, delta: 0 });   // delta = skew: rotation of the plot axes (deg) from the A0 groove
/* GTILT plots reading p (0 = topmost) at its mid-interval, plus a base point (zero displacement) one step below the last reading. */
const isSaaHole = h => atlas500(h) || /Imported from Measurand SAA data/i.test(h.header[2] || '');
// Cable marks are measured from the casing. Plot SI readings at wheelbase centres.
const firstReading = h => atlas500(h) ? 0.25 : Number.isFinite(h.firstDepth) && !isSaaHole(h) ? h.firstDepth : holeInterval(h);
function holePts(h) {
  const n = holeN(h), iv = holeInterval(h), start = firstReading(h) - iv/2 - holeOffset(h);
  return Array.from({length:n+1}, (_,i) =>
    +((i === n && isSaaHole(h)) ? n*iv-holeOffset(h) : start+i*iv).toFixed(6));
}
// Store plot bearings clockwise from north. Only the entry convention changes.
const bearing360 = a => ((a % 360) + 360) % 360;
const plotBearing = (az0, angle, mode) => angle === '' ? '' :
  bearing360(mode === 'absolute' ? +angle : +az0 + (mode === 'rst' ? -angle : +angle));
const displayAngle = (az0, bearing, mode) => bearing === '' ? '' :
  mode === 'absolute' ? +bearing : +((mode === 'rst' ? -1 : 1) * (bearing360(bearing-az0+180)-180)).toFixed(9);
if (typeof module !== 'undefined') Object.assign(module.exports,{firstReading,plotBearing,displayAngle});
// Classic array positions are vertices. Face readings belong at segment centres.
const holeDepths = h => holePts(h).slice(0, holeN(h)).map(z=>atlas500(h)?z+0.25:z);
function initialSurvey(h) {
  const s=h.surveys[0];
  if(atlas500(h) && s?.head[0].trim()==='000000' && s.data.every(row=>row.every(v=>v===0)))
    return h.surveys.find(x=>surveyWhen(x)&&!x.excluded) || s;
  return s;
}
function arrayClockLabel(h) {
  return h.dtPrecision==='classic'?'gTILT Classic (estimated clock)':'Source precision';
}
function plotClock(h,opt,previous) {
  if(atlas500(h))return h.dtPrecision==='classic' && !opt?.sourceClock
    ? s=>classicTime(Math.floor(dtStamp(s)/60000)*60000) : dtStamp;
  return opt?.native && previous && !atlas500(h) && !h.atlasMode ? classicStamp : dtStamp;
}
const nearestIdx = (pts, d) => { let b = 0, bd = Infinity; for (let i = 0; i < pts.length; i++) { const e = Math.abs(pts[i] - d); if (e < bd - 1e-12) { bd = e; b = i; } } return b; };

function effRows(h, s, opt) {
  opt = opt || newOpt();
  let rows = s.data.map(r => r.slice());
  const c = parseCorr(s);
  if (opt.cmp && !opt.native && c.cmp) {
    const plan = depthPlan(s, holeInterval(h));
    if (plan) {
      const n = rows.length, out = [];
      for (let i = 0; i < n; i++) {
        const pos = plan[i].pos, i0 = Math.floor(pos), i1 = Math.min(i0 + 1, n - 1), f = pos - i0;
        out.push(rows[i0].map((v, j) => {
          const sample = v + (rows[i1][j] - v) * f;
          return Math.sign(sample) * Math.round(Math.abs(sample) + 1e-10);
        }));
      }
      rows = out;
    }
  }
  if (opt.corr) for (const r of rows) { r[0] += c.ZA; r[2] += c.ZB; }
  return rows;
}
/* per-reading (A0-A180, B0-B180) after bias, calibration, rotation and spiral corrections */
function diffs(h, s, opt) {
  opt = opt || newOpt();
  const rows = effRows(h, s, opt), c = parseCorr(s), n = rows.length, dA = new Array(n), dB = new Array(n);
  for (let i = 0; i < n; i++) {
    let a = rows[i][0] - rows[i][1], b = rows[i][2] - rows[i][3];
    if (opt.corr) {
      if (opt.absoluteProfile || opt.native) c.CALA = c.CALB = 0;
      a *= 1 + c.CALA; b *= 1 + c.CALB;
      // Rotation couples the original differences, before zero shifts.
      const product = opt.native ? (r,x)=>Math.fround(Math.fround(r)*x) : (r,x)=>r*x;
      const a2 = a - product(c.ROTA,b - c.ZB * (1+c.CALB)), b2 = b + product(c.ROTB,a - c.ZA * (1+c.CALA)); a = a2; b = b2;
    }
    if (opt.spiral && h.spiral && h.spiral[i]) {
      const t = h.spiral[i] * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t), a2 = a * ct - b * st, b2 = a * st + b * ct; a = a2; b = b2;
    }
    if (opt.delta) { const t = opt.delta * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t), a2 = a * ct + b * st, b2 = -a * st + b * ct; a = a2; b = b2; }
    dA[i] = a; dB[i] = b;
  }
  return [dA, dB];
}
function cumFromBottom(inc, native=false) { const n = inc.length, cum = new Array(n); let run = 0; for (let i = n - 1; i >= 0; i--) { run = native ? Math.fround(run + inc[i]) : run + inc[i]; cum[i] = run; } return cum; }
/* change since the baseline: inc/cum have n reading values, ix/cx have n+1 plotted points (last = base, zero) */
function displacement(h, cur, base, col, opt) {
  opt = opt || newOpt();
  const k = holeK(h), dc = diffs(h, cur, opt)[col], db = diffs(h, base, opt)[col], n = dc.length, inc = new Array(n);
  for (let i = 0; i < n; i++) inc[i] = (dc[i] - db[i]) * k;
  const cum = cumFromBottom(inc);
  return { inc, cum, ix: inc.concat([0]), cx: cum.concat([0]) };
}
function absolute(h, s, col, opt) {      // AP: shape of the casing itself
  // Classic Absolute Position uses zero shift and rotation but skips Cal_A/B and CMP.
  const k = holeK(h), d = diffs(h, s, {...(opt || newOpt()),cmp:false,absoluteProfile:true})[col], inc = d.map(v => v * k);
  // Classic manual SI stores the metric scale and running total in Single.
  // Keep the original incremental values and other profiles at source precision.
  const singleScale = opt?.native && !isSaaHole(h) && !h.atlasMode && k===0.01;
  const cum = cumFromBottom(singleScale ? d.map(v=>v*Math.fround(k)) : inc, opt?.native);
  return { inc, cum, ix: inc.concat([0]), cx: cum.concat([0]) };
}
function resultant(h, cur, base, opt, az0) {
  const A = displacement(h, cur, base, 0, opt).cx, B = displacement(h, cur, base, 1, opt).cx;
  const r = A.map((a, i) => Math.hypot(a, B[i])), az = A.map((a, i) => azimuthOf(a,B[i],az0));
  return { r, az, A, B };
}
/* DT: movement of the shallower end of [lo,hi] relative to the deeper one, taken from the nearest plotted points */
// Native manual SI tables resolve halfway depths to the even zero-based point.
// Limit this to the verified grid. Array geometry and single-depth picks are independent.
function dtIndex(h,pts,x) {
  const i=nearestIdx(pts,x);
  if (i%2 && i+1<pts.length && !isSaaHole(h) && !h.atlasMode &&
      holeInterval(h)===0.5 && pts[0]===0.25 && holeOffset(h)===0 &&
      x===(pts[i]+pts[i+1])/2) return i+1;
  return i;
}
function dtBounds(h,r,pts=holePts(h)) {
  return r.map(x=>pts[dtIndex(h,pts,x)]);
}
function ambiguousDepths(h,ranges) {
  const pts=holePts(h), ties=[], collapsed=[];
  for(const x of new Set(ranges.flat())){
    const index=nearestIdx(pts,x);
    if(index+1<pts.length && Math.abs(x-(pts[index]+pts[index+1])/2)<5e-13)
      ties.push(x+' m uses '+pts[dtIndex(h,pts,x)]+' m');
  }
  for (const r of ranges) {
    const [a,b]=dtBounds(h,r,pts);
    if(a===b) collapsed.push(r.join('/'));
  }
  return [ties.length ? 'DT depth halfway between readings: '+ties.join(', ')+'.' : '',
    collapsed.length ? 'Both ends use the same point for '+collapsed.join(', ')+
      ' m. Zero change is automatic here. Choose distinct plotted depths.' : ''].filter(Boolean).join(' ');
}
function dtValue(h, cx, lo, hi) { const p = holePts(h); return cx[dtIndex(h,p,lo)] - cx[dtIndex(h,p,hi)]; }
function rangeSeries(h, surveys, base, col, lo, hi, opt) { return surveys.map(s => dtValue(h, displacement(h, s, base, col, opt).cx, lo, hi)); }
function rangeThickness(h, lo, hi) { const p = holePts(h); return Math.abs(p[dtIndex(h,p,hi)] - p[dtIndex(h,p,lo)]); }
// GTILT Plus 3.57, release notes pp. 4-5. Centre time at the 24 h reference
// to avoid regression on epoch milliseconds. Never include the current reading.
function classicLookback(h,opt) {
  return atlas500(h) ? h.dtPrecision==='classic' && !opt?.sourceClock : !!opt?.native;
}
function classicRate(times, vals, native=false) {
  const day = 86400000, out = new Array(times.length).fill(NaN);
  let start = 0;
  for (let i=1; i<times.length; i++) {
    const now = times[i], gap = now-times[i-1];
    if (!(gap>0) || !Number.isFinite(vals[i])) continue;
    if (gap>=day || i===1) {
      if (Number.isFinite(vals[i-1])) out[i]=(vals[i]-vals[i-1])*day/gap;
      continue;
    }
    // Native lookback includes one point strictly before the 48-hour boundary.
    const boundary=now-2*day;
    while (start+1<i && (native ? times[start+1]<boundary : times[start+1]<=boundary)) start++;
    // With tied startup times the native fit predicts their mean once time advances.
    if (!native && times[start]===times[i-1]) continue;
    const x = times.slice(start,i).map(t => (t-now)/day+1);
    const y = vals.slice(start,i);
    if (y.every(Number.isFinite)) out[i]=vals[i]-linFit(x,y).icpt;
  }
  return out;
}
function lookbackRate(times, vals, minHours, native=false) {
  if (minHours == null || +minHours === 24) return classicRate(times, vals, native);
  if (+minHours===.001) return times.map((t,i)=>i && t>times[i-1] ? (vals[i]-vals[i-1])/((t-times[i-1])/864e5) : NaN);
  const H = (minHours || 24) * 3600e3, out = new Array(times.length).fill(NaN);
  let j = -1;
  for (let i = 0; i < times.length; i++) {
    while (j + 1 < i && times[j + 1] <= times[i] - H + 1) j++;
    if (j >= 0 && times[i] > times[j]) out[i] = (vals[i] - vals[j]) / ((times[i] - times[j]) / 86400e3);
  }
  return out;
}
const checksum = (s, col, rows) => (rows || s.data).map(r => r[2 * col] + r[2 * col + 1]);
const median = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; };
function stats(a) { const n = a.length, m = a.reduce((x, y) => x + y, 0) / n, sd = Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / Math.max(n - 1, 1)); return { n, mean: m, std: sd, populationStd: sd * Math.sqrt((n-1)/n), median: median(a), min: Math.min(...a), max: Math.max(...a) }; }
/* checksum review: flagged readings (far from the median) and the largest jumps between neighbours */
/* counts that equal 0.01 mm of displacement per reading (the paper's "reading unit"); k = mm per count */
const unitC = h => 0.01 / holeK(h);
function checkReview(s, col, k) {
  const u = k > 0 ? 0.01 / k : null, guideStd = u ? (col === 0 ? 8 : 16) * u : (col === 0 ? 5 : 10);
  const cs = checksum(s, col), st = stats(cs), mad = median(cs.map(v => Math.abs(v - st.median))) * 1.4826, thr = u ? Math.max(3 * guideStd, 6 * mad) : Math.max(30, 6 * mad);
  const flags = cs.map((v, i) => Math.abs(v - st.median) > thr ? i : -1).filter(i => i >= 0);
  const jumps = cs.map((v, i) => i ? { i, jump: v - cs[i - 1] } : null).filter(Boolean).sort((a, b) => Math.abs(b.jump) - Math.abs(a.jump)).slice(0, 5);
  return { cs, st, thr, flags, jumps, meanOk: Math.abs(st.mean) <= 50 * (u || 1), stdOk: st.std <= (u ? 2 : 3) * guideStd, guideStd, guideMm: u ? guideStd / u * 0.01 : null };
}
/* median change in each column relative to another set (bias-shift diagnosis); returns medians and the ZA/ZB estimate */
/* stable zone: the bottom readings, taken as fixed ground (Mikkelsen: casing 3-6 m into stable ground, bottom 5-10 readings are calibration data) */
function stableIdx(h) {
  const n = holeN(h), m = h.stableN > 0 ? Math.min(h.stableN, n) : Math.min(n, Math.max(5, Math.min(10, Math.floor(n / 4))));
  return Array.from({ length: m }, (_, i) => n - m + i);
}
function medianChanges(cur, prev, idx) {
  const ix = idx || cur.data.map((_, i) => i), med = j => median(ix.map(i => cur.data[i][j] - prev.data[i][j]));
  const m = [0, 1, 2, 3].map(med);
  /* per-reading estimate and its standard error, so a few noisy readings in a short stable zone do not look like bias */
  const se = (j0, j1) => { const d = ix.map(i => (cur.data[i][j1] - prev.data[i][j1]) - (cur.data[i][j0] - prev.data[i][j0])); return d.length > 1 ? 1.25 * stats(d).std / Math.sqrt(d.length) : Infinity; };
  return { m, ZA: m[1] - m[0], ZB: m[3] - m[2], seA: se(0, 1), seB: se(2, 3) };
}

/* ---- axes ---- */
const FULLSCALES = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000];
function niceFull(maxAbs) {
  if (!(maxAbs > 0)) return 10;
  let mag = 1; while (maxAbs > 1000 * mag) mag *= 10; while (maxAbs < 1 * mag * 0.1 && mag > 1e-6) mag /= 10;
  for (const f of FULLSCALES) if (f * mag >= maxAbs * 1.02) return f * mag;
  return maxAbs * 1.1;
}
function depthAxis(pts, user) {
  let top = user && isFinite(user[0]) ? user[0] : Math.min(0, Math.floor(pts[0])), bot = user && isFinite(user[1]) ? user[1] : Math.ceil(pts[pts.length - 1] / 2) * 2;
  if (bot <= top) bot = top + 2;
  const span = bot - top, step = span <= 40 ? 2 : span <= 100 ? 5 : span <= 200 ? 10 : 20, t = [];
  for (let v = Math.ceil(top / step - 1e-9) * step; v <= bot + 1e-9; v += step) t.push(+v.toFixed(8));
  return { top, bot, ticks: t };
}
function niceTicks(lo, hi, target) {
  const span = (hi - lo) || 1, raw = span / (target || 6), mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, t = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) t.push(+v.toFixed(10));
  return t;
}
function niceRange(lo, hi, include0) {
  if (include0) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi - lo < 1e-9) { hi = lo + 1; }
  const t = niceTicks(lo, hi, 6), step = t.length > 1 ? t[1] - t[0] : (hi - lo);
  return [Math.floor(lo / step - 1e-9) * step, Math.ceil(hi / step - 1e-9) * step];
}

/* ---- reports ---- */
function resultsCsv(h, surveys, base, opt) {
  const z = holePts(h), out = [`hole,${holeName(h)}`, `baseline,${surveyLabel(base)}`, atlas500(h)?'Nominal vertex depth in m. Increment spans the segment below each vertex. Base is fixed.':'depth_m is the mid-point of each reading; the last row is the base point (zero)', 'survey,depth_m,A_incremental_mm,A_cumulative_mm,B_incremental_mm,B_cumulative_mm'];
  for (const s of surveys) {
    const A = displacement(h, s, base, 0, opt), B = displacement(h, s, base, 1, opt);
    for (let i = 0; i < z.length; i++) out.push(`${surveyLabel(s).replace(/,/g, '')},${z[i].toFixed(2)},${A.ix[i].toFixed(3)},${A.cx[i].toFixed(3)},${B.ix[i].toFixed(3)},${B.cx[i].toFixed(3)}`);
  }
  return out.join('\n') + '\n';
}
function timeCsv(h, surveys, base, ranges, opt) {
  const out = [`hole,${holeName(h)}`, `baseline,${surveyLabel(base)}`, 'survey,' + ranges.map(r => `A ${dtBounds(h,r).join("/")} m,B ${dtBounds(h,r).join("/")} m`).join(',')];
  for (const s of surveys) { const A = displacement(h, s, base, 0, opt).cx, B = displacement(h, s, base, 1, opt).cx; out.push(surveyLabel(s).replace(/,/g, '') + ',' + ranges.map(r => dtValue(h, A, r[0], r[1]).toFixed(2) + ',' + dtValue(h, B, r[0], r[1]).toFixed(2)).join(',')); }
  return out.join('\n') + '\n';
}
function corrReport(h) {
  const out = [`Corrections report - ${holeName(h)}`, `(corrections are stored in subheader line ${CORR_FIELD.idx + 1}; compression patterns in Remarks1)`, ''];
  let any = false;
  h.surveys.forEach((s, i) => { const c = parseCorr(s); if (hasCorr(s)) { any = true; out.push(`${String(i + 1).padStart(4)}  ${surveyLabel(s)}   ${corrString(c)}${c.cmp ? '   pattern: ' + (s.head[REMARK1] || '').trim() : ''}`); } });
  if (!any) out.push('No set has a correction applied.');
  if (h.spiral && h.spiral.some(v => v)) out.push('', 'Spiral (cumulative twist, degrees) by reading: ' + h.spiral.map(v => +(+v).toFixed(3)).join(' '));
  return out.join('\n') + '\n';
}
/* ---- movement direction, cumulative / annualised movement ----
   A displacement vector (a,b) has azimuth az0 + atan2(b,a) (B taken as 90 deg clockwise from A). */
const azimuthOf = (a, b, az0) => { if (Math.hypot(a, b) < 1e-9) return NaN; return (((az0 || 0) + Math.atan2(b, a) * 180 / Math.PI) % 360 + 360) % 360; };
const compass = az => isNaN(az) ? '' : ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(az / 22.5) % 16];
/* level: {top:true} movement of the top of the hole, {lo,hi} movement of the shallower end relative to the deeper end (a shear zone), {depth} a single depth */
function levelValue(h, cx, level) {
  const p = holePts(h);
  if (level.lo !== undefined) return dtValue(h,cx,level.lo,level.hi);
  if (level.depth !== undefined) return cx[nearestIdx(p, level.depth)];
  return cx[0];
}
function movementTable(h, sets, base, opt, level, az0) {
  const bt = surveyWhen(base), rows = []; let path = 0, prev = null;
  for (const s of sets) {
    const t = surveyWhen(s); if (!t) continue;
    const a = levelValue(h, displacement(h, s, base, 0, opt).cx, level), b = levelValue(h, displacement(h, s, base, 1, opt).cx, level);
    const r = { set: s, t, days: bt ? (t - bt) / 86400e3 : NaN, a, b, res: Math.hypot(a, b), az: azimuthOf(a, b, az0) };
    if (prev) { const da = a - prev.a, db = b - prev.b; r.dres = Math.hypot(da, db); r.daz = azimuthOf(da, db, az0); r.dt = (t - prev.t) / 86400e3; r.rate = r.dt >= 1 ? r.dres / r.dt * 365.25 : NaN; path += r.dres; }
    r.path = path; r.avg = r.days >= 1 ? r.res / r.days * 365.25 : NaN; prev = r; rows.push(r);
  }
  return rows;
}
const levelName = l => l.lo !== undefined ? `${l.lo}/${l.hi} m (shear zone)` : l.depth !== undefined ? `depth ${l.depth} m` : 'top of hole';
function movementCsv(h, rows, level, fromSet) {
  const f = (v, d) => (isFinite(v) ? v.toFixed(d) : ''), out = [`hole,${holeName(h)}`, `level,${levelName(level)}`, `from_set,${fromSet ? surveyLabel(fromSet).replace(/,/g, '') : ''}`, 'set,days_from_baseline,A_mm,B_mm,net_movement_mm,movement_azimuth_deg,direction,change_since_previous_mm,previous_azimuth_deg,rate_since_previous_mm_per_yr,avg_rate_since_baseline_mm_per_yr,cumulative_path_mm'];
  for (const r of rows) out.push([surveyLabel(r.set).replace(/,/g, ''), f(r.days, 2), f(r.a, 2), f(r.b, 2), f(r.res, 2), f(r.az, 1), compass(r.az), f(r.dres, 2), f(r.daz, 1), f(r.rate, 1), f(r.avg, 1), f(r.path, 2)].join(','));
  return out.join('\n') + '\n';
}
if (typeof module !== 'undefined') module.exports = Object.assign(module.exports || {}, { azimuthOf, compass, levelValue, movementTable, levelName, movementCsv, newOpt, holePts, holeDepths, initialSurvey, plotClock, nearestIdx, effRows, diffs, displacement, absolute, resultant, dtIndex, dtBounds, ambiguousDepths, dtValue, rangeSeries, rangeThickness, lookbackRate, checksum, median, stats, checkReview, medianChanges, stableIdx, unitC, niceFull, depthAxis, niceTicks, niceRange, resultsCsv, timeCsv, corrReport, holeDepths });

/* ===================== MONITORING ANALYSIS (summary, zones, rates, QA/QC) =====================
   Everything here reports numbers and flags for a person to judge; nothing is declared "unstable" or "critical". */
const DAY = 86400e3, YR = 365.25;

function zeroTail(s) { if(atlasTime(s))return 0; let k = 0; for (let i = s.data.length - 1; i >= 0 && s.data[i].every(v => v === 0); i--) k++; return k; }
const incomplete = s => s.data.length > 0 && zeroTail(s) >= Math.min(2, s.data.length);
const datedSorted = (h, base) => h.surveys.filter(s => s !== base && surveyWhen(s) && !s.excluded && !incomplete(s)).map((s, i) => [s, i]).sort((a, b) => (surveyWhen(a[0]) - surveyWhen(b[0])) || a[1] - b[1]).map(x => x[0]);
/* series of net movement at one level: baseline (zero) followed by each survey */
function levelSeries(h, sets, base, opt, level, az0) {
  const rows = movementTable(h, sets, base, opt, level, az0), bt = surveyWhen(base).getTime();
  /* the time series used for rates starts at the baseline: surveys before it (e.g. before a re-installation step) are left out */
  const pts = [{ t: bt, a: 0, b: 0, set: base }].concat(rows.filter(r => r.t.getTime() > bt).map(r => ({ t: r.t.getTime(), a: r.a, b: r.b, set: r.set })));
  return { rows, pts };
}
const vecRate = (p, q) => { const d = (q.t - p.t) / DAY; return d > 0 ? { rate: Math.hypot(q.a - p.a, q.b - p.b) / d * YR, mm: Math.hypot(q.a - p.a, q.b - p.b), days: d, az: NaN, da: q.a - p.a, db: q.b - p.b } : null; };
const atOrBefore = (pts, t) => { let r = null; for (const p of pts) if (p.t <= t + 1) r = p; return r; };
function rateWindows(pts, az0, windows) {
  const L = pts[pts.length - 1], out = {};
  for (const W of windows || [30, 90, 365]) {
    const p = atOrBefore(pts, L.t - W * DAY);
    const v = p && p !== L ? vecRate(p, L) : null;
    out[W] = v ? { ...v, az: azimuthOf(v.da, v.db, az0), from: p.t } : null;
  }
  const lt = vecRate(pts[0], L); out.long = lt ? { ...lt, az: azimuthOf(lt.da, lt.db, az0), from: pts[0].t } : null;
  return out;
}
function linFit(t, v) {
  const n = t.length; if (n < 2) return { slope: 0, icpt: v[0] || 0, sse: 0 };
  const mt = t.reduce((a, b) => a + b, 0) / n, mv = v.reduce((a, b) => a + b, 0) / n; let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (t[i] - mt) ** 2; sxy += (t[i] - mt) * (v[i] - mv); }
  const slope = sxx > 0 ? sxy / sxx : 0, icpt = mv - slope * mt; let sse = 0;
  for (let i = 0; i < n; i++) sse += (v[i] - (icpt + slope * t[i])) ** 2;
  return { slope, icpt, sse };
}
/* least-squares rate of the vector movement (mm/yr) over the points inside the last `days` (or all) */
function regressionRate(pts, days) {
  const L = pts[pts.length - 1], use = days ? pts.filter(p => p.t >= L.t - days * DAY) : pts; if (use.length < 3) return null;
  const t = use.map(p => (p.t - L.t) / DAY), fa = linFit(t, use.map(p => p.a)), fb = linFit(t, use.map(p => p.b));
  return { rate: Math.hypot(fa.slope, fb.slope) * YR, n: use.length };
}
/* compare the last 90 days with the 90 days before */
function acceleration(pts, days) {
  days = days || 90; const L = pts[pts.length - 1], p1 = atOrBefore(pts, L.t - days * DAY), p2 = p1 && atOrBefore(pts, L.t - 2 * days * DAY);
  if (!p1 || !p2 || p1 === p2 || p1 === L) return null;
  const now = vecRate(p1, L), before = vecRate(p2, p1); if (!now || !before) return null;
  const diff = now.rate - before.rate, flag = Math.abs(diff) >= Math.max(3, 0.5 * before.rate);
  return { now: now.rate, before: before.rate, diff, flag, dir: diff > 0 ? 'increased' : 'decreased', days };
}
/* one or two changes in slope by segmented (piecewise linear) regression of net movement against time */
function changePoints(pts) {
  if (pts.length > 400) { const st = (pts.length - 1) / 399; pts = Array.from({ length: 400 }, (_, i) => pts[Math.round(i * st)]); }   // hourly SAA records: thin first (the search is O(n²))
  const res = [];
  function find(lo, hi, depth) {
    const n = hi - lo; if (n < 8 || depth > 1) return;
    const t = pts.slice(lo, hi).map(p => (p.t - pts[hi - 1].t) / DAY), A = pts.slice(lo, hi).map(p => p.a), B = pts.slice(lo, hi).map(p => p.b);
    const sse = (i, j) => linFit(t.slice(i, j), A.slice(i, j)).sse + linFit(t.slice(i, j), B.slice(i, j)).sse, s1 = sse(0, n);
    if (s1 / n < 0.25) return;
    let best = null; for (let k = 3; k <= n - 3; k++) { const s = sse(0, k) + sse(k, n); if (!best || s < best.s) best = { k, s }; }
    if (!best || best.s > 0.6 * s1) return;
    const rate = (i, j) => { const ts = t.slice(i, j); return Math.hypot(linFit(ts, A.slice(i, j)).slope, linFit(ts, B.slice(i, j)).slope) * YR; };
    const r0 = rate(0, best.k), r1 = rate(best.k, n);
    if (Math.abs(r1 - r0) < Math.max(2, 0.3 * r0)) return;
    res.push({ t: pts[lo + best.k].t, before: r0, after: r1, gain: 1 - best.s / s1 });
    find(lo, lo + best.k, depth + 1); find(lo + best.k, hi, depth + 1);
  }
  find(0, pts.length, 0); return res.sort((a, b) => a.t - b.t);
}
/* candidate movement zones from the incremental profile of one survey */
function detectZones(h, s, base, opt, hist, az0, maxZones) {
  const A = displacement(h, s, base, 0, opt), B = displacement(h, s, base, 1, opt), n = A.inc.length, pts = holePts(h);
  const m = A.inc.map((a, i) => Math.hypot(a, B.inc[i])), med = median(m), mad = median(m.map(v => Math.abs(v - med))) * 1.4826, peak = Math.max(...m);
  const thr = Math.max(1, 0.2 * peak, med + 4 * mad), covered = new Array(n).fill(false), zones = [];
  const order = m.map((v, i) => i).sort((x, y) => m[y] - m[x]);
  for (const i of order) {
    if (zones.length >= (maxZones || 3) || m[i] < thr) break; if (covered[i]) continue;
    let l = i, r = i; while (l > 0 && !covered[l - 1] && m[l - 1] >= 0.4 * m[i]) l--; while (r < n - 1 && !covered[r + 1] && m[r + 1] >= 0.4 * m[i]) r++;
    for (let j = l; j <= r; j++) covered[j] = true;
    const lo = pts[l], hi = pts[r + 1], aN = A.cx[l] - A.cx[r + 1], bN = B.cx[l] - B.cx[r + 1];
    const z = { iL: l, iR: r, peakIdx: i, lo, hi, peak: m[i], peakDepth: pts[i], net: Math.hypot(aN, bN), az: azimuthOf(aN, bN, az0) };
    const h10 = (hist || []).filter(x => x !== s).slice(-9).concat([s]); let k = 0;
    for (const x of h10) { const Ax = displacement(h, x, base, 0, opt).cx, Bx = displacement(h, x, base, 1, opt).cx; if (Math.hypot(Ax[l] - Ax[r + 1], Bx[l] - Bx[r + 1]) >= 1) k++; }
    z.persist = k; z.of = h10.length; z.collar = l === 0 && hi - pts[0] <= 2.5; zones.push(z);
  }
  return zones.sort((a, b) => b.peak - a.peak);
}
/* ---- QA/QC ---- */
function errorChecks(h, s, prev) {
  const out = [], n = holeN(h); if (!prev || prev === s || s.data.length !== n || prev.data.length !== n) return out;
  const d = (x, c) => x.data.map(r => r[2 * c] - r[2 * c + 1]), dA = d(s, 0), dB = d(s, 1), pA = d(prev, 0), pB = d(prev, 1), k = holeK(h), pts = holePts(h);
  const ms = (a, b) => a.reduce((t, v, i) => t + (v - b[i]) ** 2, 0) / n, u = unitC(h), u2 = u * u, sz = stableIdx(h), szTxt = `${pts[sz[0]].toFixed(1)} to ${pts[sz[sz.length - 1]].toFixed(1)} m`;
  const E1 = ms(dA, pA) + ms(dB, pB), E2 = ms(dA, pB) + ms(dB, pA), E3 = ms(dA, pA.map(v => -v)) + ms(dB, pB.map(v => -v)), pn = ms(pA, pA.map(() => 0)) + ms(pB, pB.map(() => 0));
  if (pn > 2500 * u2 && E1 > 400 * u2 && E2 < 0.25 * E1) out.push({ code: 'swap', level: 2, text: 'The profile looks like the previous survey with the A and B axes exchanged (A/B swapped?).' });
  if (pn > 2500 * u2 && E1 > 400 * u2 && E3 < 0.25 * E1) out.push({ code: 'reversed', level: 2, text: 'The profile looks like the previous survey with the sign reversed (A0/A180 or B0/B180 orientation reversed?).' });
  /* bias is judged in the stable zone only, so real movement higher up cannot look like a bias shift; threshold 0.03 mm per reading */
  /* 3 mm floor at the top of the hole: smaller survey-to-survey bias shifts are normal probe drift and only add clutter */
  const mc = medianChanges(s, prev, sz), bmin = Math.max(3 * u, 3 / (holeK(h) * n));
  if (Math.abs(mc.ZA) > Math.max(bmin, 2.5 * mc.seA)) out.push({ code: 'biasA', level: 1, text: `In the stable zone (${szTxt}) A0 and A180 changed unequally (${mc.m[0].toFixed(0)} vs ${mc.m[1].toFixed(0)} counts): a bias shift of about ${mc.ZA > 0 ? '+' : ''}${mc.ZA.toFixed(0)} counts (ZA, ${(mc.ZA * holeK(h) * n).toFixed(1)} mm at the top) is suspected.` });
  if (Math.abs(mc.ZB) > Math.max(bmin, 2.5 * mc.seB)) out.push({ code: 'biasB', level: 1, text: `In the stable zone (${szTxt}) B0 and B180 changed unequally (${mc.m[2].toFixed(0)} vs ${mc.m[3].toFixed(0)} counts): a bias shift of about ${mc.ZB > 0 ? '+' : ''}${mc.ZB.toFixed(0)} counts (ZB, ${(mc.ZB * holeK(h) * n).toFixed(1)} mm at the top) is suspected.` });
  [[dA, pA, 'A'], [dB, pB, 'B']].forEach(([c, p, nm]) => {
    const dd = c.map((v, i) => v - p[i]), md = median(dd), same = dd.filter(v => Math.sign(v) === Math.sign(md)).length / n, smd = median(sz.map(i => dd[i]));
    /* a whole-profile offset only looks like bias if the stable zone shows it too; otherwise it is movement above a fixed base */
    if (Math.abs(md) >= 6 * u && same >= 0.8 && Math.abs(smd - md) < 0.5 * Math.abs(md)) out.push({ code: 'shift' + nm, level: 1, text: `Direction ${nm}: nearly every reading changed by about ${md.toFixed(1)} counts (${(md * k).toFixed(2)} mm per reading, about ${(md * k * n).toFixed(1)} mm at the top). A whole-profile offset like this can be probe bias rather than ground movement.` });
  });
  return out;
}
/* typical checksum mean and scatter of this hole (median across its surveys): a survey is judged against its own hole's history */
function qaRef(h) {
  const ok = h.surveys.filter(s => s.data.length === holeN(h) && !s.excluded && !incomplete(s)); if (ok.length < 3) return null;
  const ref = [0, 1].map(c => { const st = ok.map(s => stats(checksum(s, c))); return { mean: median(st.map(x => x.mean)), std: median(st.map(x => x.std)) }; });
  ref.step = stepRef(h, ok);
  return ref;
}
/* ---- steps in frequent (SAA / logger) records ----
   With readings hours apart, the top of the string normally moves a fraction of a mm between readings. A jump many times
   larger is almost always the string being disturbed, re-seated, re-installed or re-zeroed (or a top segment knocked at
   the surface), not ground movement. Only used when the readings are less than ~2 days apart on average. */
function topStep(h, s, p) {
  const n = holeN(h), k = holeK(h); let a = 0, b = 0, big = 0, bigI = 0, tot = 0; const v = new Array(n);
  for (let i = 0; i < n; i++) { const da = (s.data[i][0] - s.data[i][1]) - (p.data[i][0] - p.data[i][1]), db = (s.data[i][2] - s.data[i][3]) - (p.data[i][2] - p.data[i][3]); v[i] = [da * k, db * k]; a += da; b += db; const m = Math.hypot(da, db) * k; tot += m; if (m > big) { big = m; bigI = i; } }
  return { mm: Math.hypot(a, b) * k, big, bigI, share: tot > 0 ? big / tot : 0, v };
}
function stepRef(h, ok) {
  const n = holeN(h), S = ok.filter(s => surveyWhen(s)).map((s, i) => [s, i]).sort((x, y) => (surveyWhen(x[0]) - surveyWhen(y[0])) || x[1] - y[1]).map(x => x[0]);
  if (S.length < 20) return null;
  const gaps = S.slice(1).map((s, i) => surveyWhen(s) - surveyWhen(S[i])), medGap = median(gaps);
  if (!(medGap > 0 && medGap < 2 * DAY)) return null;
  const steps = S.slice(1).map((s, i) => topStep(h, s, S[i]).mm);
  return { med: Math.max(median(steps), 0.02), medGap, n };
}
function stepCheck(h, s, prev, ref) {
  const R = ref && ref.step; if (!R || !prev || prev.data.length !== holeN(h) || s.data.length !== holeN(h)) return null;
  const st = topStep(h, s, prev), lim = Math.max(3, 10 * R.med); if (st.mm < lim) return null;
  const pts = holePts(h), ws = surveyWhen(s), wp = surveyWhen(prev), gap = ws && wp ? ws - wp : NaN;
  const gt = isFinite(gap) ? (gap >= 2 * DAY ? `${(gap / DAY).toFixed(0)} days` : `${(gap / 3600e3).toFixed(gap < 3600e3 ? 1 : 0)} h`) : 'n/a';
  let t = `Sudden step of ${st.mm.toFixed(1)} mm at the top since the previous reading (${gt} earlier); readings usually change by about ${R.med.toFixed(2)} mm.`;
  if (st.big >= 0.5 * st.mm) t += ` Most of it is in one segment (${pts[st.bigI].toFixed(2)} to ${pts[st.bigI + 1].toFixed(2)} m${st.bigI === 0 ? ', the top segment: often a surface/collar disturbance' : ''}).`;
  else t += ' It is spread over many segments: typical of the string being moved, re-seated, re-installed or re-zeroed.';
  const afterGap = isFinite(gap) && gap > 10 * R.medGap;
  if (afterGap) t += ` It comes after a ${gt.replace(' days', '-day').replace(' h', '-hour')} gap in the record, so part of it may be movement during the gap: check the site records.`;
  t += ' Movement and rates that span this step include it, so they overstate ground movement: choose a baseline after the step, or compare only surveys on one side of it.';
  return { level: afterGap ? 1 : 2, text: t, mm: st.mm, v: st.v, bigI: st.bigI, big: st.big };
}
function qaSurvey(h, s, prev, ref) {
  const reasons = [], good = []; let level = 0; const n = holeN(h), pts = holePts(h);
  const bump = (l, text) => { level = Math.max(level, l); reasons.push({ level: l, text }); };
  if (!surveyWhen(s)) bump(1, 'Invalid date/time in the subheader.'); else good.push('valid timestamp');
  if (s.data.length !== n) bump(2, `Has ${s.data.length} readings, the hole has ${n}.`); else good.push('consistent reading count');
  { const z = zeroTail(s); if (z && z === s.data.length) bump(2, 'Every reading is 0: an empty placeholder survey, not real data. It is left out of the movement figures.');
    else if (z >= 2) { const pts0 = holePts(h); bump(2, `The last ${z} readings (below ${pts0[s.data.length - z - 1].toFixed(1)} m) are all 0: the probe probably did not reach the bottom (blocked or sheared casing?). Cumulative movement is summed from the bottom, so this survey is not valid anywhere in the hole and is left out of the movement figures.`); } }
  if (prev && prev.data.length === s.data.length && s.data.every((r, i) => r.every((v, j) => v === prev.data[i][j]))) bump(1, 'Exactly the same readings as the previous survey (a duplicate copy?). It adds nothing to the trend; consider excluding it.');
  let spikes = 0;
  if (s.data.length === n) for (const c of [0, 1]) {
    const r = checkReview(s, c, holeK(h)), nm = 'AB'[c];
    
    const topN = Math.max(8, Math.ceil(0.12 * n)), pf = prev && prev.data.length === n ? checkReview(prev, c, holeK(h)).flags : [];
    const isEnd = i => i < topN || i >= n - topN, topF = r.flags.filter(isEnd), rest = r.flags.filter(i => !isEnd(i));
    if (topF.length >= 2 && rest.length <= 1 && topF.filter(i => pf.includes(i)).length >= Math.ceil(0.4 * topF.length)) {
      const rg = a => !a.length ? '' : a.length === 1 ? `${pts[a[0]].toFixed(1)} m` : `${pts[a[0]].toFixed(1)} to ${pts[a[a.length - 1]].toFixed(1)} m`, tp = topF.filter(i => i < topN), bt = topF.filter(i => i >= topN);
      bump(1, `${nm} checksum failures only near the ${tp.length && bt.length ? 'top and bottom' : tp.length ? 'top' : 'bottom'} of the hole (${[rg(tp), rg(bt)].filter(Boolean).join(' and ')}), as in the previous survey: probably a persistent end effect (stick-up, casing, probe settling), not a bad survey. Treat movement there with care.`);
      if (rest.length) bump(1, `Isolated ${nm} checksum anomaly at ${pts[rest[0]].toFixed(1)} m (#${rest[0] + 1}).`);
      spikes += r.flags.length;
      if (ref) { const cs = checksum(s, c).filter((v, i) => !r.flags.includes(i)), st = stats(cs); if (st.std > Math.max(r.guideStd, 3 * ref[c].std)) bump(st.std > Math.max(3 * r.guideStd, 5 * ref[c].std) ? 2 : 1, `${nm} checksum scatter away from the ends (std ${st.std.toFixed(1)}) is well above this hole's usual ${ref[c].std.toFixed(1)}.`); }
      continue;
    }
    if (r.flags.length >= 3) bump(r.flags.length >= Math.max(5, Math.ceil(0.1 * n)) ? 2 : 1, `Several ${nm} checksum failures (readings ${r.flags.slice(0, 6).map(i => '#' + (i + 1)).join(', ')}${r.flags.length > 6 ? ', …' : ''}).`);
    else if (r.flags.length) bump(1, `Isolated ${nm} checksum anomaly at ${r.flags.map(i => `${pts[i].toFixed(1)} m (#${i + 1})`).join(', ')}.`);
    spikes += r.flags.length;
    /* a change in mean checksum between surveys is cancelled by the two opposite passes (Mikkelsen 2003): noted, not flagged. Unequal changes are caught by the bias check. */
    if (prev && prev.data.length === n) { const pm = stats(checksum(prev, c)).mean; if (Math.abs(r.st.mean - pm) > 30 * unitC(h)) good.push(`${nm} mean checksum changed ${(r.st.mean - pm).toFixed(0)} counts since the previous survey (cancels out; not an error by itself)`); }
    if (ref && r.st.std > Math.max(r.guideStd, 3 * ref[c].std)) bump(r.st.std > Math.max(3 * r.guideStd, 5 * ref[c].std) ? 2 : 1, `${nm} checksum scatter (std ${r.st.std.toFixed(1)}) is well above this hole's usual ${ref[c].std.toFixed(1)}.`);
  }
  if (!spikes && s.data.length === n) good.push('no checksum spikes');
  for (const e of errorChecks(h, s, prev)) bump(e.level, e.text);
  { const sc = stepCheck(h, s, prev, ref); if (sc) bump(sc.level, sc.text); }
  const label = level === 0 ? 'Pass' : level === 1 ? 'Review' : 'Potential bad survey';
  return { level, label, reasons, good };
}
/* gaps in a time-stamped record (hourly SAA data and the like) */
function dataGaps(times, nowMs) {
  const t = times.slice().sort((a, b) => a - b); if (t.length < 3) return { frequent: false, n: t.length };
  const gaps = t.slice(1).map((v, i) => v - t[i]), med = median(gaps), frequent = med < 36 * 3600e3 && med > 0;
  const last = t[t.length - 1], out = { frequent, median: med, last, ageHours: nowMs ? (nowMs - last) / 3600e3 : NaN, daysSinceLast: nowMs ? (nowMs - last) / DAY : NaN, gaps: [] };
  if (frequent) t.slice(1).forEach((v, i) => { const g = v - t[i]; if (g > 3 * med && g > 3 * 3600e3) out.gaps.push({ from: t[i], to: v, missing: Math.round(g / med) - 1 }); });
  out.gaps.sort((a, b) => b.missing - a.missing); out.totalMissing = out.gaps.reduce((a, g) => a + g.missing, 0);
  if (frequent && nowMs) out.missingNow = Math.max(0, Math.floor((nowMs - last) / med) - 1);
  return out;
}
/* everything the dashboard and the summary table show for one hole */
function summarize(h, base, opt, az0, nowMs) {
  const sets = datedSorted(h, base); if (!sets.length || !surveyWhen(base)) return null;
  const latest = sets[sets.length - 1], prevSet = sets.length > 1 ? sets[sets.length - 2] : base, pts = holePts(h);
  const A = displacement(h, latest, base, 0, opt), B = displacement(h, latest, base, 1, opt);
  const rr = A.cx.map((a, i) => Math.hypot(a, B.cx[i])); let mi = 0; rr.forEach((v, i) => { if (v > rr[mi]) mi = i; });
  const zones = detectZones(h, latest, base, opt, sets, az0, 3), z = zones[0] || null;
  const mk = level => {
    const { rows, pts: sp } = levelSeries(h, sets, base, opt, level, az0), L = sp[sp.length - 1], Pv = sp[sp.length - 2];
    const net = Math.hypot(L.a, L.b), prevStep = Pv ? { mm: Math.hypot(L.a - Pv.a, L.b - Pv.b), az: azimuthOf(L.a - Pv.a, L.b - Pv.b, az0) } : null;
    return { level, rows, sp, net, az: azimuthOf(L.a, L.b, az0), prevStep, rates: rateWindows(sp, az0), reg: regressionRate(sp, null), reg365: regressionRate(sp, 365), acc: acceleration(sp), cps: changePoints(sp) };
  };
  const top = mk({ top: true }), zone = z ? mk({ lo: z.lo, hi: z.hi }) : null, main = zone || top;
  const qref = qaRef(h);
  let qa = qaSurvey(h, latest, prevSet === base ? null : prevSet, qref);
  
  const steps = []; let flip = null;
  if (qref && qref.step) {
    const bt0 = surveyWhen(base).getTime(), all = sets.concat([base]).sort((x, y) => surveyWhen(x) - surveyWhen(y)), every = [];
    for (let i = 1; i < all.length; i++) { const c = stepCheck(h, all[i], all[i - 1], qref); if (c) every.push({ t: surveyWhen(all[i]).getTime(), mm: c.mm, s: all[i], v: c.v, bigI: c.bigI, big: c.big }); }
    const mag = v => Math.hypot(...v.map(x => Math.hypot(x[0], x[1])));
    for (let a = 0; a < every.length; a++) for (let b = a + 1; b < every.length; b++) {
      const A = every[a], B = every[b]; if (Math.abs(A.bigI - B.bigI) > 2) continue;
      const sum = A.v.map((x, i) => [x[0] + B.v[i][0], x[1] + B.v[i][1]]); if (mag(sum) < 0.15 * Math.min(mag(A.v), mag(B.v))) { A.flip = B.flip = true; }
    }
    /* an unpaired switch to the same state (odd number of switches) is part of the same flip */
    for (const x of every) if (!x.flip) for (const y of every) if (y.flip && Math.abs(x.bigI - y.bigI) <= 2) { const d = x.v.map((q, i) => [q[0] - y.v[i][0], q[1] - y.v[i][1]]), e = x.v.map((q, i) => [q[0] + y.v[i][0], q[1] + y.v[i][1]]); if (Math.min(mag(d), mag(e)) < 0.15 * mag(y.v)) { x.flip = true; break; } }
    const fl = every.filter(x => x.flip);
    if (fl.length) {
      const segs = [...new Set(fl.flatMap(x => x.v.map((y, i) => (Math.hypot(y[0], y[1]) > 0.25 * x.big ? i : -1)).filter(i => i >= 0)))].sort((p, q) => p - q), pts = holePts(h);
      const k = holeK(h), dif = segs.map(i => [((latest.data[i][0] - latest.data[i][1]) - (base.data[i][0] - base.data[i][1])) * k, ((latest.data[i][2] - latest.data[i][3]) - (base.data[i][2] - base.data[i][3])) * k]);
      const fm = Math.max(...fl.map(x => x.big));
      let places = 1; for (let i = 1; i < segs.length; i++) if (segs[i] - segs[i - 1] > 2) places++;
      flip = { n: fl.length, places, from: pts[segs[0]], to: pts[segs[segs.length - 1] + 1], size: fm, affectsNet: Math.max(...dif.map(d => Math.hypot(d[0], d[1]))) > 0.5 * fm, times: fl.map(x => x.t) };
    }
    for (const x of every) if (x.t > bt0 && !x.flip) steps.push({ t: x.t, mm: x.mm, s: x.s });
  }
  if (latest.rev && /^accepted/.test(latest.rev.status) && qa.level > 0) qa = { ...qa, level: 0, accepted: true, was: qa.level };
  return { latest, base, prev: prevSet, n: sets.length, max: { mm: rr[mi], depth: pts[mi], idx: mi }, zones, zone: z, top, zoneSum: zone, main, qa, gaps: dataGaps(sets.concat([base]).map(s => surveyWhen(s).getTime()), nowMs), az0, steps, flip };
}
const fmt1 = v => (isFinite(v) ? v.toFixed(1) : 'n/a');
/* where the flips are: one zone, or several separate depths (a flaky string) */
const flipWhere = (F, f) => F.places > 1 ? `at ${F.places} separate depths between ${f(F.from)} and ${f(F.to)} m` : `between ${f(F.from)} and ${f(F.to)} m`;
function interpret(S) {
  const t = [], m = S.main, zt = S.zone ? `Movement is concentrated at ${fmt1(S.zone.lo)} to ${fmt1(S.zone.hi)} m (peak ${fmt1(S.zone.peak)} mm in one reading at ${fmt1(S.zone.peakDepth)} m).` : 'No candidate movement zone stands out in the incremental profile.';
  t.push(zt);
  t.push(`Net movement at the ${S.zone ? 'zone' : 'top of the hole'} since the baseline is ${fmt1(m.net)} mm toward ${isNaN(m.az) ? 'n/a' : m.az.toFixed(0) + '° (' + compass(m.az) + ')'}.`);
  const r30 = m.rates[30], r90 = m.rates[90], lt = m.rates.long;
  if (r90 && lt) { const ratio = lt.rate > 0 ? r90.rate / lt.rate : NaN; t.push(`The last 90 days ran at ${fmt1(r90.rate)} mm/yr against ${fmt1(lt.rate)} mm/yr since the baseline${isFinite(ratio) ? ` (${ratio >= 1.3 ? 'higher than' : ratio <= 0.7 ? 'lower than' : 'similar to'} the long-term rate)` : ''}.`); }
  if (m.prevStep && m.prevStep.mm > 0 && S.zone && S.zone.net > 0) { const d = m.prevStep.az, a0 = m.az; if (isFinite(d) && isFinite(a0)) { const diff = Math.abs(((d - a0 + 540) % 360) - 180); t.push(`The latest increment points ${diff <= 30 ? 'in about the same direction as' : diff <= 60 ? 'somewhat away from' : 'in a clearly different direction from'} the established movement direction.`); } }
  if (m.acc && m.acc.flag) t.push(`Rate ${m.acc.dir} from ${fmt1(m.acc.before)} to ${fmt1(m.acc.now)} mm/yr between the previous ${m.acc.days} days and the last ${m.acc.days} days.`);
  if (S.flip) t.push(`Readings ${flipWhere(S.flip, fmt1)} switch back and forth between two states (${S.flip.n} switches of up to ${fmt1(S.flip.size)} mm, returning to the same values): a reading or processing artefact, not ground movement${S.flip.affectsNet ? '; the baseline and latest readings are in different states, so net movement at that depth includes it' : ''}.`);
  if ((S.steps || []).length) t.push(`${S.steps.length} sudden step${S.steps.length > 1 ? 's' : ''} in the record (${S.steps.map(x => new Date(x.t).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + fmt1(x.mm) + ' mm').join('; ')}): figures that span ${S.steps.length > 1 ? 'them' : 'it'} include the jump.`);
  if (m.cps.length) t.push('Possible change(s) in behaviour around ' + m.cps.map(c => new Date(c.t).toLocaleDateString('en', { month: 'short', year: 'numeric' }) + ` (${fmt1(c.before)} to ${fmt1(c.after)} mm/yr)`).join('; ') + '.');
  return t;
}
const sumRow = (name, S) => {
  const m = S ? S.main : null, f = (v, d) => (isFinite(v) ? v.toFixed(d) : '');
  if (!S) return [name, '', '', '', '', '', '', '', '', '', '', '', ''];
  return [name, surveyLabel(S.latest).replace(/,/g, ''), surveyLabel(S.base).replace(/,/g, ''), f(S.max.mm, 1), f(S.max.depth, 1), S.zone ? `${S.zone.lo.toFixed(1)}-${S.zone.hi.toFixed(1)}` : '', f(m.prevStep ? m.prevStep.mm : NaN, 1), f(m.rates[30] ? m.rates[30].rate : NaN, 1), f(m.rates[90] ? m.rates[90].rate : NaN, 1), f(m.rates.long ? m.rates.long.rate : NaN, 1), f(m.az, 0), compass(m.az), S.qa.label + (S.qa.reasons.length ? ': ' + S.qa.reasons.map(r => r.text).join(' ').replace(/,/g, ';') : '')];
};
const SUM_HEAD = ['Instrument', 'Last reading', 'Baseline', 'Total displacement max (mm)', 'Depth of max (m)', 'Candidate movement zone (m)', 'Movement since previous (mm)', '30-day rate (mm/yr)', '90-day rate (mm/yr)', 'Long-term rate (mm/yr)', 'Direction (deg)', 'Direction', 'QA status'];
function summaryCsv(rowsByHole) { return [SUM_HEAD.join(',')].concat(rowsByHole.map(r => r.map(v => String(v).includes(',') ? `"${v}"` : v).join(','))).join('\n') + '\n'; }
/* displacement-time table: every defined depth range, directions A and B (and resultant) side by side, with rates */
// Tabulate uses start clocks, independent of the computer's DST rules.
// The noon fallback and legacy colon interpretation are inferred from native tables.
function dtClock(s) {
  const stamp=atlasTime(s);
  if(stamp) return { t:Date.parse(stamp.replace(' ','T')+'Z'), label:stamp.slice(11) };
  const raw = (s.head[1] || '').trim(), colon = raw.includes(':');
  const minute = startMinute(raw), valid = !!minute, n = +minute;
  const hh = valid ? Math.floor(n/100) : 12, mm = valid ? n%100 : 0;
  const d = s.head[0].trim();
  return { t:Date.UTC(+d.slice(4), +d.slice(0,2)-1, +d.slice(2,4), hh, mm),
    label:String(hh).padStart(2,'0') + ':' + String(mm).padStart(2,'0') +
      (!valid ? ' (assumed)' : colon ? ' (parsed)' : '') };
}
function dtStamp(s) { return dtClock(s).t; }
// Inferred from gTILT 3.72 latest-increment exports, including the Nov 2024 precision transition.
// Keep original start clocks intact. Quantize only the Classic time calculation.
function classicStamp(s) {
  return classicTime(dtStamp(s));
}
function classicTime(ms) {
  const epoch=Date.UTC(1980,0,1);
  return epoch+Math.fround((ms-epoch)/864e5)*864e5;
}
function dtSeries(sets) {
  return sets.filter(s => surveyWhen(s) && !s.excluded).sort((a,b) => dtStamp(a)-dtStamp(b));
}
// Display only. Classic 500 mm array tables appear to scale integral counts
// in Single precision and format seven significant digits before printing mm.
function dtMillimetres(h,zone,key,i) {
  const value=zone[key][i];
  if(!Number.isFinite(value))return '';
  const plain=()=>value.toFixed(3);
  if(key!=='res' || !atlas500(h) || h.dtPrecision!=='classic' || holeK(h)!==0.01)return plain();
  const counts=[zone.a[i]*100,zone.b[i]*100];
  if(!counts.every(n=>Number.isFinite(n) && Math.abs(n-Math.round(n))<1e-8))return plain();
  const scaled=counts.map(n=>Math.fround(Math.round(n)*Math.fround(0.01)));
  const magnitude=Math.fround(Math.hypot(...scaled));
  // Round the decimal digits directly to avoid a second binary rounding at a tie.
  const [digits,exp]=magnitude.toExponential(6).split('e');
  return (Math.round(Number(digits+'e'+(Number(exp)+3)))/1000).toFixed(3);
}
// Display estimate for the Classic 24 h signed columns only. Sum the zone
// from top to bottom in Single on the integral GT500 grid. Never substitute
// these numbers into the stored series, resultant, alarms or source comparisons.
function classicZoneSum(cx,lo,hi) {
  let sum=0;
  for(let i=Math.min(lo,hi);i<Math.max(lo,hi);i++) {
    const count=(cx[i]-cx[i+1])*100;
    if(!Number.isFinite(count) || Math.abs(count-Math.round(count))>1e-8)return NaN;
    sum=Math.fround(sum+Math.round(count)*Math.fround(0.01));
  }
  return lo>hi?-sum:sum;
}
function dtDaily(z,key,i) {
  const value=z[key][i];
  if(!Number.isFinite(value))return '';
  const display=z.displayRates?.[key]?.[i];
  // Only allow a final-digit rounding difference. Preserve zero and sign.
  if(Number.isFinite(display) && Math.sign(display)===Math.sign(value) &&
      Math.abs(display-value)<0.00005)return display.toFixed(4);
  return value.toFixed(4);
}
function dtTable(h, base, opt, sets, ranges, rateHours) {
  const S = dtSeries(sets);
  const stamp=plotClock(h,opt,rateHours===.001), native=classicLookback(h,opt);
  const t = S.map(stamp), t0 = surveyWhen(base) ? stamp(base) : t[0];
  const cx = [0, 1].map(c => S.map(s => displacement(h, s, base, c, opt).cx));
  const zones = ranges.map(r => {
    const a = cx[0].map(c => dtValue(h, c, r[0], r[1])), b = cx[1].map(c => dtValue(h, c, r[0], r[1])), res = a.map((v, i) => Math.hypot(v, b[i])), hr = rateHours || 0.001;
    const zone = { r, label: dtBounds(h,r).join("/")+" m", a, b, res, ra: lookbackRate(t, a, hr, native), rb: lookbackRate(t, b, hr, native), rr: lookbackRate(t, res, hr, native) };
    if(native && atlas500(h) && hr===24 && holeK(h)===0.01) {
      const pts=holePts(h), [lo,hi]=r.map(x=>dtIndex(h,pts,x));
      zone.displayRates={};
      for(const [axis,key] of ['ra','rb'].entries()) {
        const sums=cx[axis].map(c=>classicZoneSum(c,lo,hi));
        zone.displayRates[key]=lookbackRate(t,sums,hr,true);
      }
    }
    return zone;
  });
  return { S, t, days: t.map(x => (x - t0) / 864e5), zones };
}
/* ---- slope summary table row (per hole): zone-summed cumulative A/B points [{t(ms),a,b}] relative to the baseline at t0 ---- */
const rateText = (v, dec) => { if (v == null || !isFinite(v)) return ''; const d = dec || 0, q = Math.pow(10, -d); return v < q / 2 ? '<' + q.toFixed(d) : v.toFixed(d); };
function siteRow(pts, o) {
  o = o || {}; const dec = o.dec || 0, az0 = o.az0 || 0, t0 = o.t0 != null ? o.t0 : (pts[0] ? pts[0].t : 0), D = 864e5;
  const P = pts.filter(p => isFinite(p.t) && isFinite(p.a) && isFinite(p.b)).sort((x, y) => x.t - y.t), M = p => Math.hypot(p.a, p.b);
  if (!P.length) return { years: [], since: null, cum: null, az: null, last: null, first: null, n: 0 };
  const L = P[P.length - 1], first = P[0], years = (o.years || []).map(y => {
    const inY = P.filter(p => new Date(p.t).getFullYear() === y), end = inY[inY.length - 1]; if (!end) return { y, rate: null, text: '', from: null, to: null, span: null };
    const prev = P.filter(p => new Date(p.t).getFullYear() < y), st = prev.length ? prev[prev.length - 1] : { t: t0, a: 0, b: 0 }, days = (end.t - st.t) / D;
    /* annualized vector movement rate: size of the vector change between the two surveys (not the change in distance from baseline) */
    const ch = o.rateMode === 'dist' ? M(end) - M(st) : Math.hypot(end.a - st.a, end.b - st.b); /* 'dist' = older workbook method: change in distance from baseline */
    const rate = days > 0 ? ch / days * YR : null; return { y, rate, text: rateText(rate, dec), from: st.t, to: end.t, span: days };
  });
  const dSince = (L.t - t0) / D, since = dSince > 0 ? M(L) / dSince * YR : null; /* points are measured from the baseline, so M(L) is the net vector movement */
  return { years, since: { rate: since, text: rateText(since, dec) }, cum: { mm: M(L), text: M(L).toFixed(dec) }, az: azimuthOf(L.a, L.b, az0), last: L.t, first: first.t, n: P.length };
}
/* ---- movement-zone history: candidate zones tracked through the surveys ---- */
function zoneHistory(h, base, opt, az0) {
  const sets = datedSorted(h, base); if (sets.length < 2 || !surveyWhen(base)) return [];
  const ix = sets.map((_, i) => i), step = Math.ceil(ix.length / 50), pick = [...new Set(ix.filter(i => i % step === 0).concat([ix.length - 1]))], tracks = [];
  for (const i of pick) {
    let zs = []; try { zs = detectZones(h, sets[i], base, opt, sets.slice(0, i + 1), az0, 3); } catch (e) {}
    const hit = new Set();   // a track counts once per survey, even if two zones of that survey fall on it (was 13/12)
    for (const z of zs) {
      const t = tracks.find(k => z.lo < k.hi + 0.5 && z.hi > k.lo - 0.5);
      if (t) { if (!hit.has(t)) { t.det++; hit.add(t); } t.last = i; t.lo = z.lo; t.hi = z.hi; } else { const nt = { first: i, last: i, det: 1, lo: z.lo, hi: z.hi }; tracks.push(nt); hit.add(nt); }
    }
  }
  const lastI = pick[pick.length - 1];
  return tracks.filter(t => t.det >= 2 || t.last === lastI).sort((a, b) => a.first - b.first).map((t, k) => {
    const { pts } = levelSeries(h, sets, base, opt, { lo: t.lo, hi: t.hi }, az0), L = pts[pts.length - 1], rw = rateWindows(pts, az0);
    return { id: 'SZ-' + (k + 1), firstDate: surveyWhen(sets[t.first]), lastDate: surveyWhen(sets[t.last]), lo: t.lo, hi: t.hi, det: t.det, of: pick.length, active: t.last === lastI, net: Math.hypot(L.a, L.b), az: azimuthOf(L.a, L.b, az0), r90: rw[90] ? rw[90].rate : NaN, rLong: rw.long ? rw.long.rate : NaN };
  });
}
/* ---- alarm levels (set by the user; never inferred) ---- */
const alarmIdx = (levels, v) => { let k = -1; (levels || []).forEach((L, i) => { if (isFinite(v) && L.level > 0 && Math.abs(v) >= L.level) k = Math.max(k, i); }); return k; };

/* ---- probe bias helper: median change of every survey against the baseline (or the previous survey) ---- */
function biasTable(h, base, mode) {
  const n = holeN(h), k = holeK(h), S = h.surveys, bi = S.indexOf(base), out = [];
  S.forEach((s, i) => {
    if (s === base || s.excluded || s.data.length !== n) return;
    const ref = mode === 'prev' ? S.slice(0, i).reverse().find(x => !x.excluded) : base; if (!ref || ref.data.length !== n || ref === s) return;
    const mc = medianChanges(s, ref, stableIdx(h)), cs = c => stats(checksum(s, c)).mean, cr = c => stats(checksum(ref, c)).mean;
    const ZA = Math.round(mc.ZA), ZB = Math.round(mc.ZB);
    out.push({ i, s, ref, m: mc.m, ZA, ZB, effA: ZA * k * n, effB: ZB * k * n, csA: cs(0), csB: cs(1), dcsA: cs(0) - cr(0), dcsB: cs(1) - cr(1), cur: parseCorr(s), likely: Math.abs(ZA) > Math.max(3 * unitC(h), 2.5 * mc.seA) || Math.abs(ZB) > Math.max(3 * unitC(h), 2.5 * mc.seB), seA: mc.seA, seB: mc.seB });
  });
  return out;
}

/* ---- GTILT.OUT (time plot coordinates) reader and comparison ---- */
function parseGtiltOut(text) {
  const blocks = [];
  let group = [], positions = [], pendingBasis = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const header = /Hole No\.?\s*(.*?)\s+Direction\s*(?:=\s*)?(Resultant(?: of A and B)?|[AB])\b/i.exec(line);
    if (header) {
      // A paired PRN has two displacement series. Only single-axis tables carry rates.
      const directions = /^Resultant/i.test(header[2]) ? ['R'] :
        Array.from(line.slice(header.index).matchAll(/\bDirection\s*=?\s*([AB])\b/gi), m => m[1].toUpperCase());
      group = directions.map(axis => ({ hole: header[1].trim(), dir: 'ABR'.indexOf(axis),
        paired: directions.length === 2, labels: [], basis: pendingBasis, rows: [], rejected: 0 }));
      pendingBasis = '';
      blocks.push(...group);
      positions = [];
      continue;
    }
    if (/^INCLINOMETER TIME PLOT COORDINATES/i.test(line)) { group = []; pendingBasis = ''; continue; }
    if (!group.length && /^Rates based/i.test(line)) pendingBasis = line;
    if (!group.length || !line) continue;
    if (/^Rates based/i.test(line)) { group.forEach(b => b.basis = line); continue; }
    const headings = [...raw.matchAll(/\bZone\s+\d+/gi)];
    if (headings.length) { positions = headings.map(m => m.index); continue; }
    const labels = [...raw.matchAll(/-?\d*\.?\d+\/-?\d*\.?\d+/g)];
    if (labels.length && !group[0].rows.length) {
      const cols = [];
      labels.forEach((m,i) => {
        // Fixed-width reports may leave zone 1 blank while using zone 2.
        const column=raw.includes('\t') ? raw.slice(0,m.index).split('\t').length-3 : -1;
        const slot = column>=0 ? column : positions.length ? nearestIdx(positions, m.index) : i;
        cols[slot] = m[0];
      });
      const width = Math.ceil((positions.length || cols.length) / group.length);
      group.forEach((b,i) => b.labels = cols.slice(i * width,(i+1) * width));
      continue;
    }
    const row = /^(\d{4}-\d{2}-\d{2}|\d{8})\s+(?:((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)\s+)?(.+)$/.exec(line);
    if (!row) continue;
    const values = row[3].split(/\s+/).map(Number);
    // Classic omits the entire rate group when its clock has not advanced.
    // Only accept that shorter layout with explicit zone headings and a
    // previous row at the same printed time. Never infer a zero rate.
    const width = positions.length / 2, prior = group[0].rows.at(-1);
    const d = row[1], date = d.length === 8 ? d.slice(4)+'-'+d.slice(0,2)+'-'+d.slice(2,4) : d;
    const blank = group.length===1 && width>0 && values.length===1+width &&
      (/latest increment/i.test(group[0].basis) || /^Rates based on 24-hour lookback$/i.test(group[0].basis)) && prior?.date===date && prior.days===values[0];
    const k = blank ? width : (values.length - 1) / 2;
    if (!values.every(Number.isFinite) || !Number.isInteger(k) || k < 1 ||
        (positions.length && width !== k)) {
      group.forEach(b => b.rejected++);
      continue;
    }
    group.forEach((b,i) => b.rows.push({date, clock:row[2], days:values[0], disp:values.slice(1+i*k,1+(i+1)*k),
      rate:b.paired || blank ? null : values.slice(1+k)}));
  }
  return blocks.filter(b => b.rows.length || b.rejected);
}
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Use explicit export depths without modifying saved project ranges.
function referenceZones(b, fallback) {
  const zones = [];
  for (let z=0; z<(b.rows[0]?.disp.length || 0); z++) {
    const label = b.labels[z];
    const active = b.rows.some(r => r.disp[z] !== 0 || (r.rate && r.rate[z] !== 0));
    if (!label && !active && (b.labels.some(Boolean) || !fallback[z])) continue;
    const range = label ? label.split('/').map(Number) : fallback[z];
    zones.push({z, label, range, inferred:!label});
  }
  return zones;
}
function compareOut(blocks, T) {
  const mine = T.S.map((s,i) => ({date:isoDay(surveyWhen(s)), clock:dtClock(s).label, i}));
  return blocks.map(b => {
    const used = new Set(), pairs = [];
    const sameTime = (r,x) => r.date===x.date && (!r.clock || x.clock===r.clock);
    const sameSequence = !b.rejected && b.rows.length===mine.length &&
      b.rows.every((r,i) => sameTime(r,mine[i]));
    const repeated = new Set();
    const keys = new Set();
    for (const r of b.rows) {
      const clock = r.date+' '+r.days;
      if (keys.has(clock)) repeated.add(clock);
      keys.add(clock);
      if (sameSequence) {
        // Nearest elapsed day can swap adjacent rows once the export rounds time.
        pairs.push([r,pairs.length]);
        continue;
      }
      const choices = mine.filter(x => sameTime(r,x) && !used.has(x.i));
      choices.sort((x,y) => Math.abs(T.days[x.i]-r.days)-Math.abs(T.days[y.i]-r.days));
      if (choices.length) { used.add(choices[0].i); pairs.push([r,choices[0].i]); }
    }
    const zones = [];
    for (let z=0; z<Math.min(b.rows[0]?.disp.length || 0,T.zones.length); z++) {
      const zone = T.zones[z];
      if (!zone || !pairs.length) continue;
      const key = ['a','b','res'][b.dir], rk = ['ra','rb','rr'][b.dir];
      const rows = pairs.map(([r,i]) => ({date:r.date,clock:mine[i].clock,number:i+1,g:r.disp[z],j:zone[key][i],
        dayTolerance:r.clock ? .000000501 : Math.abs(r.days)>=1000 ? .500001 : .005001, gr:r.rate ? r.rate[z] : null, jr:zone[rk][i],days:r.days,jdays:T.days[i]}));
      const rates = rows.filter(x => Number.isFinite(x.gr) && Number.isFinite(x.jr));
      // A printed zero on the baseline is a placeholder, not a measured rate.
      const mismatches = rows.filter(x => {
        x.rateMismatch = !b.paired && !(x.number===1 && x.gr===0 && x.days===0 && x.jdays===0) &&
          Number.isFinite(x.gr)!==Number.isFinite(x.jr);
        return x.rateMismatch;
      }).length;
      zones.push({z, glabel:b.labels[z] || '', jlabel:zone.label, rows, mismatches,
        maxDisp:Math.max(...rows.map(x => Math.abs(x.g-x.j))),
        maxRate:rates.length ? Math.max(...rates.map(x => Math.abs(x.gr-x.jr))) : null,
        maxDays:Math.max(...rows.map(x => Math.abs(x.days-x.jdays)))});
    }
    return {hole:b.hole,dir:b.dir,matched:pairs.length,gtiltRows:b.rows.length,opentiltRows:mine.length,zones,basis:b.basis,
      repeated:repeated.size,sameSequence};
  });
}
function compareReference(h, base, opt, b) {
  const refs = referenceZones(b,h.ranges || []);
  const hr = /(\d+)\s*-?\s*day/i.exec(b.basis || '');
  const pts = holePts(h);
  const valid = refs.filter(x => x.range && x.range.every(Number.isFinite) &&
    x.range[0] < x.range[1] && x.range[0] >= pts[0]-0.051 && x.range[1] <= pts[pts.length-1]+0.051 &&
    dtIndex(h,pts,x.range[0]) !== dtIndex(h,pts,x.range[1]));
  const daily = /24\s*-?\s*hour/i.test(b.basis);
  const hours = daily ? 24 : hr ? Number(hr[1])*24 : .001;
  const table = dtTable(h,base,{...opt,sourceClock:true},h.surveys,valid.map(x => x.range),hours);
  const indexed = [];
  valid.forEach((x,i) => indexed[x.z] = table.zones[i]);
  const result = compareOut([b],{...table,zones:indexed})[0];
  // Counterfactual only. A Classic GTL stores minutes and its plotted time
  // appears to use Single days. Never substitute these rates for source rates.
  if (atlas500(h) && !b.paired && (daily || /latest increment/i.test(b.basis))) {
    const times = table.t.map(t => classicTime(Math.floor(t/60000)*60000));
    result.clockCheck = daily ? '24-hour lookback' : 'latest increment';
    for (const zone of result.zones) {
      const rates = lookbackRate(times,indexed[zone.z][['a','b','res'][b.dir]],hours,true);
      for (const row of zone.rows) {
        const i = row.number-1;
        row.classicRate = rates[i];
        if (!i) continue;
        row.sourceSeconds = (table.t[i]-table.t[i-1])/1000;
        row.classicSeconds = (times[i]-times[i-1])/1000;
        row.clockMatch = (row.rateMismatch || Math.abs(row.gr-row.jr)>.00005001) &&
          (Number.isFinite(row.gr) ? Math.abs(row.gr-row.classicRate)<=.00005001 :
            row.classicSeconds===0 && !Number.isFinite(row.classicRate));
      }
    }
  }
  result.missing = refs.length-valid.length;
  result.inferred = valid.some(x => x.inferred);
  result.rejected = b.rejected || 0;
  return result;
}
if (typeof module !== 'undefined') Object.assign(module.exports,{referenceZones,compareReference});
if (typeof module !== 'undefined') module.exports = Object.assign(module.exports || {}, { zoneHistory, alarmIdx, biasTable, parseGtiltOut, compareOut, isoDay, dtTable, classicZoneSum, dtDaily, dtMillimetres, datedSorted, levelSeries, rateWindows, regressionRate, acceleration, changePoints, detectZones, errorChecks, qaRef, qaSurvey, dataGaps, summarize, interpret, sumRow, SUM_HEAD, summaryCsv, linFit, siteRow, rateText });


