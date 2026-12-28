/* ===================== MEASURAND VDV EXPORT (P3.2 scaffold, not connected to the app) =====================
   Column names come from Measurand's DIY export article: Sensor_dX_###, Sensor_dY_### (vertex relative to the
   previous vertex) and Sensor_Z_### (vertex position). The article does not state units, signs, vertex order or
   the rows around the header, so none of these are assumed here. index.html does not load this file.
   Confirm the layout against a paired processed gTILT export before connecting it to an import screen. */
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
function parseVdv(text) {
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
    if (!stamp && !records.length && !/\d{4}-\d/.test(cell[timeCol] || '')) { afterHeader.push(line); return; }
    const r = { line: at + 2 + n, stamp, sourceTime: cell[timeCol] || '', record: recCol < 0 ? null : cell[recCol], ok: false, why: '', raw: {} };
    if (cell.length === header.length + 1 && cell.at(-1) === '') cell.pop();
    let missing = 0;
    for (const key of ['dX', 'dY', 'Z']) {
      r.raw[key] = vertices.map(k => cell[cols[key].get(k)] ?? '');
      r[key] = r.raw[key].map(s => {
        const v = s === '' ? NaN : Number(s);
        if (!Number.isFinite(v)) { missing++; return NaN; }
        decimals[key] = Math.max(decimals[key], vdvDecimals(s) ?? 0);
        return v;
      });
    }
    if (!stamp) r.why = 'invalid calendar date or time';
    else if (cell.length !== header.length) r.why = cell.length + ' columns instead of ' + header.length;
    else if (missing) r.why = missing + ' missing or non-numeric values';
    else r.ok = true;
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
if (typeof module !== 'undefined') module.exports = { looksLikeVdv, parseVdv, compareVdv, screenVdv };
