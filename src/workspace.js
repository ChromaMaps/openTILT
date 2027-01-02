/* ===================== USER INTERFACE ===================== */
if (typeof document !== 'undefined') (function () {
  const $ = id => document.getElementById(id);
  const DEF = { rateDays: '1', colorMode: 'gtilt', symbols: 'auto', lw: 1, layout: 'both', company: '', path: '', elev: false, rateUnit: 'day', timeMono: false, corrField: 4, holes: {}, latest: '#d62728', other: '#a0a6af', latestOn: true, colA: '#1f4eb4', colB: '#2ca02c' };
  let prefs = { ...DEF };
  try { const s = JSON.parse(localStorage.getItem('openTILT.prefs2') || 'null'); if (s) prefs = { ...DEF, ...s }; else if (localStorage.getItem('openTILT.colour') === 'lastred') prefs.colorMode = 'lastred'; } catch (e) {}
  /* settings saved by older versions (or hand-edited / damaged) must not stop the app from starting: fix wrong types */
  function cleanPrefs() {
    const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
    if (!isObj(prefs)) prefs = { ...DEF };
    for (const k of ['holes', 'aliases', 'layouts', 'pdfPresets']) if (prefs[k] !== undefined && !isObj(prefs[k])) prefs[k] = {};
    if (!isObj(prefs.holes)) prefs.holes = {};
    for (const k of Object.keys(prefs.holes)) if (!isObj(prefs.holes[k])) prefs.holes[k] = { refElev: '' };
    for (const k of ['ui', 'tbl']) if (prefs[k] !== undefined && !isObj(prefs[k])) delete prefs[k];
    if (prefs.ui && !isObj(prefs.ui.c)) prefs.ui.c = {};
    if (prefs.ui && prefs.ui.ovCols !== undefined && !Array.isArray(prefs.ui.ovCols)) delete prefs.ui.ovCols;
    if (prefs.ui && prefs.ui.hf !== undefined && !isObj(prefs.ui.hf)) delete prefs.ui.hf;
    for (const k of ['theme', 'holeNav', 'colorMode', 'symbols', 'layout', 'qaMode']) if (prefs[k] !== undefined && typeof prefs[k] !== 'string') { if (k in DEF) prefs[k] = DEF[k]; else delete prefs[k]; }
  }
  try { cleanPrefs(); } catch (e) { prefs = { ...DEF }; }
  const savePrefs = () => { try { localStorage.setItem('openTILT.prefs2', JSON.stringify(prefs)); } catch (e) {} try { if (li >= 0 && hole) record(); } catch (e) {} };
  CORR_FIELD.idx = Math.min(13, Math.max(0, (+prefs.corrField || 4) - 1));
  let hole = null, base = null, checked = new Set(), dirty = false, fileName = 'hole.gtl', spiralOn = false, env = null, qaCache = new WeakMap(), sumCache = null, ver = 0;
  let ptype = 'cd', dir = 0, opt = newOpt(), view = { scales: {}, depth: null }, ghosts = [], corrSet = null, hilite = -1, hoverSurvey = null, drawerOpen = false, keepTraces = true;
  $('colorSel').innerHTML = Object.keys(PALETTES).map(k => `<option value="${k}">${PALETTES[k]}</option>`).join(''); if (!PALETTES[prefs.colorMode]) prefs.colorMode = 'gtilt'; $('colorSel').value = prefs.colorMode; $('layoutSel').value = prefs.layout; $('symSel').value = prefs.symbols;

  const selected = () => { const l = hole.surveys.filter(s => checked.has(s) && !s.excluded); return l.some(s => !surveyWhen(s)) ? l.filter(s => !surveyWhen(s)).concat(l.filter(s => surveyWhen(s))) : l; };
  const msg = t => `<div id="drop">${esc(t)}</div>`;
  const holeExtra = () => { const e = (prefs.holes[holeName(hole)] = prefs.holes[holeName(hole)] || { refElev: '' }); if (e.az0 === undefined) e.az0 = 0; if (e.skew === undefined) e.skew = ''; return e; };
  let logs = [], li = -1, ovPage = null;
  /* depth range as "−0.6 to 0.9 m" (a dash after a minus sign is hard to read) */
  const mtxt = v => (isFinite(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) : 'n/a');
  /* a zone that ends within ~1.5 m of the top reading is usually stick-up / casing / collar movement, not ground movement */
  const zoneTxt = z => `${mtxt(z.lo)} to ${mtxt(z.hi)} m${z.collar ? ' (at collar)' : ''}`;
  /* two open logs with the same hole name: tell them apart by file name */
  const isDup = L => logs.filter(x => holeName(x.hole) === holeName(L.hole)).length > 1;
  const shortTag = L => { const st = L.fileName.replace(/\.[^.]+$/, ''), nm = holeName(L.hole); const rest = st.toLowerCase().startsWith(nm.toLowerCase()) ? st.slice(nm.length).replace(/^[\s_\-.]+/, '') : st; return rest || (L.fileName.match(/\.([^.]+)$/) || [, L.fileName])[1]; };
  const fileTag = (L, full) => (L && isDup(L) ? ` <span class="ftag" title="${esc(L.fileName)}: two open logs share this hole name">${esc(full ? L.fileName : shortTag(L))}</span>` : '');
  /* recent rate: the nearest survey at least 90 days back, else since baseline */
  const recentNote = r => (!r ? '' : r.W === 'long' ? 'since baseline' : r.days <= 135 ? 'last 90 d' : `over ${Math.round(r.days)} d`);
  const azIsSet = e => !!(e && (e.azSet || +e.az0));
  const stash = () => { if (li >= 0 && logs[li]) Object.assign(logs[li], { hole, base, checked, dirty, fileName, view, ghosts, corrSet, spiralOn, env }); };
  /* ---------- undo / redo: snapshots of the log (data, headers, ranges, scales, base, geology, orientation) ---------- */
  let redrawHook = null;
  const HIST_MAX = 60, cl = o => (o == null ? o : structuredClone(o));
  const hist = () => { const L = logs[li]; return L.hist || (L.hist = { undo: [], redo: [], snap: null, key: '' }); };
  function snapNow() { return { hole: cl(hole), base: hole.surveys.indexOf(base), corr: corrSet ? hole.surveys.indexOf(corrSet) : -1, checked: hole.surveys.map((s, i) => (checked.has(s) ? i : -1)).filter(i => i >= 0), view: cl(view), extra: cl(holeExtra()), spiralOn }; }
  const histKey = () => ver + '|' + hole.surveys.indexOf(base) + '|' + JSON.stringify([view, prefs.holes[holeName(hole)], spiralOn]);
  function record() {
    if (li < 0 || !hole) return; autosaveSoon(); const H = hist(), k = histKey(); if (k === H.key) return;
    const now = Date.now(); if (H.snap && H.t && now - H.t < 250 && H.undo.length) { try { H.snap = snapNow(); H.key = k; H.t = now; } catch (e) {} undoBtns(); return; }   // same user action (e.g. savePrefs then touch): one undo step
    H.t = now;
    try { if (H.snap) { H.undo.push(H.snap); if (H.undo.length > HIST_MAX) H.undo.shift(); H.redo.length = 0; } H.snap = snapNow(); H.key = k; } catch (e) { H.snap = null; }
    undoBtns();
  }
  function undoBtns() { const H = li >= 0 && logs[li] ? hist() : null; $('btnUndo').disabled = !H || !H.undo.length; $('btnRedo').disabled = !H || !H.redo.length; }
  function applySnap(s) {
    const keepSel = hole && hole.surveys.length === s.hole.surveys.length ? hole.surveys.map((x, i) => (checked.has(x) ? i : -1)).filter(i => i >= 0) : s.checked;
    hole = cl(s.hole); logs[li].hole = hole; base = hole.surveys[s.base] || hole.surveys[0]; corrSet = s.corr >= 0 ? hole.surveys[s.corr] || null : null;
    checked = new Set(keepSel.map(i => hole.surveys[i]).filter(Boolean)); view = logs[li].view = cl(s.view) || { scales: {}, depth: null }; if (s.extra) prefs.holes[holeName(hole)] = cl(s.extra); savePrefs0();
    spiralOn = s.spiralOn; applyReviews(); ghosts = []; hilite = -1; dirty = true; ver++; qaCache = new WeakMap(); sumCache = null; stash(); hist().key = histKey();
    renderTabs(); renderList(); render(); drawer(); undoBtns(); if (redrawHook) { try { redrawHook(); } catch (e) {} }
  }
  const savePrefs0 = () => { try { localStorage.setItem('openTILT.prefs2', JSON.stringify(prefs)); } catch (e) {} };
  function undo() { if (li < 0) return; const H = hist(); if (!H.undo.length || !H.snap) { $('status').textContent = 'Nothing to undo.'; return; } const prev = H.undo.pop(); H.redo.push(H.snap); applySnap(prev); H.snap = snapNow(); H.key = histKey(); undoBtns(); $('status').textContent = `Undone (${H.undo.length} earlier step${H.undo.length === 1 ? '' : 's'} left).`; }
  function redo() { if (li < 0) return; const H = hist(); if (!H.redo.length) { $('status').textContent = 'Nothing to redo.'; return; } const nx = H.redo.pop(); H.undo.push(H.snap); applySnap(nx); H.snap = snapNow(); H.key = histKey(); undoBtns(); $('status').textContent = 'Redone.'; }
  function refreshAll() {
    document.body.classList.remove('dragging'); ver++; qaCache = new WeakMap(); sumCache = null; hilite = -1;
    if (li >= 0 && hole) { try { syncSkew(); } catch (e) {} renderTabs(); renderList(); render(); drawer(); undoBtns(); }
    banner([]); $('status').textContent = 'Refreshed: plots, survey list, QA and summary were recalculated.';
  }
  function activate(i) {
    if (ovPage) ovPage.close();
    /* keep each log's QA and summary caches while nothing has changed (ver), so switching back to a big SAA log is instant */
    if (li >= 0 && logs[li] && logs[li].hole === hole) logs[li]._cache = { ver, qa: qaCache, sum: sumCache };
    stash(); li = i; const L = logs[i];
    hole = L.hole; base = L.base; checked = L.checked; dirty = L.dirty; fileName = L.fileName; view = L.view; ghosts = L.ghosts; corrSet = L.corrSet; spiralOn = !!L.spiralOn; env = L.env || null; hilite = -1; hoverSurvey = null;
    { const c = L._cache; if (c && c.ver === ver) { qaCache = c.qa; sumCache = c.sum && c.sum.S && c.sum.S.base === L.base ? c.sum : null; } else { qaCache = new WeakMap(); sumCache = null; } }
    applyReviews();
    { const H = hist(); if (!H.snap) { try { H.snap = snapNow(); H.key = histKey(); } catch (e) {} } undoBtns(); }
    sideSet(false);     document.title = 'openTILT – ' + fileName; banner([]); renderTabs(); renderList(); render(); drawer();
  }
  /* GTILT keeps the plot full scales in the .gtl trailer (CD A,B | ID A,B | AP A,B | DT y max,min): use them on load */
  function viewFromFile(h) {
    const f = h.fileScales, out = {}; if (!f || h.scalesDefault) return out;
    for (const k of ['cd', 'id', 'ap']) if (f[k] && f[k].some(v => v > 0)) out[k] = f[k].slice();
    if (f.dty && Number.isFinite(f.dty[0]) && Number.isFinite(f.dty[1]) && f.dty[0] > f.dty[1]) out.dty = f.dty.slice();
    return out;
  }
  function autoFullFor(h, b, kind, c, o) {
    const plot = h.surveys.filter(s => (kind==='ap'||s !== b) && s.data.length === holeN(h)); if (!plot.length) return null;
    const dd = plot.map(s => kind === 'ap' ? absolute(h, s, c, o) : displacement(h, s, b, c, o));
    return fullScale(kind === 'id' ? dd.map(d => d.ix) : dd.map(d => d.cx), null);
  }
  /* before writing a .gtl: copy the scales on screen into the file's scale lines (so GTILT shows the same plots) */
  function syncScales(h, b, v) {
    const f = h.fileScales; if (!f) return;
    const S = v.scales || {}, o = newOpt(); let ch = false;
    for (const k of ['cd', 'id', 'ap']) for (const c of [0, 1]) {
      let x = S[k] && S[k][c] > 0 ? S[k][c] : null;
      if (x === null && h.scalesDefault) x = autoFullFor(h, b, k, c, o);
      if (x !== null && +x !== f[k][c]) { x = +(+x).toFixed(6); if (f[k][c] !== x) { f[k][c] = x; ch = true; } }
    }
    let y = S.dty && isFinite(S.dty[0]) && isFinite(S.dty[1]) && S.dty[0] > S.dty[1] ? S.dty : null;
    if (!y && h.scalesDefault && h.ranges.length) { let m = 0; for (const s of h.surveys.filter(surveyWhen)) { const cx = displacement(h, s, b, 0, o).cx, cy = displacement(h, s, b, 1, o).cx; for (const r of h.ranges) m = Math.max(m, Math.abs(dtValue(h, cx, r[0], r[1])), Math.abs(dtValue(h, cy, r[0], r[1]))); } if (m > 0) { const F = niceFull(m); y = [F, -F]; } }
    if (y && (f.dty[0]!==+y[0] || f.dty[1]!==+y[1])) { const a = +(+y[0]).toFixed(6), z = +(+y[1]).toFixed(6); if (f.dty[0] !== a || f.dty[1] !== z) { f.dty = [a, z]; ch = true; } }
    if (ch) h.scalesDirty = true;
  }
  /* openTILT geology -> GTILT drawings. Layers: a line at each boundary across the cumulative plot and the layer name;
     markers: a line and its note. Items openTILT wrote earlier (remembered per hole) are replaced, GTILT's own drawings kept. */
  function geoDrawItems(h) {
    const ex = prefs.holes[holeName(h)] || {}, st = ex.strat || {}, el = hdrElev(h), y = d => +(el !== '' && isFinite(+el) ? +el - d : -d).toFixed(3);
    const items = [], ln = d => items.push({ x1: 0, y1: y(d), x2: 100, y2: y(d), a: 0, b: 0, text: '' });
    const L = (st.layers || []).filter(l => isFinite(+l.top) && isFinite(+l.bot)).sort((a, b) => a.top - b.top), done = new Set();
    for (const l of L) { if (!done.has(+l.top)) { ln(+l.top); done.add(+l.top); } if (l.name) items.push({ x1: 3, y1: y((+l.top + +l.bot) / 2), x2: 0, y2: 0, a: 0, b: 0, text: l.name }); if (!done.has(+l.bot)) { ln(+l.bot); done.add(+l.bot); } }
    for (const m of st.marks || []) if (isFinite(+m.depth)) { const placement=['L','R'].includes(m.side)?m.side:''; items.push({ placement, x1: 0, y1: y(+m.depth), x2: 100, y2: y(+m.depth), a: 0, b: 0, text: '' }); if (m.text) items.push({ placement, x1: 65, y1: y(+m.depth), x2: 0, y2: 0, a: 0, b: 0, text: m.text }); }
    return items.map(d => ({ ...d, text: String(d.text).replace(/[\r\n]+/g, ' ') }));
  }
  // Generated drawings are appended in order. Only replace a complete, exact
  // suffix. A native edit, deletion or reorder takes precedence over local data.
  function drawingState(h) {
    const ex = prefs.holes[holeName(h)] || {}, keys = ex.gtlDrawn || [], rows = h.gdraw || [];
    if (!keys.length) return { own: rows, conflict: false };
    const start = rows.length - keys.length;
    if (start < 0 || !keys.every((key,i) => key === gdrawKey(rows[start+i])))
      return { own: rows, conflict: true };
    return { own: rows.slice(0,start), conflict: false };
  }
  // GTL uses single-byte labels and fixed-width, three-decimal coordinates.
  // Keep unsupported overlays in the project without altering the GTL block.
  function geologyIssue(items) {
    if (items.some(d => /[^\x20-\xff]/.test(d.text)))
      return 'GTL labels require Latin-1 text. Use JSON for other characters.';
    if (items.some(d => [d.y1,d.y2].some(y => !Number.isFinite(y) || Math.abs(y) >= 1000000 || y.toFixed(3).length > 10)))
      return 'Layer or marker elevations exceed the GTL coordinate width.';
    return '';
  }
  function permitGtlExport(holes) {
    for (const h of holes) {
      const issue = stratForSave(h).issue;
      if (issue) {
        notify(holeName(h) + ' — ' + issue + ' Correct the geology or save a project instead. No GTL files were exported.');
        return false;
      }
    }
    return true;
  }
  function stratForSave(h) {
    const ex = prefs.holes[holeName(h)] || {}, {own,conflict} = drawingState(h);
    if (conflict) return {out:null,keys:ex.gtlDrawn};
    if (h.stratBad) return { out: null, keys: ex.gtlDrawn || [] };   // damaged drawing block: written back exactly as read
    const mine = ex.geoToGtl ? geoDrawItems(h) : [], out = own.concat(mine);
    const issue = geologyIssue(mine);
    if (issue) return {out:null,keys:ex.gtlDrawn || [],issue};
    const same = out.length === (h.gdraw || []).length && out.every((d, i) => gdrawLine(d) + '\n' + d.text === gdrawLine(h.gdraw[i]) + '\n' + h.gdraw[i].text);
    return { out: same ? null : out, keys: mine.map(d => gdrawLine(d) + '\n' + d.text) };
  }
  const gtlText = (h, b, v) => { syncScales(h, b, v); const sf = stratForSave(h); h.stratOut = sf.out; const t = writeGtl(h); h.stratOut = null;
    const ex = prefs.holes[holeName(h)]; if (ex && (ex.geoToGtl || ex.gtlDrawn)) { const k = sf.keys.length ? sf.keys : undefined; if (JSON.stringify(ex.gtlDrawn) !== JSON.stringify(k)) { ex.gtlDrawn = k; savePrefs(); } }
    if (sf.out) { const nh = readGtl(t); h.trailer = nh.trailer; h.gdraw = nh.gdraw; h.stratAt = nh.stratAt; }
    return t; };
  /* GTILT drawings worth drawing in openTILT: those not written by openTILT from its own geology (that is drawn already) */
  function gdrawShown(h) { return drawingState(h).own; }
  let bulkLoad = false;
  const tickDefault = h => { const d = datedOnly(h), c = d.filter(s => !incomplete(s)); return c.length ? c : d; };   // surveys ending in zero readings start unticked (they would swamp the plot scale)
  const datedOnly = h => { const d = h.surveys.filter(s => surveyWhen(s)); return d.length ? d : h.surveys; };
  function addLog(h, name, tickAll) {
    stash(); if (bulkLoad) { logs.push({ hole: h, base: initialSurvey(h), checked: new Set(tickAll === false ? [] : thin(tickDefault(h), 40)), dirty: false, fileName: name, view: { scales: viewFromFile(h), depth: null }, ghosts: [], corrSet: null, spiralOn: false, env: null }); return logs[logs.length - 1]; }
    logs.push({ hole: h, base: initialSurvey(h), checked: new Set(tickAll === false ? [] : thin(tickDefault(h), 40)), dirty: false, fileName: name, view: { scales: viewFromFile(h), depth: null }, ghosts: [], corrSet: null, spiralOn: false, env: null });
    activate(logs.length - 1); return logs[li];
  }
  async function closeLog(i) {
    stash(); const L = logs[i];
    if (L.dirty && !(await askConfirm('Close this log?', `${L.fileName} has unsaved changes. Close it anyway?`, 'Close without saving', true))) return;
    i = logs.indexOf(L); if (i < 0) return;
    logs.splice(i, 1);
    if (!logs.length) { li = -1; hole = null; base = null; checked = new Set(); dirty = false; corrSet = null; document.title = 'openTILT'; renderTabs(); $('list').innerHTML = ''; $('baseSel').innerHTML = ''; render(); drawer(); return; }
    li = Math.min(li, logs.length - 1); if (i < li) li--; else if (i === li) li = Math.min(i, logs.length - 1);
    const k = li; li = -1; activate(k);
  }
  /* instrument navigation: one source of truth. Side list or GTILT-style tabs, chosen by the user; nothing below two open logs */
  /* instrument navigation: one source of truth. 'side' list, GTILT-style 'tabs', or a 'float'ing window you can drag around; nothing below two open logs */
  const narrow = () => innerWidth <= 900;
  const navMode = () => { const m = prefs.holeNav || (prefs.sideHoles === false ? 'tabs' : 'side'); return m === 'float' && narrow() ? 'side' : m; };
  const sideMode = () => navMode() !== 'tabs';
  const useSideHoleList = () => logs.length >= 2 && sideMode();
  const useTabs = () => logs.length >= 2 && !sideMode();
  const navSeg = sm => { const m = navMode(), b = (k, l, t) => `<button type="button" data-nav="${k}" aria-pressed="${m === k}" class="${m === k ? 'on' : ''}" title="${t}">${m === k ? '✓ ' : ''}${l}</button>`;
    return `<span class="seg navseg" role="group" aria-label="Borehole navigation" title="Borehole navigation">${b('side', sm ? 'List' : 'Side list', 'Instrument list in the left panel')}${b('tabs', 'Tabs', 'GTILT-style tabs above the plot')}${narrow() ? '' : b('float', 'Window', 'A floating instrument list you can drag anywhere and resize')}</span>`; };
  function setNavMode(m) { if (m === true) m = 'side'; else if (m === false) m = 'tabs'; if (navMode() === m) return; prefs.holeNav = m; prefs.sideHoles = m !== 'tabs'; savePrefs0(); navApply(); const b = document.querySelector(`[data-nav="${m}"]`); if (b) b.focus(); }
  /* the floating window reuses the same Instruments panel: it is moved into the window and back, never duplicated */
  let hfHome = null;
  function floatApply() {
    const pnl = $('holesPnl'), want = useSideHoleList() && navMode() === 'float'; let w = $('holeFloat');
    if (!hfHome) hfHome = { parent: pnl.parentNode, next: pnl.nextSibling };
    if (want) {
      if (!w) {
        w = document.createElement('div'); w.id = 'holeFloat'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', 'Instruments (floating window)');
        w.innerHTML = '<div class="hfh" title="Drag to move · drag the bottom-right corner to resize"><span>⠿ Instruments</span><span class="hfnav"></span><button type="button" class="sm" id="hfDock" title="Put the list back in the left panel">Dock</button></div><div class="hfb"></div>';
        document.body.appendChild(w); const g = prefs.ui.hf || {};
        const place = () => { const W = Math.min(Math.max(+g.w || 340, 330), innerWidth - 20), H = Math.min(Math.max(+g.h || 440, 200), innerHeight - 60); w.style.width = W + 'px'; w.style.height = H + 'px'; w.style.left = Math.max(4, Math.min(isFinite(g.x) ? g.x : innerWidth - W - 30, innerWidth - W - 4)) + 'px'; w.style.top = Math.max(50, Math.min(isFinite(g.y) ? g.y : 110, innerHeight - H - 4)) + 'px'; }; place();
        const save = () => { const r = w.getBoundingClientRect(); prefs.ui.hf = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; uiSave(); };
        const hd = w.querySelector('.hfh');
        hd.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); const r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; hd.setPointerCapture(e.pointerId); w.classList.add('drag');
          const mv = ev => { w.style.left = Math.max(0, Math.min(ev.clientX - dx, innerWidth - 60)) + 'px'; w.style.top = Math.max(0, Math.min(ev.clientY - dy, innerHeight - 30)) + 'px'; };
          const up = () => { hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); w.classList.remove('drag'); save(); }; hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up); });
        hd.addEventListener('keydown', e => { const k = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key]; if (!k || e.altKey) return; e.preventDefault(); const r = w.getBoundingClientRect(); w.style.left = Math.max(0, r.left + k[0]) + 'px'; w.style.top = Math.max(0, r.top + k[1]) + 'px'; save(); }); hd.tabIndex = 0;
        if (window.ResizeObserver) { let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (w.isConnected && !w.classList.contains('drag')) save(); }, 300); }).observe(w); }
        w.querySelector('#hfDock').onclick = () => setNavMode('side');
      }
      if (pnl.parentNode !== w.querySelector('.hfb')) w.querySelector('.hfb').appendChild(pnl);
      pnl.classList.remove('c'); w.style.display = '';
    } else {
      if (pnl.parentNode !== hfHome.parent) hfHome.parent.insertBefore(pnl, hfHome.next && hfHome.next.parentNode === hfHome.parent ? hfHome.next : null);
      if (w) w.style.display = 'none';
    }
  }
  function navApply() { renderTabs(); holesList(); }
  function renderTabs() {
    stash(); const T = $('logtabs'), on = useTabs(); T.style.display = on ? 'flex' : 'none'; if (!on) { T.innerHTML = ''; return; }
    T.innerHTML = logs.map((L, i) => `<div class="ltab${i === li ? ' on' : ''}" data-i="${i}" title="${esc(holeName(L.hole))} · ${esc(L.fileName)}" role="tab" tabindex="0" aria-selected="${i === li}"><span>${esc(holeName(L.hole) || L.fileName)}${holeName(L.hole) && holeName(L.hole)!==L.fileName.replace(/\.[^.]+$/,"")?" · "+esc(L.fileName):""}${L.dirty ? '<b class="ud" title="Unsaved changes"> •</b>' : ''}</span><button type="button" class="tx" data-x="${i}" title="Close this log" aria-label="Close ${esc(L.fileName)}">×</button></div>`).join('') + `<span class="tabsnav">${navSeg()}</span>`;
  }
  let moveLevel = { top: true }, moveFrom = null, moveTo = null;
  const azBase = () => { const e = holeExtra(); return e.skew !== '' ? +e.skew : +e.az0 || 0; };
  const syncSkew = () => { opt.spiral = spiralOn && opt.corr; if (!hole) { opt.delta = 0; return; } const e = holeExtra(); opt.delta = e.skew !== '' ? (+e.skew || 0) - (+e.az0 || 0) : 0; };
  const isTime = () => ptype === 'rdt' || ptype === 'dt' || ptype === 'sst' || ptype === 'rate';
  function P() {
    const corrSets = hole ? selected().filter(hasCorr) : [], kinds = new Set(); for (const s of corrSets) { const c = parseCorr(s); if (c.ZA || c.ZB) kinds.add('bias'); if (c.ROTA || c.ROTB) kinds.add('rotation'); if (c.CALA || c.CALB) kinds.add('calibration'); if (c.cmp) kinds.add('depth'); }
    return { alarms: hole ? alarmsActive() : null, rateDays: prefs.rateDays || '1', events: hole ? (holeExtra().events || []) : [], env: env, proc: hole ? `PROCESSING: ${opt.corr || opt.cmp ? 'CORRECTED' : 'RAW'}   |   Relative to baseline: ${surveyShort(ptype === 'xy' && moveFrom && hole.surveys.includes(moveFrom) ? moveFrom : base)}   |   ${opt.corr || opt.cmp ? (kinds.size ? 'Corrections: ' + [...kinds].join(' + ') : 'No corrections stored on the plotted surveys') : (corrSets.length ? 'Stored corrections ignored' : 'No corrections stored')}${opt.delta ? '   |   Axes rotated (skew)' : ''}` : '', gdraw: hole && prefs.showGeo !== false ? gdrawShown(hole) : null, gElev: hole ? hdrElev(hole) : '', strat: hole && prefs.showGeo !== false && !drawingState(hole).conflict && ((holeExtra().strat || {}).layers || []).concat((holeExtra().strat || {}).marks || []).length ? holeExtra().strat : null, layout: prefs.layout, colorMode: prefs.colorMode, symbols: prefs.symbols, lw: prefs.lw, company: prefs.company, path: prefs.path || fileName, refElev: hole ? (holeExtra().refElev || hdrElev(hole)) : '', elev: prefs.elev, scales: view.scales, depth: view.depth, azBase: hole ? azBase() : 0, azKnown: hole ? (+holeExtra().az0 !== 0 || holeExtra().skew !== '') : false, skew: hole ? holeExtra().skew : '', latest: prefs.latest, other: prefs.other, latestOn: prefs.latestOn, colA: prefs.colA, colB: prefs.colB, rateUnit: prefs.rateUnit, timeMono: !!prefs.timeMono };
  }

  /* ---------- hole bar above the plot: which hole, slope, last reading, previous / next ---------- */
  function holebar() {
    const el = $('holebar'); if (!el) return; if (!hole || li < 0) { el.style.display = 'none'; return; }
    const r = regOf(hole), n = logs.length, ds = hole.surveys.map(x => surveyWhen(x)).filter(Boolean).map(Number), last = ds.length ? Math.max(...ds) : null, age = last ? Math.max(0, Math.floor((Date.now() - last) / 864e5)) : null;
    const ex = prefs.holes[holeName(hole)] || {}, azOk = azIsSet(ex), bits = [r.slope, r.line ? 'Line ' + r.line : '', r.year ? 'Installed ' + r.year : (firstYear(hole) ? 'First read ' + firstYear(hole) : '')].filter(Boolean);
    el.style.display = 'flex';
    el.innerHTML = `<b class="hbn${n>1?' withSwitch':''}" id="hbName" title="${esc(holeName(hole))}: jump to another hole (or just start typing a name)">${esc(holeName(hole))}</b>${n>1?`<span class="bhSwitch"><button id="hbPrev" aria-label="Previous borehole">‹</button><select id="bhSelect" aria-label="Borehole">${logs.map((L,i)=>`<option value="${i}" ${i===li?'selected':''}>${i+1}. ${esc(holeName(L.hole))} · ${esc(L.fileName)}${(i===li?dirty:L.dirty)?' *':''}</option>`).join('')}</select><button id="hbNext" aria-label="Next borehole">›</button><span class="hint" id="hbPos"></span></span>`:''}${fileTag(logs[li], true)}<span class="hbs">${bits.map(esc).join(' · ')}</span><button class="sm hbk" id="hbK" title="Probe sensitivity from the .gtl header (units for a 30° tilt) and the resulting scale factor k = interval ÷ 4C. Click to edit.">${reviewSensitivity(hole) ? '⚠ Review sensitivity' : 'Sensitivity'} ${esc(String(holeConst(hole)))} · k ${holeK(hole).toFixed(4)} mm/count</button>${r.status ? `<span class="hbst">${esc(r.status)}${r.asOf ? ' · ' + esc(r.asOf) : ''}</span>` : ''}<button class="sm" id="hbSet" title="Instrument settings: azimuth, skew, survey interval, elevation" aria-label="Instrument settings">⚙</button><span class="hbl">${last ? `Last read ${esc(dFmt(last))} (${age} d ago)` : 'No dated survey'}</span>${n > 1 ? `<button class="sm" id="hbOv" title="Site overview: which holes need attention">Site overview</button>` : ''}`;
    $('hbName').onclick = () => palette('', true); $('hbSet').onclick = instrumentDialog; $('hbK').onclick = mainHeaderDialog; if ($('hbOv')) $('hbOv').onclick = siteOverview; const pv = $('hbPrev'), nx = $('hbNext');
    if (pv) {
      const select=$('bhSelect');
      select.onchange=()=>switchBorehole(+select.value,'#bhSelect');
      pv.onclick=()=>switchBorehole((li+n-1)%n,'#hbPrev');
      nx.onclick=()=>switchBorehole((li+1)%n,'#hbNext');
    }
    hbNavUpdate();
  }
  /* ---------- rendering ---------- */
  function figure() {
    syncSkew();
    if (ptype.startsWith('pair')) return pageSvg(ptype,0) || msg('Tick surveys to plot.');
    if (ptype === 'xy') {
      const plot = selected().filter(s => s !== base && surveyWhen(s));
      if (!plot.length) return msg('Tick one or more surveys (other than the baseline) in the list on the left.');
      return xyPage({ hole, base: moveFrom && hole.surveys.includes(moveFrom) ? moveFrom : base, sets: plot.filter(s => s !== (moveFrom || base)), opt, level: moveLevel, P: P() });
    }
    if (!isTime()) {
      const plot = selected().filter(s => ptype==='ap'||s !== base);
      if (!plot.length) return msg('Tick one or more surveys (other than the baseline) in the list on the left.');
      return profilePage({ hole, base, sets: plot, opt, col: dir, kind: ptype, P: P(), ghosts: ptype === 'cd' ? ghosts : [], ranges: hole.ranges, hilite, hoverSurvey });
    }
    const dated = hole.surveys.filter(s => surveyWhen(s) && !s.excluded);
    const rs = hole.ranges;
    let controls = `<div class="ranges"><b>Depth ranges (m):</b>`;
    for (let i = 0; i < 3; i++) controls += `<input type="text" id="r${i}a" value="${rs[i] ? rs[i][0] : ''}" placeholder="top"> to <input type="text" id="r${i}b" value="${rs[i] ? rs[i][1] : ''}" placeholder="bottom">&nbsp;`;
    controls += `<button id="btnRanges">Apply</button> <span class="hint">DT = movement of the shallower end relative to the deeper end of each range. Blank = unused.</span></div>`;
    if (!rs.length || !dated.length) return controls + msg(rs.length ? 'No surveys with a valid date.' : 'Enter at least one depth range above and press Apply.');
    return controls + timePage({ hole, base, sets: dated, opt, col: ptype==='rdt'?2:dir, kind: ptype==='rdt'?'dt':ptype, ranges: rs, P: P() });
  }
  let hoverRaf = 0;
    function hoverDraw() { if (!hole || isTime() || ptype === 'xy') return; cancelAnimationFrame(hoverRaf); hoverRaf = requestAnimationFrame(() => { try { $('view').innerHTML = figure(); tightenView(); if ($('axpop').style.display === 'block') axPanel(); } catch (e) {} }); }
    function render() {
    const v = $('view'); holebar();
    syncPlotChoice();
    $('btnProfile').setAttribute('aria-pressed', String(!!hole && ptype === 'cd'));
    if (!hole) toggleTools(false);
    $('btnDTPlot').setAttribute('aria-pressed', String(!!hole && ptype === 'dt'));
    document.body.classList.toggle('empty-log', !hole);
    $('tickCount').textContent = hole ? `${selected().length} of ${hole.surveys.length} ticked` : '';
    $('dirSeg').style.display = ptype.startsWith('pair') || ptype==='rdt' || ptype === 'res' || ptype === 'xy' ? 'none' : '';
    $('timeMonoWrap').style.display = isTime() ? 'inline-flex' : 'none'; $('timeMono').checked = !!prefs.timeMono;
      $('rateSel').style.display = ptype === 'rate' ? '' : 'none'; $('rateSel').value = prefs.rateDays || '1';
    const rawMode = !(opt.corr || opt.cmp); $('procSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.p===(opt.native?'native':rawMode?'raw':opt.corr&&opt.cmp?'corr':'custom')));
    $('btnCorrToggle').hidden = !hole;
    const nc = hole ? selected().filter(hasCorr).length : 0; $('corrBadge').textContent = `${nc} stored`; $('corrBadge').style.display = hole ? '' : 'none';
    /* processing context: what the plot is based on (V25) */
    const pn = $('procNote'); pn.style.display = hole ? '' : 'none'; pn.className = 'procnote' + (rawMode ? ' raw' : '');
    if (hole) { const ex = holeExtra(), sk = ex.skew !== '' && ex.skew !== undefined && ex.skew !== null, pv = opt.native?'Classic comparison · Cal and depth off':rawMode ? 'Raw view' : opt.corr && opt.cmp ? 'Corrected view' : 'Custom processing', d3 = v => String(Math.round(+v) % 360).padStart(3, '0') + '°';
      const pTip = opt.native?'Native comparison uses zero shift and rotation, Classic accumulation and latest-increment timing. Stored calibration and depth corrections are ignored.': ['ap','pairap'].includes(ptype) ? 'Absolute position excludes calibration and depth adjustment. Stored marks indicate available corrections.' : rawMode ? 'Raw view: stored corrections are temporarily ignored (they are not deleted). Click to switch to the Corrected view.' : opt.corr && opt.cmp ? (nc ? nc + ' plotted survey(s) have stored corrections applied (bias, rotation, calibration, depth). Click to switch to the Raw view.' : 'No plotted survey has stored corrections, so this equals the Raw view. Click to switch to the Raw view.') : 'Custom processing set in the Corrections panel.';
      pn.innerHTML = `<a href="#" data-cx="base" title="Change the baseline survey">Baseline: ${base && surveyWhen(base) ? esc(dFmt(surveyWhen(base))) : 'n/a'}</a><span class="sep">|</span><a href="#" data-cx="proc" title="${esc(pTip)}">${ex.rotationMode === 'rst' ? 'RST angles' : ex.rotationMode === 'absolute' ? 'Compass' : 'gTILT Classic'} · ${pv}${!rawMode && nc ? ` (${nc} stored)` : ''}</a><span class="sep">|</span><a href="#" data-cx="az" title="Direction of the A groove. Click to change.">${azIsSet(ex) ? 'A0 azimuth: ' + d3(ex.az0) : 'A0 azimuth not set'}</a>${sk ? `<span class="sep">|</span><a href="#" data-cx="az" title="The A and B axes are rotated to this direction. Click to change.">Plot A: ${d3(ex.skew)}</a>` : ''}${(() => { const st = ex.strat || {}, nl = (st.layers || []).length, nm = (st.marks || []).length; const t = drawingState(hole).conflict ? 'Review changed geology' : nl || nm ? (prefs.showGeo === false ? 'Geology hidden' : `Geology: ${nl} layer${nl === 1 ? '' : 's'}${nm ? `, ${nm} marker${nm === 1 ? '' : 's'}` : ''}`) : gdrawShown(hole).length ? 'gTILT drawings ('+gdrawShown(hole).length+')' : 'Add geology'; return `<span class="sep">|</span><a href="#" data-cx="geo" title="Geology / stratigraphy layers and markers for this hole. Click to edit.">${t}</a>`; })()}`; }
    document.body.classList.toggle('nolog', !hole);
    if (!hole) { $('axpop').style.display = 'none'; dateNote(); $('sumbar').style.display = 'none'; $('procNote').style.display = 'none'; v.innerHTML = emptyWorkspace();
      $('pickWorkspace').onclick = () => $('workspaceFiles').click(); status(); return; }
    v.innerHTML = figure(); tightenView(); if ($('axpop').style.display === 'block') setTimeout(axPanel, 0);
    if ($('btnRanges')) $('btnRanges').onclick = applyRanges;
    dateNote();
    sumbar(); instCard(); status(); panelSums(); compactBars(); holesList();
  }
  function getSummary(h, b, o, az, key) {
    return summarize(h, b, o, az, Date.now());
  }
  function currentSummary() {
    if (!hole || !base) return null; syncSkew();
    const key = [ver, hole.surveys.length, hole.surveys.indexOf(base), opt.corr, opt.cmp, opt.spiral, opt.delta, azBase()].join('|');
    if (!sumCache || sumCache.key !== key) { let S = null; try { S = getSummary(hole, base, opt, azBase()); } catch (e) { S = null; } sumCache = { key, S }; }
    return sumCache.S;
  }
  /* latest values of each depth range against the user's alarm levels */
  function alarmRows() {
    const A = alarmsActive(); if (!A || !hole || !base || !hole.ranges.length) return null; currentSummary();
    if (sumCache && sumCache.al !== undefined) return sumCache.al;
    let out = null;
    try {
      syncSkew(); const T = dtTable(hole, base, opt, hole.surveys, hole.ranges, 720), i = T.S.length - 1;
      if (i >= 0) out = { when: surveyLabel(T.S[i]), rows: T.zones.map(z => { const a = z.a[i], b = z.b[i], r = Math.max(Math.abs(z.ra[i]) || 0, Math.abs(z.rb[i]) || 0), v = Math.max(Math.abs(a), Math.abs(b)); return { label: z.label, a, b, rate: r, dk: alarmIdx(A.dt, v), rk: alarmIdx(A.rate, r), v }; }), A };
    } catch (e) { out = null; }
    if (sumCache) sumCache.al = out; return out;
  }
  const qaMode = () => prefs.qaMode || 'alert';
  const qaShow = lv => qaMode() === 'full' || (qaMode() === 'alert' && lv === 2);
  /* ---- calculation confidence: how much of the shown result rests on unverified conventions ---- */
  function confidence() {
    if (!hole) return null; const sel = selected(), red = [], yel = [], grn = [];
    let rot = 0, cmp = 0, cal = 0, zz = 0;
    if (opt.corr || opt.cmp) sel.forEach(s => { const c = parseCorr(s); if (opt.corr && (Math.abs(c.ROTA) > 1e-12 || Math.abs(c.ROTB) > 1e-12)) rot++; if (opt.cmp && c.cmp) cmp++; if (opt.corr && (Math.abs(c.CALA) > 1e-12 || Math.abs(c.CALB) > 1e-12)) cal++; if (opt.corr && (Math.abs(c.ZA) > 1e-12 || Math.abs(c.ZB) > 1e-12)) zz++; });
    if (rot) red.push(`${rot} plotted survey(s) use rotation corrections (ROTA/ROTB); check combined corrections against the field record`);
    if (cmp) red.push(`${cmp} plotted survey(s) use casing-compression (CMP); not verified against GTILT`);
    if (opt.spiral) red.push('Casing spiral correction is on. Verify the switch when reopening the GTL.');
    if (cal) yel.push(`${cal} plotted survey(s) use calibration. gTILT Plus 3.72 coordinate exports differed in testing`);
    if (zz) yel.push(`${zz} plotted survey(s) use ZA/ZB bias corrections (stored-field location is an assumption)`);
    if (/SAA/i.test(hole.header[2] || '')) yel.push('SAA-derived data: x/y axis mapping must be checked against site orientation; depth is nominal along-array length');
    if (reviewSensitivity(hole)) yel.push('GTL sensitivity 25,000. Verify the original count scale against the probe record before changing the header.');
    if (opt.delta) yel.push('Axes rotated by the skew setting');
    if (!red.length && !yel.length) grn.push(opt.corr || opt.cmp ? 'No unverified corrections are in use' : 'Raw view: no corrections applied');
    const level = red.length ? 2 : yel.length ? 1 : 0;
    return { level, label: ['No correction flags', 'Review settings', 'Unchecked correction in use'][level], reasons: red.concat(yel), good: grn };
  }
  const pill = c => c ? `<span class="pill ${['g', 'y', 'r'][c.level]}" data-audit="1" title="${esc(c.reasons.concat(c.good).join('\n'))}\nClick for the calculation audit">${['🟢', '🟡', '🔴'][c.level]} ${c.label}</span>` : '';
  /* ---- neutral monitoring note: plain statements of fact for reports ---- */
  function monitoringNote(S) {
    const m = S.main, z = S.zone, f = v => (isFinite(v) ? v.toFixed(v >= 10 ? 0 : 1) : 'n/a'), r90 = m.rates[90], rl = m.rates.long, ex = hole.surveys.filter(s => s.excluded).length, al = alarmRows();
    const dt = d => d ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'n/a';
    let t = `${holeName(hole)} was last read on ${dt(surveyWhen(S.latest))}. `;
    t += z ? `Approximately ${f(m.net)} mm of cumulative displacement${isNaN(m.az) ? '' : ' toward ' + m.az.toFixed(0) + '° (' + compass(m.az) + ')'} has developed across the candidate movement zone between ${z.lo.toFixed(1)} and ${z.hi.toFixed(1)} m depth relative to the ${dt(surveyWhen(S.base))} baseline. ` : `Net displacement at the top of the hole is approximately ${f(m.net)} mm relative to the ${dt(surveyWhen(S.base))} baseline; no candidate movement zone exceeded the screening threshold. `;
    if (r90 && rl) { const ratio = rl.rate > 0 ? r90.rate / rl.rate : NaN; t += `Movement during the previous 90 days corresponds to approximately ${f(r90.rate)} mm/yr, compared with ${f(rl.rate)} mm/yr since the baseline${isFinite(ratio) ? (ratio > 1.25 ? ' (higher than the long-term rate)' : ratio < 0.8 ? ' (lower than the long-term rate)' : ' (similar to the long-term rate)') : ''}. `; }
    else if (rl) t += `The rate since the baseline is approximately ${f(rl.rate)} mm/yr. `;
    t += !qaShow(S.qa.level) ? '' : S.qa.level === 0 ? 'The latest survey passed automated QA/QC screening. ' : S.qa.level === 1 ? 'The latest survey was flagged for review by automated QA/QC screening. ' : 'The latest survey failed automated QA/QC screening and has not been reviewed; values above should be treated with caution. ';
    if (al) { const hit = al.rows.filter(r => r.dk >= 0 || r.rk >= 0); t += hit.length ? `Project alarm level(s) exceeded: ${hit.map(r => r.label).join(', ')}. ` : 'No project alarm level is exceeded. '; }
    if (S.flip) t += `Readings ${flipWhere(S.flip, f)} switch back and forth between two states (${S.flip.n} switches of up to ${f(S.flip.size)} mm, each time returning to the same values). Ground does not move back and forth like that: it is a reading or processing artefact (for an SAA often near-horizontal segments at a bend, or a faulty segment)${S.flip.affectsNet ? ', and the baseline and latest readings are in different states, so the net movement at that depth includes it' : ''}. `;
    if ((S.steps || []).length) { const inB = S.steps.filter(x => x.t > surveyWhen(S.base).getTime()); if (inB.length) t += `The record contains ${inB.length} sudden step${inB.length > 1 ? 's' : ''} between consecutive readings (${inB.map(x => `${dt(new Date(x.t))}, ${f(x.mm)} mm`).join('; ')}), more likely disturbance or re-zeroing of the instrument than ground movement; the movement and rates above include ${inB.length > 1 ? 'them' : 'it'}. `; }
    if (ex) t += `${ex} survey(s) are excluded from interpretation. `;
    { const ic = hole.surveys.filter(incomplete); if (ic.length) t += `${ic.length} survey(s) end in zero readings (probe did not reach the bottom, or never read: ${ic.slice(0, 3).map(x => surveyShort(x)).join(', ')}${ic.length > 3 ? ', …' : ''}) and are left out of the movement figures. `; }
    return t.trim() + '\n(Automated screening result; confirm using the cumulative and incremental profiles and site information.)';
  }
  function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2400); }
  /* one copy helper: clipboard API, else the textarea fallback; says "Copied" in the dialog when one is given */
  function legacyCopy(t) { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove(); }
  function copyText(t, d) { const done = () => { if (d && d.say) d.say('Copied to the clipboard.'); else toast('Copied to the clipboard.'); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done).catch(() => { legacyCopy(t); done(); }); else { legacyCopy(t); done(); } }
  function instCard() {
    const el = $('instcard'); const S = hole && currentSummary(); if (!S) { el.style.display = 'none'; return; }
    const m = S.main, r90 = m.rates[90], pv = m.acc, f = v => (isFinite(v) ? v.toFixed(1) : 'n/a'), g = S.gaps || {}, lv = S.qa.level;
    const ratio = pv && pv.before > 0 ? pv.now / pv.before : NaN, trend = !pv ? 'n/a' : pv.flag ? (pv.dir === 'increased' || pv.now > pv.before ? 'Rate higher ↑' : 'Rate lower ↓') : 'Similar →';
    const di = dueInfo(hole), age = di.since, st = !isFinite(age) ? 'n/a' : di.state === 'overdue' ? `Overdue by ${di.late} d` : di.state === 'due' ? 'Due now' : `Current (${age} d ago)`;
    const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
    const adv = !!prefs.ui.adv, ago = isFinite(age) ? ` <span class="hint">${age} d ago</span>` : '', od = di.state === 'overdue' ? ` <b style="color:#b3261e">· overdue by ${di.late} d</b>` : di.state === 'due' ? ' <b style="color:#8a5a00">· due now</b>' : '';
    const speed = isFinite(ratio) && (ratio > 1.25 || ratio < 0.8) ? (ratio > 1.25 ? ' ↑ faster' : ' ↓ slower') : '', rtxt = r90 ? f(r90.rate) + ' mm/yr' + (r90.days > 135 ? ` <span class="hint">(over ${Math.round(r90.days)} d)</span>` : '') + speed : 'n/a';
    el.style.display = ''; el.innerHTML = `<div class="nm">${esc(holeName(hole))}</div><table>${row('Latest', esc(surveyShort(S.latest)) + ago)}${row('Movement', S.zone ? f(S.zoneSum ? S.zoneSum.net : m.net) + ' mm at ' + f(S.zone.lo) + '–' + f(S.zone.hi) + ' m' : f(m.net) + ' mm at top of hole')}${row('Rate', rtxt)}${adv ? row('Baseline', esc(surveyShort(S.base))) + row('Rate before that', pv ? f(pv.before) + ' mm/yr' : 'n/a') + row('Speed vs before', isFinite(ratio) ? ratio.toFixed(1) + '×' : 'n/a') : ''}</table>${(() => { const c = confidence(); return prefs.ui.adv || (c && c.level > 0) ? `<div style="margin-top:4px">${pill(c)}</div>` : ''; })()}<div style="margin-top:4px"><button class="sm" id="ic_note">Copy monitoring summary</button></div>`;
    el.onclick = e => { if (e.target.closest('#ic_note')) { e.stopPropagation(); copyText(monitoringNote(S)); return; } if (e.target.closest('#ic_rev')) { e.stopPropagation(); reviewDialog(); return; } if (e.target.closest('[data-audit]')) { e.stopPropagation(); auditDialog(); return; } summaryDialog(); };
  }
  const ZONE_TIP = '"At collar" means the zone starts at the top reading and ends within about 2.5 m of it: check stick-up, casing and collar condition before reading it as ground movement. Candidate movement zone: identified from the latest incremental profile using automated screening. Confirm against historical profiles, installation details, geology and site conditions. Automated screening is not an engineering conclusion.';
  const qaPlain = lv => ['Latest survey looks fine', 'Latest survey: worth a check', 'Latest survey looks wrong: check it before using the results'][lv] || '';
  function sumbar() {
    const el = $('sumbar'); const S = currentSummary();
    el.classList.remove('attention');
    if (hole && !S) {   // a log with a single usable survey: say why there are no figures instead of an empty bar
      const n = hole.surveys.filter(s => surveyWhen(s) && !s.excluded && !incomplete(s)).length;
      if (n < 2) { el.style.display = ''; el.innerHTML = `<span class="hint">${n ? 'Only one usable survey so far' : 'No usable dated survey yet'}: movement and rates appear once a second survey is added.</span>`; return; }
    }
    if (!hole || !S) { el.style.display = 'none'; return; }
    const m = S.main, r90 = m.rates[90] ? { ...m.rates[90], W: 90 } : m.rates.long ? { ...m.rates.long, W: 'long' } : null, lv = S.qa.level, f = v => (isFinite(v) ? v.toFixed(1) : 'n/a');
    const al = alarmRows(); let alTxt = ''; if (al) { const hit = al.rows.filter(r => r.dk >= 0 || r.rk >= 0); if (hit.length) { const w = hit.map(r => Math.max(r.dk, r.rk)), mx = Math.max(...w), lab = (al.A.dt[mx] || al.A.rate[mx] || {}).label || 'level'; alTxt = `<span style="color:#b3261e"><b>Your “${esc(lab)}” alarm level is exceeded</b> (${esc(hit[0].label)})</span>`; } }
    el.style.display = 'flex'; el.classList.remove('min');
    const dir3 = isNaN(m.az) ? '' : String(Math.round(m.az) % 360).padStart(3, '0') + '° ' + compass(m.az), qaTxt = qaMode() === 'off' ? '' : qaShow(lv) ? `<span title="Data QA: automated checks of the latest survey (screening aid)"><span class="dot ${['g', 'y', 'r'][lv]}"></span><b>Data QA: ${['PASS', 'REVIEW', 'CHECK DATA'][lv]}</b></span>` : qaMode() === 'full' ? '<span class="hint" title="Data QA: automated checks of the latest survey">Data QA: PASS</span>' : '';
    const rTip = r90 ? `Annualized vector movement rate of the candidate zone (or whole profile) from ${r90.from ? dFmt(new Date(r90.from)) : 'the baseline'} to ${S.latest && surveyWhen(S.latest) ? dFmt(surveyWhen(S.latest)) : 'the latest survey'} (${Math.round(r90.days)} d). Uses the closest survey at least 90 days before the latest, or the baseline if there is none.` : '';
    el.innerHTML = `${alTxt}<span class="metrics">${S.zone ? `<span title="${esc(ZONE_TIP)}">Candidate zone: <b>${zoneTxt(S.zone)}</b></span>` : `<span title="No candidate movement zone was found by the automated screening">Largest movement: <b>${f(S.max.mm)} mm</b> at ${f(S.max.depth)} m</span>`}<span title="Net movement since the baseline survey${dir3 ? ', toward ' + dir3 : ''}">Net since baseline: <b>${f(m.net)} mm</b></span><span title="${esc(rTip)}">Recent rate: <b>${r90 ? f(r90.rate) : 'n/a'} mm/yr</b> <span class="hint">${r90 ? '(' + recentNote(r90).replace(/^over /, '') + ')' : ''}</span></span></span>${(() => { const ic = hole.surveys.filter(incomplete); return ic.length ? `<span class="wtag qa" title="${esc(ic.map(x => surveyShort(x) + ': ' + (zeroTail(x) === x.data.length ? 'all readings 0' : 'last ' + zeroTail(x) + ' readings 0')).join('\n') + '\n\nZero readings at the bottom mean the probe did not get down (or the survey was never read). Cumulative movement is summed from the bottom, so these surveys are left out of the movement and rate figures. They stay in the file and can still be plotted.')}">${ic.length} incomplete survey${ic.length > 1 ? 's' : ''} not used</span>` : ''; })()}${S.flip ? `<span class="wtag qa" title="${esc(`Readings ${flipWhere(S.flip, f)} switch back and forth between two states: ${S.flip.n} switches of up to ${f(S.flip.size)} mm, each returning to the same values.\n\nGround does not move back and forth like that. It is a reading or processing artefact (for an SAA often near-horizontal segments at a bend, or a faulty segment).${S.flip.affectsNet ? '\n\nThe baseline and the latest reading are in different states, so the net movement includes the artefact at that depth. Choose a baseline in the same state, or ignore that depth.' : ''}`)}">${S.flip.places > 1 ? `Reading flips at ${S.flip.places} depths` : `Reading flips at ${f(S.flip.from)}–${f(S.flip.to)} m`}${S.flip.affectsNet ? ' · affects net movement' : ''}</span>` : ''}${(S.steps || []).length ? (() => { const inR = r90 && S.steps.some(x => x.t > (r90.from || 0)); return `<span class="wtag qa" title="${esc(S.steps.map(x => dFmt(x.t) + ': ' + x.mm.toFixed(1) + ' mm step').join('\n') + '\n\nSudden jumps between readings that are hours apart are almost always the string being disturbed or re-zeroed, not ground movement. Net movement and rates that span a step include it. See Review all surveys.')}">${S.steps.length} step${S.steps.length > 1 ? 's' : ''} in record${inR ? ' · affects recent rate' : ''}</span>`; })() : ''}${qaTxt}<span class="sbact"><button class="sm" id="sb_det">Details ▸</button><button class="sm" id="sb_rev" title="Check the latest survey and record accept, flag or exclude">Review ▸</button>${logs.length > 1 ? '<button class="sm" id="sb_next" title="Jump to the next hole that is overdue, flagged or has a data check ( ] key )">Next to check ▸</button>' : ''}${(() => { const c = confidence(); return c && c.level > 0 ? pill(c) : ''; })()}</span>`;
    el.classList.toggle('attention',!!(alTxt || el.querySelector('.wtag, [data-audit]') || (lv>0 && qaTxt)));
    const ab = el.querySelector('#sb_acc'); if (ab) ab.onclick = e => { e.stopPropagation(); if (setReview(S.latest, 'accepted', '')) $('status').textContent = 'Latest survey accepted. The warning is cleared for this hole (undo with Ctrl+Z).'; };
    const nb = el.querySelector('#sb_next'); if (nb) nb.onclick = e => { e.stopPropagation(); goNextAttention(1); };
    const rb = el.querySelector('#sb_rev'); if (rb) rb.onclick = e => { e.stopPropagation(); reviewDialog(); }; const pl = el.querySelector('[data-audit]'); if (pl) pl.onclick = e => { e.stopPropagation(); auditDialog(); };
  }
  const dirtyLogs = () => logs.filter((L, i) => (i === li ? dirty : L.dirty));
  function saveBtnLabel() { const n = dirtyLogs().length, b = $('btnSave'); b.textContent = n > 1 ? `Save ${n} changed (.zip)` : 'Save copy (.gtl)'; b.title = n > 1 ? 'Download all changed logs in one ZIP. Your original files are not touched.' : 'Download a new .gtl with your changes. Your original file is not touched.'; }
  function status() {
    saveBtnLabel();
    ['btnAnalyze', 'btnOut', 'btnProfile', 'btnFigures', 'btnDTPlot', 'btnDTTable', 'btnTabulate', 'btnSave', 'btnSaveMenu', 'btnReadings'].forEach(id => { const b = $(id); if (b) b.disabled = !hole; });
    const el = $('status');
    if (hole && !prefs.ui.adv) { el.textContent = `${fileName}   |   ${hole.surveys.length} surveys in this log${atlasHolds(hole)}${dirty ? (hole.atlasMode?'   |   Save project to keep review data':'   |   UNSAVED CHANGES: use Save copy') : ''}`; $('btnSave').classList.toggle('needsave', !!dirty); return; }
    $('btnSave').classList.toggle('needsave', !!(hole && dirty));
    el.textContent = hole ? `${fileName}   |   ${holeN(hole)} readings, interval ${holeInterval(hole)} m, first mark ${firstReading(hole)} m, stickup ${holeOffset(hole)} m, probe sensitivity ${holeConst(hole)}, k = ${holeK(hole).toFixed(4)} mm/count   |   ${hole.surveys.length} surveys${atlasHolds(hole)}${dirty ? '   |   UNSAVED CHANGES: use Save copy' : ''}` : 'Open a .gtl file, or drag it onto this page. SAA .dat files can be imported without one.';
  }
  function dateNote() {
    const dn = $('datenote'); if (!dn) return; const bad = hole ? hole.surveys.filter(x => !surveyWhen(x)) : [];
    if (!bad.length) { dn.style.display = 'none'; return; }
    dn.innerHTML = `<button class="sm" id="dn_fix">Fix date…</button>${bad.length} survey${bad.length > 1 ? 's' : ''} in this log ${bad.length > 1 ? 'have' : 'has'} no valid date, so ${bad.length > 1 ? 'they are' : 'it is'} left out of the plots until fixed.`;
    dn.style.display = 'block'; dn.querySelector('#dn_fix').onclick = () => fixDateDialog(hole.surveys.indexOf(bad[0]));
  }
  /* on screen only: crop the blank margin around the plot so it can be drawn larger (PDF pages are untouched) */
  function tightenView() {
    if (prefs.ui.loose) return; const sv = $('view').querySelector('svg'); if (!sv) return;
    try {
      const vb = (sv.getAttribute('viewBox') || '').split(/\s+/).map(Number); if (vb.length !== 4 || vb[2] < 100) return; const R = sv.getBoundingClientRect(); if (!R.width || !R.height) return;
      const sx = vb[2] / R.width, sy = vb[3] / R.height; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const c of sv.children) { if (c.tagName === 'rect' && +c.getAttribute('width') >= vb[2] - 1) continue; const r = c.getBoundingClientRect(); if (!r.width && !r.height) continue; x0 = Math.min(x0, (r.left - R.left) * sx); x1 = Math.max(x1, (r.right - R.left) * sx); y0 = Math.min(y0, (r.top - R.top) * sy); y1 = Math.max(y1, (r.bottom - R.top) * sy); }
      if (!(x1 > x0 && y1 > y0)) return; const pad = 14; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(vb[2], x1 + pad); y1 = Math.min(vb[3], y1 + pad);
      if (x1 - x0 < vb[2] * 0.45 || y1 - y0 < vb[3] * 0.45) return; sv.setAttribute('viewBox', `${x0.toFixed(1)} ${y0.toFixed(1)} ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`);
    } catch (e) {}
  }
  function banner(lines) {
    const b = $('banner'); lines = (lines || []).filter(l => !/not a valid MMDDYYYY date\. Use the|surveys with invalid dates/.test(l));
    if (!lines.length) { b.style.display = 'none'; return; }
    b.innerHTML = '<button onclick="this.parentNode.style.display=\'none\'">Dismiss</button>' + lines.map(esc).join('<br>');
    b.style.display = 'block';
  }
  /* ---------- review status of each survey: accepted / flagged / excluded (kept in the project, never in the .gtl) ---------- */
  const REV = { accepted: ['✓', 'Accepted', '#1a7f37'], 'accepted-corr': ['✓C', 'Accepted with correction', '#1a7f37'], flagged: ['⚑', 'Flagged for review', '#7b3fa0'], excluded: ['✕', 'Excluded from interpretation', '#6b7280'] };
  function surveyKeys(h) { const seen = {}; return h.surveys.map(s => { const k = `${(s.head[0] || '').trim()}|${(s.head[1] || '').trim()}|${(s.head[5] || '').trim()}`; seen[k] = (seen[k] || 0) + 1; return seen[k] > 1 ? k + '#' + seen[k] : k; }); }
  function applyReviews(h0) {
    const H = h0 || hole; if (!H) return; const R = (prefs.holes[holeName(H)] || {}).reviews || {}, ks = surveyKeys(H);
    H.stableN = +((prefs.holes[holeName(H)] || {}).stableN) || 0; H.surveys.forEach((s, i) => { const r = R[ks[i]] || null; s.rev = r; s.excluded = !!(r && r.status === 'excluded'); });
  }
  const revOf = s => s.rev || null;
  const revBadge = s => { const r = revOf(s); if (!r || !REV[r.status]) return ''; const v = REV[r.status]; return `<span class="badge" style="background:${v[2]}" title="${esc(v[1] + (r.note ? ': ' + r.note : '') + (r.analyst ? ' (' + r.analyst + ')' : ''))}">${v[0]}</span>`; };
  function setReview(s, status, note) {
    if (s === base && status === 'excluded') { notify('The baseline cannot be excluded. Choose another baseline first.'); return false; }
    const ex = holeExtra(); ex.reviews = ex.reviews || {}; const k = surveyKeys(hole)[hole.surveys.indexOf(s)];
    if (!status) delete ex.reviews[k]; else ex.reviews[k] = { status, note: note || '', analyst: prefs.analyst || '', date: new Date().toISOString() };
    savePrefs0(); applyReviews(); if (s.excluded) checked.delete(s); touch(); return true;
  }
  function reviewMenu(s, btn) {
    const ask = (st, label) => async () => { const nt = st === 'accepted' ? '' : await askText(label, 'Add a note: why? (kept in the project, never in the .gtl)', (s.rev && s.rev.note) || '', label.split(' ')[0]); if (nt === null) return; setReview(s, st, nt); };
    menu(btn, [['✓ Accept survey', ask('accepted', 'Accept')], ['✓ Accept with correction…', ask('accepted-corr', 'Accept with correction')], ['⚑ Flag for review…', ask('flagged', 'Flag')], ['✕ Exclude from interpretation…', ask('excluded', 'Exclude')], ['Clear review status', () => setReview(s, '', '')], ['Open review workflow…', () => reviewDialog(hole.surveys.indexOf(s))]]);
  }
  function previousIncluded(sets,i){
    while(i>0)if(!sets[--i].excluded)return sets[i];
    return null;
  }
  const historyPages=new WeakMap();
  function renderList() {
    const box = $('list'); box.innerHTML = ''; hoverSurvey = null;
    const frag = document.createDocumentFragment();
    const latestDated = datedSorted(hole, base).pop();
    const n=hole.surveys.length, size=500;
    let start=0;
    if(isSaaHole(hole)&&n>1500){
      const last=Math.floor((n-1)/size)*size;
      start=Math.min(last,historyPages.get(hole)??last);
      const nav=document.createElement('div');
      nav.innerHTML='<button>Prev</button> '+(start+1)+'–'+Math.min(start+size,n)+' / '+n+' <button>Next</button>';
      const [prev,next]=nav.querySelectorAll('button');
      prev.disabled=!start;next.disabled=start===last;
      const move=to=>{historyPages.set(hole,to);renderList();box.scrollTop=0;};
      prev.onclick=()=>move(start-size);next.onclick=()=>move(start+size);
      frag.appendChild(nav);
    }
    hole.surveys.slice(start,isSaaHole(hole)&&n>1500?start+size:n).forEach((s,j)=>{
      const i=start+j;
      const row = document.createElement('div'); row.className = 'row' + (surveyWhen(s) ? '' : ' bad') + (s === corrSet ? ' cur' : '') + (s.excluded ? ' excl' : '');
      const w = surveyWhen(s), q = qaOf(s, i), bgs = (s === base ? '<span class="badge base">BASE</span>' : '') + (s === latestDated ? '<span class="badge latest">LATEST</span>' : '') + (hasCorr(s) ? '<span class="badge corr" title="Corrections stored">CORR</span>' : '') + (s.mark !== undefined ? `<span class="badge" style="background:transparent;color:var(--muted,#888);border:1px solid currentColor" title="GTILT survey mark '${esc(s.mark.trim() || 'blank')}' (instead of '*'). Kept unchanged when the log is saved.">${esc(s.mark.trim() || '–')}</span>` : '') + revBadge(s);
      row.innerHTML = `<input type="checkbox" id="c${i}" ${checked.has(s) ? 'checked' : ''}><label for="c${i}"><span class="dt">${i + 1}. ${w ? surveyShort(s) + '<span class="t">' + esc(dtClock(s).label) + '</span>' : esc(surveyLabel(s))}</span>${bgs}</label><button title="Review: accept, exclude from analysis, flag, add a note" class="rv">⚑</button>${w ? '' : '<button class="sm fix" title="This survey has no valid date: set it">Fix date</button>'}<button class="bm" title="More: edit date/subheader, hide, delete" aria-label="Survey actions">⋯</button>`;
      row.querySelector('input').onchange = e => { e.target.checked ? checked.add(s) : checked.delete(s); if (row.matches(':hover')) { hoverSurvey = checked.has(s) && s !== base && !s.excluded ? s : null; row.classList.toggle('plot-hover', !!hoverSurvey); } render(); };
      const br = row.querySelector('.rv'), bm = row.querySelector('.bm'), fx = row.querySelector('.fix'); br.setAttribute('aria-label', 'Review this survey'); if (fx) fx.onclick = e => { e.stopPropagation(); fixDateDialog(i); };
      br.onclick = e => { e.stopPropagation(); reviewMenu(s, br); };
      bm.onclick = e => { e.stopPropagation(); menu(bm, [s !== base && surveyWhen(s) && !incomplete(s) && !s.excluded ? ['Set as baseline (BASE)', () => { base = s; checked.add(s); ghosts = []; record(); renderList(); render(); $('status').textContent = 'Baseline is now ' + surveyLabel(s) + '.'; }] : null, ['Edit date…', () => fixDateDialog(i)], prefs.ui.adv ? ['Edit full subheader…', () => subheaderDialog(i)] : null, [checked.has(s) ? 'Hide from the plots' : 'Show on the plots', () => { checked.has(s) ? checked.delete(s) : checked.add(s); renderList(); render(); }], s.excluded ? null : ['Exclude from analysis…', () => reviewMenu(s, bm)], null, ['Delete this survey from the log…', () => delSurvey(s), 'danger']]); };
      row.onmouseenter = () => { hoverSurvey = checked.has(s) && s !== base && !s.excluded ? s : null; row.classList.toggle('plot-hover', !!hoverSurvey); if (hoverSurvey) hoverDraw(); };
        row.onmouseleave = () => { const was = hoverSurvey === s; hoverSurvey = null; row.classList.remove('plot-hover'); if (was) hoverDraw(); };
        row.querySelector('label').ondblclick = () => { corrSet = s; ghosts = []; renderList(); drawer(); };
      frag.appendChild(row);
    });
    box.appendChild(frag);
    $('baseText').textContent = surveyLabel(base);
    $('baseSel').innerHTML = hole.surveys.map((s, i) => `<option value="${i}" ${s === base ? 'selected' : ''}>${i + 1}. ${esc(surveyLabel(s))}</option>`).join('');
  }
  const qaRefCache = new WeakMap();
  function qaOf(s, i) {
    if (qaCache.has(s)) return qaCache.get(s);
    let ref = qaRefCache.get(hole); if (!ref || ref.ver !== ver) { ref = { ver, v: qaRef(hole) }; qaRefCache.set(hole, ref); }
    let q = null; try { q = qaSurvey(hole, s, previousIncluded(hole.surveys,i), ref.v); } catch (e) {} qaCache.set(s, q); return q;
  }
  /* ---------- select surveys by period (one per month / quarter / year, chosen months) ---------- */
  function periodKey(d, p) {
    const y = d.getFullYear(), m = d.getMonth();
    if (p === 'week') { const t = new Date(d); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return isoDay(t); }
    return p === 'month' ? `${y}-${String(m + 1).padStart(2, '0')}` : p === 'quarter' ? `${y}-Q${Math.floor(m / 3) + 1}` : p === 'half' ? `${y}-H${m < 6 ? 1 : 2}` : `${y}`;
  }
  function pickPeriod(p, which, dayN, from, to, keepBase, keepLast) {
    const groups = new Map();
    for (const s of hole.surveys) {
      const w = surveyWhen(s); if (!w || s.excluded) continue; const mk = `${w.getFullYear()}-${String(w.getMonth() + 1).padStart(2, '0')}`;
      if ((from && mk < from) || (to && mk > to)) continue;
      const k = periodKey(w, p); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s);
    }
    const out = [];
    for (const g of groups.values()) {
      g.sort((a, b) => surveyWhen(a) - surveyWhen(b));
      out.push(which === 'first' ? g[0] : which === 'middle' ? g[Math.floor((g.length - 1) / 2)] : which === 'near' ? g.slice().sort((a, b) => Math.abs(surveyWhen(a).getDate() - dayN) - Math.abs(surveyWhen(b).getDate() - dayN))[0] : g[g.length - 1]);
    }
    if (keepBase && base) out.push(base);
    if (keepLast) { const d = datedSorted(hole, null); if (d.length) out.push(d[d.length - 1]); }
    return [...new Set(out)];
  }
  function periodDialog() {
    if (!hole) return; const dated = hole.surveys.filter(s => surveyWhen(s) && !s.excluded);
    if (!dated.length) { notify('No survey in this log has a valid date.'); return; }
    const ds = dated.map(s => surveyWhen(s)), y0 = Math.min(...ds.map(d => d.getFullYear())), y1 = Math.max(...ds.map(d => d.getFullYear())), mo = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, first = mo(new Date(Math.min(...ds))), last = mo(new Date(Math.max(...ds)));
    const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const d = dialog('Select surveys by month / period', `<div class="info">Pick a rule to choose surveys automatically, or click months in the grid to tick or untick every survey in that month. The plots and tables use the ticked surveys.</div>
      <div class="quick" style="gap:10px;flex-wrap:wrap;margin:8px 0"><label>One survey per <select id="p_per"><option value="month">month</option><option value="week">week</option><option value="quarter">quarter</option><option value="half">6 months</option><option value="year">year</option></select></label>
        <label>choose the <select id="p_which"><option value="last">last</option><option value="first">first</option><option value="middle">middle</option><option value="near">closest to day…</option></select></label><input type="text" id="p_day" value="15" style="width:36px;display:none">
        <label>from <input type="month" id="p_from" value="${first}"></label><label>to <input type="month" id="p_to" value="${last}"></label></div>
      <div class="quick" style="gap:12px;flex-wrap:wrap"><label><input type="checkbox" id="p_base" checked> always keep the baseline</label><label><input type="checkbox" id="p_last" checked> always keep the latest</label><label>then <select id="p_mode"><option value="replace">replace the current selection</option><option value="add">add to the current selection</option></select></label><button class="sm" id="p_apply">Apply rule</button><span class="hint" id="p_n"></span></div>
      <h3 style="margin:12px 0 4px">Months <span class="hint" style="font-weight:400">(number = surveys in that month; blue = all ticked, light = some ticked)</span></h3><div id="p_grid"></div>`, [{ label: 'Close', primary: true }], { wide: true });
    const cnt = () => ({ n: pickPeriod(d.q('#p_per').value, d.q('#p_which').value, +d.q('#p_day').value || 15, d.q('#p_from').value, d.q('#p_to').value, d.q('#p_base').checked, d.q('#p_last').checked) });
    const prev = () => { d.q('#p_n').textContent = `${cnt().n.length} surveys would be chosen`; d.q('#p_day').style.display = d.q('#p_which').value === 'near' ? '' : 'none'; };
    const grid = () => {
      let h = '<table class="sumtbl" style="width:auto"><tr><th></th>' + MN.map(m => `<th style="text-align:center">${m}</th>`).join('') + '</tr>';
      for (let y = y0; y <= y1; y++) { h += `<tr><td><b>${y}</b></td>`; for (let m = 0; m < 12; m++) { const k = `${y}-${String(m + 1).padStart(2, '0')}`, ss = dated.filter(s => mo(surveyWhen(s)) === k), on = ss.filter(s => checked.has(s)).length; h += ss.length ? `<td data-m="${k}" style="text-align:center;cursor:pointer;min-width:34px;border:1px solid #ccd;${on === ss.length ? 'background:#2f6fbd;color:#fff' : on ? 'background:#cfe0f5' : ''}">${ss.length}</td>` : '<td style="border:1px solid #eee"></td>'; } h += '</tr>'; }
      d.q('#p_grid').innerHTML = h + '</table>';
      d.qa('[data-m]').forEach(td => { td.onclick = () => { const ss = dated.filter(s => mo(surveyWhen(s)) === td.dataset.m), all = ss.every(s => checked.has(s)); ss.forEach(s => (all ? checked.delete(s) : checked.add(s))); renderList(); render(); grid(); }; });
    };
    ['p_per', 'p_which', 'p_day', 'p_from', 'p_to', 'p_base', 'p_last'].forEach(id => { d.q('#' + id).onchange = prev; });
    d.q('#p_apply').onclick = () => { const pick = cnt().n; checked = d.q('#p_mode').value === 'add' ? new Set([...checked, ...pick]) : new Set(pick); renderList(); render(); grid(); prev(); };
    prev(); grid();
  }
  function thin(list, max) { if (list.length <= max) return list.slice(); const step = Math.ceil(list.length / (max - 1)); return list.filter((_, i) => i % step === 0 || i === list.length - 1); }
  function touch(reflist) { dirty = true; ver++; record(); qaCache = new WeakMap(); sumCache = null; if (li >= 0) renderTabs(); if (reflist !== false) renderList(); render(); }


  /* ---------- in-app dialogs (instead of the browser's alert / confirm / prompt) ---------- */
  function notify(msg, title) { dialog(title || 'openTILT', `<div style="white-space:pre-wrap">${esc(String(msg))}</div>`, [{ label: 'OK', primary: true }]); }
  function askText(title, message, value, okLabel, single) {
    return new Promise(res => { let done = false;
      const d = dialog(title, `<div class="ask"><div class="info" style="margin-bottom:6px">${message}</div>${single ? `<input type="text" id="ask_t" value="${esc(value || '')}">` : `<textarea id="ask_t" rows="3">${esc(value || '')}</textarea>`}</div>`, [{ label: okLabel || 'OK', primary: true, onclick: dd => { done = true; res(dd.q('#ask_t').value); } }, { label: 'Cancel' }], { onclose: () => { if (!done) res(null); }, onkey: (e, dd) => { if (single && e.key === 'Enter') { done = true; res(dd.q('#ask_t').value); dd.close(); } } });
      d.q('#ask_t').focus(); d.q('#ask_t').select && d.q('#ask_t').select(); });
  }
  function askConfirm(title, message, okLabel, danger) {
    return new Promise(res => { let done = false;
      const d = dialog(title, `<div class="ask" style="white-space:pre-wrap">${esc(message)}</div>`, [{ label: okLabel || 'OK', primary: true, onclick: () => { done = true; res(true); } }, { label: 'Cancel' }], { onclose: () => { if (!done) res(false); } });
      if (danger) { const b = d.el.querySelector('.foot .primary'); if (b) { b.style.background = '#b3261e'; b.style.borderColor = '#b3261e'; } } });
  }
  /* simple date fixer: a date picker instead of the 14-field subheader */
  function fixDateDialog(i) {
    const s = hole.surveys[i], w = surveyWhen(s), t0 = surveyTime(s);
    const dv = w ? `${w.getFullYear()}-${pad2(w.getMonth() + 1)}-${pad2(w.getDate())}` : '', tv = (/^\d{4}$/.test(t0) ? t0.slice(0, 2) + ':' + t0.slice(2) : '');
    const d = dialog(w ? 'Edit survey date' : 'Fix survey date', `<div class="info">${w ? 'Change when this survey was read.' : `This survey has no valid date (the file says “${esc((s.head[0] || '').trim())}” at “${esc((s.head[1] || '').trim())}”). Pick the date it was read.`}</div><div class="form" style="margin-top:8px"><span>Date</span><input type="date" id="fd_d" value="${dv}"><span>Time</span><input type="time" id="fd_t" value="${tv}"></div><div class="hint" id="fd_p" style="margin-top:8px"></div><div style="margin-top:8px"><button class="sm" id="fd_adv">Edit the full subheader instead</button></div>`,
      [{ label: 'Save date', primary: true, onclick: dd => { const dval = dd.q('#fd_d').value, tval = dd.q('#fd_t').value; if (!tval) { dd.say('Enter the recorded start time.'); return false; } if (atlasTime(s) && (dval!==dv || tval!==tv)) { dd.say('This survey has a source timestamp with seconds. Check the source before changing it.'); return false; } if (!/^\d{4}-\d{2}-\d{2}$/.test(dval)) { dd.say('Pick a date first.'); return false; } const old = [s.head[0], s.head[1]]; s.head[0] = dval.slice(5, 7) + dval.slice(8, 10) + dval.slice(0, 4); s.head[1] = tval.replace(':', '').slice(0, 4); if (!surveyWhen(s) || ((dval!==dv || tval!==tv) && hole.surveys.some(other=>other!==s && other.head[0].trim()===s.head[0] && surveyTime(other)===s.head[1]))) { s.head[0] = old[0]; s.head[1] = old[1]; dd.say('Check the date and time for invalid or duplicate values.'); return false; } if (!w) checked.add(s); sortSurveys(hole); touch(); banner([]); } }, { label: 'Cancel' }]);
    const pv = () => {
      const day=d.q('#fd_d').value, time=d.q('#fd_t').value;
      d.q('#fd_p').textContent = day && time ? 'Recorded start: '+day+' '+time+(atlasTime(s).slice(16)||'') : 'Enter the recorded date and start time.';
    };
    d.q('#fd_d').oninput = pv; d.q('#fd_t').oninput = pv; pv();
    d.q('#fd_adv').onclick = () => { d.close(); subheaderDialog(i); };
  }
  /* ---------- dialogs ---------- */
  function dialog(title, bodyHtml, buttons, o) {
    o = o || {};
    const ov = document.createElement('div'); ov.className = 'ov' + (o.page ? ' page' : '');
    if (o.page) { const h = document.querySelector('header'); ov.style.top = (h ? Math.round(h.getBoundingClientRect().bottom) : 0) + 'px'; }
    ov.innerHTML = `<div class="dlg${o.wide ? ' wide' : ''}" tabindex="-1"><h2><span>${title}</span></h2><div class="body">${bodyHtml}</div><div class="foot"><span class="msg"></span></div></div>`;
    document.body.appendChild(ov);
    ov.querySelector('.dlg').setAttribute('role', 'dialog'); ov.querySelector('.dlg').setAttribute('aria-modal', 'true'); ov.querySelector('.dlg').setAttribute('aria-label', String(title).replace(/<[^>]+>/g, ''));
    const dlg = ov.querySelector('.dlg'), foot = ov.querySelector('.foot'), d = { el: dlg, q: s => dlg.querySelector(s), qa: s => [...dlg.querySelectorAll(s)], say: t => { dlg.querySelector('.msg').textContent = t; } };
    d.close = () => { ov.remove(); if (o.onclose) o.onclose(); const rest = [...document.querySelectorAll('.ov')].filter(x => x.style.display !== 'none').pop(); if (rest) { const t = rest.querySelector('.dlg'); if (t) t.focus(); } };
    for (const b of buttons || [{ label: 'Close' }]) {
      const el = document.createElement('button'); el.textContent = b.label; if (b.primary) el.className = 'primary';
      el.onclick = () => { const r = b.onclick ? b.onclick(d) : undefined;
        if (r && typeof r.then === 'function') { /* long jobs (PDFs, folders): keep the window open so progress and errors stay visible */
          const bs = [...foot.querySelectorAll('button')]; bs.forEach(x => { x.disabled = true; }); dlg.classList.add('busy');
          r.then(v => { bs.forEach(x => { x.disabled = false; }); dlg.classList.remove('busy'); if (v !== false && ov.isConnected) d.close(); }, e => { bs.forEach(x => { x.disabled = false; }); dlg.classList.remove('busy'); d.say('Something went wrong: ' + (e && e.message || e)); });
          return; }
        if (r !== false) d.close(); }; foot.appendChild(el);
    }
    ov.addEventListener('keydown', e => { if (e.key === 'Escape') d.close(); if (o.onkey) o.onkey(e, d); });
    ov.addEventListener('mousedown', e => { if (e.target === ov && o.outside !== false) { /* keep open: avoid losing edits */ } });
    dlg.focus(); return d;
  }
  const menuLabel = text => String(text).replace(/(?:…|\.{3})$/, '');
  let activeMenu;
  function menu(btn, items) {
    activeMenu?.close();
    let branch, sub, timer;
    function collapse() {
      clearTimeout(timer);
      sub?.remove();
      branch?.classList.remove('on');
      branch?.setAttribute('aria-expanded', 'false');
      sub = branch = null;
    }
    function close(restore) {
      collapse();
      root.remove();
      activeMenu = null;
      document.removeEventListener('click', outside, true);
      if (restore) btn.focus?.();
    }
    function outside(e) {
      if (!root.contains(e.target) && !sub?.contains(e.target)) close();
    }
    function build(entries, parent) {
      const panel = document.createElement('div');
      panel.className = parent ? 'menu sub' : 'menu';
      panel.setAttribute('role', 'menu');
      Object.assign(panel.style, {position:'fixed', boxSizing:'border-box', width:'max-content', minWidth:'min(240px, 96vw)', maxWidth:'96vw', maxHeight:'96vh', overflow:'auto', whiteSpace:'normal'});
      for (const it of entries.filter(Boolean)) {
        const d = document.createElement('div');
        panel.appendChild(d);
        if (!Array.isArray(it)) { d.className = 'mh'; d.textContent = it.h; continue; }
        d.textContent = menuLabel(it[0]);
        d.tabIndex = 0;
        d.setAttribute('role', 'menuitem');
        if (!Array.isArray(it[1])) {
          if (it[2] === 'danger') d.className = 'danger';
          if (!parent) d.onmouseenter = collapse;
          d.onclick = () => { close(true); it[1](); };
          continue;
        }
        d.className = 'hassub';
        d.textContent += '  ▸';
        d.setAttribute('aria-haspopup', 'menu');
        d.setAttribute('aria-expanded', 'false');
        const expand = focus => {
          if (branch !== d) {
            collapse();
            branch = d;
            d.classList.add('on');
            d.setAttribute('aria-expanded', 'true');
            sub = build(it[1], d);
          }
          if (focus) sub.querySelector('[role=menuitem]')?.focus();
        };
        d.onclick = () => expand(true);
        d.onmouseenter = () => { clearTimeout(timer); timer = setTimeout(() => expand(false), 250); };
        d.onmouseleave = () => clearTimeout(timer);
      }
      document.body.appendChild(panel);
      const r = (parent || btn).getBoundingClientRect();
      let left = r.left, top = r.bottom + 4;
      if (parent) {
        left = r.right + panel.offsetWidth + 4 < innerWidth ? r.right + 2 : r.left - panel.offsetWidth - 2;
        top = r.top - 4;
        if (left < 4) {
          // A second column cannot fit. Keep a visible way back on touch screens.
          const back = document.createElement('div');
          back.textContent = 'Back';
          back.setAttribute('role', 'menuitem');
          back.tabIndex = 0;
          back.onclick = () => { collapse(); parent.focus(); };
          panel.prepend(back);
        }
      }
      panel.style.left = Math.max(4, Math.min(left, innerWidth - panel.offsetWidth - 4)) + 'px';
      panel.style.top = Math.max(4, Math.min(top, innerHeight - panel.offsetHeight - 4)) + 'px';
      return panel;
    }
    const root = build(items);
    function keydown(e) {
      if (e.key === 'Tab') { close(true); return; }
      const nested = sub?.contains(document.activeElement);
      const list = [...(nested ? sub : root).querySelectorAll('[role=menuitem]')];
      const i = list.indexOf(document.activeElement);
      if (e.key === 'Escape' || (e.key === 'ArrowLeft' && sub)) {
        if (sub) { branch.focus(); collapse(); } else close(true);
      } else if (e.key === 'ArrowRight' && list[i]?.classList.contains('hassub')) list[i].click();
      else if (e.key === 'ArrowDown') list[(i + 1) % list.length]?.focus();
      else if (e.key === 'ArrowUp') list[i <= 0 ? list.length - 1 : i - 1]?.focus();
      else if (e.key === 'Home') list[0]?.focus();
      else if (e.key === 'End') list.at(-1)?.focus();
      else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) list[i].click();
      else return;
      e.preventDefault();
      e.stopPropagation();
    }
    activeMenu = {close, keydown};
    document.addEventListener('click', outside, true);
    root.querySelector('[role=menuitem]')?.focus();
  }
  const num = v => { const x = parseFloat(v); return isNaN(x) ? null : x; };

  /* ---------- scales / axes ---------- */
  /* ---------- quick axis panel ---------- */
  const ZOOM_LIST = (() => { const a = []; for (let k = -2; k <= 5; k++) for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 7.5]) a.push(+(m * Math.pow(10, k)).toPrecision(3)); return a; })();
  const stepFull = (v, up) => up ? (ZOOM_LIST.find(s => s > v * 1.0001) || v) : ([...ZOOM_LIST].reverse().find(s => s < v * 0.9999) || v);
  function autoFull(kind, c) {
    const plot = selected().filter(s => kind==='ap'||s !== base); if (!plot.length) return 50;
    if (kind === 'res') return fullScale(plot.map(s => resultant(hole, s, base, opt, azBase()).r), null);
    const dd = plot.map(s => kind === 'ap' ? absolute(hole, s, c, opt) : displacement(hole, s, base, c, opt));
    const vals = (kind === 'id' ? dd.map(d => d.ix) : dd.map(d => d.cx)).concat(kind === 'cd' ? (ghosts || []).map(g => g.cx) : []);
    return fullScale(vals, null);
  }
  const axTog = { same: false };
  function setFull(key, c, v) { const S = view.scales; S[key] = S[key] ? S[key].slice() : [null, null]; (axTog.same ? [0, 1] : [c]).forEach(i => { S[key][i] = v; }); if (S[key][0] == null && S[key][1] == null) delete S[key]; }
  function axPanel() {
    const p = $('axpop'); if (!hole || p.style.display !== 'block') return;
    const ae = document.activeElement, fkey = ae && p.contains(ae) ? (ae.id ? '#' + ae.id : ae.dataset.fk ? `[data-fk="${ae.dataset.fk}"]` : '') : '';
    const S = view.scales, tm = isTime(), c = ptype === 'res' || ptype === 'xy' ? 0 : dir;
    const full = (key, kind) => { const u = S[key] && S[key][c] > 0 ? S[key][c] : null; return { u, v: u || autoFull(kind, c) }; };
    const row = (lab, key, kind) => { const f = full(key, kind); return `<div class="axr"><span>${lab}</span><button data-st="${key}|${kind}|0" title="Zoom in">−</button><input type="text" aria-label="${lab}" data-fk="${key}|${kind}" value="${+(+f.v).toPrecision(4)}" class="${f.u ? '' : 'auto'}"><button data-st="${key}|${kind}|1" title="Zoom out">+</button><button data-au="${key}" class="sm" ${f.u ? '' : 'disabled'}>Auto</button></div>`; };
    let h = `<div class="axh"><b>Axes</b> <span class="hint">${esc($('ptype').selectedOptions[0].text)}</span><button id="axx" class="sm" title="Close">×</button></div>`;
    if (ptype === 'cd') h += row('Left (cumulative) ±mm', 'cd', 'cd') + row('Right (incremental) ±mm', 'id', 'id');
    else if (ptype === 'ap') h += row('Both plots ±mm', 'ap', 'ap');
    else if (ptype === 'res') h += row('Resultant 0 to mm', 'cd', 'res');
    if (ptype === 'cd' || ptype === 'ap') h += `<label class="axl"><input type="checkbox" id="axsame" ${axTog.same ? 'checked' : ''}> same scale for A and B</label>`;
    if (!tm && ptype !== 'xy') {
      const d = view.depth || [], pts = holePts(hole), top = pts.length ? Math.min(...pts) : 0, bot = pts.length ? Math.max(...pts) : 0;
      h += `<div class="axr"><span>Depth m</span><input type="text" id="axdt" placeholder="${(+top).toFixed(1)}" value="${isFinite(d[0]) ? d[0] : ''}"><span style="flex:0">to</span><input type="text" id="axdb" placeholder="${(+bot).toFixed(1)}" value="${isFinite(d[1]) ? d[1] : ''}"><button id="axda" class="sm" ${view.depth ? '' : 'disabled'}>Full</button></div>
        <div class="axr"><button id="axzone" class="sm">Zoom to candidate zone</button><button id="axup" class="sm">Shift up</button><button id="axdn" class="sm">Shift down</button></div>`;
    }
    if (tm) {
      const y = S.dty || [], x = S.dtx || [], ds = t => (Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '');
      if (ptype === 'dt' || ptype === 'rdt') h += `<div class="axr"><span>Max / min (mm)</span><input type="text" id="aymax" placeholder="auto" value="${isFinite(y[0]) ? y[0] : ''}"><input type="text" id="aymin" placeholder="auto" value="${isFinite(y[1]) ? y[1] : ''}"></div>`;
      h += `<div class="axr"><span>Dates (YYYY-MM-DD)</span><input type="text" id="axlo" placeholder="auto" value="${ds(x[0])}"><input type="text" id="axhi" placeholder="auto" value="${ds(x[1])}"></div><div class="axr"><button id="ax1y" class="sm">Last 12 months</button><button id="axall" class="sm">All dates</button></div>`;
    }
    if (ptype !== 'xy') {
      h += '<div id="axerror" role="alert"></div><div class="axr"><button id="axapply" class="sm">Apply limits</button><button id="axcancel" class="sm">Cancel</button></div>';
      if (tm ? S.dty || S.dtx : view.depth) h += '<div class="hint">Manual limits may hide observations.</div>';
    }
    h += `<div class="axr"><button id="axreset" class="sm">Reset all to automatic</button><button id="axmore" class="sm">All axis options…</button></div>`;
    p.innerHTML = h; if (fkey) { const fe = p.querySelector(fkey); if (fe) fe.focus(); }
    const ch = () => { dirty = true; ver++; record(); renderTabs(); render(); };
    p.querySelector('#axx').onclick = () => { p.style.display = 'none'; };
    p.querySelector('.axh').onmousedown = e => { if (e.target.closest('button')) return; const r = p.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; const mv = ev => { p.style.left = Math.max(0, ev.clientX - dx) + 'px'; p.style.top = Math.max(0, ev.clientY - dy) + 'px'; p.style.right = 'auto'; }, up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); };
    p.querySelectorAll('[data-st]').forEach(b => { b.onclick = () => { const [key, kind, up] = b.dataset.st.split('|'), f = full(key, kind); setFull(key, c, stepFull(f.v, up === '1')); ch(); }; });
    // Validate edited fields together without rounding untouched dates or scales.
    const apply = p.querySelector('#axapply');
    if (apply) {
      const field = id => p.querySelector('#' + id);
      const labels = {axdt:'Top depth', axdb:'Bottom depth', axlo:'From date', axhi:'Through date', aymax:'Maximum displacement', aymin:'Minimum displacement'};
      const changed = el => el.value.trim() !== el.defaultValue;
      const decimal = text => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
      const date = text => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return NaN;
        const t = Date.parse(text);
        return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === text ? t : NaN;
      };
      for (const [id, label] of Object.entries(labels)) if (field(id)) field(id).setAttribute('aria-label',label);
      for (const input of p.querySelectorAll('input[type=text]')) input.onkeydown = e => {
        if (e.key === 'Enter') { e.preventDefault(); apply.click(); }
      };
      field('axcancel').onclick = () => { p.style.display = 'none'; $('btnAxes').focus(); };
      apply.onclick = () => {
        const updates = [];
        const error = (el, text) => { field('axerror').textContent = text; el.focus(); };
        for (const input of p.querySelectorAll('[data-fk]')) {
          if (!changed(input)) continue;
          const v = decimal(input.value.trim()), key = input.dataset.fk.split('|')[0];
          if (!(Number.isFinite(2*v) && v > 0 && Number.isFinite(1/v))) return error(input,'Enter a positive full scale or use Auto.');
          updates.push(() => setFull(key,c,v));
        }
        for (const [first,second,key,parse,msg] of [
          ['axdt','axdb','depth',decimal,'Enter a top depth and a larger bottom depth.'],
          ['aymin','aymax','dty',decimal,'Maximum displacement must exceed minimum.'],
          ['axlo','axhi','dtx',date,'Enter two valid dates in increasing order (YYYY-MM-DD).']
        ]) {
          const a = field(first), b = field(second);
          if (!a || (!changed(a) && !changed(b))) continue;
          const clear = !a.value.trim() && !b.value.trim();
          // Stored times may include seconds that the YYYY-MM-DD fields cannot display.
          const lo = key === 'dtx' && !changed(a) && Number.isFinite(S.dtx?.[0]) ? S.dtx[0] : parse(a.value.trim());
          const hi = key === 'dtx' && !changed(b) && Number.isFinite(S.dtx?.[1]) ? S.dtx[1] : parse(b.value.trim());
          if (!clear && !(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && Number.isFinite(hi-lo))) return error(a,msg);
          // Prevent runaway fixed-step depth ticks or a floating-point tick step smaller than one ULP.
          if (!clear && key === 'depth' && (hi-lo > 200000 || Math.max(Math.abs(lo),Math.abs(hi)) > Number.MAX_SAFE_INTEGER))
            return error(a,'Depth limits exceed the plot tick budget. Choose a smaller range.');
          if (!clear && key === 'dty' && hi-lo <= Math.max(1e-9,32*Number.EPSILON*Math.max(Math.abs(lo),Math.abs(hi))))
            return error(a,'Displacement limits are too close to draw. Choose a wider range.');
          updates.push(() => {
            if (key === 'depth') view.depth = clear ? null : [lo,hi];
            else if (clear) delete S[key];
            else S[key] = key === 'dty' ? [hi,lo] : [lo,hi];
          });
        }
        updates.forEach(update => update());
        field('axerror').textContent = '';
        if (updates.length) ch();
      };
    }
    p.querySelectorAll('[data-au]').forEach(b => { b.onclick = () => { setFull(b.dataset.au, c, null); ch(); }; });
    const sm = p.querySelector('#axsame'); if (sm) sm.onchange = () => { axTog.same = sm.checked; };
    const depthSet = (a, b) => { view.depth = a !== null && b !== null && b > a ? [a, b] : null; ch(); };
    if (p.querySelector('#axdt')) {
      p.querySelector('#axda').onclick = () => { view.depth = null; ch(); };
      p.querySelector('#axzone').onclick = () => { const Sm = currentSummary(); if (!Sm || !Sm.zone) { $('status').textContent = 'No candidate movement zone detected: type a depth range instead.'; return; } const pad = Math.max(2, (Sm.zone.hi - Sm.zone.lo) * 1.5); depthSet(Math.max(0, Math.floor(Sm.zone.lo - pad)), Math.ceil(Sm.zone.hi + pad)); };
      const shift = dirn => { const pts = holePts(hole), lo = Math.min(...pts), hi = Math.max(...pts), cur = view.depth || [lo, hi], span = cur[1] - cur[0], dd = dirn * span / 2; depthSet(+(cur[0] + dd).toFixed(2), +(cur[1] + dd).toFixed(2)); };
      p.querySelector('#axup').onclick = () => shift(-1); p.querySelector('#axdn').onclick = () => shift(1);
    }
    if (tm) {
      p.querySelector('#ax1y').onclick = () => { const d = datedSorted(hole, null), t = surveyWhen(d[d.length - 1]).getTime(); S.dtx = [t - 365 * 864e5, t + 14 * 864e5]; ch(); };
      p.querySelector('#axall').onclick = () => { delete S.dtx; ch(); };
    }
    p.querySelector('#axreset').onclick = () => { view.scales = {}; view.depth = null; ch(); };
    p.querySelector('#axmore').onclick = () => { p.style.display = 'none'; scalesDialog(); };
  }
  function scalesDialog(focus, afterRanges) {
    if (!hole) return;
    const S = view.scales, fs = hole.fileScales, v = (a, i) => (S[a] && S[a][i] > 0 ? S[a][i] : '');
    const dts = S.dty || [], dtx = S.dtx || [], dp = view.depth || [], dstr = t => (t ? new Date(t).toISOString().slice(0, 10) : '');
    const rs = hole.ranges;
    const rangesGrid = `<div class="grid2" style="margin:8px 0"><b>DT depth ranges (m)</b><b>Top</b><b>Bottom</b>
      ${[0, 1, 2].map(i => `<span>Range ${i + 1}</span><input type="text" aria-label="Range ${i + 1} top" data-k="r${i}a" value="${rs[i] ? rs[i][0] : ''}"><input type="text" aria-label="Range ${i + 1} bottom" data-k="r${i}b" value="${rs[i] ? rs[i][1] : ''}">`).join('')}
    </div>`;
    const body = afterRanges ? rangesGrid + '<div class="hint">Enter at least one range. Ranges become part of the log when saved.</div>' : `<div class="info">Full scale is the plot limit on each side of zero (so 0 stays centred). Leave a box blank for automatic scaling. You can also click any axis on a plot to open this window.</div>
    <div class="grid2" style="margin:8px 0"><b></b><b>Direction A</b><b>Direction B</b>
      <span>Cumulative displacement ± (mm)</span><input type="text" data-k="cd0" value="${v('cd', 0)}"><input type="text" data-k="cd1" value="${v('cd', 1)}">
      <span>Incremental displacement ± (mm)</span><input type="text" data-k="id0" value="${v('id', 0)}"><input type="text" data-k="id1" value="${v('id', 1)}">
      <span>Absolute position ± (mm)</span><input type="text" data-k="ap0" value="${v('ap', 0)}"><input type="text" data-k="ap1" value="${v('ap', 1)}">
    </div>
    <div class="grid2" style="margin:8px 0"><b>Depth axis (m)</b><b>Top</b><b>Bottom</b>
      <span>Range</span><input type="text" data-k="dtop" value="${isFinite(dp[0]) ? dp[0] : ''}"><input type="text" data-k="dbot" value="${isFinite(dp[1]) ? dp[1] : ''}">
    </div>
    <div class="grid2" style="margin:8px 0"><b>Time plots (DT)</b><b>Maximum / from</b><b>Minimum / to</b>
      <span>Displacement axis (mm)</span><input type="text" data-k="ymax" value="${isFinite(dts[0]) ? dts[0] : ''}"><input type="text" data-k="ymin" value="${isFinite(dts[1]) ? dts[1] : ''}">
      <span>Date range (YYYY-MM-DD)</span><input type="text" data-k="xlo" value="${dstr(dtx[0])}"><input type="text" data-k="xhi" value="${dstr(dtx[1])}">
    </div>
    ${rangesGrid}
    <div class="hint">These scales (and the DT depth ranges) are written into the .gtl when you save, in the same place GTILT keeps them, so GTILT shows the same plots. The depth axis and date range are not stored in a .gtl.</div>`;
    const d = dialog(afterRanges ? 'Define DT depth ranges' : 'Axes / scales', body, [
      ...(afterRanges ? [] : [
      { label: 'Use values from file', onclick: d => { if (fs) { const set = (k, x) => { d.q(`[data-k=${k}]`).value = x; }; set('cd0', fs.cd[0]); set('cd1', fs.cd[1]); set('id0', fs.id[0]); set('id1', fs.id[1]); set('ap0', fs.ap[0]); set('ap1', fs.ap[1]); set('ymax', fs.dty[0]); set('ymin', fs.dty[1]); } else d.say('This file has no readable scale values.'); return false; } },
      { label: 'All automatic', onclick: d => { d.qa('input[type=text]').forEach(i => { if (!/^r\d/.test(i.dataset.k)) i.value = ''; }); return false; } },
      ]),
      { label: 'Cancel' },
      { label: 'Apply', primary: true, onclick: d => {
        const g = k => num(d.q(`[data-k=${k}]`).value), pair = (a, b) => (g(a) > 0 || g(b) > 0 ? [g(a) > 0 ? g(a) : 0, g(b) > 0 ? g(b) : 0] : null);
        const nr = []; for (let i = 0; i < 3; i++) { const a = g('r' + i + 'a'), b = g('r' + i + 'b'); if (a === null && b === null) continue; if (a === null || b === null || b <= a) { d.say('Each DT range needs a top and a larger bottom depth.'); return false; } nr.push([a, b]); }
        if (afterRanges && !nr.length) { d.say('Define at least one depth range for the DT table.'); return false; }
        if (!afterRanges) {
          for (const k of ['cd0', 'cd1', 'id0', 'id1', 'ap0', 'ap1']) { const t = d.q(`[data-k=${k}]`).value.trim(); if (t && !(num(t) > 0)) { d.say('Full scales must be positive numbers.'); return false; } }
          const ymax = g('ymax'), ymin = g('ymin'); if ((ymax === null) !== (ymin === null) || (ymax !== null && ymax <= ymin)) { d.say('Give both a maximum and a smaller minimum for the displacement axis, or leave both blank.'); return false; }
          const dtop = g('dtop'), dbot = g('dbot'); if ((dtop === null) !== (dbot === null) || (dtop !== null && dbot <= dtop)) { d.say('Give both a top and a larger bottom depth, or leave both blank.'); return false; }
          const dd = s => { const t = Date.parse(s); return isNaN(t) ? null : t; }, xlo = dd(d.q('[data-k=xlo]').value), xhi = dd(d.q('[data-k=xhi]').value);
          if ((xlo === null) !== (xhi === null) || (xlo !== null && xhi <= xlo)) { d.say('Give both dates (earlier, later) or leave both blank.'); return false; }
          view.scales = { cd: [g('cd0') > 0 ? g('cd0') : null, g('cd1') > 0 ? g('cd1') : null], id: [g('id0') > 0 ? g('id0') : null, g('id1') > 0 ? g('id1') : null], ap: [g('ap0') > 0 ? g('ap0') : null, g('ap1') > 0 ? g('ap1') : null], dty: ymax !== null ? [ymax, ymin] : null, dtx: xlo !== null ? [xlo, xhi] : null };
          view.depth = dtop !== null ? [dtop, dbot] : null;
        }
        const rchanged = JSON.stringify(nr) !== JSON.stringify(hole.ranges);
        if (rchanged) { const warning=ambiguousDepths(hole,nr); if(warning)notify(warning); hole.ranges = nr; hole.rangesDirty = true; dirty = true; }
        dirty = true; ver++; record(); renderTabs();
        render();
        if (afterRanges) queueMicrotask(afterRanges);
        return true;
      } }]);
    if (focus) { const m = { ranges: 'r0a', cd0: 'cd0', cd1: 'cd1', id0: 'id0', id1: 'id1', ap0: 'ap0', ap1: 'ap1', depth: 'dtop', dty: 'ymax', dtx: 'xlo' }[focus]; const el = m && d.q(`[data-k=${m}]`); if (el) { el.focus(); el.select(); } }
  }

  /* ---------- corrections drawer ---------- */
  const STEPS = {
    ZA: [-5, -1, 1, 5], ZB: [-5, -1, 1, 5], ROTA: [-0.001, -0.0001, 0.0001, 0.001], ROTB: [-0.001, -0.0001, 0.0001, 0.001],
    CALA: [-0.005, -0.001, -0.0001, 0.0001, 0.001, 0.005], CALB: [-0.005, -0.001, -0.0001, 0.0001, 0.001, 0.005]
  };
  const CLABEL = { ZA: 'ZA', ZB: 'ZB', ROTA: 'ROTA', ROTB: 'ROTB', CALA: 'Cal_A', CALB: 'Cal_B' };
  function snapGhost() {
    if (!keepTraces || !corrSet || ptype !== 'cd' || !checked.has(corrSet) || corrSet === base) return;
    const d = displacement(hole, corrSet, base, dir, opt);
    ghosts.push({ cx: d.cx }); if (ghosts.length > 8) ghosts.shift();
  }
  function applyCorrection(mut, multi) {
    if (!corrSet) return;
    snapGhost();
    const targets = multi ? selected() : [corrSet];
    for (const s of targets) { const c = parseCorr(s); mut(c, s); setCorr(s, c); }
    touch(); drawer();
  }
  function drawer() {
    const D = $('drawer'); D.classList.toggle('show', drawerOpen && !!hole); $('btnCorrToggle').setAttribute('aria-expanded',String(drawerOpen && !!hole));
    if (!drawerOpen || !hole) return;
    if (!corrSet || !hole.surveys.includes(corrSet)) corrSet = selected().filter(s => s !== base).pop() || hole.surveys[hole.surveys.length - 1];
    const c = parseCorr(corrSet), pat = (corrSet.head[REMARK1] || '').trim(), pats = parsePattern(pat);
    const idx = hole.surveys.indexOf(corrSet);
    let h = `<button id="closeCorrections" class="sm" style="float:right" aria-label="Close corrections">Close</button><h3 style="margin:0 0 4px">Corrections</h3>
      <div class="hint">Current survey · raw readings unchanged</div>
      <div style="margin:6px 0"><select id="cset" aria-label="Survey for corrections" style="width:100%">${hole.surveys.map((s, i) => `<option value="${i}" ${s === corrSet ? 'selected' : ''}>${i + 1}. ${esc(surveyLabel(s))}${hasCorr(s) ? ' *' : ''}</option>`).join('')}</select></div>
      <div style="display:flex;gap:5px;margin-bottom:6px"><button class="sm" id="cprev">◀ Prev</button><button class="sm" id="cnext">Next ▶</button><label class="hint"><input type="checkbox" id="ckeep" ${keepTraces ? 'checked' : ''}> keep traces</label><button class="sm" id="crefresh">Refresh</button></div>`;
    for (const k of CORR_KEYS) h += `<div class="crow"><b>${CLABEL[k]}<small>${CLABEL[k].startsWith('Z')?'counts':CLABEL[k].startsWith('ROT')?'rad':'Δ gain'}</small></b><input aria-label="${CLABEL[k]}" type="text" data-c="${k}" value="${c[k] ? trimNum(c[k]) : '0'}"><div class="steps">${STEPS[k].map(st => `<button class="sm" data-c="${k}" data-st="${st}">${st > 0 ? '+' : ''}${st}</button>`).join('')}</div></div>`;
    h += `<details><summary>Correction units and signs</summary><div class="hint">ZA/ZB: bias shift added to the A0/B0 readings (counts). ROTA/ROTB: accelerometer rotation (radians). Cal_A/Cal_B inputs are changes from unity. Enter 0.01 here for a GTL multiplier of 1.01. Verify calibrated results separately (also under Analyze → Engineering tools → Probe sensitivity).</div></details>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin:6px 0"><button class="sm" id="cest">Estimate bias shifts</button><button class="sm" id="cclear">Clear this set</button><button class="sm" id="ccopy">Copy to all ticked surveys</button></div>
      <hr><b>Casing compression / depth correction</b>
      <div class="hint">Remarks1 · reading, compression (m) ${pat && !pats ? '<br><span class="badc">Remarks1 currently holds ordinary text, which will be replaced by the pattern.</span>' : ''}</div>
      <div style="margin:4px 0"><input type="text" id="cpat" style="width:100%" value="${esc(pats ? pat : '')}" placeholder="r1,s1,r2,s2,…"></div>
      <label><input type="checkbox" id="ccmp" ${c.cmpTok==='CMQ!'?'disabled':c.cmp?'checked':''}> Apply depth correction</label>
      <div class="hint"><details><summary>Depth pattern help</summary>Interpolates and rounds individual faces. Include 1,0 for a linear ramp from the top. Otherwise the first offset applies from row 2.</details> ${c.cmpTok==='CMQ!'?'Legacy CMQ! may already be corrected. No new depth correction applied.':c.cmp&&!depthPlan(corrSet,holeInterval(hole))?'Invalid depth pattern. No depth correction applied.':''}</div>
      <div style="margin:4px 0"><button class="sm" id="cpatall">Apply pattern to all ticked surveys</button></div>
      <hr><b>Casing spiral</b>
      <div style="margin:4px 0"><button class="sm" id="cspiral">Spiral data…</button> <label><input type="checkbox" id="cspon" ${spiralOn ? 'checked' : ''}> apply spiral correction</label></div>
      <div class="hint">Check spiral activation in each program.</div>
      <hr><div class="hint">Current text in the file (subheader line ${CORR_FIELD.idx + 1}): <code>${esc(corrString(c)) || '(none)'}</code></div>`;
    D.innerHTML = h;
    D.querySelector('#closeCorrections').onclick = () => { drawerOpen = false; drawer(); ($('extraTools').hidden ? $('btnTools') : $('btnCorrToggle')).focus(); };
    D.querySelector('#cset').onchange = e => { corrSet = hole.surveys[+e.target.value]; ghosts = []; renderList(); drawer(); };
    D.querySelector('#cprev').onclick = () => { if (idx > 0) { corrSet = hole.surveys[idx - 1]; ghosts = []; renderList(); drawer(); } };
    D.querySelector('#cnext').onclick = () => { if (idx < hole.surveys.length - 1) { corrSet = hole.surveys[idx + 1]; ghosts = []; renderList(); drawer(); } };
    D.querySelector('#ckeep').onchange = e => { keepTraces = e.target.checked; if (!keepTraces) { ghosts = []; render(); } };
    D.querySelector('#crefresh').onclick = () => { ghosts = []; render(); };
    D.querySelectorAll('input[data-c]').forEach(inp => { inp.onchange = () => { const v = num(inp.value); if (v === null) { drawer(); return; } applyCorrection(cc => { cc[inp.dataset.c] = v; }); }; });
    D.querySelectorAll('button[data-st]').forEach(b => { b.onclick = () => applyCorrection(cc => { cc[b.dataset.c] = +(cc[b.dataset.c] + (+b.dataset.st)).toFixed(6); }); });
    D.querySelector('#cclear').onclick = () => applyCorrection(cc => { for (const k of CORR_KEYS) cc[k] = 0; cc.cmp = false; });
    D.querySelector('#ccopy').onclick = () => { const src = parseCorr(corrSet); applyCorrection((cc, s) => { for (const k of CORR_KEYS) cc[k] = src[k]; }, true); };
    D.querySelector('#cest').onclick = () => estimateBias(corrSet);
    D.querySelector('#ccmp').onchange = e => {
      if (e.target.checked && !patternOf(corrSet)) { const v = D.querySelector('#cpat').value; if (!parsePattern(v)) { notify('Enter a compression pattern first, for example 11,.44,24,.77'); e.target.checked = false; return; } setPattern(corrSet, v); }
      applyCorrection(cc => { cc.cmp = e.target.checked; });
    };
    const patApply = multi => {
      const v = D.querySelector('#cpat').value.trim();
      if (v && (!parsePattern(v) || parsePattern(v).some(([r])=>r>holeN(hole)))) { notify('Use up to nine ordered, in-range pairs "reading number, compression" separated by commas, e.g. 11,.44,24,.77'); return; }
      for (const s of (multi ? selected() : [corrSet])) { if (v) setPattern(s, v); else clearPattern(s); }
      touch(); drawer();
    };
    D.querySelector('#cpat').onchange = () => patApply(false);
    D.querySelector('#cpatall').onclick = () => patApply(true);
    D.querySelector('#cspiral').onclick = spiralDialog;
    D.querySelector('#cspon').onchange = e => { spiralOn = e.target.checked; touch(); };
  }
  function setPattern(s, v) { if (!parsePattern((s.head[REMARK1] || '').trim())) s._remark1 = s.head[REMARK1]; s.head[REMARK1] = v.trim(); }
  function clearPattern(s) { if (parsePattern((s.head[REMARK1] || '').trim())) s.head[REMARK1] = s._remark1 !== undefined ? s._remark1 : ''; const c = parseCorr(s); c.cmp = false; setCorr(s, c); }
  function estimateBias(s) {
    const i = hole.surveys.indexOf(s); if (i < 1) { notify('There is no earlier set to compare with.'); return; }
    const prev = hole.surveys[i - 1], sz = stableIdx(hole), pts = holePts(hole), r0 = medianChanges(s, prev, sz), r = { ...r0, ZA: Math.round(r0.ZA), ZB: Math.round(r0.ZB) };
    dialog('Estimate bias shifts', `<p>Median change from the previous set (${esc(surveyLabel(prev))}) in the stable zone, ${pts[sz[0]].toFixed(1)} to ${pts[sz[sz.length - 1]].toFixed(1)} m (bottom ${sz.length} readings):</p>
      <p style="font-variant-numeric:tabular-nums">A0 ${r.m[0]}, A180 ${r.m[1]} &nbsp;→ suggested ZA = <b>${r.ZA}</b><br>B0 ${r.m[2]}, B180 ${r.m[3]} &nbsp;→ suggested ZB = <b>${r.ZB}</b></p>
      <p class="hint">Only the stable zone is used, so real movement higher up does not distort the estimate. If the two medians in a pair agree within about ${(3 * unitC(hole)).toFixed(0)} counts (0.03 mm) there is no bias shift and the suggestion is not needed. Applying replaces any existing ZA/ZB/rotation/calibration on this set (as GTILT does).</p>`,
      [{ label: 'Cancel' }, { label: 'Apply', primary: true, onclick: () => { applyCorrection(c => { for (const k of CORR_KEYS) c[k] = 0; c.ZA = r.ZA; c.ZB = r.ZB; }); } }]);
  }
  function spiralDialog() {
    const n = holeN(hole), pts = holePts(hole), sp = hole.spiral || new Array(n).fill(0);
    let rows = ''; for (let i = 0; i < n; i++) rows += `<tr><td>${i + 1}</td><td>${pts[i].toFixed(2)}</td><td><input type="text" data-i="${i}" value="${sp[i] || ''}" style="width:70px"></td></tr>`;
    const d = dialog('Casing spiral', `<div class="info">Cumulative twist of the A0 groove in degrees, clockwise going down, relative to the top. Enter the values you know, then Interpolate (the top is taken as zero, blanks and zeros are filled in, and the last known value is held below).</div><div class="scroll" style="max-height:50vh"><table style="border-collapse:collapse;width:100%"><tr><th>#</th><th>Depth (m)</th><th>Twist (deg)</th></tr>${rows}</table></div>`, [
      { label: 'Interpolate', onclick: d => {
        const inp = d.qa('input');
        try { spiralValues(inp.map(i=>i.value), true).forEach((v,i)=>{ inp[i].value=v; }); d.say('Interpolated from the shallowest reading.'); }
        catch(e) { d.say(e.message); }
        return false;
      } },
      { label: 'Clear', onclick: d => { d.qa('input').forEach(i => { i.value = ''; }); return false; } },
      { label: 'Cancel' },
      { label: 'OK', primary: true, onclick: d => { try { hole.spiral = spiralValues(d.qa('input').map(i=>i.value), false); } catch(e) { d.say(e.message); return false; } if (!hole.spiral.some(x => x)) hole.spiral = null; spiralOn = !!hole.spiral; touch(); drawer(); } }], { wide: false });
  }

  /* ---------- readings editor & checksums ---------- */
  function readingsDialog(startIdx, modeInit) {
    if (!hole) return;
    let si = startIdx !== undefined ? startIdx : Math.max(0, hole.surveys.indexOf(corrSet || selected().pop() || hole.surveys[hole.surveys.length - 1])), mode = modeInit || 'readings', sel = -1;
    const undo = [], n = holeN(hole), pts = holeDepths(hole);
    // One editor action owns every survey it touches, including unticked current views.
    function rememberEdit(targets) {
      undo.push(targets.map(s => ({ survey:s, data:s.data.map(row => row.slice()) })));
      if (undo.length > HIST_MAX) undo.shift();
    }
    function commitEdit() {
      // Independent edits can occur inside the general preferences debounce window.
      hist().t = 0;
      touch();
      hist().t = 0;
      draw();
    }
    const cur = () => hole.surveys[si];
    const refSet = () => mode === 'prev' ? hole.surveys[si - 1] : mode === 'orig' ? hole.surveys[0] : null;
    const body = `<div class="quick" id="ed_tools">
        <button class="sm" id="e_prev">◀ Previous set</button><button class="sm" id="e_next">Next set ▶</button><select id="e_sel" style="max-width:260px"></select>
        <span class="seg" id="e_mode"><button data-m="readings" class="on">Readings</button><button data-m="prev">Change from previous</button><button data-m="orig">Change from original</button></span>
        <button class="sm" id="e_bias">Estimate bias shifts</button><button class="sm" id="e_factor">Factor…</button><button class="sm" id="e_switch">Switch columns…</button><button class="sm" id="e_undo">Undo edit</button>
      </div>
      <div id="e_status" role="status"></div><div class="ed" id="ed"><div class="tbl" id="e_tbl"></div><div class="side"><div class="plots" id="e_plots"></div><details id="e_diag"><summary>Checksum details</summary><div id="checksumStats"></div><div id="e_hist" class="plots"></div><div class="rev" id="e_rev"></div></details></div></div>`;
    const d = dialog('Readings and checksums', body, [{ label: 'Close' }], { wide: true, onclose: () => { redrawHook = null; hilite = -1; renderList(); render(); }, onkey: (e, dd) => {
      if (e.target.tagName === 'INPUT' && !(e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); select(Math.min(n - 1, sel + 1), true); } else if (e.key === 'ArrowUp') { e.preventDefault(); select(Math.max(0, sel - 1), true); }
      else if (e.altKey && e.key.toLowerCase() === 'n') go(1); else if (e.altKey && e.key.toLowerCase() === 'p') go(-1);
    } });
    d.q('#e_sel').innerHTML = hole.surveys.map((s, i) => `<option value="${i}">${i + 1}. ${esc(surveyLabel(s))}${hasCorr(s) ? ' *' : ''}</option>`).join('');
    d.qa('#e_mode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    const fmtD = v => (Number.isInteger(v) ? v : +v.toFixed(2));
    function draw() {
      const s = cur(), ref = refSet(), rows = s.data;
      if (mode !== 'readings' && !ref) { mode = 'readings'; d.qa('#e_mode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode)); }
      const R = refSet(), val = (i, j) => R ? rows[i][j] - R.data[i][j] : rows[i][j];
      const sums = [0, 1].map(c => rows.map((_, i) => val(i, 2 * c) + val(i, 2 * c + 1)));
      const rv = [0, 1].map(c => checkReview(s, c, holeK(hole)));
      let h = `<table><tr><th>#</th><th>Depth</th><th>A0</th><th>A180</th><th>B0</th><th>B180</th><th>A sum</th><th>B sum</th></tr>`;
      for (let i = 0; i < n; i++) {
        const flag = rv[0].flags.includes(i) || rv[1].flags.includes(i);
        h += `<tr data-i="${i}" class="${i === sel ? 'sel' : ''}${flag ? ' flag' : ''}"><td>${i + 1}</td><td>${pts[i].toFixed(2)}</td>`;
        for (let j = 0; j < 4; j++) h += R ? `<td>${fmtD(val(i, j))}</td>` : `<td><input type="text" data-i="${i}" data-j="${j}" value="${rows[i][j]}"></td>`;
        h += `<td class="sum">${fmtD(sums[0][i])}</td><td class="sum">${fmtD(sums[1][i])}</td></tr>`;
      }
      const cols = [0, 1, 2, 3].map(j => rows.map((_, i) => val(i, j))), st = cols.concat(sums).map(a => stats(a));
      h += `<tr style="background:#eef1f6;font-weight:600"><td colspan="2">Median</td>${st.map(x => `<td>${fmtD(+x.median.toFixed(1))}</td>`).join('')}</tr><tr style="background:#f6f7f9"><td colspan="2">Mean</td>${st.map(x => `<td>${(+x.mean.toFixed(1))}</td>`).join('')}</tr><tr style="background:#f6f7f9"><td colspan="2">Std dev</td>${st.map(x => `<td>${(+x.std.toFixed(1))}</td>`).join('')}</tr></table>`;
      const scr = d.q('#e_tbl'), keep = scr.scrollTop; scr.innerHTML = h; scr.scrollTop = keep;
      d.q('#ed').classList.toggle('prev', !!R);
      d.q('#e_sel').value = si;
      plots();
      d.q('#e_prev').disabled = si === 0; d.q('#e_next').disabled = si === hole.surveys.length - 1; d.q('#e_undo').disabled = !undo.length;
      d.q('#e_mode [data-m=prev]').disabled = si === 0;
      d.q('#e_tbl').onclick = e => { const tr = e.target.closest('tr[data-i]'); if (tr) select(+tr.dataset.i, false); };
      d.qa('#e_tbl input').forEach(inp => {
        inp.onfocus = () => select(+inp.dataset.i, false, true);
        inp.onchange = () => {
          const v = Math.round(Number(inp.value)); if (!isFinite(v) || Math.abs(v) > 1e9) { inp.value = cur().data[+inp.dataset.i][+inp.dataset.j]; return; }
          rememberEdit([cur()]);
          cur().data[+inp.dataset.i][+inp.dataset.j] = v; commitEdit();
          const nx = d.q(`#e_tbl input[data-i="${inp.dataset.i}"][data-j="${inp.dataset.j}"]`); if (nx) nx.focus();
        };
      });
    }
    function plots() {
      const s = cur(), rv = [0, 1].map(c => checkReview(s, c, holeK(hole)));
      const summary = rv.map((r,c) => {
        const alerts = [!r.meanOk && 'mean outside range', !r.stdOk && 'high standard deviation', r.flags.length && r.flags.length + ' flagged'].filter(Boolean);
        return '<b>' + 'AB'[c] + '</b> mean ' + r.st.mean.toFixed(1) + ', std ' + r.st.std.toFixed(1)
          + (alerts.length ? ' <span class="badc">' + alerts.join(', ') + '</span>' : '');
      });
      const alerts=rv.map((r,i)=>r.flags.length||!r.stdOk||!r.meanOk?
        'AB'[i]+(r.flags.length?' · '+r.flags.length+' flagged':' · check sums'):'').filter(Boolean);
      d.q('#e_status').innerHTML=alerts.length?'<span class="badc">'+alerts.join(' &nbsp; ')+'</span>':'';
      d.q('#checksumStats').innerHTML = '<b>Raw checksums</b> (counts) &nbsp; ' + summary.join(' &nbsp; · &nbsp; ');
      d.q('#e_plots').innerHTML = checkPlot(hole, s, 0, sel) + checkPlot(hole, s, 1, sel);
      d.q('#e_hist').innerHTML = histPlot(hole, s, 0) + histPlot(hole, s, 1);
      const line = c => { const r = rv[c], nm = 'AB'[c]; return `<b>${nm}:</b> mean ${r.st.mean.toFixed(1)} <span class="${r.meanOk ? 'ok' : 'badc'}">${r.meanOk ? 'ok' : 'outside ±' + (50 * unitC(hole)).toFixed(0)}</span>, std ${r.st.std.toFixed(1)} <span class="${r.stdOk ? 'ok' : 'badc'}">${r.stdOk ? 'ok' : 'high (typical under ' + r.guideStd.toFixed(0) + ' counts = ' + r.guideMm.toFixed(2) + ' mm)'}</span><br>Worst jumps between neighbours: ${r.jumps.map(j => `<a data-go="${j.i}">#${j.i} to #${j.i + 1} (${j.jump > 0 ? '+' : ''}${j.jump})</a>`).join(', ')}<br>Far from the median: ${r.flags.length ? r.flags.map(i => `<a data-go="${i}">#${i + 1}</a>`).join(', ') : 'none'}`; };
      d.q('#e_rev').innerHTML = line(0) + '<hr style="margin:5px 0;border:0;border-top:1px solid #ddd">' + line(1) + `<div class="hint" style="margin-top:4px">Click a plot or a link to select a reading; it is highlighted on the main plot. Sums should be nearly constant down the hole; a sudden step is a bias shift, a spike is a bad reading.</div>`;
      d.qa('#e_rev a').forEach(a => { a.onclick = () => select(+a.dataset.go, true); });
      d.qa('#e_plots rect[data-row]').forEach(r => { r.onclick = () => select(+r.dataset.row, true); });
    }
    function select(i, scroll, noRedrawTable) {
      sel = i; hilite = i; render();
      d.qa('#e_tbl tr.sel').forEach(t => t.classList.remove('sel'));
      const tr = d.q(`#e_tbl tr[data-i="${i}"]`); if (tr) { tr.classList.add('sel'); if (scroll) tr.scrollIntoView({ block: 'nearest' }); }
      plots();
    }
    function go(k) { const j = si + k; if (j >= 0 && j < hole.surveys.length) { si = j; corrSet = cur(); undo.length = 0; draw(); } }
    d.q('#e_prev').onclick = () => go(-1); d.q('#e_next').onclick = () => go(1);
    d.q('#e_sel').onchange = e => { si = +e.target.value; corrSet = cur(); undo.length = 0; draw(); };
    d.qa('#e_mode button').forEach(b => { b.onclick = () => { mode = b.dataset.m; d.qa('#e_mode button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    d.q('#e_undo').onclick = () => { const u = undo.pop(); if (u) { for (const item of u) item.survey.data = item.data; commitEdit(); } };
    d.q('#e_bias').onclick = () => estimateBias(cur());
    d.q('#e_factor').onclick = () => {
      const f = dialog('Factor readings', `<div class="info">Multiplies readings by a factor (for example 1.01 when switching between probes of different sensitivity). This changes the stored readings; Undo or Cal_A/Cal_B are the reversible alternatives.</div><div class="form" style="margin-top:8px">
        <span>Column</span><select id="f_col"><option value="0">A0</option><option value="1">A180</option><option value="01">A0 and A180</option><option value="2">B0</option><option value="3">B180</option><option value="23">B0 and B180</option><option value="0123">All four</option></select>
        <span>Factor</span><input type="text" id="f_fac" value="1.01"><span>From reading # / to reading #</span><span><input type="text" id="f_a" value="1" style="width:60px"> to <input type="text" id="f_b" value="${n}" style="width:60px"></span>
        <span>Surveys</span><select id="f_sets"><option value="one">This survey only</option><option value="ticked">All ticked surveys</option><option value="all">All surveys</option></select></div>`, [{ label: 'Cancel' }, { label: 'Apply', primary: true, onclick: dd => {
        const fac = num(dd.q('#f_fac').value), a = Math.max(1, parseInt(dd.q('#f_a').value, 10) || 1), b = Math.min(n, parseInt(dd.q('#f_b').value, 10) || n);
        if (!(fac > 0) || a > b) { dd.say('Check the factor and reading numbers.'); return false; }
        const cols = dd.q('#f_col').value.split('').map(Number), sc = dd.q('#f_sets').value, tg = sc === 'one' ? [cur()] : sc === 'ticked' ? selected() : hole.surveys;
        if (!tg.length) { dd.say('Choose at least one eligible survey.'); return false; }
        rememberEdit(tg);
        for (const s of tg) for (let i = a - 1; i < b; i++) for (const j of cols) s.data[i][j] = Math.round(s.data[i][j] * fac);
        commitEdit();
      } }]);
    };
    d.q('#e_switch').onclick = () => {
      dialog('Switch columns', `<div class="info">Swaps readings between columns, for example when the A and B grooves were recorded the wrong way round.</div><div class="form" style="margin-top:8px"><span>Swap</span><select id="s_what"><option value="ab">A and B (A0↔B0, A180↔B180)</option><option value="a">A0 and A180</option><option value="b">B0 and B180</option></select><span>Surveys</span><select id="s_sets"><option value="one">This survey only</option><option value="ticked">All ticked surveys</option><option value="all">All surveys</option></select></div>`, [{ label: 'Cancel' }, { label: 'Apply', primary: true, onclick: dd => {
        const w = dd.q('#s_what').value, sc = dd.q('#s_sets').value, tg = sc === 'one' ? [cur()] : sc === 'ticked' ? selected() : hole.surveys;
        if (!tg.length) { dd.say('Choose at least one eligible survey.'); return false; }
        rememberEdit(tg);
        for (const s of tg) for (const r of s.data) { if (w === 'ab') { [r[0], r[2]] = [r[2], r[0]]; [r[1], r[3]] = [r[3], r[1]]; } else if (w === 'a') [r[0], r[1]] = [r[1], r[0]]; else[r[2], r[3]] = [r[3], r[2]]; }
        commitEdit();
      } }]);
    };
    redrawHook = () => { undo.length = 0; if (si >= hole.surveys.length) si = hole.surveys.length - 1; draw(); }; draw();
  }

  /* ---------- headers ---------- */
  function mainHeaderDialog() {
    const H = hole.header, lab = ['Hole name (title)', 'Line 2', 'Installation details', 'Project / site line'];
    const ex = holeExtra();
    const d = dialog('Main header', `<div class="info">These lines print at the bottom of every plot: "<i>project line</i>, Inclinometer <i>hole name</i>" and the installation line. Review the cable marks and casing stickup before comparing depths. A custom shallowest reading is stored in the .opentilt project only. Set it separately in gTILT after export.</div><div class="form" style="margin-top:8px">
      ${lab.map((l, i) => `<span>${l}</span><input type="text" data-h="${i}" value="${esc(H[i])}">`).join('')}
      <span>Reading interval (m)</span><input type="text" data-h="5" value="${holeInterval(hole)}" ${atlas500(hole)?'disabled':''}>
      <span>Shallowest cable mark (m)</span><input type="text" id="hd_first" value="${firstReading(hole)}" ${isSaaHole(hole) ? 'disabled' : ''} inputmode="decimal">
      <span>Casing stickup (m)</span><input type="text" data-h="6" value="${holeOffset(hole)}">
      <span>Plotted depths</span><span id="hd_preview" aria-live="polite"></span>
      <span>Probe sensitivity (units at 30°)</span><input type="text" data-h="11" value="${esc(H[11])}">
      <span>Reference elevation (m)</span><input type="text" id="h_elev" value="${esc(hdrElev(hole))}">
      <span>Readings per survey</span><span>${holeN(hole)} (fixed)</span></div>`, [{ label: 'Cancel' }, { label: 'OK', primary: true, onclick: dd => {
      const v = k => dd.q(`[data-h="${k}"]`).value.trim(), iv = parseFloat(v(5)), off = Number(v(6)), c = Number(v(11)), first = Number(dd.q('#hd_first').value);
      if (!v(6) || ![iv,off,c,first].every(Number.isFinite) || first <= 0 || !/^\+?(?:\d+\.?\d*|\.\d+)\s*m?$/i.test(v(5))) { dd.say('Enter a positive interval and first depth, and a numeric stickup.'); return false; }
      if (!(iv > 0) || isNaN(off) || !(c > 0)) { dd.say('Interval and constant must be positive numbers and the offset a number.'); return false; }
      if(atlas500(hole)&&c!==12500){dd.say('The verified Classic array requires sensitivity 12,500.');return false;}
      const el=dd.q('#h_elev').value.trim();
      if(el!==hdrElev(hole)){
        if(el && !/^-?\d+(?:\.\d+)?$/.test(el)){dd.say('Check the reference elevation.');return false}
        H[9]=el+' m';ex.refElev=el;
      }
      const origName=holeName(hole);
      for (const k of [0, 1, 2, 3]) if(H[k].trim()!==v(k)) H[k] = v(k);
      if(origName!==holeName(hole)){
        const pos=(spiralBlock(hole)?.end || 1);
        if(hole.trailer[pos]?.trim()===origName)hole.trailer[pos]=holeName(hole);
        if(!prefs.holes[holeName(hole)])prefs.holes[holeName(hole)]=cl(ex);
      }
      if (iv !== holeInterval(hole)) H[5] = v(5);
      if (off !== holeOffset(hole)) H[6] = v(6) + ' m';
      if (c !== holeConst(hole)) H[11] = v(11);
      if (!isSaaHole(hole) && first !== iv) hole.firstDepth = first; else delete hole.firstDepth;
      savePrefs(); touch();
    } }]);
    const preview = () => {
      const iv = parseFloat(d.q('[data-h="5"]').value), off = Number(d.q('[data-h="6"]').value);
      const first = atlas500(hole)?0.25:isSaaHole(hole)?iv:Number(d.q('#hd_first').value);
      const top = first - (atlas500(hole)?0:iv/2) - off, last = top + (holeN(hole)-1)*iv;
      d.q('#hd_preview').textContent = Number.isFinite(last) && first > 0 && iv > 0 ?
        top.toFixed(3) + ' to ' + last.toFixed(3) + ' m · reading centres' : 'Check depth settings';
    };
    for (const el of d.qa('[data-h="5"],[data-h="6"],#hd_first')) el.oninput = preview;
    preview();
  }
  const SUBLAB = { 0: 'Date (MMDDYYYY)', 1: 'Start time (HHMM)', 2:'Finish time (HHMM)', 5: 'Probe / serial', 11: 'Field 12', 12: 'Remarks 1 (compression pattern goes here)', 13: 'Remarks 2' };
  function subheaderDialog(i) {
    let k = i;
    const d = dialog('Subheader', '<div id="sh"></div>', [{ label: 'Close' }], { onkey: () => {} });
    const draw = () => {
      const s = hole.surveys[k];
      d.q('#sh').innerHTML = `<div class="quick" style="margin-bottom:8px"><button class="sm" id="sh_p" ${k === 0 ? 'disabled' : ''}>◀ Previous</button><button class="sm" id="sh_n" ${k === hole.surveys.length - 1 ? 'disabled' : ''}>Next ▶</button><b>Set ${k + 1} of ${hole.surveys.length}: ${esc(surveyLabel(s))}</b></div>
        <div class="form">${s.head.map((v, j) => `<span>${j === CORR_FIELD.idx ? 'Corrections' : (SUBLAB[j] || 'Field ' + (j + 1))}</span><input type="text" data-j="${j}" value="${esc(v)}">`).join('')}</div>
        <div class="hint" style="margin-top:6px">The date must be MMDDYYYY. Corrections text (ZA=…, ROTA=…, CALA=…, CMP!) can be typed here or set with the Corrections panel.</div>`;
      d.q('#sh_p').onclick = () => { k--; draw(); }; d.q('#sh_n').onclick = () => { k++; draw(); };
      d.qa('#sh input').forEach(inp => inp.onchange = () => {
        const j = +inp.dataset.j, old = s.head[j]; s.head[j] = inp.value;
        if (j <= 1 && !surveyWhen(s)) { s.head[j] = old; inp.value = old; d.say('That is not a valid date/time. Nothing changed.'); return; }
        d.say(''); touch(); d.q('b').textContent = `Set ${k + 1} of ${hole.surveys.length}: ${surveyLabel(s)}`; if (corrSet === s) drawer();
      });
    };
    draw();
  }
  function movementDialog() {
    if (!hole) return;
    syncSkew();
    const lv = [['top', 'Top of hole (maximum movement)']].concat(hole.ranges.map((r, i) => ['r' + i, `DT range ${r[0]} to ${r[1]} m`])).concat([['d', 'Single depth (m):']]);
    const d = dialog('Movement, direction and rates', `<div class="quick" style="margin-bottom:6px"><b>Azimuth of A direction (deg)</b><input type="text" id="m_az" value="${azIsSet(holeExtra()) ? holeExtra().az0 : ''}" placeholder="not set" style="width:60px"><span class="hint">compass bearing of the A0 groove / A axis (0 = north, 90 = east). Directions below are worked out from this.</span></div>
      <div class="quick" style="margin-bottom:6px"><b>Compare from</b><select id="m_from" style="max-width:250px">${hole.surveys.map((s, i) => `<option value="${i}">${i + 1}. ${esc(surveyLabel(s))}</option>`).join('')}</select><b>to</b><select id="m_to" style="max-width:250px">${hole.surveys.map((s, i) => `<option value="${i}">${i + 1}. ${esc(surveyLabel(s))}</option>`).join('')}</select></div>
      <div id="m_pair" class="rev" style="margin-bottom:6px"></div>
      <div class="quick"><span>Level</span><select id="m_lv">${lv.map(l => `<option value="${l[0]}">${l[1]}</option>`).join('')}</select><input type="text" id="m_d" value="${moveLevel.depth !== undefined ? moveLevel.depth : ''}" style="width:60px" placeholder="depth"><span>Surveys</span><select id="m_sets"><option value="tick">Ticked sets</option><option value="all">All surveys</option></select><button class="sm" id="m_plan">Show plan plot</button></div>
      <div class="hint" style="margin:6px 0">Movement of every listed survey is measured from the 'Compare from' survey (the baseline unless you change it). Change since previous and its rate use the previous set in this list. Annualised = movement ÷ days × 365.25. Path = running total of the changes between sets (always at least the net movement). If a skew is set in Preferences, the bearing uses the skew azimuth instead.</div>
      <div class="scroll" style="max-height:52vh"><table id="m_tbl" style="border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums"></table></div><div id="m_sum" class="rev" style="margin-top:6px"></div>`,
      [{ label: 'Close' }, { label: 'Download CSV', primary: true, onclick: () => { download(holeName(hole) + '_movement.csv', movementCsv(hole, cur.rows, cur.level, cur.base), 'text/csv'); return false; } }], { wide: true });
    const cur = { rows: [], level: moveLevel, base };
    const f = (v, n) => (isFinite(v) ? v.toFixed(n) : '–'), dir = (az) => (isNaN(az) ? '–' : `${az.toFixed(0)}° ${compass(az)}`);
    function draw() {
      const v = d.q('#m_lv').value; moveLevel = v === 'top' ? { top: true } : v === 'd' ? { depth: num(d.q('#m_d').value) || 0 } : { lo: hole.ranges[+v.slice(1)][0], hi: hole.ranges[+v.slice(1)][1] };
      const az = num(d.q('#m_az').value); if (az !== null || holeExtra().azSet) { holeExtra().az0 = az === null ? 0 : az; holeExtra().azSet = az !== null; } savePrefs(); syncSkew();
      const from = hole.surveys[+d.q('#m_from').value]; moveFrom = from;
      const sets = (d.q('#m_sets').value === 'all' ? hole.surveys : selected()).filter(s => s !== from);
      const rows = movementTable(hole, sets, from, opt, moveLevel, azBase());
      const to = hole.surveys[+d.q('#m_to').value]; moveTo = to;
      const pr = to === from ? null : movementTable(hole, [to], from, opt, moveLevel, azBase())[0];
      d.q('#m_pair').innerHTML = pr ? `<b>${esc(surveyLabel(from))}</b> to <b>${esc(surveyLabel(to))}</b> (${f(Math.abs(pr.days), 1)} days${pr.days < 0 ? ', earlier' : ''}), ${esc(levelName(moveLevel))}: moved <b>${f(pr.res, 2)} mm</b> toward <b>${dir(pr.az)}</b> (A ${f(pr.a, 2)}, B ${f(pr.b, 2)} mm); annualised <b>${f(pr.avg, 1)} mm/yr</b>.` : 'Pick two different surveys to see how far the hole moved between them.';
      cur.base = from; cur.rows = rows; cur.level = moveLevel;
      let h = '<tr style="background:#eef1f6">' + ['Survey', 'Days', 'A (mm)', 'B (mm)', 'Net movement (mm)', 'Direction', 'Movement since previous survey (mm)', 'Direction', 'Latest increment rate (mm/yr)', 'Annualised since baseline (mm/yr)', 'Path (mm)'].map(t => `<th style="padding:3px 6px;text-align:right">${t}</th>`).join('') + '</tr>';
      for (const r of rows) h += `<tr style="border-bottom:1px solid #eef0f3"><td style="padding:2px 6px;text-align:left;white-space:nowrap">${esc(surveyLabel(r.set))}</td>${[f(r.days, 1), f(r.a, 2), f(r.b, 2), '<b>' + f(r.res, 2) + '</b>', dir(r.az), f(r.dres, 2), dir(r.daz), f(r.rate, 1), f(r.avg, 1), f(r.path, 1)].map(t => `<td style="padding:2px 6px;text-align:right">${t}</td>`).join('')}</tr>`;
      d.q('#m_tbl').innerHTML = h;
      const L = rows[rows.length - 1];
      d.q('#m_sum').innerHTML = L ? `<b>${esc(levelName(moveLevel))}</b>, latest listed set ${esc(surveyShort(L.set))} vs ${esc(surveyShort(from))}: net movement <b>${f(L.res, 1)} mm</b> toward <b>${dir(L.az)}</b> over ${f(L.days, 0)} days; annualised <b>${f(L.avg, 1)} mm/yr</b>; path travelled ${f(L.path, 1)} mm.` : 'No surveys to show: tick surveys in the list or choose All surveys.';
    }
    d.qa('#m_lv,#m_d,#m_sets,#m_from,#m_to,#m_az').forEach(e => { e.onchange = draw; });
    d.q('#m_from').value = hole.surveys.indexOf(moveFrom && hole.surveys.includes(moveFrom) ? moveFrom : base); d.q('#m_to').value = hole.surveys.indexOf(moveTo && hole.surveys.includes(moveTo) ? moveTo : (selected().filter(s => s !== base).pop() || hole.surveys[hole.surveys.length - 1]));
    d.q('#m_plan').onclick = () => { ptype = 'xy'; $('ptype').value = 'xy'; d.close(); render(); };
    d.q('#m_lv').value = moveLevel.top ? 'top' : moveLevel.depth !== undefined ? 'd' : (hole.ranges.findIndex(r => r[0] === moveLevel.lo) >= 0 ? 'r' + hole.ranges.findIndex(r => r[0] === moveLevel.lo) : 'top');
    draw();
  }
  function nativeDrawingDialog(){
    const source=gdrawShown(hole), elev=Number(hdrElev(hole)||0);
    if(hole.stratBad||!source.length)return notify('No readable native items. Add layers in Geology or inspect the original GTL.');
    const d=dialog('gTILT drawing records',`<p>X is percent of panel width. L and R select a panel. Direction labels A/B/X/Y use page units from the bottom for Y1. Other depths are measured below the GTL reference (${elev} m). Labels have no second point. Editing a record keeps its original style fields. Use Save copy to export.</p>
      <div class="scroll"><table class="sumtbl"><tr><th>Type</th><th>X1 %</th><th>Depth / Y1</th><th>X2 %</th><th>Depth m</th><th>Text</th></tr>${source.map((item,i)=>{
        const label=item.x2===0&&item.y2===0&&item.text.trim();
        return `<tr data-rec="${i}"><td>${label?'Label':'Line'} · ${esc(item.placement||'Both')}</td>${[item.x1,/^[ABXY]$/.test(item.placement)?item.y1:+(elev-item.y1).toFixed(3),item.x2,+(elev-item.y2).toFixed(3),item.text].map((v,j)=>`<td><input style="width:${j===4?215:78}px" value="${esc(String(v))}" ${label&&(j===2||j===3)?'disabled':''}></td>`).join('')}</tr>`;
      }).join('')}</table></div>`,[{label:'Cancel'},{label:'Apply to log',primary:true,onclick:()=>{
        const edits=new Map();
        for(const tr of d.qa('tr[data-rec]')){
          const original=source[+tr.dataset.rec],fields=[...tr.querySelectorAll('input')];
          if(fields.every(el=>el.value===el.defaultValue))continue;
          const nums=fields.slice(0,4).map(el=>el.value.trim()?Number(el.value):NaN);
          const v=[nums[0],/^[ABXY]$/.test(original.placement)?nums[1]:elev-nums[1],nums[2],fields[2].disabled?0:elev-nums[3]],text=fields[4].value;
          if(v.some(n=>!Number.isFinite(n)||n.toFixed(3).length>10)||/[^\x20-\xff]/.test(text)||(fields[2].disabled&&!text.trim())){d.say('Check coordinates and use a nonempty Latin-1 label.');return false}
          const rec={...original,x1:v[0],y1:v[1],x2:v[2],y2:v[3],text};
          const line=original.raw.split('\n')[0];
          if(line.length<40){d.say('Unrecognized drawing layout. No changes made.');return false}
          rec.raw=gdrawLine(rec).slice(0,40)+line.slice(40)+'\n'+text;
          edits.set(original,rec);
        }
        if(edits.size){
          const staged={...hole,stratOut:hole.gdraw.map(v=>edits.get(v)||v)};
          const test=readGtl(writeGtl(staged));
          if(test.stratBad||test.gdraw.length!==hole.gdraw.length){d.say('Drawing check failed. No changes made.');return false}
          hole.trailer=test.trailer;parseStrat(hole);touch(false);
        }
      }}],{wide:true});
  }
  function stratDialog() {
    if (!hole) return;
    if (drawingState(hole).conflict) {
      const ex = holeExtra();
      const msg = 'The drawings in this GTL differ from the last export for this hole. Plots and saved copies use the file. Your browser layers are separate.';
      dialog('Review changed geology', '<p id="s_conflict" role="alert">' + msg + '</p><p>To add layers, start a new list for this hole name. The previous list will be downloaded as JSON. The file drawings stay in place.</p>', [
        {label:'Download browser layers',onclick:()=>{download(holeName(hole)+'_geology.json',JSON.stringify(ex.strat||{},null,1),'application/json');return false}},
        {label:'Inspect / edit gTILT drawings ('+hole.gdraw.length+')',onclick:d=>{d.close();nativeDrawingDialog();return false}},
        {label:'Start new list',onclick:d=>{
          if (!confirm('Start a new layer list for this hole name in this browser? This affects all open logs with that name.')) return false;
          download(holeName(hole)+'_geology.json',JSON.stringify(ex.strat||{},null,1),'application/json');
          ex.strat={layers:[],marks:[]};delete ex.gtlDrawn;ex.geoToGtl=!hole.stratBad;
          savePrefs();d.close();render();stratDialog();return false;
        }},
        {label:'Close',primary:true}
      ]);
      return;
    }
    const ex = holeExtra(); const S = ex.strat = ex.strat || { layers: [], marks: [] };
    if (prefs.showGeo === false) { prefs.showGeo = true; $('chkGeo').checked = true; savePrefs(); render(); }
    S.layers = S.layers || []; S.marks = S.marks || []; const S0 = JSON.stringify(S);   // geology saved into the .gtl: a change marks the log as unsaved
    if(ex.geoToGtl===undefined&&!S.layers.length&&!S.marks.length&&!hole.stratBad) ex.geoToGtl=true;
    const PRE = ['Fill', 'Clay', 'Silt', 'Sand', 'Gravel', 'Till', 'Shale', 'Sandstone', 'Coal', 'Bedrock', 'Peat'];
    const d = dialog('Geology / stratigraphy', `<div class="quick"><b>Layers</b><span class="hint">Depth below reference (m)</span><button class="sm" id="s_native">Inspect / edit gTILT drawings (${gdrawShown(hole).length})</button></div>
      <div id="s_issue" role="alert" class="badc"></div>
      <div class="quick" style="margin:8px 0">${PRE.map(p => `<button class="sm" data-pre="${p}">${p}</button>`).join('')}<button class="sm" id="s_blank">Other</button></div>
      <table id="s_l" style="border-collapse:collapse;width:100%"></table>
      <div class="quick" style="margin:10px 0 4px"><b>Markers / notes:</b><button class="sm" id="s_addm">Add marker</button></div>
      <table id="s_m" style="border-collapse:collapse;width:100%"></table>
      <label style="display:block;margin:10px 0 2px"><input type="checkbox" id="s_gtl"> Include boundaries and labels in the GTL copy</label>
      <div class="hint" id="s_gtlh">Layers and colours stay in this browser by hole name. Use Download for a JSON copy. GTL keeps existing drawings and stores lines and text without layer shading.</div>
      <details style="margin-top:8px"><summary>Paste a log (one layer per line: top, bottom, name)</summary><textarea id="s_paste" rows="5" style="width:100%" placeholder="0, 2.5, Fill&#10;2.5, 11.4, Clay till&#10;11.4, 20, Shale"></textarea><button class="sm" id="s_pastego">Add these layers</button></details>`,
      [{ label: 'Download…', onclick: () => { download(holeName(hole) + '_geology.json', JSON.stringify(S, null, 1), 'application/json'); return false; } }, { label: 'Load…', onclick: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { const o = JSON.parse(await i.files[0].text()); if(!o||(!Array.isArray(o.layers)&&!Array.isArray(o.marks)))throw Error('Expected layers or markers.');
         const layers=o.layers??[],marks=o.marks??[];
         const validText=t=>t===undefined||typeof t==='string';
         const validColor=t=>t===undefined||typeof t==='string'&&/^#[0-9a-f]{6}$/i.test(t);
         if(!Array.isArray(layers)||!Array.isArray(marks)||
           layers.some(l=>!l||!Number.isFinite(l.top)||!Number.isFinite(l.bot)||l.top>=l.bot||!validText(l.name)||!validColor(l.color))||
           marks.some(m=>!m||!Number.isFinite(m.depth)||!validText(m.text)||!validColor(m.color)||!['both','L','R',undefined].includes(m.side)))
           throw Error('Check layer bounds, marker depths, colours and panel names. No changes made.');
         ex.strat = {...o,layers,marks}; if(ex.geoToGtl)touch(false); savePrefs(); d.close(); render(); stratDialog(); } catch (x) { notify('Could not read that file: ' + x.message); } }; i.click(); return false; } },
       { label: 'Copy to all open logs', onclick: () => { stash(); for (const L of logs) { const o = (prefs.holes[holeName(L.hole)] = prefs.holes[holeName(L.hole)] || { refElev: '' }); o.strat = JSON.parse(JSON.stringify(S)); o.geoToGtl=!!ex.geoToGtl; if(o.geoToGtl)L.dirty=true; } savePrefs(); d.say(`Copied to ${logs.length} log(s).`); return false; } },
       { label: 'Close', primary: true }], { wide: false, onclose: () => { savePrefs(); if (ex.geoToGtl && JSON.stringify(ex.strat) !== S0) touch(false); else render(); } });
    const inp = (k, i, v, w) => `<input type="text" data-k="${k}" data-i="${i}" value="${esc(v)}" style="width:${w}px">`;
    function checkLayers() {
      const issues=[];
      const issue = geologyIssue(geoDrawItems(hole));
      if (issue) issues.push(issue);
      if(hole.stratBad)issues.push('Unreadable drawing block. Original records retained. New layers cannot be written to this GTL.');
      const sorted = S.layers.slice().sort((a,b)=>a.top-b.top);
      if(sorted.some((l,i)=>i && l.top<sorted[i-1].bot))issues.push('Layer depths overlap. Review before saving.');
      if(S.layers.some((l,i)=>i && l.top<S.layers[i-1].top))issues.push('Layers are out of depth order.');
      if(new Set(S.marks.map(m=>JSON.stringify([m.depth,m.side||'both',m.text]))).size<S.marks.length)issues.push('Duplicate markers. Review before saving.');
      d.q('#s_issue').textContent=issues.join(' ');
    }
    const depthValue=v=>/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(String(v).trim()) && Number.isFinite(Number(v)) ? Number(v) : null;
    function draw() {
      checkLayers();
      d.q('#s_l').innerHTML = '<tr><th>Top (m)</th><th>Bottom (m)</th><th>Name</th><th>Colour</th><th></th></tr>' + S.layers.map((L, i) => `<tr><td>${inp('top', i, L.top, 60)}</td><td>${inp('bot', i, L.bot, 60)}</td><td>${inp('name', i, L.name, 190)}</td><td><input type="color" data-k="color" data-i="${i}" value="${L.color || geoColor(L.name)}"></td><td><button class="sm" data-del="l${i}">×</button></td></tr>`).join('') || '<tr><td class="hint" colspan="5">No layers yet.</td></tr>';
      d.q('#s_m').innerHTML = '<tr><th>Depth (m)</th><th>Note</th><th>Shown on</th><th>Colour</th><th></th></tr>' + S.marks.map((m, i) => `<tr><td>${inp('depth', i, m.depth, 60)}</td><td>${inp('text', i, m.text, 190)}</td><td><select data-k="side" data-i="${i}"><option value="both">both plots</option><option value="L">left only</option><option value="R">right only</option></select></td><td><input type="color" data-k="mcolor" data-i="${i}" value="${m.color || '#b00020'}"></td><td><button class="sm" data-del="m${i}">×</button></td></tr>`).join('');
      d.qa('#s_m select').forEach(s => { s.value = S.marks[+s.dataset.i].side || 'both'; });
      d.qa('#s_l [data-k], #s_m [data-k]').forEach(e=>{
        const layer=e.closest('table').id==='s_l',i=+e.dataset.i,k=e.dataset.k;
        const row=(layer?S.layers:S.marks)[i];
        e.setAttribute('aria-label',(layer?'Layer ':'Marker ')+(i+1)+' '+k);
        e.onchange=()=>{
          if(['top','bot','depth'].includes(k)){
            const v=depthValue(e.value);
            if(v===null|| (k==='top' && v>=row.bot) || (k==='bot' && v<=row.top)){
              e.value=row[k];d.say('Enter a numeric depth with the bottom below the top. Previous value retained.');return;
            }
            row[k]=v;
          } else if(k==='color'||k==='mcolor'){row.color=e.value;row.colorSet=true}
          else {
            row[k]=e.value;
            if(k==='name'&&!row.colorSet){delete row.color;d.q('#s_l [data-k=color][data-i="'+i+'"]').value=geoColor(row.name)}
          }
          d.say('');checkLayers();savePrefs();render();
        };
      });
      d.qa('[data-del]').forEach(b => { b.onclick = () => { const t = b.dataset.del; (t[0] === 'l' ? S.layers : S.marks).splice(+t.slice(1), 1); savePrefs(); draw(); render(); }; });
    }
    d.q('#s_native').disabled=!!hole.stratBad||!gdrawShown(hole).length;
    d.q('#s_native').onclick=()=>{d.close();nativeDrawingDialog()};
    { const cb = d.q('#s_gtl'); cb.disabled=!!hole.stratBad; cb.checked = !hole.stratBad && !!ex.geoToGtl; cb.onchange = () => { ex.geoToGtl = cb.checked; savePrefs(); touch(false); }; }
    const nextTop = () => (S.layers.length ? Math.max(...S.layers.map(l => +l.bot)) : 0);
    const addLayer = name => { const t = nextTop(); S.layers.push({ top: t, bot: +(t + 2).toFixed(2), name }); savePrefs(); draw(); render(); };
    d.qa('[data-pre]').forEach(b => { b.onclick = () => addLayer(b.dataset.pre); });
    d.q('#s_blank').onclick = () => addLayer('');
    d.q('#s_addm').onclick = () => { S.marks.push({ depth: 0, text: '', side: 'both' }); savePrefs(); draw(); render(); };
    d.q('#s_pastego').onclick = () => {
      const layers=[];
      for(const ln of d.q('#s_paste').value.split(/\r?\n/)){
        if(!ln.trim())continue;
        const m=/^\s*(-?[\d.]+)\s*m?\s*(?:[,;\t]|\s-\s|\s+to\s+)\s*(-?[\d.]+)\s*m?\s*[,;\t]\s*(.*)$/i.exec(ln);
        if(!m||depthValue(m[1])===null||depthValue(m[2])===null||+m[1]>=+m[2]){
          d.say('Check line '+(layers.length+1)+'. Enter top, deeper bottom and description. No layers added.');return;
        }
        layers.push({top:+m[1],bot:+m[2],name:m[3].trim()});
      }
      S.layers.push(...layers);d.q('#s_paste').value='';d.say(layers.length+' layers added.');savePrefs();draw();render();
    };
    draw();
  }
  /* ---------- monitoring summary dashboard ---------- */
  const f1 = v => (isFinite(v) ? v.toFixed(1) : 'n/a');
  /* rate windows: the survey used is the nearest one at least W days old, so sparse records reuse the same pair of surveys */
  const rateWhat = (r, W) => (!r ? '' : W === 'long' ? 'since baseline' : r.days <= W * 1.5 ? (W === 365 ? 'last year' : `last ${W} days`) : `over ${Math.round(r.days)} d, closest survey at least ${W === 365 ? '1 year' : W + ' days'} back`);
  function rateList(m) {
    const out = [], seen = new Set(), lg = m.rates.long, hidden = [];
    for (const W of [30, 90, 365]) { const r = m.rates[W]; if (!r) continue; const k = String(r.from); if (seen.has(k) || (lg && String(lg.from) === k)) { hidden.push(W); continue; } seen.add(k); out.push([W, r]); }
    if (lg) out.push(['long', lg]); return { rows: out, hidden };
  }
  const rateLabel = (W, r) => W === 'long' ? 'Long-term rate (since baseline)' : r.days <= W * 1.5 ? (W === 365 ? 'Rate over the last year' : `Rate over the last ${W} days`) : `Rate over ${Math.round(r.days)} days (closest survey at least ${W === 365 ? '1 year' : W + ' days'} back)`;
  const dirTxt = az => (isNaN(az) ? 'n/a' : `${az.toFixed(0)}° ${compass(az)}`);
  const DFMT = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }), dFmt = t => DFMT.format(new Date(t));   // one formatter, reused (was rebuilt on every call)
  function summaryDialog(focus) {
    const S = currentSummary(); if (!S) { notify('This log needs a baseline and at least one other dated survey.'); return; }
    const m = S.main, tp = S.top, zs = S.zoneSum, q = S.qa;
    const cell = (a, fn) => `<td class="n">${a ? fn(a) : 'n/a'}</td>`;
    const RL = rateList(tp), rrow = (lab, W) => `<tr><td>${lab}</td>${cell(tp.rates[W], r => `${f1(r.rate)} mm/yr <span class="hint">(${f1(r.mm)} mm in ${f1(r.days)} d, ${dirTxt(r.az)})</span>`)}${zs ? cell(zs.rates[W], r => `${f1(r.rate)} mm/yr <span class="hint">(${f1(r.mm)} mm, ${dirTxt(r.az)})</span>`) : ''}</tr>`;
    const trend = [['Long-term (since baseline)', m.rates.long, 'long']].concat(rateList(m).rows.filter(([W]) => W !== 'long').reverse().map(([W, r]) => [rateLabel(W, r).replace('Rate over the ', 'Previous ').replace(/^Rate over /, ''), r, W])).map(([l, r]) => `<div>${l}: <b>${r ? f1(r.rate) + ' mm/yr' : 'n/a (record too short)'}</b></div>`).join('');
    const body = `<div class="info">${esc(holeName(hole))} · latest <b>${esc(surveyLabel(S.latest))}</b> · baseline <b>${esc(surveyLabel(S.base))}</b> · ${S.n} surveys after the baseline · processing ${opt.corr || opt.cmp ? 'corrected' : 'raw'}${opt.delta ? ' · axes rotated (skew)' : ''}</div>

    ${S.qa.level === 2 && qaMode() !== 'off' ? '<div class="qawarn"><b>⚠ The latest survey looks wrong.</b><br>The movement and rate figures are shown, but do not rely on them until this survey has been reviewed. <button class="sm" id="d_why">Why?</button> <button class="sm" id="d_rev">Review latest ▸</button></div>' : ''}
    <div class="tabs"><button data-tab="m" class="on">Movement</button><button data-tab="t">Trends</button><button data-tab="e">Engineering</button><button data-tab="q">Data checks</button></div>
    <div class="tabp" data-t="q" style="display:none">    <h3 style="margin:10px 0 4px"><span class="dot ${q.level === 0 ? 'g' : q.level === 1 ? 'y' : 'r'}"></span>${esc(q.accepted ? 'Latest survey accepted after review (automatic checks had flagged it)' : qaPlain(q.level))}</h3>
    <div class="hint">Automated screening of the latest survey against the earlier ones. Technical findings:</div><ul class="findings">${(q.reasons.length ? q.reasons.map(r => `<li>${esc(r.text)}</li>`) : q.good.map(g => `<li>✓ ${esc(g)}</li>`)).join('')}</ul>
    ${q.level ? `<button class="sm" id="d_cmp">View comparison with previous survey</button>` : ''}

    <h3 style="margin:12px 0 4px">Calculation confidence</h3>${(() => { const c = confidence(); return `<div>${pill(c)}</div><ul class="findings">${c.reasons.concat(c.good).map(t => `<li>${esc(t)}</li>`).join('')}</ul>`; })()}
        <h3 style="margin:12px 0 4px">Data continuity</h3><div>${continuityText(S.gaps)}</div></div>
    <div class="tabp" data-t="m">    <h3 style="margin:12px 0 4px">Movement</h3>
    <table class="sumtbl"><tr><th>Metric</th><th>Top of hole</th>${zs ? `<th title="${esc(ZONE_TIP)}">Candidate zone ${zoneTxt(S.zone)}</th>` : ''}</tr>
      <tr><td>Maximum cumulative movement (whole profile)</td><td class="n" colspan="${zs ? 2 : 1}">${f1(S.max.mm)} mm at ${f1(S.max.depth)} m</td></tr>
      <tr><td>Net movement since baseline</td><td class="n">${f1(tp.net)} mm toward ${dirTxt(tp.az)}</td>${zs ? `<td class="n">${f1(zs.net)} mm toward ${dirTxt(zs.az)}</td>` : ''}</tr>
      <tr><td>Movement since previous survey</td><td class="n">${tp.prevStep ? f1(tp.prevStep.mm) + ' mm toward ' + dirTxt(tp.prevStep.az) : 'n/a'}</td>${zs ? `<td class="n">${zs.prevStep ? f1(zs.prevStep.mm) + ' mm toward ' + dirTxt(zs.prevStep.az) : 'n/a'}</td>` : ''}</tr>
      ${RL.rows.map(([W, r]) => rrow(rateLabel(W, r), W)).join('')}
      <tr><td>Linear-regression rate (all surveys)</td><td class="n">${tp.reg ? f1(tp.reg.rate) + ' mm/yr' : 'n/a'}</td>${zs ? `<td class="n">${zs.reg ? f1(zs.reg.rate) + ' mm/yr' : 'n/a'}</td>` : ''}</tr></table>${RL.hidden.length ? `<div class="hint" style="margin-top:3px">The ${RL.hidden.join(', ')}-day rate${RL.hidden.length > 1 ? 's use' : ' uses'} the same pair of surveys as the row above, so ${RL.hidden.length > 1 ? 'they are' : 'it is'} not repeated.</div>` : ''}
    <div class="hint" style="margin-top:4px">Rates are annualized vector movement rates: the size of the change in A and B between the two surveys, per 365.25-day year (not just the change in distance from the baseline).</div>
    <h3 id="d_zones" style="margin:12px 0 4px">Candidate movement zones <span class="hint" style="font-weight:400" title="${esc(ZONE_TIP)}">(automated screening of the incremental profile of the latest survey; not an engineering conclusion)</span></h3>
    ${S.zones.length ? `<table class="sumtbl"><tr><th>Depth</th><th>Peak (mm / reading)</th><th>Net in zone</th><th>Persistence</th><th></th></tr>${S.zones.map((z, i) => `<tr><td>${f1(z.lo)} to ${f1(z.hi)} m</td><td class="n">${f1(z.peak)} at ${f1(z.peakDepth)} m</td><td class="n">${f1(z.net)} mm toward ${dirTxt(z.az)}</td><td>${z.persist}/${z.of} recent surveys</td><td><button class="sm" data-addz="${i}" ${hole.ranges.some(r => Math.abs(r[0] - z.lo) < 0.01 && Math.abs(r[1] - z.hi) < 0.01) ? 'disabled' : ''}>Add as DT range</button> <button class="sm" data-showz="${i}">Show on plot</button></td></tr>`).join('')}</table>` : '<div class="hint">No zone above the detection threshold.</div>'}

    <h3 style="margin:12px 0 4px">Candidate zone history <span class="hint" style="font-weight:400">(zones tracked through the surveys; screening only)</span></h3>
    ${(() => { let zh = []; try { zh = zoneHistory(hole, base, opt, azBase()); } catch (e) {} return zh.length ? `<table class="sumtbl"><tr><th>Candidate zone</th><th>First detected</th><th>Latest depth</th><th>Net movement</th><th>90 d rate</th><th>Status</th></tr>${zh.map(z => `<tr><td>${z.id}</td><td>${dFmt(z.firstDate)}</td><td>${f1(z.lo)} to ${f1(z.hi)} m</td><td class="n">${f1(z.net)} mm toward ${dirTxt(z.az)}</td><td class="n">${isFinite(z.r90) ? f1(z.r90) + ' mm/yr' : 'n/a'}</td><td>${z.active ? 'present in latest' : 'not in latest'} (${z.det}/${z.of})</td></tr>`).join('')}</table>` : '<div class="hint">Not enough record to build a zone history.</div>'; })()}</div>
    <div class="tabp" data-t="t" style="display:none">    <h3 style="margin:12px 0 4px">Velocity trend ${zs ? '(primary zone)' : '(top of hole)'}</h3>${trend}
    <div style="margin-top:4px">${m.acc ? `Acceleration check: rate ${m.acc.dir} from <b>${f1(m.acc.before)}</b> to <b>${f1(m.acc.now)} mm/yr</b> (previous ${m.acc.days} days vs last ${m.acc.days} days)${m.acc.flag ? ' <b style="color:#b26a00">⚠ meaningful change</b>' : ' – no meaningful change'}.` : 'Acceleration check needs about 6 months of record.'}</div>
    ${m.cps.length ? `<div style="margin-top:4px">Possible change in movement behaviour: ${m.cps.map(c => `around <b>${dFmt(c.t)}</b> (${f1(c.before)} → ${f1(c.after)} mm/yr)`).join('; ')}. <span class="hint">Segmented-regression screening, not a diagnosis.</span></div>` : ''}
    ${(() => { const al = alarmRows(); if (!al) return alarmsActive() ? '<h3 style="margin:12px 0 4px">Your alarm levels</h3><div class="hint">Define at least one depth range to check them.</div>' : ''; return `<h3 style="margin:12px 0 4px">Your alarm levels <span class="hint" style="font-weight:400">(latest survey ${esc(al.when)}; rate = 30-day lookback)</span></h3><table class="sumtbl"><tr><th>Depth range</th><th>A (mm)</th><th>B (mm)</th><th>Displacement</th><th>Rate (mm/day)</th></tr>${al.rows.map(r => `<tr><td>${esc(r.label)}</td><td class="n">${f1(r.a)}</td><td class="n">${f1(r.b)}</td><td>${esc(alarmText(al.A.dt, r.v, 'mm'))}</td><td>${r.rate ? r.rate.toFixed(4) + ': ' + esc(alarmText(al.A.rate, r.rate, 'mm/day')) : 'n/a'}</td></tr>`).join('')}</table>`; })()}

    ${m.acc && m.acc.before > 0 ? `<div style="margin-top:6px">Current velocity <b>${f1(m.acc.now)} mm/yr</b> · previous <b>${f1(m.acc.before)} mm/yr</b> · velocity ratio <b>${(m.acc.now / m.acc.before).toFixed(1)}×</b></div>` : ''}</div>
    <div class="tabp" data-t="e" style="display:none">    <h3 style="margin:12px 0 4px">Interpretation <span class="hint" style="font-weight:400">(quantitative only; the call is yours)</span></h3>
    <ul class="findings">${interpret(S).map(t => `<li>${esc(t)}</li>`).join('')}</ul>

    <h3 style="margin:12px 0 4px">Monitoring note <span class="hint" style="font-weight:400">(neutral wording; edit before use)</span></h3><div class="mnote" id="d_note">${esc(monitoringNote(S))}</div><button class="sm" id="d_copy" style="margin-top:4px">Copy monitoring summary</button></div>`;
    const d = dialog('Monitoring summary', body, [{ label: 'Download summary CSV', onclick: () => { download(holeName(hole) + '_summary.csv', summaryCsv([sumRow(holeName(hole), S)]), 'text/csv'); return false; } }, { label: 'Close', primary: true }], { wide: true });
    d.qa('[data-tab]').forEach(b => { b.onclick = () => { d.qa('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); d.qa('.tabp').forEach(p => { p.style.display = p.dataset.t === b.dataset.tab ? '' : 'none'; }); }; });
    const why = d.q('#d_why'); if (why) why.onclick = () => d.q('[data-tab="q"]').click();
    const cp = d.q('#d_copy'); if (cp) cp.onclick = () => copyText(d.q('#d_note').textContent, d);
    const rv = d.q('#d_rev'); if (rv) rv.onclick = () => { d.close(); reviewDialog(); };
    d.qa('[data-audit]').forEach(b => { b.onclick = () => { d.close(); auditDialog(); }; });
    { const tb = d.q('[data-tab="' + (focus === 'quality' ? 'q' : 'm') + '"]'); if (tb) tb.click(); }
    const cmp = d.q('#d_cmp'); if (cmp) cmp.onclick = () => { const i = hole.surveys.indexOf(S.latest); d.close(); readingsDialog(i, 'prev'); };
    d.qa('[data-addz]').forEach(b => { b.onclick = () => { const z = S.zones[+b.dataset.addz]; if (hole.ranges.length >= 3) { d.say('A hole holds at most three DT ranges. Remove one in Axes / scales first.'); return; } hole.ranges.push([+z.lo.toFixed(2), +z.hi.toFixed(2)]); hole.rangesDirty = true; touch(); b.disabled = true; d.say(`Added ${f1(z.lo)}/${f1(z.hi)} m as a DT range (see the DT plot; Save writes it into the .gtl).`); }; });
    d.qa('[data-showz]').forEach(b => { b.onclick = () => { const z = S.zones[+b.dataset.showz]; hilite = { lo: z.lo, hi: z.hi }; ptype = 'cd'; $('ptype').value = 'cd'; d.close(); render(); }; });
    if (focus === 'zones') { const z = d.q('#d_zones'); if (z) z.scrollIntoView(); }
  }
  function continuityText(g) {
    if (!g || g.n < 3 && g.frequent === false && g.daysSinceLast === undefined) return 'Too few surveys to assess.';
    if (!g.frequent) return `Surveys are spaced at manual-monitoring intervals. The last survey was ${isFinite(g.daysSinceLast) ? f1(g.daysSinceLast) + ' days ago' : 'n/a'}.`;
    const hrs = g.median / 3600e3;
    return `Expected about one record every ${f1(hrs)} h. Last record ${isFinite(g.ageHours) ? f1(g.ageHours) + ' h ago' : 'n/a'}${g.missingNow > 0 ? `, about ${g.missingNow} expected record(s) missing since` : ''}. ${g.gaps.length ? `${g.gaps.length} gap(s), ${g.totalMissing} missing records in total; largest: ${g.gaps.slice(0, 3).map(x => `${dFmt(x.from)} to ${dFmt(x.to)} (${x.missing})`).join('; ')}.` : 'No gaps in the record.'}`;
  }
  /* ---------- review workflow: QA -> profiles -> movement -> time -> decision ---------- */
  function reviewDialog(startIdx) {
    if (!hole || !base) return; syncSkew();
    const cand = hole.surveys.map((s, i) => [s, i]).filter(([s]) => s !== base && surveyWhen(s));
    if (!cand.length) { notify('Needs at least one dated survey other than the baseline.'); return; }
    let idx = startIdx !== undefined && cand.some(c => c[1] === startIdx) ? startIdx : (() => { const d = datedSorted(hole, base); return hole.surveys.indexOf(d.length ? d[d.length - 1] : cand[cand.length - 1][0]); })();
    let step = 0; const STEPS_R = ['1 Data checks', '2 Profiles', '3 Movement', '4 Time', '5 Notes'];
    const d = dialog('Review survey', `<div class="quick" style="gap:8px;margin-bottom:6px"><b>Survey</b><select id="rv_sel" style="max-width:340px"></select><span id="rv_cur" class="hint"></span></div><div class="rvdec" id="rv_dec"></div><div class="hint" style="margin:0 0 4px">Look closer if you want (steps 1 to 4), or decide straight away with the buttons above.</div><div class="seg" id="rv_steps"></div><div id="rv_body" style="margin-top:8px"></div>`, [{ label: '◀ Back', onclick: () => { if (step > 0) { step--; draw(); } return false; } }, { label: 'Next ▶', primary: true, onclick: () => { if (step < 4) { step++; draw(); } return false; } }, ...(logs.length > 1 ? [{ label: 'Next hole to check ▸', onclick: () => { setTimeout(() => goNextAttention(1), 0); } }] : []), { label: 'Close' }], { wide: true });
    const s0 = () => hole.surveys[idx], prevOf = () => hole.surveys.slice(0, idx).reverse().find(x => !x.excluded && surveyWhen(x)) || base;
    const plotsFor = (kind, cols, sets, extra) => cols.map(c => `<div style="flex:1;min-width:300px">${kind === 'cd' ? profilePage({ hole, base, sets, opt, col: c, kind: 'cd', P: P(), ghosts: [], ranges: hole.ranges, hilite: null }) : timePage({ hole, base, sets: hole.surveys.filter(x => surveyWhen(x) && !x.excluded && hole.surveys.indexOf(x) <= idx), opt, col: c, kind: 'dt', ranges: hole.ranges, P: P() })}</div>`).join('');
    function draw() {
      const s = s0(), i = idx, q = qaOf(s, i), pv = prevOf();
      d.q('#rv_sel').innerHTML = cand.map(([x, k]) => `<option value="${k}" ${k === idx ? 'selected' : ''}>${k + 1}. ${esc(surveyLabel(x))}${x.excluded ? ' (excluded)' : ''}</option>`).join('');
      d.q('#rv_cur').innerHTML = `compared with ${esc(surveyLabel(pv))} · baseline ${esc(surveyLabel(base))} · ${opt.corr || opt.cmp ? 'corrected' : 'raw'} data` + (s.rev ? ` · current status: <b>${esc(REV[s.rev.status] ? REV[s.rev.status][1] : s.rev.status)}</b>` : '');
      d.q('#rv_steps').innerHTML = STEPS_R.map((t, k) => `<button data-k="${k}" class="${k === step ? 'on' : ''}">${t}</button>`).join('');
      d.qa('#rv_steps button').forEach(b => { b.onclick = () => { step = +b.dataset.k; draw(); }; });
      { const st = s.rev && REV[s.rev.status] ? `<span class="hint">Current status: <b>${esc(REV[s.rev.status][1])}</b></span>` : '', lv = q ? q.level : 0;
        d.q('#rv_dec').innerHTML = `<span><span class="dot ${['g', 'y', 'r'][lv]}"></span><b>${esc(qaPlain(lv).replace('Latest survey', 'This survey'))}</b></span>${st}<span class="rvbtns"><button class="sm" id="rvd_a">✓ Accept</button><button class="sm" id="rvd_c">✓ Accept with correction…</button><button class="sm" id="rvd_f">⚑ Flag…</button><button class="sm" id="rvd_x">✕ Exclude…</button></span>`;
        const dec = (stt, title, msgT, lab) => async () => { let note = ''; if (stt !== 'accepted') { note = await askText(title, msgT, (s.rev && s.rev.note) || '', lab); if (note === null) return; } if (!setReview(s0(), stt, note)) return; if (stt === 'accepted-corr') { corrSet = s0(); drawerOpen = true; ghosts = []; renderList(); drawer(); } draw(); };
        d.q('#rvd_a').onclick = dec('accepted'); d.q('#rvd_c').onclick = dec('accepted-corr', 'Accept with correction', 'What correction did you apply or plan? The corrections panel opens next.', 'Accept');
        d.q('#rvd_f').onclick = dec('flagged', 'Flag for review', 'What should be checked?', 'Flag'); d.q('#rvd_x').onclick = dec('excluded', 'Exclude from interpretation', 'Why is this survey excluded? It stays in the data but leaves plots, tables and summaries.', 'Exclude'); }
      const B = d.q('#rv_body'); let h = '';
      if (step === 0) {
        h = `<details class="why" open><summary>Technical findings</summary><ul class="findings">${q ? (q.reasons.length ? q.reasons.map(r => `<li>${esc(r.text)}</li>`) : q.good.map(g => `<li>✓ ${esc(g)}</li>`)).join('') : '<li>Not available.</li>'}</ul></details>
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:6px">${[0, 1].map(c => `<div class="chkp">${checkPlot(hole, s, c, -1, opt)}</div>`).join('')}<div style="flex:1;min-width:260px" class="hint">Checksum (A0 + A180, B0 + B180) should be steady down the hole. Spikes or a step part-way usually mean a bad reading; a constant offset is a bias shift. Use QA/QC & readings to look at the numbers or correct them.</div></div>
          <div style="margin-top:6px"><button class="sm" id="rv_read">Open readings editor (change from previous)</button> <button class="sm" id="rv_corr">Open corrections for this survey</button></div>`;
      } else if (step === 1) {
        h = `<div class="hint" style="margin-bottom:4px">Cumulative and incremental displacement of this survey (red) against the previous survey (grey), relative to the baseline.</div><div style="display:flex;gap:10px;flex-wrap:wrap">${plotsFor('cd', [0, 1], [pv, s])}</div>`;
      } else if (step === 2) {
        const A = displacement(hole, s, base, 0, opt), Bd = displacement(hole, s, base, 1, opt), Ap = displacement(hole, pv, base, 0, opt), Bp = displacement(hole, pv, base, 1, opt), az0 = azBase();
        const dA = A.cx[0] - Ap.cx[0], dB = Bd.cx[0] - Bp.cx[0], hist = datedSorted(hole, base).filter(x => hole.surveys.indexOf(x) <= idx);
        let zones = []; try { zones = detectZones(hole, s, base, opt, hist, az0, 3); } catch (e) {}
        h = `<table class="sumtbl"><tr><td>Top-of-hole movement since previous survey</td><td class="n">${f1(Math.hypot(dA, dB))} mm toward ${dirTxt(azimuthOf(dA, dB, az0))}</td></tr><tr><td>Top-of-hole movement since baseline</td><td class="n">${f1(Math.hypot(A.cx[0], Bd.cx[0]))} mm toward ${dirTxt(azimuthOf(A.cx[0], Bd.cx[0], az0))}</td></tr></table>
          <h3 style="margin:10px 0 4px">Candidate movement zones <span class="hint" style="font-weight:400">(automated screening: confirm with the profiles and site information)</span></h3>${zones.length ? `<table class="sumtbl"><tr><th>Depth</th><th>Peak (mm / reading)</th><th>Net in zone</th><th>Persistence</th><th></th></tr>${zones.map((z, k) => `<tr><td>${f1(z.lo)} to ${f1(z.hi)} m</td><td class="n">${f1(z.peak)} at ${f1(z.peakDepth)} m</td><td class="n">${f1(z.net)} mm toward ${dirTxt(z.az)}</td><td>${z.persist}/${z.of} recent surveys</td><td><button class="sm" data-addz="${k}" ${hole.ranges.length >= 3 || hole.ranges.some(r => Math.abs(r[0] - z.lo) < 0.01 && Math.abs(r[1] - z.hi) < 0.01) ? 'disabled' : ''}>Add as DT range</button></td></tr>`).join('')}</table>` : '<div class="hint">No zone above the screening threshold.</div>'}`;
        B.innerHTML = h; d.qa('[data-addz]').forEach(b => { b.onclick = () => { const z = zones[+b.dataset.addz]; hole.ranges.push([+z.lo.toFixed(2), +z.hi.toFixed(2)]); hole.rangesDirty = true; touch(); draw(); }; }); return;
      } else if (step === 3) {
        h = hole.ranges.length ? `<div class="hint" style="margin-bottom:4px">Displacement versus time for your DT ranges, up to and including this survey.</div><div style="display:flex;gap:10px;flex-wrap:wrap">${plotsFor('dt', [0, 1], null)}</div>` : '<div class="hint">No DT depth ranges are defined. Add the candidate zone as a DT range in step 3, or set ranges in Axes / scales.</div>';
      } else {
        const r = s.rev || {}, an = prefs.analyst || '';
        h = `<div class="info">Record your decision for <b>${esc(surveyLabel(s))}</b>. Decisions are kept in the project and the review log, not in the .gtl, and the survey always stays in the data. “Exclude” removes it from plots, tables, rates and summaries.</div>
          <div class="rvopts"><label><input type="radio" name="rvd" value="accepted" ${r.status === 'accepted' ? 'checked' : ''}> <b>Accept survey</b></label><label><input type="radio" name="rvd" value="accepted-corr" ${r.status === 'accepted-corr' ? 'checked' : ''}> <b>Accept with correction</b> <span class="hint">(apply the correction first: button above in step 1)</span></label><label><input type="radio" name="rvd" value="flagged" ${r.status === 'flagged' ? 'checked' : ''}> <b>Flag for review</b></label><label><input type="radio" name="rvd" value="excluded" ${r.status === 'excluded' ? 'checked' : ''}> <b>Exclude from interpretation</b></label><label><input type="radio" name="rvd" value="" ${!r.status ? 'checked' : ''}> No decision yet</label></div>
          <div style="margin-top:8px"><div class="hint">Analyst</div><input type="text" id="rv_an" value="${esc(an)}" style="width:220px"></div>
          <div style="margin-top:6px"><div class="hint">Note (why? what did you check?)</div><textarea id="rv_note" rows="4" style="width:100%">${esc(r.note || '')}</textarea></div>
          <div style="margin-top:8px"><button class="sm" id="rv_save">Save decision</button> <button class="sm" id="rv_next">Save and review the next survey</button> <span class="hint" id="rv_msg"></span></div>`;
      }
      B.innerHTML = h;
      const rr = d.q('#rv_read'); if (rr) rr.onclick = () => { d.close(); readingsDialog(idx, idx > 0 ? 'prev' : 'readings'); };
      const rc = d.q('#rv_corr'); if (rc) rc.onclick = () => { corrSet = s0(); drawerOpen = true; ghosts = []; renderList(); drawer(); d.say('The corrections panel is open on the right: set ZA/ZB etc., then come back here.'); };
      const save = () => { const v = (d.qa('input[name=rvd]:checked')[0] || {}).value; prefs.analyst = d.q('#rv_an').value.trim(); if (!setReview(s0(), v || '', d.q('#rv_note').value.trim())) return false; d.q('#rv_msg').textContent = 'Saved.'; return true; };
      if (d.q('#rv_save')) { d.q('#rv_save').onclick = () => { if (save()) draw(); }; d.q('#rv_next').onclick = () => { if (!save()) return; const k = cand.findIndex(c => c[1] === idx); idx = cand[Math.min(cand.length - 1, k + 1)][1]; step = 0; draw(); }; }
    }
    d.q('#rv_sel').onchange = e => { idx = +e.target.value; draw(); };
    draw();
  }
  /* review log: every decision and note, with analyst and date */
  function reviewLogDialog() {
    const rows = hole.surveys.map((s, i) => [s, i]).filter(([s]) => s.rev);
    const csvRows = () => [['Survey', 'Status', 'Analyst', 'Date reviewed', 'Note']].concat(rows.map(([s]) => [surveyLabel(s), (REV[s.rev.status] || [0, s.rev.status])[1], s.rev.analyst || '', s.rev.date ? s.rev.date.slice(0, 10) : '', s.rev.note || '']));
    const d = dialog('Review log', `<div class="info">Decisions and notes for ${esc(holeName(hole))}. They are saved with the project (.opentilt) and in this browser; the .gtl is never changed. Click a row to open its review.</div>${rows.length ? `<div class="scroll" style="max-height:60vh;margin-top:6px"><table class="sumtbl"><tr><th>Survey</th><th>Status</th><th>Analyst</th><th>Date</th><th>Note</th></tr>${rows.map(([s, i]) => `<tr style="cursor:pointer" data-i="${i}"><td>${esc(surveyLabel(s))}</td><td>${esc((REV[s.rev.status] || [0, s.rev.status])[1])}</td><td>${esc(s.rev.analyst || '')}</td><td>${s.rev.date ? s.rev.date.slice(0, 10) : ''}</td><td>${esc(s.rev.note || '')}</td></tr>`).join('')}</table></div>` : '<p>No surveys have a review status yet. Use the ⚑ button in the survey list or Analyze → Review latest survey.</p>'}`,
      [{ label: 'Download CSV', onclick: () => { download(holeName(hole) + '_review_log.csv', csvRows().map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n'), 'text/csv'); return false; } }, { label: 'Close', primary: true }], { wide: true });
    d.qa('tr[data-i]').forEach(r => { r.onclick = () => { d.close(); reviewDialog(+r.dataset.i); }; });
  }
  /* QA/QC list for every survey */
  function qaDialog() {
    let rows = ''; hole.surveys.forEach((s, i) => { const q = qaOf(s, i); if (!q) return; rows += `<tr style="cursor:pointer" data-i="${i}"><td>${i + 1}</td><td>${esc(surveyLabel(s))}</td><td><span class="dot ${q.level === 0 ? 'g' : q.level === 1 ? 'y' : 'r'}"></span>${q.label}</td><td>${q.reasons.length ? esc(q.reasons.map(r => r.text).join(' ')) : '<span class="hint">' + esc(q.good.join(', ')) + '</span>'}</td></tr>`; });
    const d = dialog('Review surveys', `<div class="info">Checks: reading count, timestamp, checksum spikes (against the hole's own median), checksum mean/scatter against this hole's usual values, and comparison with the previous survey (bias shift, A/B swap, reversed orientation, whole-profile offset). Screening only: nothing is changed in your data. Click a row to open its readings compared with the previous survey.</div><div class="scroll" style="max-height:62vh;margin-top:6px"><table class="sumtbl"><tr><th>#</th><th>Survey</th><th>Result</th><th>Why</th></tr>${rows}</table></div>`, [{ label: 'Review the latest survey…', onclick: () => { setTimeout(() => reviewDialog(), 0); } }, { label: 'Review log (decisions made)…', onclick: () => { setTimeout(reviewLogDialog, 0); } }, { label: 'Close', primary: true }], { wide: true });
    d.qa('tr[data-i]').forEach(r => { r.onclick = () => { const i = +r.dataset.i; d.close(); readingsDialog(i, i > 0 ? 'prev' : 'readings'); }; });
  }
  /* all open logs side by side */
  function azFor(h) { const e = prefs.holes[holeName(h)] || {}; return e.skew !== undefined && e.skew !== '' ? +e.skew : +e.az0 || 0; }
  function optFor(h) { const e = prefs.holes[holeName(h)] || {}; return { ...opt, spiral: !!(opt.corr && (h === hole ? spiralOn : logs.find(L => L.hole === h)?.spiralOn)), delta: e.skew !== undefined && e.skew !== '' ? (+e.skew || 0) - (+e.az0 || 0) : 0 }; }
  function logRows() {
    stash(); return logs.map(L => { let S = null; try { S = summarize(L.hole, L.base, optFor(L.hole), azFor(L.hole), Date.now()); } catch (e) {} return sumRow(L.fileName.replace(/\.[^.]+$/, ''), S); });
  }
  function compareDialog() {
    const rows = logRows(), hd = SUM_HEAD;
    const d = dialog('Compare logs / monitoring table', `<div class="info">One row per open log, using each log's own baseline, orientation and the current Raw/Corrected setting. Open more logs with ＋ Open log(s) to compare them.</div><div class="scroll" style="max-height:60vh;margin-top:6px"><table class="sumtbl"><tr>${hd.map(t => `<th>${t}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map((v, i) => `<td class="${i > 2 && i < 11 ? 'n' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</table></div>`, [{ label: 'Download CSV', primary: true, onclick: () => { download('monitoring_summary.csv', summaryCsv(rows), 'text/csv'); return false; } }, { label: 'Close' }], { wide: true });
  }
  /* events and overlay data */
  function eventsDialog() {
    if (!hole) return; const ex = holeExtra(); ex.events = ex.events || [];
    const d = dialog('Monitoring events and overlays', `<div class="info">Events appear as vertical dashed lines on the time plots (DT, SST, rate). An overlay (rainfall, river level, piezometer, temperature…) is drawn faintly along the bottom of those plots from a CSV with <code>date/time, value</code> on each line.</div>
      <div class="quick" style="margin:8px 0"><b>Events</b><button class="sm" id="ev_add">Add event</button></div><table id="ev_t" style="border-collapse:collapse;width:100%"></table>
      <div class="quick" style="margin-top:12px"><b>Overlay data</b><span id="env_s" class="hint"></span><button class="sm" id="env_load">Load CSV…</button><button class="sm" id="env_clear">Remove</button></div>`,
      [{ label: 'Close', primary: true }], { onclose: () => { savePrefs(); render(); } });
    const draw = () => {
      d.q('#ev_t').innerHTML = '<tr><th>Date (YYYY-MM-DD)</th><th>Event</th><th></th></tr>' + ex.events.map((e, i) => `<tr><td><input type="text" data-k="date" data-i="${i}" value="${esc(e.date)}" style="width:110px"></td><td><input type="text" data-k="text" data-i="${i}" value="${esc(e.text)}" style="width:330px"></td><td><button class="sm" data-del="${i}">×</button></td></tr>`).join('');
      d.qa('#ev_t input').forEach(inp => { inp.onchange = () => { const e = ex.events[+inp.dataset.i]; if (inp.dataset.k === 'date' && isNaN(Date.parse(inp.value))) { inp.value = e.date; d.say('Use a date like 2025-05-14.'); return; } e[inp.dataset.k] = inp.value; savePrefs(); render(); }; });
      d.qa('[data-del]').forEach(b => { b.onclick = () => { ex.events.splice(+b.dataset.del, 1); savePrefs(); draw(); render(); }; });
      d.q('#env_s').textContent = env ? `${env.name}: ${env.pts.length} points, ${dFmt(env.pts[0][0])} to ${dFmt(env.pts[env.pts.length - 1][0])}` : 'none loaded';
    };
    d.q('#ev_add').onclick = () => { ex.events.push({ date: new Date().toISOString().slice(0, 10), text: 'Event' }); savePrefs(); draw(); render(); };
    d.q('#env_clear').onclick = () => { env = null; stash(); draw(); render(); };
    d.q('#env_load').onclick = () => { $('fileEnv').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const pts = []; for (const ln of (await f.text()).split(/\r?\n/)) { const p = ln.split(/[,;\t]/); if (p.length < 2) continue; const t = Date.parse(p[0].replace(/"/g, '').trim()), v = parseFloat(p[1]); if (isFinite(t) && isFinite(v)) pts.push([t, v]); } if (pts.length < 2) { d.say('No date,value rows found.'); return; } pts.sort((a, b) => a[0] - b[0]); const k = Math.ceil(pts.length / 3000); env = { name: f.name.replace(/\.[^.]+$/, ''), pts: pts.filter((_, i) => i % k === 0) }; stash(); draw(); render(); }; $('fileEnv').click(); };
    draw();
  }
  /* what is verified and what is assumed */
  function auditDialog() {
    const ok = [], wn = [], h = hole, n = holeN(h);
    const allN = h.surveys.every(s => s.data.length === n);
    (allN ? ok : wn).push(allN ? `Number of readings: ${n} in every survey` : 'Some surveys have a different number of readings than the header');
    ok.push(`Reading interval ${holeInterval(h)} m, first cable mark ${firstReading(h)} m, casing stickup ${holeOffset(h)} m. Check against your field sheet.`);
    ok.push(`GTILT probe sensitivity ${holeConst(h)} → ${holeK(h).toFixed(5)} mm per count (interval ÷ 4C)`);
    const bi = h.surveys.indexOf(base), earliest = datedSorted(h, null)[0];
    (base === earliest ? ok : wn).push(base === earliest ? `Baseline: ${surveyLabel(base)} (earliest survey)` : `Baseline ${surveyLabel(base)} is not the earliest survey`);
    const rt = (() => { try { const t1 = writeGtl(h), t2 = writeGtl(readGtl(t1)); return t1 === t2; } catch (e) { return false; } })();
    (rt ? ok : wn).push(rt ? 'Saving and re-reading the .gtl reproduces the same file' : 'Save/re-read round trip is NOT identical');
    wn.push('Preview build. Independently verify results before use.');
    let nq = 0, nb = 0; h.surveys.forEach((s, i) => { const q = qaOf(s, i); if (q && q.level) nq++; if (q && q.level === 2) nb++; });
    (nq === 0 ? ok : wn).push(`Checksum quality: ${h.surveys.length - nq} of ${h.surveys.length} surveys pass; ${nq - nb} to review, ${nb} potentially bad`);
    wn.push(`A/B orientation is assumed: B is 90° clockwise from A. Azimuth of A: ${holeExtra().az0 || 0}°${holeExtra().skew !== '' ? ', plot axis A ' + holeExtra().skew + '°' : ''}${(holeExtra().az0 || 0) === 0 && holeExtra().skew === '' ? ' (not set: directions are relative to A)' : ''}`);
    wn.push(`Corrections are stored in subheader line ${CORR_FIELD.idx + 1} (the Corrections field of GTILT's subheader form); how GTILT reads several entries on one line has not been checked in GTILT itself`);
    wn.push('Rotation signs tested against gTILT Plus 3.72. Depth rounding and calibration can differ from exported coordinates.');
    wn.push('GTL copies retain spiral angles. Confirm the spiral switch separately in each program.');
    if (/SAA/i.test(h.header[2] || '')) { ok.push(`SAA conversion constant ${holeConst(h)} (GTILT convention: 12500 units for 30°)`); wn.push('SAA: x→A, y→B and "first point is the base" are assumptions from the Measurand note'); }
    wn.push('Candidate movement zones, QA/QC flags, rate-change and change-point results are screening heuristics, not engineering conclusions');
    wn.push('Geology, events, orientation and plot settings live in this browser (and in saved .opentilt projects), not in the .gtl');
    dialog('Calculation audit', `<div style="margin-bottom:6px">${pill(confidence())}</div><div class="audit">${ok.map(t => `<div><span class="ok">✓</span> ${esc(t)}</div>`).join('')}${wn.map(t => `<div><span class="wn">⚠</span> ${esc(t)}</div>`).join('')}</div>`, [{ label: 'Close' }]);
  }
  /* project files */
  function projectObj() {
    stash();
    const keep = ['colorMode', 'symbols', 'lw', 'layout', 'company', 'path', 'elev', 'rateUnit', 'rateDays', 'timeMono', 'corrField', 'showGeo', 'latest', 'other', 'latestOn', 'colA', 'colB'], pp = {}; keep.forEach(k => { pp[k] = prefs[k]; });
    const P0 = { app: 'openTILT', version: 1, saved: new Date().toISOString(), active: li, plot: pp, holes: prefs.holes, logs: logs.map(L => ({ fileName: L.fileName, firstDepth: L.hole.firstDepth, nativeAtlas500:L.hole.nativeAtlas500,dtPrecision:L.hole.dtPrecision, atlasMode:L.hole.atlasMode, atlasReview:L.hole.atlasReview, atlas:L.hole.surveys.map(s=>s.atlas||null), gtl: gtlText(L.hole, L.base, L.view), sensitivity: L.hole.surveys.map(s => s.sensitivity || null), base: L.hole.surveys.indexOf(L.base), checked: L.hole.surveys.map((s, i) => L.checked.has(s) ? i : -1).filter(i => i >= 0), view: L.view, env: L.env, spiral: L.hole.spiral || null, spiralOn: !!L.spiralOn })) };
    return P0;
  }
  function saveProject() {
    if (!logs.length) { notify('Open a log first.'); return; }
    const P0 = projectObj();
    download((logs[li].fileName.replace(/\.[^.]+$/, '') || 'openTILT') + '.opentilt', JSON.stringify(P0), 'application/json');
    logs.forEach(L => { L.dirty = false; }); dirty = false; renderTabs(); status(); autosaveSoon(); banner([`Project saved (${logs.length} log(s), geology, DT ranges, orientation, events and plot settings) in your Downloads folder.`]);
  }
  function openProject(text) {
    let P0; try { P0 = JSON.parse(text); if (!['openTILT','JTilt'].includes(P0.app) || !Array.isArray(P0.logs)) throw new Error('not a openTILT project'); } catch (e) { banner([`Could not open the project: ${e.message}`]); return; }
    Object.assign(prefs, P0.plot || {}); prefs.holes = Object.assign(prefs.holes || {}, P0.holes || {}); savePrefs();
    $('colorSel').value = prefs.colorMode; $('layoutSel').value = prefs.layout; $('symSel').value = prefs.symbols; if (typeof symSegSync === 'function') symSegSync(); CORR_FIELD.idx = Math.min(13, Math.max(0, (+prefs.corrField || 4) - 1));
    const first = logs.length;
    for (const L of P0.logs) { let h; try { h = readGtl(L.gtl); } catch (e) { banner([`${L.fileName}: ${e.message}`]); continue; } if(L.nativeAtlas500===true && parseFloat(h.header[5])===0.25 && holeConst(h)===12500)h.nativeAtlas500=true; if(isSaaHole(h)){h.dtPrecision=L.dtPrecision==='classic'?'classic':'source';h.atlasMode=L.atlasMode;h.atlasReview=Array.isArray(L.atlasReview)?L.atlasReview:[];if(Array.isArray(L.atlas))h.surveys.forEach((s,i)=>{if(L.atlas[i]?.stamp===atlasTime(s))s.atlas=L.atlas[i];});} if (Number.isFinite(L.firstDepth) && L.firstDepth > 0 && !isSaaHole(h)) h.firstDepth = L.firstDepth; if (Array.isArray(L.sensitivity)) h.surveys.forEach((s,i) => {
      const pair = L.sensitivity[i];
      if (Array.isArray(pair) && pair.length === 2 && pair.every(x => x === null || typeof x === 'string')) s.sensitivity = pair;
    }); if (L.spiral) h.spiral = L.spiral; const lg = addLog(h, L.fileName, false); lg.base = h.surveys[L.base] || h.surveys[0]; lg.checked = new Set((L.checked || []).map(i => h.surveys[i]).filter(Boolean)); lg.view = L.view || { scales: {}, depth: null }; lg.env = L.env || null; lg.spiralOn = !!L.spiral && L.spiralOn !== false; }
    if (logs.length > first) { const k = Math.min(logs.length - 1, first + (P0.active || 0)); li = -1; activate(k); banner([`Opened project with ${logs.length - first} log(s).`]); }
  }
  function coloursDialog() {
    const d = dialog('Colours', `<div class="info">The palette is chosen in the list on the left. These options apply to it.</div><div class="form" style="margin-top:8px">
      <span>Highlight the latest set</span><span><input type="checkbox" id="c_on" ${prefs.latestOn ? 'checked' : ''}> use colour <input type="color" id="c_lat" value="${prefs.latest}"></span>
      <span>"Latest red" others colour</span><input type="color" id="c_oth" value="${prefs.other}" style="width:60px">
      <span>Custom palette: first set</span><input type="color" id="c_a" value="${prefs.colA}" style="width:60px">
      <span>Custom palette: last earlier set</span><input type="color" id="c_b" value="${prefs.colB}" style="width:60px"></div>`, [{ label: 'Cancel' }, { label: 'Reset' , onclick: () => { Object.assign(prefs, { latest: '#d62728', other: '#a0a6af', latestOn: true, colA: '#1f4eb4', colB: '#2ca02c' }); savePrefs(); render(); } }, { label: 'OK', primary: true, onclick: dd => {
      prefs.latestOn = dd.q('#c_on').checked; prefs.latest = dd.q('#c_lat').value; prefs.other = dd.q('#c_oth').value; prefs.colA = dd.q('#c_a').value; prefs.colB = dd.q('#c_b').value; savePrefs(); render();
    } }]);
  }
  /* ---------- night mode: Follow system / Light / Dark ---------- */
  // Leave saved theme preferences intact while this workspace uses day mode.
  document.documentElement.removeAttribute('data-dark');
  /* ---------- instrument settings (per hole): kept out of the main screen ---------- */
  function instrumentDialog() {
    if (!hole) { notify('Open a log first.'); return; }
    const ex = holeExtra(), iv = (prefs.holes[holeName(hole)] || {}).interval, nm = holeName(hole);
    const mode = ['rst','absolute'].includes(ex.rotationMode) ? ex.rotationMode : 'classic';
    const d = dialog('Instrument settings · ' + esc(nm), `<div class="form">
      <span title="Compass bearing of the A groove. Sets the direction of movement (e.g. toward NNE).">Azimuth of the A groove (°)</span><input type="text" id="is_az" value="${azIsSet(ex) ? esc(ex.az0) : ''}" placeholder="not set" inputmode="decimal">
      <span>Angle convention</span><select id="is_mode"><option value="classic">gTILT Classic · clockwise from A0</option><option value="rst">RST Inclinalysis · counterclockwise from A+</option><option value="absolute">Absolute compass bearing</option></select>
      <span id="is_lab">Skew (°)</span><input type="text" id="is_sk" inputmode="decimal" placeholder="blank = no rotation">
      <span>Plot axis</span><span id="is_direction" aria-live="polite"></span>
      <span title="How often this instrument is read. Used for the Next reading and Overdue flags. Leave empty to use its typical spacing.">Read every (days)</span><input type="text" id="is_iv" value="${iv ? esc(iv) : ''}" placeholder="typical spacing" inputmode="numeric">
      <span>Reference elevation (m)</span><input type="text" id="is_el" value="${esc(ex.refElev)}" placeholder="${hdrElev(hole) ? esc(hdrElev(hole)) + ' (from the .gtl header)' : ''}"></div>
      <div class="hint" id="is_hint" style="margin-top:6px"></div>
      <div class="hint" style="margin-top:6px">Changing conventions converts the angle and preserves the plot direction. These choices control rotation only. The A groove azimuth is the compass bearing of the A0 groove and is used for movement bearings. These are saved in this browser per hole, not in the .gtl.</div>
      <div class="quick" style="margin-top:8px;gap:8px"><button id="is_hd" class="sm">Header and subheader…</button><button id="is_rg" class="sm">Instrument register…</button></div>`,
      [{ label: 'Cancel' }, { label: 'Save', primary: true, onclick: () => {
        const e = holeExtra(), a = num(d.q('#is_az').value), sk = d.q('#is_sk').value.trim(), v = parseFloat(d.q('#is_iv').value.replace(',', '.'));
        const az = d.q('#is_az').value.trim();
        if ((az && !Number.isFinite(Number(az))) || (sk && !Number.isFinite(Number(sk)))) { d.say('Enter numeric angles in degrees or leave blank.'); return false; }
        e.az0 = az ? bearing360(Number(az)) : 0; e.azSet = !!az;
        e.rotationMode = d.q('#is_mode').value;
        e.skew = plotBearing(e.az0,sk,e.rotationMode);
        e.refElev = d.q('#is_el').value.trim();
        setInterval_(hole, isFinite(v) && v > 0 ? Math.round(v) : 0); savePrefs(); syncSkew(); dirty = true; ver++; record(); autosaveSoon(); sumCache = null; qaCache = new WeakMap(); renderList(); render(); holesList();
      } }]);
    const selector = d.q('#is_mode'), angle = d.q('#is_sk'), az = d.q('#is_az');
    let prior = mode;
    selector.value = mode;
    angle.value = displayAngle(ex.az0,ex.skew,mode);
    const refreshAngle = () => {
      const value = plotBearing(az.value,angle.value.trim(),selector.value);
      d.q('#is_lab').textContent = selector.value === 'absolute' ? 'Compass bearing (°)' : selector.value === 'rst' ? 'A+ rotation (° CCW)' : 'Skew (° CW)';
      d.q('#is_direction').textContent = value === '' ? 'Unrotated' : !Number.isFinite(value) ? 'Check angles' :
        !az.value.trim() ? displayAngle(0,value,'classic') + '° clockwise from A0 · azimuth unset' : +value.toFixed(6) + '° from north';
    };
    selector.onchange = () => {
      const value = plotBearing(az.value,angle.value.trim(),prior);
      if (value !== '' && !Number.isFinite(value)) { selector.value = prior; return; }
      angle.value = displayAngle(az.value,value,selector.value);
      prior = selector.value; refreshAngle();
    };
    az.oninput = angle.oninput = refreshAngle;
    refreshAngle();
    try { const di = dueInfo(hole); d.q('#is_hint').textContent = dueText(di); } catch (e) {}
    { // hints from the .gtl header: an "A0 Azimuth 090" note in the description, and GTILT's line-11 setting
      const az = hole.header.slice(1, 4).map(l => /A0\s*Az(?:imuth)?\.?\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i.exec(l || '')).find(Boolean), l11 = (hole.header[10] || '').trim(), hb = document.createElement('div');
      hb.className = 'hint'; hb.style.marginTop = '6px';
      if (az) { hb.innerHTML = `The log description says <b>A0 Azimuth ${esc(az[1])}°</b>. <button class="sm" id="is_useaz">Use ${esc(az[1])}°</button> `; }
      if (l11 && isFinite(parseFloat(l11))) hb.innerHTML += `GTILT header line 11 holds <b>${esc(l11)}</b> (a GTILT plotting setting, possibly skew or A-axis rotation); openTILT does not read it, so compare with GTILT before relying on bearings.`;
      if (hb.innerHTML) { d.q('#is_hint').after(hb); const ub = hb.querySelector('#is_useaz'); if (ub) ub.onclick = () => { d.q('#is_az').value = az[1]; refreshAngle(); }; }
    }
    d.q('#is_hd').onclick = () => { d.close(); mainHeaderDialog(); }; d.q('#is_rg').onclick = () => { d.close(); registerDialog(); };
  }
  /* probe sensitivity: per-survey probe serial and the stored Cal_A / Cal_B factors in one place */
  function probeDialog() {
    if (!hole) { notify('Open a log first.'); return; }
    const fac = v => (Math.abs(v) > 1e-12 ? (1 + v).toFixed(4) + ` <span class="hint">(${v > 0 ? '+' : ''}${trimNum(v)})</span>` : '<span class="hint">1 (none)</span>');
    const rows = hole.surveys.map((s, i) => { const c = parseCorr(s); return `<tr data-i="${i}" style="cursor:pointer"><td>${i + 1}</td><td>${esc(surveyLabel(s))}</td><td>${esc(surveySerial(s) || '–')}</td><td>${s.sensitivity ? s.sensitivity.map(v => esc(v || 'missing')).join(' / ') : '—'}</td><td class="n">${fac(c.CALA)}</td><td class="n">${fac(c.CALB)}</td></tr>`; }).join('');
    const probes = [...new Set(hole.surveys.map(surveySerial).filter(Boolean))];
    const d = dialog('Probe sensitivity', `<div class="info">GTL probe sensitivity at 30°: <b>${holeConst(hole)}</b>. For RST metric SI, the instrument constant is 25,000 and the corresponding probe sensitivity is 12,500. ${reviewSensitivity(hole) ? '<b>Review this historical setting. Changing it alone rescales every survey.</b>' : ''} Raw RPP sensitivity values are stored in the openTILT project, separately from the GTL file. Do not enter raw values as Cal_A or Cal_B. Confirm the probe serial, calibration record and units before editing.<br><br>When corrections are enabled, this preview uses 1 + Cal_A and 1 + Cal_B. Corrections are stored in the GTL survey header. Avoid applying the same correction to raw readings as well.</div>
      <div class="hint" style="margin:6px 0">${probes.length} probe serial${probes.length === 1 ? '' : 's'} in this log: ${probes.length ? probes.map(esc).join(', ') : 'none recorded'}. Click a row to set Cal_A / Cal_B for that survey.</div>
      <div class="scroll" style="max-height:50vh"><table class="sumtbl"><tr><th>#</th><th>Survey</th><th>Probe serial</th><th>RPP A / B (raw)</th><th>A factor (Cal_A)</th><th>B factor (Cal_B)</th></tr>${rows}</table></div>`,
      [{ label: 'Readings editor (Factor…)', onclick: () => { setTimeout(() => readingsDialog(), 0); } }, { label: 'Close', primary: true }], { wide: true });
    d.qa('tr[data-i]').forEach(r => { r.onclick = () => { corrSet = hole.surveys[+r.dataset.i]; drawerOpen = true; ghosts = []; d.close(); renderList(); drawer(); $('status').textContent = 'Corrections panel open on the right: set Cal_A / Cal_B for this survey.'; }; });
  }
  function coloursQuickDialog() {
    const d = dialog('Colours', `<div class="info">The colour scheme for the plotted surveys. More options let you choose your own latest-survey and other colours.</div><select id="cq_s" style="width:100%">${Object.keys(PALETTES).map(k => `<option value="${k}">${esc(PALETTES[k])}</option>`).join('')}</select><div class="quick" style="margin-top:8px"><button class="sm" id="cq_m">More colour options…</button></div>`, [{ label: 'Close', primary: true }]);
    d.q('#cq_s').value = prefs.colorMode; d.q('#cq_s').onchange = e => { prefs.colorMode = e.target.value; $('colorSel').value = prefs.colorMode; savePrefs(); if (hole) render(); };
    d.q('#cq_m').onclick = () => { d.close(); coloursDialog(); };
  }
  function prefsDialog() {
    const d = dialog('Preferences', `<div class="form">
      <span>Page heading (top of plots)</span><input type="text" id="p_co" value="${esc(prefs.company)}">
      <span>File path text (bottom of plots)</span><input type="text" id="p_path" value="${esc(prefs.path)}" placeholder="blank = file name">
      <span>Line width multiplier</span><input type="text" id="p_lw" value="${prefs.lw}">
      <span>Show elevation instead of depth</span><span><input type="checkbox" id="p_el" ${prefs.elev ? 'checked' : ''}> (needs the reference elevation in Main header)</span>
      <span>QA/QC messages</span><select id="p_qa"><option value="off">Hidden</option><option value="alert">Alerts only (recommended)</option><option value="full">Full (dots and review buttons everywhere)</option></select>
      <span>Advanced controls</span><label><input type="checkbox" id="p_adv"> Show advanced controls (every-nth selection, PDF layout saving, colour editor, plot right-click menu)</label>
      <span>Rate units</span><select id="p_ru"><option value="day">mm/day</option><option value="yr">mm/year</option></select>
      <span>Corrections stored in subheader line</span><input type="text" id="p_cf" value="${prefs.corrField}">
      </div><div class="hint" style="margin-top:6px">The subheader line for corrections is an assumption (line 4). Change it only if you find GTILT keeps them elsewhere; the setting does not alter existing files by itself.</div>`, [{ label: 'Cancel' }, { label: 'OK', primary: true, onclick: dd => {
      prefs.company = dd.q('#p_co').value; prefs.path = dd.q('#p_path').value; prefs.lw = Math.min(4, Math.max(0.3, num(dd.q('#p_lw').value) || 1)); prefs.elev = dd.q('#p_el').checked; prefs.rateUnit = dd.q('#p_ru').value; savePrefs0(); if (dd.q('#p_adv').checked !== !!prefs.ui.adv) { prefs.ui.adv = dd.q('#p_adv').checked; uiSave(); uiApply(); } { const qv = dd.q('#p_qa').value; if (qv !== qaMode()) { prefs.qaMode = qv; uiSave(); uiApply(); sumCache = null; renderList(); } }
      prefs.corrField = Math.min(14, Math.max(1, parseInt(dd.q('#p_cf').value, 10) || 4)); CORR_FIELD.idx = prefs.corrField - 1; savePrefs(); render();
    } }]);
    d.q('#p_ru').value = prefs.rateUnit; d.q('#p_adv').checked = !!prefs.ui.adv; d.q('#p_qa').value = qaMode();
  }

  /* ---------- actions ---------- */
  let lastLoadErr = '';
  function load(text, name, quiet) {
    let h; try { h = readGtl(text); } catch (e) { lastLoadErr = e.message; if (!quiet) banner([`Could not open ${name}: ${e.message}`]); return false; }
    addLog(h, name); if (!quiet) banner(h.warnings); return h;
  }
  async function delSurvey(s) {
    if (hole.surveys.length < 2) { notify('A hole needs at least one set.'); return; }
    if (!(await askConfirm('Delete this survey?', 'Delete this survey from the log in memory? Your original file on disk is not changed until you save a copy.', 'Delete', true))) return;
    hole.surveys = hole.surveys.filter(x => x !== s); checked.delete(s); if (base === s) base = initialSurvey(hole); if (corrSet === s) corrSet = null;
    touch(); drawer();
  }
  function applyRanges() {
    const rs = [];
    for (let i = 0; i < 3; i++) {
      const a = $('r' + i + 'a').value.trim(), b = $('r' + i + 'b').value.trim(); if (!a && !b) continue;
      const lo = parseFloat(a), hi = parseFloat(b);
      if (isNaN(lo) || isNaN(hi) || hi <= lo) { notify('Check the depth ranges: each needs a number for "top" and a larger number for "bottom".'); return; }
      rs.push([lo, hi]);
    }
    const warning=ambiguousDepths(hole,rs); if(warning)notify(warning);
    hole.ranges = rs; hole.rangesDirty = true; dirty = true; ver++; record(); render();
  }
  function download(name, bytesOrText, type) {
    const blob = new Blob([bytesOrText], { type }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  /* ---------- displacement vs time table (A and B together) ---------- */
  function tabulateDialog(mode='profile') {
    if (!hole) return;
    syncSkew();
    const choices={profile:'Profile coordinates',review:'Raw and corrected displacement',read:'Readings and checksums',compare:'First and last ticked surveys',stats:'Instrument performance',corr:'Correction history',bias:'Bias shift screening',headers:'Headers and subheaders',geo:'Native stratigraphy'};
    const d=dialog('Tabulate',`<div class="quick"><select id="tab_kind">${Object.entries(choices).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><select id="tab_sets"><option value="tick">Ticked surveys</option><option value="all">All included surveys</option><option value="last">Latest ticked survey</option></select><button id="tab_dt">DT table and .OUT</button></div><p id="tab_meta" class="hint"></p><div class="scroll" style="max-height:57vh"><table class="sumtbl" id="tab_body"></table></div>`,[
      {label:'Close'},
      {label:'Copy for Excel',onclick:()=>{copyText(data.map(r=>r.map(cell).join('\t')).join('\n'),{say:()=>d.say('Copied')});return false}},
      {label:'Print / PDF',onclick:()=>{
        const w=window.open('','_blank');if(!w){d.say('Allow the print window.');return false}
        w.document.write(`<title>${esc(holeName(hole))}</title><style>@page{size:letter landscape;margin:12mm}body{font:9pt Arial}table{border-collapse:collapse;width:100%;font:8pt monospace}th,td{padding:3px;text-align:right;border-bottom:1px solid #ccc;overflow-wrap:anywhere}th{border-block:1px solid}td:first-child{text-align:left}tr{break-inside:avoid}thead{display:table-header-group}</style><table><thead><tr><th colspan="${data[0].length}" style="text-align:left">${esc(meta)}</th></tr>${head}</thead><tbody>${body}</tbody></table>`);
        w.document.close();w.print();return false}},
      {label:'CSV',primary:true,onclick:()=>{download(holeName(hole)+'_'+mode+'.csv',data.map(r=>r.map(v=>'"'+cell(v).replace(/"/g,'""')+'"').join(',')).join('\r\n'),'text/csv');return false}}
    ],{wide:true});
    let data=[],meta='',head='',body='';
    const cell=v=>{const t=String(v??'').replace(/[\r\n\t]/g,' ');return /^\s*[=+@-]/.test(t)&&!Number.isFinite(+t)?"'"+t:t};
    const fmt=v=>Number.isFinite(v)?v.toFixed(3):'';
    function draw(){
      mode=d.q('#tab_kind').value;
      const scope=d.q('#tab_sets').value, sets=(scope==='all'?hole.surveys.filter(s=>!s.excluded):selected()).slice().sort((a,b)=>surveyWhen(a)-surveyWhen(b));
      const S=scope==='last'?sets.slice(-1):sets, pts=holePts(hole), name=s=>surveyLabel(s), add=(...row)=>data.push(row);
      const raw={...opt,native:false,corr:false,cmp:false,spiral:false},corrected={...opt,native:false,corr:true,cmp:true,spiral:!!spiralOn};
      data=[];
      meta=[holeName(hole),choices[mode],`Baseline ${name(base)}`,`Sensitivity ${holeConst(hole)}`,`Corrections ${opt.native?'Classic (Cal off)':opt.corr?'on':'off'} · Depth ${opt.cmp?'on':'off'} · Spiral ${opt.spiral?'on':'off'} · Rotation ${opt.delta||0}°`].join('   |   ');
      if(mode==='headers'){
        add('Record','Line','Value');
        hole.header.forEach((v,i)=>add('Main',i+1,v));
        S.forEach(s=>s.head.forEach((v,i)=>add(name(s),i+1,v)));
      }else if(mode==='geo'){
        add('Record','X1','Y1','X2','Y2','Placement','Points','Color','Text');
        (stratForSave(hole).out||hole.gdraw||[]).forEach((v,i)=>add(i+1,v.x1,v.y1,v.x2,v.y2,v.placement||'Both',v.a,v.b,v.text));
        meta+=' · Native coordinates on save, Y is elevation or negative depth, except for direction labels';
      }else if(mode==='bias'){
        add('Survey','Mean Δ checksum A','Mean Δ checksum B','Est. ZA','Est. ZB','Effect A mm','Effect B mm','Check');
        for(const b of biasTable(hole,base,'base'))if(S.includes(b.s))add(name(b.s),fmt(b.dcsA),fmt(b.dcsB),b.ZA,b.ZB,fmt(b.effA),fmt(b.effB),b.likely?'Review':'');
        meta+=' · Median stable-zone estimate only. No changes applied.';
      }else if(mode==='corr'){
        add('Survey','ZA','ZB','RotA','RotB','Cal A factor','Cal B factor','Depth','Stored text');
        S.forEach(s=>{const z=parseCorr(s);add(name(s),z.ZA,z.ZB,z.ROTA,z.ROTB,1+z.CALA,1+z.CALB,z.cmpTok||'',s.head[CORR_FIELD.idx])});
      }else if(mode==='stats'){
        add('Survey','Axis','N','Mean checksum','Sample SD','Min','Max','Δ mean vs base','Stored zero shift');
        for(const s of S)for(const j of [0,1]){
          const v=checksum(s,j),st=stats(v);
          add(name(s),'AB'[j],v.length,fmt(st.mean),fmt(st.std),Math.min(...v),Math.max(...v),fmt(st.mean-stats(checksum(base,j)).mean),parseCorr(s)[j?'ZB':'ZA']);
        }
      }else if(mode==='read'){
        add('Survey','Depth m','A0','A180','Σ A','B0','B180','Σ B');
        const marks=holeDepths(hole);
        for(const s of S)s.data.forEach(([a,b,c,e],i)=>add(name(s),marks[i],a,b,a+b,c,e,c+e));
      }else if(mode==='review'){
        add('Survey','Zone m','Raw A','Corrected A','Δ A','Raw B','Corrected B','Δ B','Review');
        const ranges=hole.ranges.length?hole.ranges:[[pts[0],pts.at(-1)]];
        const A=dtTable(hole,base,raw,S,ranges,.001),B=dtTable(hole,base,corrected,S,ranges,.001);
        meta+=` · mm · Dated only · Stored corrections and depth on, spiral ${spiralOn?'on':'off'} · Δ = corrected minus raw · Largest step per zone flagged for review`;
        A.zones.forEach((z,j)=>{
          const t=B.zones[j],steps=t.a.map((a,i)=>i?Math.hypot(a-t.a[i-1],t.b[i]-t.b[i-1]):0),peak=Math.max(0,...steps);
          A.S.forEach((s,i)=>add(name(s),z.label,...[z.a[i],t.a[i],t.a[i]-z.a[i],z.b[i],t.b[i],t.b[i]-z.b[i]].map(fmt),[hasCorr(s)?'Stored':'',steps[i]&&steps[i]===peak?'Largest step':''].filter(Boolean).join(' · ')));
        });
      }else{
        const compare=mode==='compare',ap=!compare&&['ap','pairap'].includes(ptype),ref=compare?S[0]:base;
        if(compare)meta+=' · '+(S.length<2?'Tick at least two surveys':name(ref)+' → '+name(S.at(-1)));
        if(atlas500(hole))meta+=' · Nominal vertex depth. Increment spans the segment below each point. Base fixed at zero.';
        if(ap)meta+=' · Absolute · No calibration or depth adjustment';
        add('Survey','Depth m',...(ap?['Abs A mm','Abs B mm','Inc A mm','Inc B mm']:['Cum A mm','Cum B mm','Inc A mm','Inc B mm','Resultant mm','Azimuth °']));
        for(const s of (compare?(S.length>1?S.slice(-1):[]):S.filter(s=>ap||s!==ref))){
          const [a,b]=[0,1].map(j=>ap?absolute(hole,s,j,opt):displacement(hole,s,ref,j,opt)),r=ap?null:resultant(hole,s,ref,opt,azBase());
          pts.forEach((p,i)=>add(name(s),p,...[a.cx[i],b.cx[i],a.ix[i],b.ix[i],...(r?[r.r[i],r.r[i]?r.az[i]:NaN]:[])].map(fmt)));
        }
      }
      const row=(r,tag)=>'<tr>'+r.map(v=>`<${tag}>${esc(String(v??''))}</${tag}>`).join('')+'</tr>';
      head=row(data[0],'th');body=data.slice(1).map(r=>row(r,'td')).join('');
      d.q('#tab_body').innerHTML='<thead>'+head+'</thead><tbody>'+body+'</tbody>';
      d.q('#tab_meta').textContent=meta+' · '+(data.length-1)+' rows';
    }
    d.q('#tab_kind').value=mode;d.q('#tab_kind').onchange=d.q('#tab_sets').onchange=draw;
    d.q('#tab_dt').onclick=()=>{d.close();dtTableDialog()};draw();
  }
  function dtTableDialog(ordinary = false) {
    if (!hole) return;
    if (ordinary && !hole.ranges.length) {
      scalesDialog('ranges', () => dtTableDialog(true));
      return;
    }
    if (!hole.ranges.length) { notify('Define at least one depth range first (Plot settings → Axes / scales, or Add as DT range in the monitoring summary).'); return; }
    const o = { rate: prefs.rateDays === 'prev' ? 'prev' : String(24 * (+prefs.rateDays || 1)), unit: prefs.rateUnit === 'yr' ? 'yr' : 'day', res: !ordinary && ptype==="rdt", all: true, dec: 2 };
    const body = `<div class="quick" style="gap:14px;flex-wrap:wrap"><label>Surveys <select id="t_all"><option value="1">All dated surveys</option><option value="0">Ticked surveys only</option></select></label>
      ${atlas500(hole)?'<label>DT clock <select id="t_clock"><option value="classic">gTILT Classic (estimated)</option><option value="source">Source precision</option></select></label>':''}
      <label>Rate <select id="t_rate"><option value="24">gTILT Classic · 24-hour lookback</option><option value="prev">Latest increment</option><option value="168">7-day lookback</option><option value="720">30-day lookback</option><option value="2160">90-day lookback</option><option value="8760">365-day lookback</option></select></label>
      <label>Rate unit <select id="t_unit"><option value="day">mm/day</option><option value="yr">mm/year</option></select></label>
      <label><input type="checkbox" id="t_res"> Resultant (A and B combined)</label></div>
      <div class="hint" style="margin:4px 0">Displacement of each depth range relative to its lower bound, measured from the baseline (${esc(surveyLabel(base))}), ${opt.corr || opt.cmp ? 'corrected' : 'raw'} data${opt.delta ? ', axes rotated' : ''}. ${opt.native?'Classic comparison ignores calibration and depth adjustment.':''} ${atlas500(hole)?'Start shows the original time. Classic estimates elapsed time and rates from GTL minutes and rounded days. Source uses all available digits. Save the project to retain this choice.':'Days use recorded start times without daylight-saving shifts.'} Assumed noon and parsed legacy times need review. Match the rate setting on your gTILT export. <span id="t_classic">Classic uses the previous increment at gaps of 24 h or more. For shorter gaps it fits earlier readings to estimate the position 24 h ago. Before 48 h of history, all available prior readings are used, with the first interval as a fallback.</span></div>
      <div id="t_pages" hidden><button id="t_prev">Previous</button> <span id="t_page"></span> <button id="t_next">Next</button> · Exports include all selected rows</div><div id="t_warn" hidden style="background:#fff4cf;color:#694600;padding:8px"></div><div class="scroll" style="max-height:58vh"><table class="sumtbl" id="t_tbl"></table></div><div class="hint" id="t_msg" style="margin-top:4px"></div>`;
    const d = dialog('Displacement vs time table', body, [{ label: 'Close' },{label:'Other tables',onclick:()=>{d.close();tabulateDialog('review');return false}},
      { label: 'Copy (Excel)', onclick: () => { copyText(toRows().map(r => r.join('\t')).join('\n'), { say: () => d.say('Copied to the clipboard. Paste into Excel or Word.') }); return false; } },
      {label:'Print / PDF',onclick:function printTime(){
          const w=window.open('','_blank');if(!w){d.say('Allow the print window.');return false}
          const basis=d.q('#t_rate').selectedOptions[0].textContent+(atlas500(hole)?' · '+arrayClockLabel(hole):'');
          const title=[holeName(hole),holeSite(hole),'Baseline '+surveyLabel(base),'Sensitivity '+holeConst(hole),basis,'Corrections '+(opt.native?'Classic (Cal off)':opt.corr?'on':'off'),'Depth '+(opt.cmp?'on':'off'),'Spiral '+(opt.spiral?'on':'off'),'Rotation '+(opt.delta||0)+'°'].map(v=>esc(String(v))).join(' · ');
          const pages=(o.res?['a','b','res']:['a','b']).map((k,j)=>{
            const z=T.zones,cols=z.map(x=>'<th>'+esc(x.label)+'</th>').join('');
            return `<section><table><thead><tr><th colspan="${increments()?4+3*z.length:3+2*z.length}" style="text-align:left">INCLINOMETER TIME PLOT COORDINATES &nbsp; ${['Direction A','Direction B','Resultant'][j]}<br>${title}</th></tr><tr><th>Date</th><th>Start</th><th>Days</th>${increments()?'<th>Interval (s)</th>':''}<th colspan="${z.length}">Displacement (mm)</th>${increments()?'<th colspan="'+z.length+'">Change (mm)</th>':''}<th colspan="${z.length}">Rate (mm/${o.unit})</th></tr><tr><th colspan="${increments()?4:3}"></th>${cols}${cols}${increments()?cols:""}</tr></thead><tbody>`+T.S.map((s,i)=>'<tr>'+[isoDay(surveyWhen(s)),dtClock(s).label,f(T.days[i],isSaaHole(hole)?6:2),...(increments()?[seconds(i)??'']:[]),...z.map(x=>dtMillimetres(hole,x,k,i)),...(increments()?z.map(x=>change(x[k],i)):[]),...z.map(x=>fr(x,k==='res'?'rr':'r'+k,i))].map(v=>'<td>'+esc(String(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>';
          });
          w.document.write('<title>DT tabulation</title><style>@page{size:letter landscape;margin:12mm}section+section{break-before:page}table{border-collapse:collapse;width:100%;font:9pt monospace}th,td{text-align:right;padding:3px}th{border-bottom:1px solid}thead{display:table-header-group}tr{break-inside:avoid}</style>'+pages.join(''));
          w.document.close();w.print();return false;
        }},
      { label: 'GTILT-style text (.OUT)', onclick: () => { if(T.t.some((x,i)=>i && x<=T.t[i-1])){d.say('Repeated plot times cannot be exported as zero rates. Use CSV to review blank rates.');return false} download(holeName(hole) + '_GTILT.OUT', gtiltOut(), 'text/plain'); return false; } },
      { label: 'Download CSV', primary: true, onclick: () => { download(holeName(hole) + '_DT_table.csv', toRows().map(r => r.map(v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\r\n'), 'text/csv'); return false; } }], { wide: true });
    let T = null;
    const f = (v, n) => (isFinite(v) ? v.toFixed(n) : '');
    const fr = (z,key,i) => o.unit==='yr' ? f(z[key][i]*365.25,1) : dtDaily(z,key,i);
    const AL = alarmsActive(), stat = (z, i) => { if (!AL) return ''; const dk = alarmIdx(AL.dt, Math.max(Math.abs(z.a[i]), Math.abs(z.b[i]))), rk = alarmIdx(AL.rate, Math.max(Math.abs(z.ra[i]) || 0, Math.abs(z.rb[i]) || 0)), k = Math.max(dk, rk); return k < 0 ? 'below' : ((AL.dt[k] || AL.rate[k] || {}).label || 'exceeded'); };
    const compute = () => { syncSkew(); const sets = o.all ? hole.surveys : selected(); T = dtTable(hole, base, opt, sets, hole.ranges, o.rate === 'prev' ? 0.001 : +o.rate); };
    const increments=()=>isSaaHole(hole)&&o.rate==='prev';
    const seconds=i=>i?(T.t[i]-T.t[i-1])/1000:null;
    const change=(values,i)=>i&&seconds(i)>0?f(values[i]-values[i-1],3):'';
    const heads = () => { const u = o.unit === 'yr' ? 'mm/yr' : 'mm/day', cols = ['Date', 'Start', atlas500(hole)?'Days · '+arrayClockLabel(hole):'Days']; if(increments())cols.push('Interval (s)'); T.zones.forEach(z => { cols.push(`${z.label} A (mm)`, `${z.label} B (mm)`); if (o.res) cols.push(`${z.label} Resultant (mm)`); if(increments())for(const k of (o.res?['A','B','Resultant']:['A','B']))cols.push(z.label+' '+k+' change (mm)'); cols.push(`${z.label} A rate (${u})`, `${z.label} B rate (${u})`); if (o.res) cols.push(`${z.label} Resultant rate (${u})`); if (AL) cols.push(`${z.label} vs your levels`); }); return cols; };
    const bodyRows = (start=0,end=T.S.length) => T.S.slice(start,end).map((s, j) => { const i=start+j,w = surveyWhen(s), r = [`${w.getFullYear()}-${String(w.getMonth() + 1).padStart(2, '0')}-${String(w.getDate()).padStart(2, '0')}`, dtClock(s).label, f(T.days[i], isSaaHole(hole)?6:2)]; if(increments())r.push(seconds(i)??''); T.zones.forEach(z => { r.push(f(z.a[i], 3), f(z.b[i], 3)); if (o.res) r.push(dtMillimetres(hole,z,'res',i)); if(increments())for(const k of (o.res?['a','b','res']:['a','b']))r.push(change(z[k],i)); r.push(fr(z,'ra',i), fr(z,'rb',i)); if (o.res) r.push(fr(z,'rr',i)); if (AL) r.push(stat(z, i)); }); return r; });
    const toRows = () => [heads()].concat(bodyRows());
    const gtiltOut = () => {      // layout of GTILT's own GTILT.OUT (rates per day, based on the chosen lookback), A then B
      const pad = (s, n) => String(s).padStart(n), out = [];
      ['A', 'B'].forEach((L, c) => {
        if(atlas500(hole))out.push('DT clock '+arrayClockLabel(hole));
        out.push('INCLINOMETER TIME PLOT COORDINATES', o.rate === 'prev' ? 'Rates based on latest increment' : o.rate === '24' ? 'Rates based on 24-hour lookback' : `Rates based on ${(+o.rate) / 24}-day lookback`, `Hole No. ${holeName(hole)}        Direction ${L}`, '', (isSaaHole(hole)?'Date       Start         Days    ':'Date       Days       ') + 'Displacement'.padEnd(12 + 12 * 3) + 'Rate per day', (isSaaHole(hole)?'YYYY-MM-DD hh:mm:ss       Elapsed     ':'YYYY-MM-DD       Elapsed ') + [1, 2, 3].map(k => 'Zone ' + k).join('    ') + '      ' + [1, 2, 3].map(k => 'Zone ' + k).join('    '), (isSaaHole(hole)?' '.repeat(33):' '.repeat(20)) + T.zones.map(z => pad(z.label.replace(' m', ''), 12)).join(''), '');
        const key = c ? 'b' : 'a', rk = c ? 'rb' : 'ra';
        T.S.forEach((s, i) => { const w = surveyWhen(s), dt = `${w.getFullYear()}-${String(w.getMonth() + 1).padStart(2, '0')}-${String(w.getDate()).padStart(2, '0')}`; let line = (isSaaHole(hole)?dt+' '+dtClock(s).label+pad(f(T.days[i],6),14):dt + pad(f(T.days[i], T.days[i] < 1000 ? 2 : 0), 10)) + pad('', 0); for (let k = 0; k < 3; k++) line += pad(T.zones[k] ? dtMillimetres(hole,T.zones[k],key,i) : '0.000', 12); for (let k = 0; k < 3; k++) line += pad(T.zones[k] && isFinite(T.zones[k][rk][i]) ? dtDaily(T.zones[k],rk,i).replace(/^(-?)0\./, '$1.') : (atlas500(hole)&&i&&T.zones[k]?'':'.0000'), 12); out.push(line); });
        out.push('', '');
      });
      return out.join('\r\n');
    };
    const draw = () => {
      compute(); const hd = heads(), offset=increments()?4:3, per=(hd.length-offset)/T.zones.length;
      const short=increments()?T.t.filter((_,i)=>i&&seconds(i)>0&&seconds(i)<86400).length:0;
      const shortest=short?T.t.reduce((s,_,i)=>seconds(i)>0?Math.min(s,seconds(i)):s,Infinity):0;
      const scale=o.unit==='yr'?365.25:1;
      d.q('#t_warn').textContent=short?short+(short===1?' interval':' intervals')+' under 24 h. Over the shortest interval ('+shortest+' s), a 0.01 mm change would display as '+(864*scale/shortest).toFixed(4)+' mm/'+o.unit+'. Check the measured change before interpreting the rate.':'';
      const depthWarning=ambiguousDepths(hole,T.zones.map(z=>z.r));
      if(depthWarning)d.q('#t_warn').textContent=depthWarning+' '+d.q('#t_warn').textContent;
      d.q('#t_warn').hidden=!short && !depthWarning;
      d.q('#t_classic').hidden=o.rate!=='24';
      let h1 = '<tr><th rowspan="2">Date</th><th rowspan="2">Start</th><th rowspan="2">Days</th>' + (increments()?'<th rowspan="2">Interval (s)</th>':'') + T.zones.map(z => `<th colspan="${per}" style="text-align:center;border-left:2px solid #ccd">Depth ${z.label}</th>`).join('') + '</tr><tr>';
      T.zones.forEach(() => { const u = o.unit === 'yr' ? '/yr' : '/day'; h1 += `<th style="border-left:2px solid #ccd">A mm</th><th>B mm</th>${o.res ? '<th>Res. mm</th>' : ''}${increments()?'<th>ΔA mm</th><th>ΔB mm</th>'+(o.res?'<th>ΔRes. mm</th>':''):''}<th>A rate${u}</th><th>B rate${u}</th>${o.res ? '<th>Res. rate' + u + '</th>' : ''}${AL ? '<th>vs your levels</th>' : ''}`; }); h1 += '</tr>';
      const n=T.S.length, size=500;
      let start=0;
      d.q('#t_pages').hidden=n<=size;
      const showPage=()=>{
        d.q('#t_page').textContent=(start+1)+'–'+Math.min(start+size,n)+' of '+n;
        d.q('#t_prev').disabled=start===0;
        d.q('#t_next').disabled=start+size>=n;
        d.q('#t_tbl').parentElement.scrollTop=0;
        d.q('#t_tbl').innerHTML = h1 + bodyRows(start,start+size).map(r => '<tr>' + r.map((v, i) => `<td class="n"${i >= offset && (i - offset) % per === 0 ? ' style="border-left:2px solid #ccd"' : ''}>${v}</td>`).join('') + '</tr>').join('');
      };
      d.q('#t_prev').onclick=()=>{start-=size;showPage();};
      d.q('#t_next').onclick=()=>{start+=size;showPage();};
      showPage();
      d.q('#t_msg').textContent = `${n} surveys, ${T.zones.length} depth range(s). ${T.t.some((x,i)=>i && x<=T.t[i-1])?'Repeated plot times. Review blank rates and start clocks.':'Change the ranges in Plot settings → Axes / scales.'}`;
      if(o.unit!=='yr' && T.zones.some(z=>z.displayRates)) d.q('#t_msg').textContent+=' Classic A/B daily rates use estimated single-precision rounding. Source precision retains the original calculation.';
    };
    if(atlas500(hole)){
      const clock=d.q('#t_clock');
      clock.value=hole.dtPrecision==='classic'?'classic':'source';
      clock.onchange=()=>{
        hole.dtPrecision=clock.value;
        dirty=true;ver++;record();render();draw();
      };
    }
    d.q('#t_all').onchange = e => { o.all = e.target.value === '1'; draw(); };
    d.q('#t_rate').onchange = e => { o.rate = e.target.value; prefs.rateDays = o.rate === 'prev' ? 'prev' : String(+o.rate / 24); savePrefs(); render(); draw(); };
    d.q('#t_unit').onchange = e => { o.unit = e.target.value; draw(); };
    d.q('#t_res').checked=o.res;
    d.q('#t_res').onchange = e => { o.res = e.target.checked; draw(); };
    d.q('#t_rate').value = o.rate; d.q('#t_unit').value = o.unit; draw();
  }
  /* ---------- autosave / session recovery (IndexedDB) ---------- */
  const idb = (mode, fn) => new Promise((res, rej) => { try { const r = indexedDB.open('openTILT', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => rej(r.error); r.onsuccess = () => { const tx = r.result.transaction('kv', mode), st = tx.objectStore('kv'), q = fn(st); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }; } catch (e) { rej(e); } });
  let asTimer = null, asLast = '';
  function autosaveSoon() { clearTimeout(asTimer); asTimer = setTimeout(autosaveNow, 2500); }
  async function autosaveNow() {
    try {
      if (!logs.length || !logs.some(L => L.dirty)) { if (asLast) { await idb('readwrite', s => s.delete('session')); asLast = ''; } return; }
      const P0 = projectObj(), t = new Date(); P0.autosaved = t.toISOString();
      await idb('readwrite', s => s.put(JSON.stringify(P0), 'session')); asLast = P0.autosaved;
      $('status').title = 'Autosaved ' + t.toLocaleTimeString();
    } catch (e) { /* storage blocked or full: ignore */ }
  }
  setInterval(() => { if (logs.some(L => L.dirty)) autosaveNow(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autosaveNow(); });
  async function offerRecovery() {
    try {
      const txt = await idb('readonly', s => s.get('session')); if (!txt) return;
      const P0 = JSON.parse(txt); if (!P0.logs || !P0.logs.length) return;
      const when = P0.autosaved ? new Date(P0.autosaved).toLocaleString() : 'earlier';
      const d = dialog('Restore unsaved work?', `<p>openTILT found work that was not saved to a file when it was last open (autosaved ${esc(when)}):</p><ul>${P0.logs.map(L => `<li>${esc(L.fileName)}</li>`).join('')}</ul><p class="hint">Restoring reopens these logs with all edits, corrections, ranges, scales and geology. Discarding deletes this copy.</p>`,
        [{ label: 'Discard', onclick: async () => { try { await idb('readwrite', s => s.delete('session')); } catch (e) {} } }, { label: 'Restore', primary: true, onclick: () => { openProject(txt); logs.forEach(L => { L.dirty = true; }); dirty = true; renderTabs(); status(); } }]);
    } catch (e) {}
  }
  /* ---------- keep a link to the file on disk (Chrome / Edge) ---------- */
  const canFS = () => !!(window.showOpenFilePicker && window.showSaveFilePicker);
  async function openLinked() {
    if (!canFS()) { banner(['This browser cannot keep a link to files. Use Chrome or Edge, or use Open and Save .gtl (download).']); return; }
    try {
      const hs = await window.showOpenFilePicker({ multiple: true, types: [{ description: 'GTILT logs', accept: { 'application/octet-stream': ['.gtl', '.GTL', '.bh'] } }] });
      for (const hd of hs) { const f = await hd.getFile(), text = bytesToText(new Uint8Array(await f.arrayBuffer())), h = load(text, f.name, true); if (h) { logs[li].handle = hd; logs[li].origText = text; } }
      banner(['Opened with a link to the file: Project → Save over original file writes straight back (a backup of the original is downloaded first).']);
    } catch (e) { if (e.name !== 'AbortError') banner([`Could not open: ${e.message}`]); }
  }
  async function writeHandle() { throw new Error("Direct writes disabled"); }
  async function saveOver() { notify("Direct writes are disabled in this preview. Download a copy instead."); return false; }
  async function saveAs() { notify("Direct writes are disabled in this preview. Download a copy instead."); return false; }
  
  const links = { logs: null, field: null }; let pendingCtx = null, intakeCtx = null;
  const canDir = () => false;
  async function linksLoad() { try { const o = await idb('readonly', s => s.get('links')); if (o && typeof o === 'object') { links.logs = o.logs || null; links.field = o.field || null; } } catch (e) {} }
  const linksSave = () => idb('readwrite', s => s.put({ logs: links.logs, field: links.field }, 'links')).catch(() => {});
  async function dirPerm(h, write) { if (!h) return false; const m = { mode: write ? 'readwrite' : 'read' }; try { if ((await h.queryPermission(m)) === 'granted') return true; return (await h.requestPermission(m)) === 'granted'; } catch (e) { return false; } }
  async function walkDir(dir, test, depth, path, out) {
    out = out || []; path = path || '';
    for await (const [name, h] of dir.entries()) {
      if (h.kind === 'file') { if (test(name)) out.push({ hd: h, path: path + name, name }); }
      else if (depth > 0 && !/^(\.|_openTILT)/i.test(name) && !/^(\$RECYCLE|System Volume)/i.test(name)) await walkDir(h, test, depth - 1, path + name + '/', out);
    }
    return out;
  }
  async function chooseDir(which) {
    if (!canDir()) { notify('This browser cannot link to a folder. Use Chrome or Edge on a computer.'); return false; }
    try { const h = await window.showDirectoryPicker({ id: 'openTILT-' + which, mode: 'read' }); links[which] = h; await linksSave(); return true; }
    catch (e) { if (e.name !== 'AbortError') notify('Could not link that folder: ' + e.message + (/system|not allowed|Downloads/i.test(e.message) ? '\n\nChrome does not let a page pick a few folders such as Downloads itself. Choose a sub-folder instead (for example Downloads\\Field).' : '')); return false; }
  }
  const isLogName = n => /\.(gtl|bh)$/i.test(n), isFieldName = n => /\.(csv|rpp|dat|txt)$/i.test(n);
  const seenKey = f => `${f.name}|${f.size}|${f.lastModified}`;
  const seenSet = () => new Set(prefs.fieldSeen || []);
  function markSeen(files) { const s = seenSet(); files.forEach(f => s.add(seenKey(f))); prefs.fieldSeen = [...s].slice(-6000); savePrefs0(); }
  async function openLinkedFolder() {
    if (!links.logs && !(await chooseDir('logs'))) return;
    if (!(await dirPerm(links.logs, true))) { notify('openTILT needs your permission to use the folder “' + links.logs.name + '”. Try again and choose Allow.'); return; }
    let found; try { found = await walkDir(links.logs, isLogName, 5); } catch (e) { notify('Could not read the folder: ' + e.message); return; }
    const fresh = found.filter(x => !logs.some(L => L.linkPath === x.path));
    if (!found.length) { notify('No .gtl files were found in “' + links.logs.name + '” (sub-folders up to 5 levels deep are searched).'); return; }
    if (!fresh.length) { $('status').textContent = `All ${found.length} logs in “${links.logs.name}” are already open.`; return; }
    if (fresh.length > 150 && !(await askConfirm('Open many logs?', `Open ${fresh.length} logs from “${links.logs.name}”? This can take a minute.`, 'Open'))) return;
    const notes = []; bulkLoad = fresh.length > 3;
    try { for (const x of fresh) { try { const f = await x.hd.getFile(), text = bytesToText(new Uint8Array(await f.arrayBuffer())), h = load(text, f.name, true); const L = logs[logs.length - 1]; if (h && L) { L.handle = x.hd; L.origText = text; L.linkPath = x.path; h.warnings.forEach(w => notes.push(f.name + ': ' + w)); } else notes.push(`${x.path}: not a GTILT-format log, skipped.`); } catch (e) { notes.push(`${x.path}: ${e.message}`); } } }
    finally { if (bulkLoad) { bulkLoad = false; if (logs.length) activate(logs.length - 1); if (logs.length >= 4 && document.body.classList.contains('tools-open')) setTimeout(siteOverview, 50); } }
    notes.unshift(`Opened ${fresh.length - notes.filter(n => /skipped|Could not/.test(n)).length} log(s) from “${links.logs.name}”. Saving writes straight back into that folder, and a copy of each original goes into its _openTILT_backup sub-folder first.`); banner(notes);
  }
  async function backupLog(L) { notify("Direct writes are disabled in this preview. Download a copy instead."); return false; }
  /* write updated logs back into their linked files (new holes become new files in the logs folder, never overwriting an existing file) */
  async function saveLinkedLogs(Ls) { notify("Direct writes are disabled in this preview. Download a copy instead."); return false; }
  async function fieldFolderScan() {
    if (!links.field && !(await chooseDir('field'))) return null;
    if (!(await dirPerm(links.field, false))) { notify('openTILT needs your permission to read the folder “' + links.field.name + '”. Try again and choose Allow.'); return null; }
    let all; try { all = await walkDir(links.field, isFieldName, 3); } catch (e) { notify('Could not read the folder: ' + e.message); return null; }
    const files = []; for (const x of all) { try { files.push(await x.hd.getFile()); } catch (e) {} }
    const seen = seenSet(); return { all: files, fresh: files.filter(f => !seen.has(seenKey(f))) };
  }
  async function updateFromFieldFolder() {
    const sc = await fieldFolderScan(); if (!sc) return;
    if (!sc.all.length) { notify('No .csv, .rpp or .dat files were found in “' + links.field.name + '”.'); return; }
    if (!sc.fresh.length) { notify(`No new field files in “${links.field.name}”. (${sc.all.length} older file${sc.all.length > 1 ? 's were' : ' was'} already dealt with.)`); return; }
    if (!logs.length) { if (!links.logs) { notify('Open your logs first (Open → Open from linked folder…).'); return; } await openLinkedFolder(); if (!logs.length) return; }
    if (sc.fresh.length === sc.all.length && sc.all.length > 8) { const r = await askConfirm('First time with this folder', `“${links.field.name}” holds ${sc.all.length} field files and none has been processed here yet.\n\nIf most are already in your logs, openTILT will skip those automatically. Continue with all ${sc.all.length}?`, 'Continue'); if (!r) return; }
    pendingCtx = { fresh: sc.fresh, seenNow: [] }; await intakeFiles(sc.fresh, []);
  }
  function linkDialog() {
    const d = dialog('Linked folders', `<div class="info">Link your <b>logs folder</b> (the .gtl files) and your <b>field files folder</b> (the .csv files you download in the field). openTILT remembers them, so updating is: open, check the table, save. Works with a normal folder or a OneDrive folder that is synced to your computer (right-click it in File Explorer → <i>Always keep on this device</i>). Your files stay on your computer: nothing is uploaded.</div>
      <table class="sumtbl" style="margin:8px 0"><tr><th>Folder</th><th>Linked to</th><th></th></tr>
        <tr><td><b>Logs (.gtl)</b></td><td id="lk_l"></td><td><button id="lk_lc" class="sm">Choose…</button> <button id="lk_lo" class="sm">Open all logs</button></td></tr>
        <tr><td><b>Field files</b></td><td id="lk_f"></td><td><button id="lk_fc" class="sm">Choose…</button> <button id="lk_fu" class="sm">Update from new files</button> <button id="lk_fi" class="sm">Ignore existing files</button></td></tr></table>
      <div class="hint">Chrome and Edge only. They do not let a page pick the Downloads folder itself: use a sub-folder such as Downloads\\Field, or point the field app’s downloads at a OneDrive folder. After a restart the browser asks you to allow access again; that is normal.</div>`, [{ label: 'Close', primary: true }]);
    const show = () => { d.q('#lk_l').textContent = links.logs ? links.logs.name : 'not linked'; d.q('#lk_f').textContent = links.field ? links.field.name : 'not linked'; d.q('#lk_lo').disabled = !links.logs; d.q('#lk_fu').disabled = !links.field; d.q('#lk_fi').disabled = !links.field; };
    show();
    d.q('#lk_lc').onclick = async () => { if (await chooseDir('logs')) show(); };
    d.q('#lk_fc').onclick = async () => { if (await chooseDir('field')) show(); };
    d.q('#lk_lo').onclick = () => { d.close(); openLinkedFolder(); };
    d.q('#lk_fu').onclick = () => { d.close(); updateFromFieldFolder(); };
    d.q('#lk_fi').onclick = async () => { const sc = await fieldFolderScan(); if (!sc) return; if (!sc.fresh.length) { d.say('Nothing new: every file there is already marked as dealt with.'); return; } if (await askConfirm('Ignore existing files?', `Mark the ${sc.fresh.length} file${sc.fresh.length > 1 ? 's' : ''} now in “${links.field.name}” as already dealt with? From now on only files added after this will be offered.`, 'Ignore them')) { markSeen(sc.fresh); d.say('Done. Only new files will be offered from now on.'); } };
    return d;
  }
  linksLoad();
  
  const ALARM_DEF = { dt: [{ label: 'Alert', level: 0, color: '#d98a00' }, { label: 'Action', level: 0, color: '#c0392b' }, { label: 'Level 3', level: 0, color: '#7b3fa0' }], rate: [{ label: 'Alert', level: 0, color: '#d98a00' }, { label: 'Action', level: 0, color: '#c0392b' }, { label: 'Level 3', level: 0, color: '#7b3fa0' }] };
  const alarmsOf = () => { const e = holeExtra(); if (!e.alarms) e.alarms = JSON.parse(JSON.stringify(ALARM_DEF)); return e.alarms; };
  const alarmsActive = () => { const a = hole ? (holeExtra().alarms || null) : null; if (!a) return null; const f = k => (a[k] || []).filter(x => x.level > 0); return f('dt').length || f('rate').length ? { dt: f('dt'), rate: f('rate') } : null; };
  function alarmsDialog() {
    if (!hole) return; const A = alarmsOf();
    const block = (k, title, unit) => `<h3 style="margin:8px 0 3px">${title}</h3>` + A[k].map((x, i) => `<div class="axr" style="display:flex;gap:6px;margin:3px 0"><input type="text" data-k="${k}" data-i="${i}" data-f="label" value="${esc(x.label)}" style="width:100px"><input type="text" data-k="${k}" data-i="${i}" data-f="level" value="${x.level || ''}" placeholder="off" style="width:80px"> ${unit} <input type="color" data-k="${k}" data-i="${i}" data-f="color" value="${x.color}"></div>`).join('');
    const d = dialog('Alarm levels', `<div class="info">Your own alert / action levels for this hole. They are drawn as dashed lines (at + and −) on the DT and Rate plots and compared with the latest surveys in the summary and the DT table. Leave a level blank to switch it off. openTILT does not choose levels or decide what a crossing means.</div>${block('dt', 'Displacement (DT) levels', 'mm')}${block('rate', 'Rate levels', 'mm/day')}`,
      [{ label: 'Close', primary: true }], { onclose: () => { savePrefs(); ver++; sumCache = null; render(); } });
    d.qa('input[data-f]').forEach(inp => { inp.onchange = () => { const x = A[inp.dataset.k][+inp.dataset.i]; if (inp.dataset.f === 'level') { const v = num(inp.value); x.level = v > 0 ? v : 0; if (inp.value && !(v > 0)) inp.value = ''; } else x[inp.dataset.f] = inp.value; render(); }; });
  }
  const ALARM_NAMES = ['below your levels'];
  function alarmText(levels, v, unit) { const k = alarmIdx(levels, v); return k < 0 ? 'below your levels' : `exceeds your “${levels[k].label}” level (${levels[k].level} ${unit})`; }
  /* ---------- probe bias helper ---------- */
  function biasDialog() {
    if (!hole) return; let mode = 'base';
    const d = dialog('Probe bias and checksum helper', `<div class="info">Estimates, for every survey, the median change in the A0/A180/B0/B180 readings against the baseline (or against the previous survey). Only the stable zone at the bottom of the casing is used, so real movement above it is not mistaken for bias. Suggested ZA/ZB are the corrections that remove that offset (guide: shifts under about 0.03 mm per reading are not real; Mikkelsen 2003 notes bias shifts are generally under 0.25 mm per reading). <b>This is an estimate</b>: a uniform tilt of the whole casing looks the same as a bias shift, so check the preview before applying. Applying is reversible (Ctrl+Z, or Corrections → Clear).</div>
      <div class="quick" style="gap:12px;flex-wrap:wrap;margin:8px 0"><label title="Readings at the bottom of the casing taken as fixed ground. The bias is measured here only, so movement above cannot be mistaken for bias.">Stable zone: bottom <input type="number" id="b_sz" min="3" style="width:60px" value="${stableIdx(hole).length}"> readings <span class="hint" id="b_szd"></span></label><label>Compare with <select id="b_mode"><option value="base">Baseline (can be applied)</option><option value="prev">Previous survey (diagnostic only)</option></select></label><span class="hint" id="b_msg"></span></div>
      <div id="b_chart"></div><div class="scroll" style="max-height:44vh"><table class="sumtbl" id="b_tbl"></table></div>`,
      [{ label: 'Close' }, { label: 'Clear ZA/ZB on all surveys', onclick: () => { for (const s of hole.surveys) { const c = parseCorr(s); c.ZA = 0; c.ZB = 0; setCorr(s, c); } touch(); draw(); return false; } },
        { label: 'Apply to ticked rows', primary: true, onclick: () => { if (mode !== 'base') { d.say('Switch to Baseline to apply.'); return false; } const rows = d.qa('input[data-r]:checked').map(i => T[+i.dataset.r]); if (!rows.length) { d.say('Tick at least one row.'); return false; } for (const r of rows) { const c = parseCorr(r.s); c.ZA = r.ZA; c.ZB = r.ZB; setCorr(r.s, c); } touch(); d.say(`Applied ZA/ZB to ${rows.length} survey(s). Check the plots with Raw / Corrected.`); draw(); return false; } }], { wide: true });
    let T = [];
    const f = (v, n) => (isFinite(v) ? v.toFixed(n) : '');
    function chart() {
      const S = hole.surveys.filter(s => s.data.length === holeN(hole)), W = 560, H = 120, L = 40, R = 8, Tp = 10, B = 18, mk = c => S.map(s => stats(checksum(s, c)).mean);
      const a = mk(0), b = mk(1), all = a.concat(b), lo = Math.min(...all), hi = Math.max(...all), sp = Math.max(hi - lo, 10), y = v => Tp + (1 - (v - (lo - sp * 0.1)) / (sp * 1.2)) * (H - Tp - B), x = i => L + (S.length > 1 ? i / (S.length - 1) : 0.5) * (W - L - R);
      const pl = (arr, col) => `<polyline fill="none" stroke="${col}" stroke-width="1.5" points="${arr.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}"/>` + arr.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.2" fill="${col}"/>`).join('');
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;background:#fff;border:1px solid #dde"><text x="4" y="12" font-size="9">Mean checksum</text><text x="${W - R}" y="12" font-size="9" text-anchor="end"><tspan fill="#1f77b4">A</tspan> / <tspan fill="#d62728">B</tspan>, per survey (counts)</text><text x="${L - 4}" y="${y(hi) + 3}" font-size="9" text-anchor="end">${f(hi, 0)}</text><text x="${L - 4}" y="${y(lo) + 3}" font-size="9" text-anchor="end">${f(lo, 0)}</text>${pl(a, '#1f77b4')}${pl(b, '#d62728')}<text x="${L}" y="${H - 4}" font-size="9">survey 1</text><text x="${W - R}" y="${H - 4}" font-size="9" text-anchor="end">survey ${S.length}</text></svg>`;
    }
    function draw() {
      T = biasTable(hole, base, mode); const k = holeK(hole), sz = stableIdx(hole), pp = holePts(hole); d.q('#b_szd').textContent = `(${pp[sz[0]].toFixed(1)} to ${pp[sz[sz.length - 1]].toFixed(1)} m)`;
      d.q('#b_chart').innerHTML = chart();
      d.q('#b_tbl').innerHTML = `<tr><th></th><th>Survey</th><th>Median change A0 / A180</th><th>Suggested ZA</th><th>Top-of-hole effect A (mm)</th><th>Median change B0 / B180</th><th>Suggested ZB</th><th>Effect B (mm)</th><th>Δ mean checksum A / B</th><th>Now stored</th><th>Result</th></tr>` + T.map((r, i) => { const cs = c => (c.ZA || c.ZB ? `ZA=${c.ZA} ZB=${c.ZB}` : ''); return `<tr><td><input type="checkbox" data-r="${i}" ${r.likely && mode === 'base' ? 'checked' : ''} ${mode === 'base' ? '' : 'disabled'}></td><td>${esc(surveyLabel(r.s))}</td><td class="n">${f(r.m[0], 0)} / ${f(r.m[1], 0)}</td><td class="n"><b>${r.ZA}</b></td><td class="n">${f(r.effA, 1)}</td><td class="n">${f(r.m[2], 0)} / ${f(r.m[3], 0)}</td><td class="n"><b>${r.ZB}</b></td><td class="n">${f(r.effB, 1)}</td><td class="n">${f(r.dcsA, 0)} / ${f(r.dcsB, 0)}</td><td>${esc(cs(r.cur))}</td><td>${r.likely ? 'bias shift likely' : 'none significant'}</td></tr>`; }).join('');
      d.q('#b_msg').textContent = `${T.filter(r => r.likely).length} of ${T.length} surveys show a shift above ${(3 * unitC(hole)).toFixed(0)} counts (0.03 mm per reading) in the stable zone. 1 count = ${k.toFixed(4)} mm per reading. Check the stable zone really is below all movement.`;
    }
    d.q('#b_mode').onchange = e => { mode = e.target.value; draw(); };
    d.q('#b_sz').onchange = e => { const v = Math.round(+e.target.value); const ex = holeExtra(); if (v >= 3 && v < holeN(hole)) ex.stableN = v; else delete ex.stableN; savePrefs0(); applyReviews(); ver++; qaCache = new WeakMap(); sumCache = null; e.target.value = stableIdx(hole).length; draw(); render(); };
    draw();
  }
  /* ---------- compare with GTILT output ---------- */
  function compareOutDialog() {
    if (!hole) return;
    const d = dialog('Compare with GTILT output', `<div class="info">Choose the <b>GTILT.OUT or PRN</b> file(s) that GTILT wrote for this hole (Displacement/Time → Tabulate: "INCLINOMETER TIME PLOT COORDINATES", one file per direction or both). openTILT recomputes the same table from the log and shows where the two agree. This comparison uses the current baseline and processing settings. Exported depths take priority for this comparison only. Confirm the hole ID and baseline before interpreting results.</div>
      <div class="quick" style="margin:8px 0"><button class="sm" id="co_pick">Choose GTILT.OUT or PRN file(s)…</button><span class="hint" id="co_msg"></span></div><div id="co_res"></div>`, [{ label: 'Close', primary: true }], { wide: true });
    const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.prn,.out,.txt,.csv,*/*';
    d.q('#co_pick').onclick = () => inp.click();
    inp.onchange = async () => {
      d.q('#co_res').textContent = '';
      let blocks = []; for (const f of inp.files) blocks.push(...parseGtiltOut(bytesToText(new Uint8Array(await f.arrayBuffer()))));
      if (!blocks.length) { d.q('#co_msg').textContent = 'No GTILT time-plot table found in the file(s).'; return; }
      d.q('#co_msg').textContent = `${blocks.length} table(s) read.`; show(blocks);
    };
    function show(blocks) {
      syncSkew();
      const html = blocks.map(block => {
        const b = compareReference(hole, base, opt, block);
        const warnings = [];
        if (b.hole.trim().toLowerCase() !== holeName(hole).trim().toLowerCase()) warnings.push('Hole names differ. Confirm the reference belongs to this log.');
        if (b.rejected) warnings.push(b.rejected + ' malformed row(s) omitted.');
        if (b.repeated) warnings.push(b.sameSequence ?
          'Repeated printed times paired in survey order. Confirm the sequence.' :
          'Repeated printed times in a partial comparison. Check survey pairing before using these results.');
        if (b.clockCheck) {
          const checks = b.zones.flatMap(z => z.rows);
          const resolved = checks.filter(r => r.clockMatch).length;
          const total = checks.filter(r => r.rateMismatch || Math.abs(r.gr-r.jr)>.00005001).length;
          if (total) warnings.push(b.clockCheck + ' clock check. With GTL minutes and estimated Classic time precision, ' +
            resolved + ' of ' + total + ' differing zone rates agree, including matching blanks. ' +
            'Source rates and review flags are unchanged. Intervals refer to consecutive surveys.');
        }
        const unavailable = b.zones.reduce((n,z) => n + z.mismatches, 0);
        if (unavailable) warnings.push(unavailable + ' zone rates are available on only one side. Check timestamp precision. Blank rates are not zero.');
        if (b.matched < b.gtiltRows) warnings.push((b.gtiltRows - b.matched) + ' export row(s) have no matching survey date or time.');
        if (b.missing) warnings.push(b.missing + ' missing or out-of-bounds depth range(s) skipped.');
        if (b.inferred) warnings.push('Unlabelled columns use project ranges. Confirm depths.');
        if (!b.zones.length) warnings.push('No comparable values. Check dates, depth ranges and baseline.');
        if (b.zones.some(z => z.rows.some(r => Math.abs(r.days-r.jdays) > r.dayTolerance))) warnings.push('Elapsed times differ beyond display precision. Check the baseline and survey times.');
        const rows = b.zones.map(z => {
          const max = z.maxDisp;
          const rate = z.maxRate === null ? '—' : z.maxRate.toFixed(5);
          const match = !z.mismatches && !(b.repeated && !b.sameSequence) && max <= 0.00050001 && (z.maxRate === null || z.maxRate <= .00005001)
            && z.rows.every(r => Math.abs(r.days-r.jdays) <= r.dayTolerance);
          return `<tr><td>${z.z+1}</td><td>${esc(z.glabel || 'Project range')} / ${esc(z.jlabel)}</td><td>${z.rows.length}</td>
            <td>${max.toFixed(5)}</td><td>${rate}</td><td>${match ? 'Within rounding' : 'Review'}</td></tr>`;
        }).join('');
        const differences = b.zones.flatMap(z => z.rows.map(r => ({...r,zone:z.z+1})))
          .filter(r => r.rateMismatch || Math.abs(r.g-r.j) > .00050001 || (Number.isFinite(r.gr) && Math.abs(r.gr-r.jr) > .00005001))
          .sort((a,b) => Math.abs(b.g-b.j)-Math.abs(a.g-a.j) || (Math.abs(b.gr-b.jr)||0)-(Math.abs(a.gr-a.jr)||0)).slice(0,6);
        const showRate = v => Number.isFinite(v) ? v.toFixed(6) : 'blank';
        return `<h3>Direction ${['A','B','Resultant'][b.dir]} · ${esc(b.hole)} · ${b.matched}/${b.gtiltRows} reference dates paired</h3>
          ${warnings.map(msg => '<p class="badc">'+esc(msg)+'</p>').join('')}
          ${rows ? '<table class="sumtbl"><tr><th>Zone</th><th>Export / comparison depths</th><th>Pairs</th><th>Max Δ mm</th><th>Max Δ mm/day</th><th>Comparison</th></tr>'+rows+'</table>' : ''}
          ${differences.map(r => '<div>'+esc(r.date)+' '+esc(r.clock)+' (#'+r.number+') · zone '+r.zone+' · gTILT '+r.g+' vs openTILT '+r.j.toFixed(5)+' mm'+(r.rateMismatch || (Number.isFinite(r.gr) && Number.isFinite(r.jr)) ? ' · '+showRate(r.gr)+' vs '+showRate(r.jr)+' mm/day' : '')+
            (r.sourceSeconds != null ? ' · source interval '+r.sourceSeconds+' s · estimated Classic interval '+r.classicSeconds+' s, rate '+showRate(r.classicRate)+' mm/day' : '')+'</div>').join('')}`;
      });
      d.q('#co_res').innerHTML = '<p>Current log: <b>'+esc(holeName(hole))+'</b> · Baseline: '+esc(surveyLabel(base))+
        ' · Corrections '+(opt.corr ? 'on' : 'off')+' · Compression '+(opt.cmp ? 'on' : 'off')+'</p>'+html.join('')+
        '<p class="hint">Within rounding means differences up to 0.0005 mm and 0.00005 mm/day for comparable values, with elapsed days checked at Classic display precision. A dash means no comparable rates. Only the listed pairs were compared. No project settings were changed.</p>';
    }
  }
  /* ---------- batch PDF for every open log ---------- */
  function batchPdfDialog() {
    if(!logs.length)return;
    const presets=pdfPresetAll();
    const d=dialog('Batch PDF: all open logs',
      '<div class="info">Each log uses its own baseline, selected surveys, geometry and clock. The records appendix may contain private field notes.</div>'+
      '<div class="quick"><label>Layout <select id="bp_pre">'+Object.keys(presets).map(k=>'<option>'+esc(k)+'</option>').join('')+'</select></label>'+
      '<label><input type="checkbox" id="bp_sum" checked> Summary first</label></div>'+
      '<div id="bp_sections" class="hint"></div><div id="bp_status" style="max-height:35vh;overflow:auto" aria-live="polite"></div>'+
      '<label><input type="checkbox" id="bp_skip"> Allow missing sections listed above</label>',
      [{label:'Close'},{label:'Check pages',onclick:()=>run('check')},{label:'Preview',onclick:()=>run('preview')},
       {label:'Download PDF',primary:true,onclick:()=>run('download')}],{wide:true});
    const reset=()=>{
      const picks=presets[d.q('#bp_pre').value];
      d.q('#bp_sections').textContent=picks.map(reportName).join(' / ');
      d.q('#bp_skip').checked=false;
      d.q('#bp_skip').disabled=true;
      d.q('#bp_status').textContent='Check pages to review all '+logs.length+' logs.';
      d.say('');
    };
    d.q('#bp_pre').onchange=reset;
    d.q('#bp_sum').onchange=reset;
    reset();
    async function run(action){
      const picks=presets[d.q('#bp_pre').value],pages=[],status=[],orig=li;
      const summary=d.q('#bp_sum').checked, allow=d.q('#bp_skip').checked;
      const controls=d.qa('select,input');
      controls.forEach(el=>el.disabled=true);
      let missing=0,drawn=0;
      try{
        try{
          if(summary)pages.push(...summaryPages(logRows()));
          for(let i=0;i<logs.length;i++){
            activate(i);
            const start=pages.length,absent=[],cache=new Map();
            for(const pick of picks){
              const [pair]=orderFromPicks([pick]);
              const sheets=pair?reportSheets(...pair,cache):[];
              if(!sheets.length)absent.push(reportName(pick));
              pages.push(...sheets);
            }
            const count=pages.length-start;
            drawn+=count;
            missing+=absent.length;
            status.push('<tr><td>'+esc(holeName(hole))+'</td><td>'+(count?(start+1)+'-'+pages.length:'None')+'</td><td>'+esc(absent.join(', ')||'Complete')+'</td></tr>');
          }
        }finally{activate(orig)}
        d.q('#bp_status').innerHTML='<table class="sumtbl"><tr><th>Log</th><th>Pages</th><th>Missing sections</th></tr>'+status.join('')+'</table>';
        if(!drawn){d.say('No report sections available. Check surveys and ranges.');return false}
        if(missing&&!allow){d.say(missing+' section(s) unavailable. Fix the inputs or explicitly allow omissions.');return false}
        d.say(pages.length+' pages across '+logs.length+' logs.');
        if(action==='preview')reportPreview(pages);
        if(action==='download'){
          const imgs=await jpegPages(pages,d);
          const a=document.createElement('a');
          a.href=URL.createObjectURL(makePdf(imgs));
          a.download='openTILT_batch_report.pdf';
          a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),60000);
          d.say('Saved '+pages.length+' pages. '+missing+' sections omitted.');
        }
      }catch(e){d.say(e.message)}
      finally{controls.forEach(el=>el.disabled=false);d.q('#bp_skip').disabled=!missing}
      return false;
    }
  }
  /* ---------- one-page monitoring sheet (per instrument) ---------- */
  const wrapTxt = (t, n) => { const out = []; for (const para of String(t || '').split('\n')) { let cur = ''; for (const w of para.split(/\s+/)) { if ((cur + ' ' + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } out.push(cur); } return out; };
  const nestSvg = (svg, x, y, w, h) => svg.replace(`width="${PW}" height="${PH}"`, `x="${x}" y="${y}" width="${w}" height="${h}"`);
  const SHEET_ROWS = [['zone', 'Candidate movement zone'], ['net', 'Net since baseline'], ['prev', 'Since previous survey'], ['rate', 'Rate'], ['long', 'Long-term rate'], ['max', 'Largest cumulative'], ['next', 'Next survey due'], ['check', 'Data check'], ['alarm', 'Alarm levels']];
  const SHEET_DEF = { sheetTitle: 'Inclinometer monitoring sheet', kfHead: 'Key figures', smHead: 'Summary', fnHead: 'Field notes', foot: 'Automated screening values for the monitoring record. Not an engineering conclusion. Generated by openTILT.' };
  function sheetAuto() {
    const S = currentSummary(); if (!hole || !S) return null; const e = prefs.holes[holeName(hole)] || {};
    return { title: holeName(hole), sub: hole.header.slice(1, 3).map(x => (x || '').trim()).filter(Boolean).join('   ·   '), info: `Latest ${surveyShort(S.latest)} · baseline ${surveyShort(S.base)} · ${opt.corr || opt.cmp ? 'corrected' : 'raw'} data · azimuth of A ${e.az0 || 0}° · ${S.n} surveys after baseline`, summary: monitoringNote(S).split('\n')[0] };
  }
  function sheetSvg(o) {
    o = o || {}; const S = currentSummary(); if (!hole || !S) return null; syncSkew();
    const m = S.main, f = v => (isFinite(v) ? v.toFixed(1) : 'n/a'), di = dueInfo(hole), ex = prefs.holes[holeName(hole)] || {}, rv = hole.surveys.filter(x => x.rev && x.rev.status === 'flagged').length;
    const tpl = prefs.sheetTpl || {}, ov = ex.sheetOv || {}, off = new Set(tpl.rowsOff || []), LBL = Object.fromEntries(SHEET_ROWS.map(([k, l]) => [l, k]));
    const AU = sheetAuto(), pick = (v, a) => (v === undefined ? a : v), hl = pick(ov.sub, AU.sub), T = k => pick(tpl[k], SHEET_DEF[k]);
    let g = `<text x="24" y="30" font-size="19" font-weight="bold">${esc(pick(ov.title, AU.title))}</text><text x="${PW - 24}" y="18" text-anchor="end" font-size="10.5" font-weight="bold">${esc(prefs.company || '')}</text><text x="${PW - 24}" y="30" text-anchor="end" font-size="9">${esc(T('sheetTitle'))}${prefs.project ? ' · ' + esc(prefs.project) : ''}</text><text x="${PW - 24}" y="41" text-anchor="end" font-size="8" fill="#555">Printed ${esc(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }))}${prefs.analyst ? ' · ' + esc(prefs.analyst) : ''}</text>`;
    g += `<text x="24" y="46" font-size="9" fill="#444">${esc(hl)}</text><text x="24" y="58" font-size="8.5" fill="#444">${esc(pick(ov.info, AU.info))}</text><line x1="24" x2="${PW - 24}" y1="64" y2="64" stroke="#000"/>`;
    const A = pageSvg('cd', 0), B = pageSvg('cd', 1), sc = 0.48, pw = PW * sc, ph = PH * sc;
    if (A) g += nestSvg(A, 24, 68, pw, ph); if (B) g += nestSvg(B, PW - 24 - pw, 68, pw, ph);
    if (!A && !B) g += `<text x="${PW / 2}" y="200" text-anchor="middle" fill="#666">Tick surveys other than the baseline to draw profiles.</text>`;
    const y0 = 68 + ph + 8; let y = y0 + 4;
    g += `<text x="24" y="${y + 8}" font-size="9.5" font-weight="bold">${esc(T('kfHead'))}</text>`; y += 20;
    const r = m.rates[90] || m.rates.long, rows = [
      ['Candidate movement zone', S.zone ? `${f(S.zone.lo)} to ${f(S.zone.hi)} m (${S.zone.persist} of ${S.zone.of} recent surveys)` : 'none stands out'],
      ['Net since baseline', `${f(m.net)} mm${isNaN(m.az) ? '' : ' toward ' + m.az.toFixed(0) + '° ' + compass(m.az)}${S.zone ? ' (in zone)' : ' (top of hole)'}`],
      ['Since previous survey', m.prevStep ? `${f(m.prevStep.mm)} mm` : 'n/a'],
      ['Rate', r ? `${f(r.rate)} mm/yr (${m.rates[90] ? rateWhat(m.rates[90], 90) : 'since baseline'})` : 'n/a'],
      ['Long-term rate', m.rates.long ? `${f(m.rates.long.rate)} mm/yr since baseline` : 'n/a'],
      ['Largest cumulative', `${f(S.max.mm)} mm at ${f(S.max.depth)} m`],
      ['Next survey due', `${di.last ? dueText(di) : 'n/a'}${di.interval ? ` (every ${di.interval} d${di.src === 'typical' ? ', typical' : ''}; last read ${di.since} d ago)` : ''}`]];
    if (qaShow(S.qa.level)) rows.push(['Data check', qaPlain(S.qa.level) + (rv ? ` · ${rv} survey(s) flagged` : '')]);
    { const al = alarmRows(); if (al) { const hit = al.rows.filter(q => q.dk >= 0 || q.rk >= 0); rows.push(['Alarm levels', hit.length ? 'Exceeded: ' + hit.map(q => q.label).join(', ') : 'None exceeded']); } }
    for (const [a, b] of rows.filter(([a]) => !off.has(LBL[a]))) { g += `<text x="24" y="${y}" font-size="8.5" fill="#555">${esc(a)}</text><text x="130" y="${y}" font-size="8.5">${esc(b)}</text>`; y += 12.5; }
    const lh = 10.5; y += 6; const note = pick(ov.summary, AU.summary);
    g += `<text x="24" y="${y}" font-size="9.5" font-weight="bold">${esc(T('smHead'))}</text>`; y += 12;
    const room = Math.floor((PH - 22 - y) / lh);
    let lines = note.trim() ? wrapTxt(note, 92) : []; const fn = (o.note || '').trim(), fl = fn ? wrapTxt(fn, 92) : [];
    const need = lines.length + (fl.length ? fl.length + 2 : 0); if (need > room) lines = lines.slice(0, Math.max(2, room - (fl.length ? fl.length + 2 : 0))).concat(['…']);
    for (const l of lines) { g += `<text x="24" y="${y}" font-size="8.3">${esc(l)}</text>`; y += lh; }
    if (fl.length) { y += 4; g += `<text x="24" y="${y}" font-size="9.5" font-weight="bold">${esc(T('fnHead'))}</text>`; y += 12; for (const l of fl.slice(0, Math.max(1, Math.floor((PH - 22 - y) / lh)))) { g += `<text x="24" y="${y}" font-size="8.3">${esc(l)}</text>`; y += lh; } }
    if (o.dt !== false && hole.ranges.length) { const T = pageSvg('dt', 0); if (T) { const w2 = PW - 24 - 470 + 24, s2 = Math.min(w2 / PW, (PH - 22 - y0) / PH); g += nestSvg(T, PW - 24 - PW * s2, y0, PW * s2, PH * s2); } }
    if (!tpl.footOff && T('foot')) g += `<text x="24" y="${PH - 10}" font-size="7.5" fill="#666">${esc(T('foot'))}</text>`;
    return pageWrap(g);
  }
  function sheetDialog() {
    if (!hole) return; const ex = holeExtra(), hasT = hole.ranges.length > 0;
    const d = dialog('One-page monitoring sheet', `<div class="info">A single landscape page for ${esc(holeName(hole))}: profiles for A and B, key figures, status and a plain summary. It uses the ticked surveys, the baseline and the Raw/Corrected setting you have now.</div>
      <div class="quick" style="margin:8px 0;gap:12px;flex-wrap:wrap"><label><input type="checkbox" id="sh_dt" ${hasT ? 'checked' : 'disabled'}> include displacement vs time (needs depth ranges)</label><label>Prepared by <input type="text" id="sh_an" value="${esc(prefs.analyst || '')}" style="width:120px"></label><label>Company <input type="text" id="sh_co" value="${esc(prefs.company || '')}" style="width:140px"></label><label>Project <input type="text" id="sh_pj" value="${esc(prefs.project || '')}" style="width:120px"></label></div>
      <details class="why shedit" style="margin:6px 0"><summary>✎ Edit headings and wording</summary>
        <div class="hint" style="margin:6px 0 2px"><b>This hole only.</b> The boxes start with the automatic text. Change it, or clear a box to leave that part blank.</div>
        <div class="form"><span>Title</span><input type="text" id="sw_title"><span>Site line</span><input type="text" id="sw_sub"><span>Info line</span><input type="text" id="sw_info"></div>
        <label class="hint">Summary text</label><textarea id="sw_sum" rows="3" style="width:100%;box-sizing:border-box"></textarea>
        <div class="hint" style="margin:6px 0 2px"><b>Every sheet.</b></div>
        <div class="form"><span>Sheet name</span><input type="text" id="sw_sheet"><span>Heading: figures</span><input type="text" id="sw_kf"><span>Heading: summary</span><input type="text" id="sw_sm"><span>Heading: notes</span><input type="text" id="sw_fn"><span>Footer</span><input type="text" id="sw_foot"></div>
        <div class="hint" style="margin:6px 0 2px"><b>Rows to show in the key figures list</b></div>
        <div style="display:flex;flex-wrap:wrap;gap:4px 14px">${SHEET_ROWS.map(([k, l]) => `<label><input type="checkbox" data-sr="${k}"> ${esc(l)}</label>`).join('')}</div>
        <div style="margin-top:8px"><button class="sm" id="sw_reset">Reset all wording to automatic</button></div></details>
      <label class="hint">Field notes for this sheet (kept for this hole)</label><textarea id="sh_note" rows="3" style="width:100%;box-sizing:border-box" placeholder="e.g. Casing capped, water at 4.2 m, probe DEMO">${esc(ex.sheetNote || '')}</textarea>
      <div id="sh_pv" style="margin-top:8px;border:1px solid var(--line);background:#fff"></div>`,
      [{ label: 'Close' }, { label: 'Download PDF', primary: true, onclick: async d => { try { const sv = cur(); if (!sv) { d.say('Nothing to draw yet.'); return false; } const im = await svgToJpeg(sv, 3), a = document.createElement('a'); a.href = URL.createObjectURL(makePdf([im])); a.download = `${holeName(hole)}_monitoring_sheet.pdf`; a.click(); d.say('Saved.'); } catch (e) { d.say(e.message); } return false; } }], { wide: true });
    const T = () => (prefs.sheetTpl = prefs.sheetTpl || {});
    const OVK = [['title', '#sw_title'], ['sub', '#sw_sub'], ['info', '#sw_info'], ['summary', '#sw_sum']], TPK = [['sheetTitle', '#sw_sheet'], ['kfHead', '#sw_kf'], ['smHead', '#sw_sm'], ['fnHead', '#sw_fn'], ['foot', '#sw_foot']];
    const loadW = () => { const ov = ex.sheetOv || {}, t = prefs.sheetTpl || {}, AU = sheetAuto() || {}; for (const [k, id] of OVK) d.q(id).value = ov[k] !== undefined ? ov[k] : (AU[k] || ''); for (const [k, id] of TPK) d.q(id).value = t[k] !== undefined ? t[k] : SHEET_DEF[k]; const off = new Set(t.rowsOff || []); d.qa('[data-sr]').forEach(c => { c.checked = !off.has(c.dataset.sr); }); };
    const readW = () => { const AU = sheetAuto() || {}, ov = {}; for (const [k, id] of OVK) { const v = d.q(id).value; if (v !== (AU[k] || '')) ov[k] = v; } if (Object.keys(ov).length) ex.sheetOv = ov; else delete ex.sheetOv; const t = T(); for (const [k, id] of TPK) { const v = d.q(id).value; if (v !== SHEET_DEF[k]) t[k] = v; else delete t[k]; } delete t.footOff; t.rowsOff = d.qa('[data-sr]').filter(c => !c.checked).map(c => c.dataset.sr); };
    const cur = () => { readW(); ex.sheetNote = d.q('#sh_note').value; prefs.analyst = d.q('#sh_an').value.trim(); prefs.company = d.q('#sh_co').value; prefs.project = d.q('#sh_pj').value; return sheetSvg({ note: ex.sheetNote, dt: d.q('#sh_dt').checked }); };
    const draw = () => { const sv = cur(); d.q('#sh_pv').innerHTML = sv ? sv.replace(`width="${PW}" height="${PH}"`, 'width="100%" style="display:block"') : '<div class="hint" style="padding:12px">This log needs a baseline and at least one other dated survey.</div>'; };
    ['#sh_dt', '#sh_an', '#sh_co', '#sh_pj', '#sh_note', '#sw_title', '#sw_sub', '#sw_info', '#sw_sum', '#sw_sheet', '#sw_kf', '#sw_sm', '#sw_fn', '#sw_foot'].forEach(q => { d.q(q).oninput = d.q(q).onchange = () => { draw(); savePrefs(); }; });
    d.qa('[data-sr]').forEach(c => { c.onchange = () => { draw(); savePrefs(); }; });
    d.q('#sw_reset').onclick = () => { delete ex.sheetOv; delete prefs.sheetTpl; loadW(); draw(); savePrefs(); d.say('Wording reset to automatic.'); };
    loadW(); draw();
  }
  async function sheetsPdf(idx, d) {
    const orig = li, pages = []; d && d.say('Building…');
    try { for (const [n, i] of idx.entries()) { if (d && n % 3 === 0) { d.say(`Preparing hole ${n + 1} of ${idx.length}…`); await new Promise(r => setTimeout(r, 0)); } activate(i); const sv = sheetSvg({ note: (prefs.holes[holeName(hole)] || {}).sheetNote }); if (sv) pages.push(sv); } activate(orig); }
    catch (e) { try { activate(orig); } catch (x) {} throw e; }
    if (!pages.length) { d && d.say('No hole here has enough data for a sheet.'); return; }
    const imgs = await jpegPages(pages, d);
    const a = document.createElement('a'); a.href = URL.createObjectURL(makePdf(imgs)); a.download = pages.length === 1 ? `${holeName(logs[idx[0]].hole)}_monitoring_sheet.pdf` : 'openTILT_monitoring_sheets.pdf'; a.click(); d && d.say(`Saved ${pages.length}-page PDF (${idx.length - pages.length ? idx.length - pages.length + ' skipped for lack of data' : 'one page per hole'}).`);
  }
  /* ---------- multi-page PDF export ---------- */
  // The appendix is opt-in. Use source fields verbatim, including blank slots.
  function recordPages() {
    const lines=[];
    function add(key,value) {
      const text=String(value??'').replace(/[\x00-\x1f]/g,' ');
      for(let i=0;i<Math.max(text.length,1);i+=95)lines.push([i?'':key,text.slice(i,i+95)]);
    }
    function section(name){ lines.push([null,name]); }
    section('GTL header');
    const labels=['Hole','Line 2','Installation','Site','Units','Interval','Offset','Readings','','','','Sensitivity','Surveys'];
    hole.header.forEach((v,i)=>add((i+1)+'  '+(labels[i]||'Header'),v));
    section('Geology and stratigraphy  /  depths in metres');
    const st=drawingState(hole).conflict ? {} : holeExtra().strat||{},native=gdrawShown(hole);
    if(hole.stratBad)add('Warning','Unreadable native drawings. Check the source file.');
    for(const l of st.layers||[])add('Layer',l.top+' to '+l.bot+' m   '+(l.name||''));
    for(const m of st.marks||[])add('Marker',m.depth+' m   '+(m.side||'both')+'   '+(m.text||''));
    if(!native.length&&!st.layers?.length&&!st.marks?.length)add('Records','None');
    const elev=Number(hdrElev(hole)||0);
    for(const item of native){
      const note=/^[ABXY]$/.test(item.placement),label=item.text.trim()&&item.x2===0&&item.y2===0;
      const position=note?'page Y '+item.y1:(+(elev-item.y1).toFixed(3))+' m'+(label?'':' to '+(+(elev-item.y2).toFixed(3))+' m');
      add('GTL '+(item.placement||'both'),position+'   X '+item.x1+'%   '+item.text);
    }
    const sets=[...new Set([base,...selected()].filter(Boolean))];
    for(const s of sets){
      section((s===base?'Baseline':'Survey')+'  /  '+surveyLabel(s));
      const fields=['Date','Start','Finish','Corrections','','Probe'];
      s.head.forEach((v,i)=>add((i+1)+'  '+(fields[i]||'Field'),v));
    }
    const sheets=[[]];
    let heading='';
    lines.forEach((row,index)=>{
      if(row[0]===null){
        heading=row[1];
        let size=1;
        while(size<34 && lines[index+size] && lines[index+size][0]!==null)size++;
        if(sheets.at(-1).length+size>34)sheets.push([]);
      }else if(sheets.at(-1).length===34)sheets.push([[null,heading+' (continued)']]);
      sheets.at(-1).push(row);
    });
    return sheets.map((sheet,i)=>pageWrap(
      '<g font-family="monospace" font-size="11"><text x="46" y="44" font-size="14" font-weight="bold">INCLINOMETER RECORDS</text>'+
      '<text x="834" y="44" text-anchor="end">'+(i+1)+' / '+sheets.length+'</text>'+
      '<text x="46" y="65">'+esc(holeName(hole).slice(0,105))+'</text>'+
      sheet.map(([key,v],j)=>{
        const y=94+j*16;
        return key===null?'<path stroke="#333" d="M46 '+(y-12)+'h788"/><text x="46" y="'+y+'" font-weight="bold">'+esc(v.slice(0,108))+'</text>':
          '<text x="46" y="'+y+'">'+esc(key)+'</text><text xml:space="preserve" x="154" y="'+y+'">'+esc(v)+'</text>';
      }).join('')+'<path stroke="#333" d="M46 638h788"/><text x="46" y="655">GTL fields in file order   /   Baseline and selected surveys   /   Review before sharing</text></g>'));
  }
  const TABLE_KEYS=['tab24','rtab24','tabprev','rtabprev'];
  function reportName(pick){
    const [key,d]=pick.split(':');
    const names={paircd:'Cumulative A+B',pairid:'Incremental A+B',pairap:'Absolute A+B',cd:'Combined profile',ap:'Absolute',dt:'DT',rdt:'Resultant DT',sst:'Shear strain',rate:'Rate',res:'Resultant',xy:'Plan',records:'Records appendix',tab24:'24 h table',rtab24:'24 h resultant table',tabprev:'Latest table',rtabprev:'Latest resultant table'};
    return (names[key]||key)+(d==='2'?'':' '+'AB'[d]);
  }
  function reportSheets(k,axis,cache=new Map()) {
    if(TABLE_KEYS.includes(k)){
      if(!hole.ranges.length||!base||!surveyWhen(base))return [];
      syncSkew();
      const previous=k.endsWith('prev'),hours=previous ? .001 : 24;
      if(!cache.has(hours))cache.set(hours,dtTable(hole,base,opt,hole.surveys,hole.ranges,hours));
      return dtReportPages(hole,base,opt,cache.get(hours),k.startsWith('r')?2:axis,previous);
    }
    if(k==='records')return recordPages();
    const svg=pageSvg(k,axis);
    return svg?[svg]:[];
  }
  function pdfActions(build, name = () => holeName(hole), suffix = 'plots') {
    return [
      { label: 'Print / vector PDF…', onclick: d => { const pg=build(); if(!pg.length)return false; const w = window.open('', '_blank'); if (!w) { d.say('The pop-up was blocked. Allow pop-ups for this page, or use Download PDF.'); return false; } w.document.write(`<!doctype html><title>${esc(name())}</title><style>@page{size:letter landscape;margin:0}body{margin:0}.p{width:11in;height:8.5in;break-inside:avoid}.p+.p{break-before:page}.p svg{width:100%;height:100%;display:block}</style>${pg.map(s => `<div class="p">${s}</div>`).join('')}`); w.document.close(); setTimeout(() => w.print(), 400); return false; } },
      { label: 'Download PDF', primary: true, onclick: async d => { const pg=build(); d.el.focus({preventScroll:true}); if(!pg.length)return false; d.say(`Building ${pg.length} page(s)…`); try { const imgs = await jpegPages(pg, d); const blob = makePdf(imgs), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name()}_${suffix}.pdf`; a.click(); d.say(`Saved ${pg.length}-page PDF.`); } catch (e) { d.say(e.message); } return false; } }
    ];
  }
  function pendingRangeEdit() {
    if (!hole || !isTime() || !$('btnRanges')) return null;
    for (let i=0;i<3;i++) {
      for (const [j,k] of ['a','b'].entries()) {
        const field = $('r'+i+k);
        if (field.value.trim() !== String(hole.ranges[i]?.[j] ?? '')) return field;
      }
    }
    return null;
  }
  /* Monitoring packages use the report renderer without activating another log.
     Bind the existing per-log style readers only for this synchronous call. */
  function packageStyle(L, sets) {
    const saved = {hole, base, checked, view, fileName, env, opt, spiralOn};
    const options = optFor(L.hole);
    try {
      hole=L.hole; base=L.base; checked=new Set(sets); view=L.view;
      fileName=L.fileName; env=L.env; spiralOn=L.spiralOn; opt=options;
      return {style:reportStyle(), options};
    } finally {
      ({hole,base,checked,view,fileName,env,opt,spiralOn}=saved);
    }
  }

  function packageProcessing(o) {
    const mode=o.native?'Classic comparison':o.corr && o.cmp?'Corrected':
      !o.corr && !o.cmp?'Raw':o.corr?'Corrections only':'Compression only';
    return mode+(o.spiral?' + spiral':'')+(o.delta?' + skew '+o.delta+'°':'');
  }

  function packageLog(L, cfg, annual) {
    const h=L.hole, initial=L.base, name=holeName(h);
    const keys=surveyKeys(h), reviews=prefs.holes[name]?.reviews || {};
    const dated=h.surveys.filter((s,i)=>!s.excluded && reviews[keys[i]]?.status!=='excluded' &&
      surveyWhen(s) && surveyWhen(s).getFullYear()<=cfg.to).sort((a,b)=>dtStamp(a)-dtStamp(b));
    if (!dated.includes(initial)) throw Error('Baseline missing, excluded or after the end year.');
    if (!h.ranges.length) throw Error('Apply DT depth ranges first.');
    const warnings=[ambiguousDepths(h,h.ranges)];
    const ranges=h.ranges.map(r=>{
      const [a,b]=dtBounds(h,r);
      if (!Number.isFinite(a) || !Number.isFinite(b) || a>=b)
        throw Error('Choose distinct plotted depths in ascending order for '+r.join('/')+' m.');
      return a+' to '+b+' m';
    }).join(', ');
    const assumed=dated.filter(s=>dtClock(s).label.includes('(assumed)')).length;
    if (assumed) warnings.push(assumed+' start times assumed at noon.');
    if (annual) {
      // A/B comparisons need all dated readings, never the profile ticks, legend or drawing.
      const options=optFor(h);
      return {h,initial,name,dated,options,warnings,note:name+' · '+packageProcessing(options)+' · '+ranges};
    }
    if (h.stratBad) throw Error('Review damaged geology before exporting.');
    let profile=dated.filter(s=>s!==initial && surveyWhen(s).getFullYear()>=cfg.from);
    if (cfg.pick==='ticks') profile=profile.filter(s=>L.checked.has(s));
    if (cfg.pick==='year' || cfg.pick==='month') {
      const groups=new Map();
      for (const s of profile) groups.set(isoDay(surveyWhen(s)).slice(0,cfg.pick==='year'?4:7),s);
      profile=[...groups.values()];
    }
    if (!profile.length) throw Error('No comparison surveys in this period. Check ticks or years.');
    if (cfg.legend==='all' && profile.length>28) throw Error('Full legend fits 28 profiles. Choose fewer surveys or automatic labels.');
    const {style,options}=packageStyle(L,profile);
    if (drawingState(h).conflict) warnings.push('Changed geology. File drawings take priority.');
    if (profile.length>28) warnings.push('Dense profile. Check the preview or reduce the selection.');
    return {h,initial,name,dated,profile,style,options,warnings,
      note:name+' · '+packageProcessing(options)+' · '+profile.length+' profiles · '+dated.length+' dated surveys · '+ranges+' · baseline '+surveyShort(initial)+
        warnings.filter(Boolean).map(s=>' · '+s).join('')};
  }

  function packagePages(items,cfg) {
    const pages=[];
    for (const item of items) {
      const {h,initial,profile,dated,style,options}=item;
      for (const axis of cfg.axes) {
        const ctx={hole:h,base:initial,opt:options,col:axis==='A'?0:1,ranges:h.ranges};
        const P={...style,layout:'both',path:'',packageLegend:cfg.legend};
        const pair=[
          profilePage({...ctx,sets:profile,kind:'cd',P,ghosts:[]}),
          timePage({...ctx,sets:dated,kind:'dt',P})
        ];
        for (const svg of pair) {
          if (!svg) throw Error('A page could not be drawn. Check the selected instruments.');
          const caption=['Figure '+(cfg.start+pages.length),cfg.heading].filter(Boolean).join(' · ');
          const fit=caption.length>64?' textLength="620" lengthAdjust="spacingAndGlyphs"':'';
          pages.push(svg.replace('</svg>',()=>'<text x="440" y="34" font-size="13" font-weight="bold" text-anchor="middle"'+fit+'>'+esc(caption)+'</text></svg>'));
        }
      }
    }
    return pages;
  }

  function annualComparison(items,cfg) {
    const head=['Instrument','Plotted range (m)','Year','From','To','Days','A change (mm)','B change (mm)','Vector (mm/yr, 365.25)','Signed change in magnitude (mm/yr, 365)','Net from baseline (mm)','Baseline','Processing'];
    const rows=[];
    const fmt=n=>Number.isFinite(n)?n.toFixed(3):'';
    const label=s=>isoDay(surveyWhen(s))+' '+dtClock(s).label;
    for (const {h,initial,name,dated,options} of items) {
      const before=rows.length;
      const T=dtTable(h,initial,options,dated,h.ranges,24);
      const times=T.S.map(dtStamp);
      const baseIndex=T.S.indexOf(initial);
      if (baseIndex<0 || times.some((t,i)=>!Number.isFinite(t) || (i>=baseIndex && i && t===times[i-1])))
        throw Error(name+' · review duplicate or invalid timestamps before annual comparison.');
      const ends=new Map();
      for (let i=baseIndex;i<T.S.length;i++) ends.set(surveyWhen(T.S[i]).getFullYear(),i);
      for (const z of T.zones) {
        let prev=baseIndex;
        for (const [year,end] of ends) {
          if (year>=cfg.from && end>prev) {
            const days=(times[end]-times[prev])/86400000;
            const a=z.a[end]-z.a[prev], b=z.b[end]-z.b[prev];
            const net=Math.hypot(z.a[end],z.b[end]);
            if (![days,a,b,net].every(Number.isFinite)) throw Error(name+' · invalid annual movement.');
            rows.push([name,z.label,year,label(T.S[prev]),label(T.S[end]),Number(days.toFixed(7)),
              fmt(a),fmt(b),fmt(Math.hypot(a,b)*365.25/days),fmt((net-Math.hypot(z.a[prev],z.b[prev]))*365/days),fmt(net),label(initial),packageProcessing(options)]);
          }
          prev=end;
        }
      }
      if (rows.length===before) throw Error(name+' · no annual interval after the baseline in this period.');
    }
    const csvCell=value=>{
      let s=String(value);
      if (/^\s*[=+@-]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s="'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    };
    const text=[head,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
    const html='<p>Last included reading each year versus the previous available year-end or baseline. Missing years are skipped. Review the dates and elapsed days. Each applied depth range is separate.</p>'+
      '<p>Vector uses the A/B step. Signed change uses the difference in distances from baseline and can be negative. These are comparison rates, independent of DT lookback and profile ticks.</p>'+
      '<p>Elapsed days use the recorded DT clock without daylight-saving shifts or Classic clock rounding. A missing or invalid start time uses noon.</p>'+
      items.flatMap(i=>i.warnings.filter(Boolean).map(w=>'<p><b>'+esc(i.name)+' · '+esc(w)+'</b></p>')).join('')+
      '<div style="overflow:auto"><table class="sumtbl"><thead><tr>'+head.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr>'+row.map(c=>'<td>'+esc(String(c))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    dialog('Annual movement comparison',html,[{label:'Close'},{label:'Download CSV',primary:true,onclick:()=>{
      download('annual-movement.csv',text,'text/csv');return false;
    }}],{wide:true});
  }

  function packageDialog() {
    if (!hole) return;
    if (pendingRangeEdit()) {notify('Apply edited ranges before building a package.');return;}
    stash();
    const list=logs.slice(), first=li;
    const years=new Set();
    for (const L of list) for (const s of L.hole.surveys) if (!s.excluded && surveyWhen(s)) years.add(surveyWhen(s).getFullYear());
    const span=[...years].sort((a,b)=>a-b);
    const label=(key,title,field)=>'<label for="pkg_'+key+'">'+title+field.replace('~','id="pkg_'+key+'"')+'</label>';
    const form='<div id="packageForm">'+
      label('heading','Figure header','<input ~ maxlength="72" placeholder="Optional report title">')+
      label('start','First figure','<input ~ type="number" value="1" min="1" max="999999">')+
      label('axes','Direction','<select ~><option>A</option><option>B</option><option value="AB">A then B</option></select>')+
      label('from','First year','<input ~ type="number" min="1000" max="9999" value="'+(span[0]||'')+'">')+
      label('to','Last year','<input ~ type="number" min="1000" max="9999" value="'+(span.at(-1)||'')+'">')+
      label('pick','Profile surveys','<select ~><option value="ticks">Ticked surveys</option><option value="year">Last per year</option><option value="month">Last per month</option><option value="all">All dated</option></select>')+
      label('legend','Profile legend','<select ~><option value="auto">Automatic</option><option value="all">Every date</option><option value="ends">First and last</option></select>')+'</div>'+
      '<p>Profiles use selected years. DT includes earlier history. Check headers before sharing.</p>'+
      '<fieldset><legend>Boreholes · print order</legend><div class="quick" style="flex-wrap:wrap;gap:6px"><button id="pkg_all">Select all</button><button id="pkg_one">Current only</button><button id="pkg_none">Clear</button>'+
      '<input type="search" id="pkg_filter" placeholder="Find borehole" aria-label="Filter boreholes"><span id="pkg_count" role="status"></span></div>'+
      '<div id="pkg_logs">'+list.map((L,i)=>'<div class="batchRow"><span class="pos"></span><label><input type="checkbox" value="'+i+'" '+(i===first?'checked':'')+'> '+
        esc(holeName(L.hole))+' · '+esc(L.fileName)+'</label><button class="sm" data-move="-1" aria-label="Move '+esc(holeName(L.hole))+' up">↑</button>'+
        '<button class="sm" data-move="1" aria-label="Move '+esc(holeName(L.hole))+' down">↓</button></div>').join('')+'</div></fieldset>'+
      '<details><summary>Saved templates</summary><p>Settings and header only, stored in this browser. Check the selection after loading.</p><div class="quick">'+
      '<select aria-label="Saved templates" id="pkg_templates"></select><button id="pkg_load">Load</button>'+
      '<input id="pkg_name" aria-label="Template name" maxlength="48" placeholder="New template name"><button id="pkg_save">Save new</button></div></details>'+
      '<div id="pkg_notes" role="status"></div>';
    const d=dialog('Batch plot',form,[{label:'Close'},{label:'Annual comparison',onclick:()=>run('annual')},
      {label:'Check selection',onclick:()=>run('check')},{label:'Preview figures',primary:true,onclick:()=>run('preview')}],{wide:true});
    const el=k=>d.q('#pkg_'+k);
    const boxes=()=>d.qa('#pkg_logs input');
    const fields=['heading','start','axes','from','to','pick','legend'];
    el('axes').value=dir?'B':'A';
    const clear=()=>{d.say('');el('notes').textContent='';};
    d.el.addEventListener('input',clear);
    function order(){
      const rows=d.qa('.batchRow'), q=el('filter').value.trim().toLowerCase();
      el('all').textContent=q?'Select matches':'Select all';
      let n=0,hidden=0;
      rows.forEach((r,i)=>{
        const checked=r.querySelector('input').checked;
        r.hidden=!r.querySelector('label').textContent.toLowerCase().includes(q);
        if(checked&&r.hidden)hidden++;
        r.querySelector('.pos').textContent=checked?++n:'';
        const [up,down]=r.querySelectorAll('button');
        up.disabled=!!q||i===0;down.disabled=!!q||i===rows.length-1;
      });
      el('count').textContent=n+' selected · '+(n*2*el('axes').value.length)+' pages'+(hidden?' · '+hidden+' hidden by filter':'');
    }
    for(const k of ['all','one','none']) el(k).onclick=()=>{
      boxes().forEach(b=>b.checked=k==='all'?!b.closest('.batchRow').hidden:(k==='one'&&+b.value===first));clear();order();
    };
    el('logs').onclick=e=>{
      const button=e.target.closest('button[data-move]');
      if(!button||button.disabled)return;
      const row=button.closest('.batchRow');
      if(button.dataset.move==='-1')row.previousElementSibling.before(row);
      else row.nextElementSibling.after(row);
      clear();order();
      (button.disabled?row.querySelector('input'):button).focus();
    };
    el('logs').onchange=order;
    el('axes').onchange=order;
    el('filter').oninput=order;
    order();
    const settings=(annual=false)=>{
      const cfg={};
      for(const k of annual ? ['from','to'] : fields) {
        const input=el(k);
        if (!input.validity.valid || (k!=='heading' && !input.value) || (k==='heading' && input.value.length>72))
          throw Error('Check '+input.labels[0].firstChild.textContent+'.');
        cfg[k]=input.type==='number'?input.valueAsNumber:input.value.trim();
      }
      if(cfg.from>cfg.to) throw Error('First year must not exceed last year.');
      return cfg;
    };
    const key='openTILT.monitoringLayouts.1';
    const read=()=>{
      const saved=JSON.parse(localStorage.getItem(key)||'[]');
      if(!Array.isArray(saved)||saved.some(t=>typeof t?.name!=='string'||!t.settings))throw Error('Invalid saved templates.');
      return saved;
    };
    function refresh(){
      const names=read().map(t=>new Option(t.name,t.name));
      el('templates').replaceChildren(...names);
      el('load').disabled=!names.length;
    }
    try{refresh();}catch{d.say('Templates unavailable. You can still preview and export.');}
    el('save').onclick=()=>{
      try{
        const name=el('name').value.trim();
        if(!name)throw Error('Enter a template name.');
        const saved=read();
        if(saved.some(t=>t.name===name))throw Error('Use a new template name.');
        saved.push({name,settings:settings()});
        localStorage.setItem(key,JSON.stringify(saved));refresh();el('templates').value=name;d.say('Saved in this browser.');
      }catch(e){d.say(e.message);}
    };
    el('load').onclick=()=>{
      try{
        const t=read().find(t=>t.name===el('templates').value);
        if(!t)throw Error('Select a saved template.');
        for(const k of fields)el(k).value=t.settings[k]??'';
        clear();order();settings();d.say('Loaded. Review years and instruments.');
      }catch(e){d.say(e.message);}
    };
    function run(action){
      clear();
      try{
        const annual=action==='annual';
        const cfg=settings(annual), items=[], errors=[];
        if(logs.length!==list.length||list.some((L,i)=>L!==logs[i]))throw Error('Open logs changed. Reopen the package.');
        for(const b of boxes().filter(b=>b.checked)){
          const L=list[+b.value];
          try{items.push(packageLog(L,cfg,annual));}catch(e){errors.push(holeName(L.hole)+' · '+e.message);}
        }
        el('notes').textContent=[...errors,...items.map(i=>i.note)].join('\n');
        if(errors.length)throw Error('Resolve the listed issues or deselect those instruments.');
        if(!items.length)throw Error('Select an instrument.');
        if (annual) {
          if (new Set(items.map(i=>i.name)).size!==items.length)
            throw Error('Duplicate instrument names. Compare those logs separately.');
          annualComparison(items,cfg);
          return false;
        }
        const count=items.length*2*cfg.axes.length;
        if(action==='check')d.say(count+' pages ready.');
        else {
          const pages=packagePages(items,cfg);
          reportPreview(pages,'<div id="figInfo"><strong>Monitoring package · '+count+' pages</strong> · '+esc(cfg.axes)+' · '+cfg.from+'–'+cfg.to+
            (items.some(i=>i.warnings.some(Boolean))?'<br><b>Review depth, clock or display warnings below before exporting.</b>':'')+
            '<details><summary>Review processing, baselines and ranges</summary>'+items.map(i=>esc(i.note)).join('<br>')+'</details></div>',
            pdfActions(()=>pages,()=>'monitoring','figures'));
        }
      }catch(e){d.say(e.message);}
      return false;
    }
  }

  function monitoringFigures() {
    if (!hole) return;
    const edited = pendingRangeEdit();
    if (edited || !hole.ranges.length) {
      if (!edited) $('btnDTPlot').click();
      const field = edited || $('r0a');
      const message = edited ? 'Apply the edited depth ranges before preparing figures.' :
        'Enter a depth range and select Apply before preparing figures.';
      dialog('Depth ranges', message, [{label:'OK',primary:true}], {onclose:()=>field?.focus()});
      return;
    }
    if (!base || !surveyWhen(base) || !selected().some(s=>s!==base) ||
        !hole.surveys.some(s=>s!==base && surveyWhen(s) && !s.excluded)) {
      notify('Check the baseline date, tick a comparison survey and include a dated reading for the time plot.');
      return;
    }
    const axis = dir;
    const letter = 'AB'[axis];
    const name = holeName(hole);
    const pages = [pageSvg('cd',axis,true),pageSvg('dt',axis)];
    if (pages.some(p=>!p)) {notify('Both figures are required. Check the selected surveys, dates and ranges.');return;}
    const ranges = hole.ranges.map(r=>{
      const plotted = dtBounds(hole,r);
      const changed = plotted.some((v,i)=>v!==r[i]);
      return r.join('–')+' m'+(changed ? ' (plotted at '+plotted.join('–')+' m)' : '');
    }).join(', ');
    const warning = ambiguousDepths(hole,hole.ranges);
    const mode = opt.native ? 'Classic comparison' : opt.corr && opt.cmp ? 'Corrected' :
      opt.corr || opt.cmp ? 'Custom processing' : 'Raw';
    const info = '<div id="figInfo"><strong>'+esc(name)+' · Direction '+letter+' · '+mode+'</strong><br>'+
      '1. Cumulative and incremental · ticked surveys<br>2. Displacement vs time · all included dated surveys · '+esc(ranges)+
      (warning ? '<br><b>'+esc(warning)+'</b>' : '')+
      '<br>For custom pages or both directions, use Tools → Report.</div>';
    reportPreview(pages,info,[{label:'Build package',onclick:()=>{packageDialog();return false;}},...pdfActions(()=>pages,()=>name,'figures_'+letter)]);
  }
  function reportPreview(pages, info = '', actions = []) {
    let index=0;
    const view=dialog(info ? 'Monitoring figures' : 'Print preview',info+'<div class="quick"><button id="rp_prev">Previous</button><strong id="rp_count" aria-live="polite"></strong><button id="rp_next">Next</button><label>Go to page <input type="number" min="1" step="1" style="width:6em" id="rp_jump"></label></div><img id="rp_sheet" alt="Landscape report page" style="display:block;margin:10px auto;width:100%;max-height:67vh;object-fit:contain;border:1px solid #999">',[{label:info ? 'Close' : 'Back to layout'}, ...actions],{wide:true});
    function draw(){
      view.q('#rp_count').textContent='Page '+(index+1)+' of '+pages.length;
      view.q('#rp_jump').value=index+1;
      view.q('#rp_prev').disabled=index===0;
      view.q('#rp_next').disabled=index===pages.length-1;
      view.q('#rp_sheet').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(pages[index]);
    }
    const jump=view.q('#rp_jump');
    jump.max=pages.length;
    jump.onchange=()=>{if(jump.value && jump.validity.valid)index=jump.valueAsNumber-1;draw()};
    jump.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jump.blur()}};
    view.q('#rp_next').onclick=()=>{index++;draw();if(index===pages.length-1)view.q('#rp_prev').focus()};
    view.q('#rp_prev').onclick=()=>{index--;draw();if(index===0)view.q('#rp_next').focus()};
    draw();
  }
  function reportStyle(){
    const style=P();
    style.report=true;
    // For GTL-enabled geology print the actual line and label placements,
    // including panel-specific markers. Keep browser-only shading independent.
    if(style.strat && holeExtra().geoToGtl && !hole.stratBad){
      style.gdraw=(style.gdraw||[]).concat(geoDrawItems(hole));
      style.strat=null;
    }
    return style;
  }
  function pageSvg(pt, d, bothPanels = false) {
    syncSkew();
    if (pt==='rdt') return pageSvg('dt',2);
    if (pt.startsWith('pair')) {const pair=pt.slice(4),sets=selected().filter(s=>pair==='ap'||s!==base);return sets.length?profilePage({hole,base,sets,opt,col:0,kind:pair==='ap'?'ap':'cd',P:{...reportStyle(),pair},ranges:hole.ranges}):null;}
    if (pt === 'xy') { const plot = selected().filter(s => s !== base && surveyWhen(s)); if (!plot.length) return null; return xyPage({ hole, base: moveFrom && hole.surveys.includes(moveFrom) ? moveFrom : base, sets: plot.filter(s => s !== (moveFrom || base)), opt, level: moveLevel, P: reportStyle() }); }
    if (pt === 'dt' || pt === 'sst' || pt === 'rate') { const dated = hole.surveys.filter(s => surveyWhen(s) && !s.excluded); if (!hole.ranges.length || !dated.length) return null; return timePage({ hole, base, sets: dated, opt, col: d, kind: pt, ranges: hole.ranges, P: reportStyle() }); }
    const plot = selected().filter(s => pt==='ap'||s !== base); if (!plot.length) return null;
    return profilePage({ hole, base, sets: plot, opt, col: d, kind: pt, P: bothPanels ? {...reportStyle(), layout:'both'} : reportStyle(), ghosts: [], ranges: hole.ranges, hilite: null });
  }
  const svgToJpeg = (svg, scale, q = 0.93) => new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = 880 * scale; c.height = 680 * scale; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); const b = atob(c.toDataURL('image/jpeg', q).split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); res({ bytes: a, w: c.width, h: c.height }); }; img.onerror = () => rej(new Error('Could not draw a page')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  /* multi-page PDFs: pages are pictures; more than 3 pages use 2x resolution and JPEG quality 0.85 (about 3-4x smaller files), shown with progress */
  const BULK = { scale: 2, q: 0.85 };
  async function jpegPages(svgs, d, what) { const n = svgs.length, big = n > 3, imgs = []; for (let k = 0; k < n; k++) { if (d && (k % 2 === 0 || k === n - 1)) d.say(`${what || 'Making page'} ${k + 1} of ${n}…`); imgs.push(await svgToJpeg(svgs[k], big ? BULK.scale : 3, big ? BULK.q : 0.93)); } return imgs; }
  function makePdf(imgs) {      // minimal PDF: one JPEG per US-letter landscape page
    const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
    const push = b => { if (typeof b === 'string') b = enc.encode(b); parts.push(b); len += b.length; };
    push('%PDF-1.4\n'); const n = imgs.length;
    offs[1] = len; push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    offs[2] = len; push(`2 0 obj\n<< /Type /Pages /Count ${n} /Kids [${imgs.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] >>\nendobj\n`);
    imgs.forEach((im, i) => {
      const p = 3 + 3 * i, ct = `q 792 0 0 612 0 0 cm /Im0 Do Q`;
      offs[p] = len; push(`${p} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>\nendobj\n`);
      offs[p + 1] = len; push(`${p + 1} 0 obj\n<< /Length ${ct.length} >>\nstream\n${ct}\nendstream\nendobj\n`);
      offs[p + 2] = len; push(`${p + 2} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`); push(im.bytes); push('\nendstream\nendobj\n');
    });
    const total = 3 + 3 * n, xr = len; push(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let i = 1; i < total; i++) push(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
    push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  const PDF_ORDER = [...TABLE_KEYS,'records','paircd','pairid','pairap','rdt','cd', 'ap', 'dt', 'sst', 'rate', 'res', 'xy'];
  const PDF_BUILTIN = { 'Classic A+B profiles and DT': ['paircd:2','pairid:2','dt:0','dt:1'], 'Complete Classic report': ['paircd:2','pairid:2','pairap:2','dt:0','dt:1','rdt:2','tab24:0','tab24:1','rtab24:2','records:2'], 'Standard report: A profile, A DT, B profile, B DT': ['cd:0', 'dt:0', 'cd:1', 'dt:1'], 'Profiles only (A and B)': ['cd:0', 'cd:1'], 'Profiles + absolute position': ['cd:0', 'ap:0', 'cd:1', 'ap:1'], 'Everything (A, B, resultant, plan view)': ['paircd:2','pairid:2','pairap:2','rdt:2','cd:0', 'ap:0', 'dt:0', 'sst:0', 'rate:0', 'cd:1', 'ap:1', 'dt:1', 'sst:1', 'rate:1', 'res:2', 'xy:2'] };
  const pdfPresetAll = () => ({ ...PDF_BUILTIN, ...(prefs.pdfPresets || {}) });
  function orderFromPicks(picks) { return picks.map(v=>v.split(':')).filter(([k,d])=>PDF_ORDER.includes(k)&&/^[012]$/.test(d)).map(([k,d])=>[k,d==='1'?1:0]); }
  function countSelect(imp) {
    const options=imp.kind==='rpp'
      ? '<option value="compensate">×2 · gTILT Yes</option><option value="unchanged">×1 · no compensation</option><option value="historical">×4 · historical only</option>'
      : '<option value="native">10,000 counts/m · observed gTILT</option><option value="metric">100,000 counts/m · metric formula</option>';
    return '<select data-count hidden aria-label="Import count scale" style="max-width:250px"><option value="">Verify scale or skip</option>'+options+'</select>';
  }
  function siDialog(review) {
    if (!hole || !base || isSaaHole(hole) || holeUnits(hole)!=='M') return notify('Open a metric SI log with a baseline.');
    syncSkew();
    const sets=selected(), focus=(review && corrSet && !corrSet.excluded && hole.surveys.includes(corrSet) ? corrSet : sets.filter(s=>s!==base).pop()) || hole.surveys.filter(s=>!s.excluded).pop() || base;
    let pages=[], csv='', page=0, enlarged=false;
    const d=dialog('SI profiles and calculation review',`
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <select aria-label="Report layout" id="siLayout"><option value="classic">gTILT Classic</option><option value="rst">Inclinalysis style</option><option value="qa">Checksums and corrections</option></select>
        <select aria-label="Survey for audit" id="siSet">${hole.surveys.map((s,i)=>'<option value="'+i+'" '+(s===focus?'selected':'')+' '+(s.excluded?'disabled':'')+'>'+esc(surveyLabel(s))+(s===base?' (initial)':'')+'</option>').join('')}</select>
        <button id="siPrev">Previous</button><span id="siPage"></span><button id="siNext">Next</button><button id="siZoom">Enlarge</button>
      </div><p id="siNote" class="hint"></p><div id="siView" style="background:white;border:1px solid #a9bbc8"></div>`,[
      {label:'Close'},
      {label:'Audit CSV',onclick:()=>{if (csv) download('SI-audit-'+(+pick.value+1)+'.csv',csv,'text/csv'); else d.say('Select Checksums and corrections for a single survey.');return false;}},
      {label:'Export PDF',primary:true,onclick:async()=>{
        if (!pages.length) return false;
        const name='SI-'+layout.value+'.pdf';
        const pdf=makePdf(await jpegPages(pages,d));
        download(name,pdf,'application/pdf');d.say('PDF generated.');return false;
      }}
    ],{wide:true});
    const layout=d.q('#siLayout'), pick=d.q('#siSet'), viewBox=d.q('#siView');
    if(review) layout.value='qa';
    function show() {
      viewBox.innerHTML=pages[page]||'';
      if(viewBox.firstChild) viewBox.firstChild.style.cssText='display:block;width:100%;height:auto;pointer-events:none;max-height:'+(enlarged?'none':'62vh');
      d.q('#siPage').textContent=pages.length?(page+1)+' / '+pages.length:'—';
      d.q('#siPrev').disabled=page===0; d.q('#siNext').disabled=page>=pages.length-1;
    }
    function refresh() {
      const qa=layout.value==='qa';
      pick.hidden=!qa; d.qa('.foot button').find(el=>el.textContent==='Audit CSV').hidden=!qa; pages=[]; csv=''; page=0; d.say('');
      d.q('#siNote').textContent=(qa?'One survey • Raw checksums, A and B comparisons, then formula audit.':sets.length+' ticked surveys • Two pages per group of up to eight. Auto scales.')+' Uses current switches. Depth rounding and calibration can differ from gTILT exports.'+(holeConst(hole)===25000?' Verify sensitivity 25000 against the probe calibration.':'');
      try {
        if(qa) ({pages,csv}=siReview.audit(hole,hole.surveys[+pick.value],base,opt));
        else pages=siReview.profiles(hole,base,sets,opt,P(),layout.value==='rst');
      } catch(e) { d.say(e.message); }
      show();
    }
    layout.onchange=pick.onchange=refresh;
    d.q('#siZoom').onclick=()=>{ enlarged=!enlarged; d.q('#siZoom').textContent=enlarged?'Fit page':'Enlarge'; show(); };
    d.q('#siPrev').onclick=()=>{page--;show();}; d.q('#siNext').onclick=()=>{page++;show();};
    refresh();
  }
  function pdfDialog() {
    if (!hole) return;
    const dated = hole.surveys.some(s => surveyWhen(s)&&!s.excluded), hasT = hole.ranges.length > 0 && dated;
    const rows = [['tab24','DT table, 24-hour lookback',1,1,0],['rtab24','Resultant table, 24-hour lookback',0,0,0],['tabprev','DT table, latest increment',1,1,0],['rtabprev','Resultant table, latest increment',0,0,0],['records','Header, geology and survey subheaders (appendix)',0,0,0],['paircd','Cumulative A + B',0,0,1],['pairid','Incremental A + B',0,0,1],['pairap','Absolute position A + B',0,0,0],['rdt','Resultant DT',0,0,0],['cd', 'Cumulative + incremental displacement', 1, 1, 0], ['ap', 'Casing profile / absolute position (AP)', 1, 1, 0], ['dt', 'Displacement vs time (DT)', 1, 1, 1], ['sst', 'Shear strain vs time (SST)', 1, 1, 0], ['rate', 'Rate vs time', 1, 1, 0], ['res', 'Resultant displacement + azimuth', 0, 0, 0], ['xy', 'Plan view: movement direction', 0, 0, 0]];
    const timeK = k => TABLE_KEYS.includes(k) || k === 'rdt' || k === 'dt' || k === 'sst' || k === 'rate';
    const cell = (k, d, on) => { const dis = timeK(k) && !hasT; return `<td style="text-align:center"><input type="checkbox" data-k="${k}" data-d="${d}" ${on && !dis ? 'checked' : ''} ${dis ? 'disabled' : ''}></td>`; };
    const body = `<div class="info">gTILT Classic · Drag sections or use the arrows. Preview before printing. The optional appendix includes original field text. Review before sharing. Profiles use ticked surveys. Time plots and tables use all included dated surveys. Complete report includes 24-hour tables and the records appendix.</div>
      <div class="quick" style="margin-top:8px;gap:6px;flex-wrap:wrap" id="pdf_q"><b>Quick pick</b>${['Complete Classic report','Classic A+B profiles and DT','Standard report: A profile, A DT, B profile, B DT', 'Profiles only (A and B)', 'Everything (A, B, resultant, plan view)'].map((n, k) => `<button class="sm" data-pq="${esc(n)}">${['Complete report','Classic A+B','Profiles + displacement-time', 'Profiles only', 'Everything'][k]}</button>`).join('')}</div>
      <div class="quick" style="margin-top:8px;gap:8px;flex-wrap:wrap"><b>Layout</b><select id="pdf_pre"></select><button class="sm" id="pdf_save">Save as</button><button class="sm" id="pdf_update">Update layout</button><button class="sm" id="pdf_del">Delete</button></div>
      <table class="sumtbl" style="margin-top:8px"><tr><th>Section</th><th>Direction A</th><th>Direction B</th><th>Combined</th></tr>${rows.map(([k, t, a, b, def]) => `<tr><td>${t}</td>${a ? cell(k, 0, def) : '<td></td>'}${b ? cell(k, 1, def) : '<td></td>'}${!a ? cell(k, 2, def) : '<td></td>'}</tr>`).join('')}</table>
      <div class="hint" style="margin-top:6px"><span id="pdf_n"></span></div><div id="pdf_order" style="max-height:24vh;overflow:auto"></div>`;
    let sequence=pdfPresetAll()['Classic A+B profiles and DT'].slice();
    const curPicks = () => {
      const checked=d.qa('input[data-k]:checked').map(i=>i.dataset.k+':'+i.dataset.d);
      sequence=[...new Set(sequence.concat(checked))].filter(k=>checked.includes(k));
      return sequence.slice();
    };
    function build(){
      const picks=curPicks(),pages=[],missing=[],cache=new Map();
      for(const [k,axis] of orderFromPicks(picks)){
        const part=reportSheets(k,axis,cache);
        if(!part.length)missing.push(rows.find(row=>row[0]===k)[1]);
        pages.push(...part);
      }
      if(missing.length){d.say('Cannot draw '+[...new Set(missing)].join(', ')+'. Check surveys and ranges or remove these sections.');return []}
      if(!pages.length)d.say('Choose at least one section.');
      else d.say(pages.length+' pages ready.');
      return pages;
    }
    const d = dialog('Export plots to PDF', body, [{ label: 'Close' },
      { label:'Preview', onclick:()=>{const pages=build();if(pages.length)reportPreview(pages);return false} },
      ...pdfActions(build)]);

    const fillPre = sel => { const all = pdfPresetAll(); d.q('#pdf_pre').innerHTML = '<option value="">(choose a saved layout)</option>' + Object.keys(all).map(k => `<option ${k === sel ? 'selected' : ''}>${esc(k)}</option>`).join(''); };
    fillPre('');
    d.qa('[data-pq]').forEach(b => { b.onclick = () => { d.q('#pdf_pre').value = b.dataset.pq; d.q('#pdf_pre').onchange({ target: d.q('#pdf_pre') }); }; });
    d.q('#pdf_pre').onchange = e => { const p=pdfPresetAll()[e.target.value]; if(!Array.isArray(p))return; sequence=p.slice(); d.qa('input[data-k]').forEach(i => { i.checked = !i.disabled && p.includes(i.dataset.k + ':' + i.dataset.d); }); upd(); if(p.length!==curPicks().length)d.say('Missing dates or ranges. Some requested time sections are unavailable.'); };
    d.q('#pdf_save').onclick = async () => { const nm = ((await askText('Save page layout', 'Name for this page layout:', '', 'Save', true)) || '').trim(); if (!nm) return; if(!curPicks().length){d.say('Choose a section first.');return;} if(Object.hasOwn(PDF_BUILTIN,nm)){d.say('Choose a different name from the built-in layouts.');return;} if(Object.hasOwn(prefs.pdfPresets||{},nm)){d.say('Name already in use. Choose a new name or update the existing layout.');return;} prefs.pdfPresets = { ...(prefs.pdfPresets || {}), [nm]: curPicks() }; savePrefs(); fillPre(nm); upd(); d.say('Saved. It is also available in Batch PDF.'); };
    d.q('#pdf_update').onclick=async()=>{
      const name=d.q('#pdf_pre').value;
      if(!Object.hasOwn(prefs.pdfPresets||{},name)||Object.hasOwn(PDF_BUILTIN,name))return d.say('Select a custom layout to update.');
      const picks=curPicks();
      if(!picks.length)return d.say('Choose a section first.');
      if(!await askConfirm('Update layout','Replace '+name+' with the current section order?','Update'))return;
      prefs.pdfPresets[name]=picks;savePrefs();upd();d.say('Updated '+name+'.');
    };
    d.q('#pdf_del').onclick = async () => { const nm = d.q('#pdf_pre').value; if (!nm) return; if (PDF_BUILTIN[nm]) { d.say('Built-in layouts cannot be deleted.'); return; } if(!await askConfirm('Delete layout','Delete '+nm+' from this browser?','Delete'))return; const p = { ...(prefs.pdfPresets || {}) }; delete p[nm]; prefs.pdfPresets = p; savePrefs(); fillPre(''); upd(); };
    const upd = () => {
      const list=curPicks(),name=d.q('#pdf_pre').value;
      const custom=Object.hasOwn(prefs.pdfPresets||{},name)&&!Object.hasOwn(PDF_BUILTIN,name);
      d.q('#pdf_update').disabled=d.q('#pdf_del').disabled=!custom;
      d.say('');
      d.q('#pdf_n').textContent=list.length+' sections in print order'+(list.includes('records:2')?' · Appendix includes '+new Set([base,...selected()].filter(Boolean)).size+' survey records, including the baseline.':'');
      const box=d.q('#pdf_order');
      box.innerHTML=list.map((key,i)=>{
        const [k,c]=key.split(':'),title=rows.find(r=>r[0]===k)[1];
        return '<div draggable="true" data-section="'+i+'" style="cursor:grab;display:flex;align-items:center;gap:6px;padding:3px;border-bottom:1px solid #ddd"><b>'+(i+1)+'</b><span style="flex:1">'+esc(title)+(c==='2'?'':' · '+'AB'[c])+'</span>'+[-1,1].map(n=>'<button class="sm" data-move="'+i+','+n+'" aria-label="Move page '+(i+1)+(n<0?' up':' down')+'" '+(list[i+n]?'':'disabled')+'>'+(n<0?'↑':'↓')+'</button>').join('')+'</div>';
      }).join('');
      let moving=null;
      for(const row of d.qa('[data-section]')){
        row.ondragstart=e=>{moving=+row.dataset.section;e.dataTransfer.setData('text/plain',String(moving));};
        row.ondragover=e=>{if(moving!==null){e.preventDefault();row.style.outline='2px solid #21729c'}};
        row.ondragleave=()=>{row.style.outline=''};
        row.ondragend=()=>{moving=null;row.style.outline=''};
        row.ondrop=e=>{
          e.preventDefault();
          if(moving===null)return;
          sequence.splice(+row.dataset.section,0,sequence.splice(moving,1)[0]);
          upd();
        };
      }
      d.qa('[data-move]').forEach(b=>b.onclick=()=>{
        const [i,n]=b.dataset.move.split(',').map(Number);
        [sequence[i],sequence[i+n]]=[sequence[i+n],sequence[i]];
        upd();
      });
    };
    d.qa('input[data-k]').forEach(i => { i.onchange = upd; }); upd();
  }
  function savePng() {
    const svg = $('view').querySelector('svg'); if (!svg) return;
    const w = +svg.getAttribute('width'), h = +svg.getAttribute('height'), img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2); x.drawImage(img, 0, 0); c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${holeName(hole)}_${ptype}${ptype === 'res' ? '' : 'AB'[dir]}.png`; a.click(); }); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  }
  const reportDialog = (title, text, fname) => dialog(title, `<pre class="rep">${esc(text)}</pre>`, [{ label: 'Close' }, { label: 'Download .txt', primary: true, onclick: () => { download(fname, text, 'text/plain'); return false; } }]);

  /* ---------- SAA import dialog (unchanged behaviour) ---------- */
  function pickSaa(Pp, name) {
    return new Promise(resolve => {
      const modal = $('modal'), list = $('saaList'), ds = Pp.datasets;
      if (modal.classList.contains('show')) { modal.classList.remove('mini'); modal.querySelector('.dlg').classList.remove('saa-min'); $('saaMin').textContent = '_'; notify(`Finish or cancel the open SAA selection before importing ${name}.`); resolve(null); return; }
      const ok = ds.map((d, i) => d.ok ? i : -1).filter(i => i >= 0).sort((a, b) => ds[a].stamp < ds[b].stamp ? -1 : ds[a].stamp > ds[b].stamp ? 1 : a - b);   // time order, so Latest / day / week / every nth work on unsorted files
      let sel = new Set(ok);
      $('saaProject').checked=false;
      const okSt = (ok.length ? ok.map(i => ds[i].stamp) : ds.map(d=>d.stamp)).sort();
      $('saaInfo').textContent=name+' · '+atlasSummary(Pp)+' · '+(Pp.npoints-1)+' segments. Review held frames before reporting. Only readable frames enter plots. Save a project for full precision.';
      $('saaL').value=Pp.segMm; $('saaL').readOnly=true;
      $('saaOrder').innerHTML=atlasOptions(Pp);
      $('saaAudit').onclick=()=>atlasAudit(Pp);
      $('saaFrom').value = okSt[0].slice(0, 10); $('saaTo').value = okSt[okSt.length - 1].slice(0, 10);
      const count = () => {
        const selected=ok.filter(i=>sel.has(i));
        $('saaCount').textContent = sel.size+' of '+Pp.nOk+' selected';
        $('saaSpan').textContent = selected.length ? 'Initial baseline '+ds[selected[0]].stamp+
          ' · Last survey '+ds[selected.at(-1)].stamp+' · '+(ds.length-Pp.nOk)+' held for review. Save as .opentilt to retain coordinates and seconds.' : 'No surveys selected.';
      };
      const size=ds.length>1500?250:ds.length;
      let offset=0;
      $('saaPages').hidden=ds.length<=size;
      const page=()=>{
        $('saaPrev').disabled=offset===0;
        $('saaNext').disabled=offset+size>=ds.length;
        $('saaPage').textContent=(offset+1)+'–'+Math.min(ds.length,offset+size)+' of '+ds.length;
        list.innerHTML=ds.slice(offset,offset+size).map((d,j)=>{
          const i=offset+j;
          return `<div class="row${d.ok ? '' : ' bad'}"><input type="checkbox" data-i="${i}" id="sq${i}" ${d.ok ? (sel.has(i)?'checked':'') : 'disabled'}><label for="sq${i}">${i+1}. ${esc(d.stamp)}${d.ok?'':' - '+esc(d.why)+' (skipped)'}</label></div>`;
        }).join('');
        list.scrollTop=0;
      };
      $('saaPrev').onclick=()=>{offset-=size;page();};
      $('saaNext').onclick=()=>{offset+=size;page();};
      page();
      const apply = () => { list.querySelectorAll('input').forEach(b=>{b.checked=sel.has(+b.dataset.i);}); count(); };
      list.onchange = e => { const i = +e.target.dataset.i; e.target.checked ? sel.add(i) : sel.delete(i); count(); };
      const firstOf = keyFn => { const seen = new Set(), out = []; for (const i of ok) { const k = keyFn(ds[i]); if (!seen.has(k)) { seen.add(k); out.push(i); } } return new Set(out); };
      const quick = {
        all: () => new Set(ok), none: () => new Set(), latest: () => new Set([ok[ok.length - 1]]),
        day: () => firstOf(d => d.stamp.slice(0, 10)),
        week: () => firstOf(d => Math.floor((Date.UTC(d.parts[0], d.parts[1] - 1, d.parts[2]) / 86400000 + 3) / 7)),
        nth: () => { const n = Math.max(1, parseInt($('saaNth').value, 10) || 1); return new Set(ok.filter((_, k) => k % n === 0 || k === ok.length - 1)); },
        range: () => { const a = $('saaFrom').value, b = $('saaTo').value; return new Set(ok.filter(i => { const d = ds[i].stamp.slice(0, 10); return (!a || d >= a) && (!b || d <= b); })); }
      };
      modal.querySelectorAll('[data-q]').forEach(btn => { btn.disabled=!Pp.nOk; btn.onclick = () => { sel = quick[btn.dataset.q](); apply(); }; });
        { const md = modal.querySelector('.dlg'), mb = $('saaMin'); md.classList.remove('saa-min'); modal.classList.remove('mini'); mb.textContent = '_'; mb.onclick = () => { const on = md.classList.toggle('saa-min'); modal.classList.toggle('mini', on); mb.textContent = on ? 'Restore' : '_'; if (!on) md.focus(); mb.title = on ? 'Restore the SAA selection window' : 'Minimize this selection window'; }; }
      const close = result => { modal.classList.remove('show', 'mini'); modal.querySelector('.dlg').classList.remove('saa-min'); modal.onkeydown = null; resolve(result); };
      $('saaCancel').onclick = () => close(null);
      modal.onkeydown = e => { if (e.key === 'Escape') close(null); };
      $('saaOk').onclick = () => {
        const seg = parseFloat($('saaL').value);
        if (!(seg >= 50 && seg <= 5000)) { notify('Segment length should be between 50 and 5000 mm.'); return; }
        if (Math.abs(seg - Pp.segMm) > Pp.segMm * 0.02) { notify(`Entered ${seg} mm differs from validated source spacing ${Pp.segMm} mm. Import cancelled to prevent incorrect depths.`); return; }
          if (!sel.size || !Pp.nOk) { notify('Tick at least one dataset.'); return; }
        const idx = [...sel].sort((a, b) => ds[a].stamp < ds[b].stamp ? -1 : ds[a].stamp > ds[b].stamp ? 1 : a - b);
        const mode=$('saaOrder').value;
        if(!mode){notify('Choose an orientation first.');return;}
        close({idx,mode,save:$('saaProject').checked});
      };
      count(); modal.classList.add('show'); modal.querySelector('.dlg').focus();
    });
  }
  function atlasSummary(p) {
    const stamps=p.datasets.filter(d=>d.parts).map(d=>d.stamp).sort();
    const accepted=p.datasets.filter(d=>d.ok).map(d=>d.stamp).sort();
    const flags=p.datasets.filter(d=>d.violations?.length);
    const counts=new Map();
    for(const d of flags)for(const v of d.violations)counts.set(v.segment,(counts.get(v.segment)||0)+1);
    const common=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([s,n])=>'segment '+s+' in '+n+(n===1?' survey':' surveys')).join(', ');
    const close=p.datasets.filter(d=>d.nearLimit?.length).length;
    const adjustment=p.adjustment==='unknown'&&p.declaredAdjustment?p.declaredAdjustment+' (settings only)':p.adjustment;
    return (p.format==='vdv'?'VDV export · ':p.orientationVerified?'FAR 0° settings · ':'Orientation unverified. Confirm the reference end and azimuth before choosing a mapping. ')+p.nOk+' / '+p.datasets.length+' readable · '+flags.length+(flags.length===1?' geometry hold':' geometry holds')+' · adjustment '+adjustment+
      ' · latest source '+stamps.at(-1)+' · latest usable '+(accepted.at(-1)||'none')+
      (common?' · Most frequent holds from reference end — '+common+'.':'')+
      (close?' Near the length limit in '+close+(close===1?' survey.':' surveys.')+' See Review CSV.':'');
  }
  function atlasHolds(h) {
    const held=h.atlasReview||[];
    if(!held.length)return '';
    const latest=held.filter(d=>d.parts).map(d=>d.stamp).sort().at(-1);
    return ' · '+held.length+' held for review'+(latest?' · latest held '+latest:'');
  }
  function atlasOptions(p) {
    return (atlasProfile(p)&&!p.orientationVerified&&p.format!=='vdv'?'<option value="">Confirm orientation first</option>':'')+(atlasProfile(p)?'<option value="GT500">gTILT Classic · FAR, 500 mm, +X / −Y</option>':'<option value="">Choose mapping (unverified)</option>')+
      (p.format==='vdv'?'':'<option value="base">Legacy base first · +X / +Y</option><option value="top">Legacy top first · +X / +Y</option>');
  }
  function atlasAudit(p,plan) {
    const conflict=new Set(plan?.conflicts), duplicate=new Set(plan?.duplicates);
    const lines=['time,adjustment,status,segment_lengths_mm,source_line,comparison_baseline,above_0.01_mm_peak,near_limit_segment_mm,peak_axis,depth_m,stored_mm,incoming_mm,face_changes_axis_depth_m_stored_0_180_to_incoming_0_180'];
    const lengths=values=>(values||[]).map(v=>v.segment+'@'+v.mm.toFixed(6)).join('|');
    const fmt=n=>Number.isFinite(n)?n.toFixed(6):'';
    p.datasets.forEach((d,i)=>{
      const why=plan?.ambiguous.has(d.stamp)?'multiple stored surveys with this timestamp':plan?.countOnly.has(i)?'GTL-only conflict within one count':conflict.has(i)?'conflict':duplicate.has(i)?'duplicate':d.ok?'eligible':d.why;
      const peak=plan?.rounding?.peaks.get(i);
      const changes=plan?.faceChanges.get(i)||d.faceChanges||[];
      const faces=changes.map(r=>r.axis+'@'+r.depth+' '+r.stored.join('/')+' to '+r.incoming.join('/')).join('|');
      lines.push([d.parts?d.stamp:'invalid',d.adjustment||p.adjustment,why.replace(/[^a-z0-9 .()-]/gi,''),lengths(d.violations),d.sourceLine||'',
        plan?.rounding?.baseline||'',fmt(plan?.rounding?.flags.get(i)),lengths(d.nearLimit),peak?.axis,peak?.depth,fmt(peak?.stored),fmt(peak?.incoming),faces].join(','));
    });
    download('SAAV-review.csv',lines.join('\r\n'),'text/csv');
  }
  async function importSaa(text,name,files=[]) {
    const h0=hole, p=await readArrayFile(text,name,files);
    const choice=await pickSaa(p,name);
    if(!choice)return null;
    if(hole!==h0)throw Error('Active log changed. Reopen the import.');
    const mode=choice.mode;
    let target=h0;
    if(target) {
      try { atlasPlan(target,p,name,mode); }
      catch(e) {
        if(!await askConfirm('Open as a separate log?',e.message,'Open separately'))return null;
        target=null;
      }
    }
    const created=!target;
    if(!target)target=atlasLog(name,p,mode);
    if(created&&atlas500(target))target.dtPrecision='classic';
    const plan=atlasPlan(target,p,name,mode);
    const added=applyAtlas(target,p,name,mode,choice.idx);
    if(created&&added.length)addLog(target,fileStem(name)+'.gtl',false);
    return {added,created,save:choice.save,notes:[atlasSummary(p),plan.duplicates.length+' already present · '+plan.conflicts.length+' conflicting or minute-only matches skipped. Save project for XYZ, seconds and review data.']};
  }

  /* ---------- field-file intake: match each new .rpp / .csv / SAA .dat to its borehole, check, update all logs ---------- */
  async function intakeFiles(files, notes0) {
    stash(); intakeCtx = pendingCtx; pendingCtx = null; const notes = notes0 || [], items = [];
    for (const f of files) {
      if(atlasSidecars.includes(f.name.toLowerCase()))continue;
      try {
        const text = bytesToText(new Uint8Array(await f.arrayBuffer())), lower = f.name.toLowerCase();
        if (looksLikeVdv(text) || looksLikeRawSaa(text) || looksLikeAtlas3(text)) { const Pp = await readArrayFile(text,f.name,files); items.push({ mode:Pp.orientationVerified||Pp.format==='vdv'?atlasProfile(Pp):'', f, name: f.name, kind: 'saa', Pp, n: Pp.npoints - 1, serial: saaSerialOf(f.name) }); }
        else if (lower.endsWith('.dat') || lower.endsWith('.txt')) notes.push(`${f.name}: not a recognised SAA file, skipped.`);
        else { const imp = lower.endsWith('.rpp') ? readRpp(text) : readRstCsv(text); items.push({ f, name: f.name, kind: lower.endsWith('.rpp') ? 'rpp' : 'csv', imp, n: imp.data.length, holeId: imp.holeId, dt: `${imp.date} ${imp.time}`.trim() }); }
      } catch (e) { notes.push(`${f.name}: ${e.message}`); }
    }
    if (!items.length) { if (notes.length) banner(notes); return; }
    prefs.aliases = prefs.aliases || {};
    const cands = logs.map((L, i) => ({ i, name: holeName(L.hole), stem: L.fileName.replace(/\.[^.]+$/, ''), n: holeN(L.hole), serials: L.hole.surveys.map(s => (s.head[5] || '').trim()).filter(Boolean), srcs: importSources(L.hole) }));
    items.forEach(it => { const m = matchField({ name: it.name, kind: it.kind, holeId: it.holeId, serial: it.serial, n: it.n }, cands, prefs.aliases); it.t = m.i >= 0 ? String(m.i) : 'skip'; it.how = m.how; it.auto = m.i >= 0; it.amb = m.amb; });
    // Prefer CSV for the same borehole and survey time. Keep legacy files selectable.
    const csvKey = it => (it.t === 'new' ? 'new:' + it.csvName : it.t) + '|' + fieldStamp(it.dt)?.join(' ');
    items.sort((a,b) => Number(b.kind === 'csv') - Number(a.kind === 'csv'));
    for (const it of items) {
      if (it.kind === 'csv') {
        it.csvName = it.holeId || fileStem(it.name);
        if (!logs.length) it.t = 'new';
      }
      if (it.kind === 'rpp' && items.some(x => x.kind === 'csv' && x.t === it.t && x.dt === it.dt)) {
        it.t = 'skip'; it.auto = false; it.csvPreferred = true;
      }
    }
    let saaMode = 'all', saaFrom='', saaTo='';
    const tgt = it => (/^\d+$/.test(it.t) ? logs[+it.t] : null);
    const saaPlan=it=>atlasPlan(tgt(it)?.hole,it.Pp,it.name,it.mode,tgt(it)?.base?.atlas?.stamp);
    const selection=(it,plan)=>atlasSelection(tgt(it)?.hole,it.Pp,plan,saaMode,saaFrom,saaTo);

        const status = it => {
      if(it.kind==='saa' && it.t!=='skip'){
        if(it.t==='new' && logs.some(l=>l.fileName===fileStem(it.name)+'.gtl'))return ['Select the open log for this file','warn',false];
        try {
          const plan=saaPlan(it), slice=selection(it,plan), k=slice.indices.length, target=tgt(it)?.hole;
          const pending=target?atlasPending(target,it.Pp,it.name,plan).length:0;
          const round=plan.rounding;
          const details=[
            slice.cutoff?'Stored through '+slice.cutoff+'. '+slice.newer+' later, '+slice.backfill+' backfill. Baseline retained.':'',
            k?'Selected '+slice.first+' to '+slice.last+'.':'',
            slice.omitted?slice.omitted+' new outside selection.':'',
            pending?pending+(pending===1?' new review record.':' new review records.')+' Apply to retain in project.':'',
            plan.countOnly.size?plan.countOnly.size+' GTL-only conflicts within one count. Reopen the original project.':'',
            round?'Classic comparison of '+round.count+' overlapping surveys from '+round.baseline+(round.fallback?' (first shared survey)':' (selected baseline)')+'. Peak A/B or resultant difference '+round.peak.toFixed(5)+' mm. '+round.flags.size+' above 0.01 mm. Largest A/B difference across all shared baselines '+round.span.toFixed(3)+' mm.':'',
            round?.span>0.01?'Review '+round.worst.axis+' at '+round.worst.depth+' m between '+round.worst.times.join(' and ')+'.':'',
            round?.flags.size||plan.countOnly.size?'Review CSV shows both values. Stored readings are unchanged.':''
          ].filter(Boolean).join(' ');
          const info=k+' new · '+plan.duplicates.length+' duplicates · '+plan.conflicts.length+(plan.conflicts.length===1?' conflict held. ':' conflicts held. ')+details;
          const warn=!k||plan.conflicts.length||it.Pp.nOk!==it.Pp.datasets.length||round?.flags.size||round?.span>0.01;
          return [info,warn?'warn':'ok',!!k||!!pending];
        } catch(e){return [e.message,'bad',false];}
      }
      if (it.t === 'skip' && it.csvPreferred) return ['CSV selected for this survey. Legacy RPP skipped.', 'warn', false];
      if (it.kind === 'csv' && it.t === 'new') {
        if (!fieldStamp(it.dt)) return ['Check date and time', 'bad', false];
        if (logs.some(L => holeName(L.hole) === it.csvName)) return ['Select the existing log for this ID', 'bad', false];
        try { newMetricCsvLog(it.imp,it.csvName); } catch(e) { return [e.message,'bad',false]; }
        return [it.csvName + ' · ' + it.n + ' readings · first mark ' + it.imp.depths[0] + ' m · interval 0.5 m · sensitivity 12,500 · verify casing offset (default 0 m)', 'warn', true];
      }
      if (it.t === 'skip') return ['Not matched: choose a hole or skip', 'bad', false];
      if (it.t === 'new') return ['Only SAA files can create a new hole', 'bad', false];
      const L = tgt(it), h = L.hole, how = it.auto ? ` · matched by ${it.how}${it.amb ? ' (check)' : ''}` : '';

      const stamp=fieldStamp(it.dt);
      if (!stamp) return ['Check date and time (MMDDYYYY HHMM)', 'bad', false];
      const [date,time]=stamp;
      if(it.kind==='rpp'&&isSaaHole(h))return ['Choose an SI log for RPP readings','bad',false];
      if (it.kind === 'csv' && (holeUnits(h) !== 'M' || isSaaHole(h) || Math.abs(it.imp.interval - holeInterval(h)) > 1e-6)) return ['Check SI log type, units and interval', 'bad', false];
      if (it.kind === 'csv' && Math.abs(it.imp.depths[0]-firstReading(h)) > 1e-6) return ['First cable mark differs. Review Main header.', 'bad', false];
      const extra = it.n - holeN(h);
      if (extra < 0 || extra > 4 || (extra && it.kind === 'rpp')) return [`${it.n} readings, hole needs ${holeN(h)}`, 'bad', false];
      if (hasStamp(h, date, time)) return ['Start time already exists. Compare readings before importing.', 'warn', false];
      if (reviewSensitivity(h)) {
        if (holeInterval(h)!==0.5 || (it.kind==='rpp' && it.imp.instrumentConstant!==25000))
          return ['Unsupported sensitivity combination. Verify spacing and instrument constant.', 'bad', false];
        if (!it.imp.countMode) return ['25,000 sensitivity. Check probe and stored counts. Choose a scale to include this survey.', 'warn', false];
        return ['25,000 sensitivity. Check scale against a known survey.' + (extra ? ' Extra bottom readings: '+extra : '') + how, 'warn', true];
      }
      if (extra) return [`New reading · bottom ${extra} extra reading${extra > 1 ? 's' : ''} left out (hole has ${holeN(h)}, as GTILT does)` + how, 'warn', true];
      return ['New reading' + how, 'ok', true];
    };
    const optsHtml = it => `<option value="skip">(skip)</option>` + (it.kind === 'saa' ? '<option value="new">＋ New hole from this file</option>' : '') + logs.map((L, i) => `<option value="${i}">${esc(holeName(L.hole))}</option>`).join('');
    const rowHtml = (it, k) => `<tr data-k="${k}"><td>${esc(it.name)}</td><td>${it.kind.toUpperCase()}${it.holeId ? ' · ' + esc(it.holeId) : ''}</td><td><select data-sel>${optsHtml(it)}</select>${it.imp ? countSelect(it.imp) : ''}</td><td>${it.kind === 'saa' ? `<span class="hint">${esc(atlasSummary(it.Pp))}</span><select data-map>${atlasOptions(it.Pp)}</select><button data-audit>Review CSV</button><span></span>` : `<input class="dt" data-dt value="${esc(it.dt)}">`}</td><td data-st></td></tr>`;
    const hasSaa = items.some(i => i.kind === 'saa');
    const d = dialog('Update logs from field files', `<div class="info">${items.length} file(s) read, ${logs.length} log(s) open. Each file was matched to a borehole by the hole ID inside it, its file name, an SAA serial number, or a mapping you confirmed earlier. Check the table, fix anything wrong, then press Apply. Your original files are not changed; updated logs are saved afterwards.</div>
      ${hasSaa ? `<div class="quick" style="margin:6px 0">SAA files with many datasets: <select id="ik_mode" data-def="${saaMode}"><option value="all">import every new dataset</option><option value="append">only after last stored survey</option><option value="day">one per day</option><option value="latest">latest only</option></select>
        <label>From <input type="date" id="ik_from"></label> <label>Through <input type="date" id="ik_to"></label>
        <small>Dates include both days. Holds and conflicts are retained for the whole file.</small></div>` : ''}
      <table class="sumtbl intk"><tr><th>File</th><th>Type · ID in file</th><th>Borehole</th><th>Date / time</th><th>Status</th></tr>${items.map(rowHtml).join('')}</table>`,
      [{ label: 'Apply', primary: true, onclick: dlg => { apply(dlg); return false; } }, { label: 'Cancel' }], { wide: true });
    const refresh = () => { d.qa('tr[data-k]').forEach(tr => { const it = items[+tr.dataset.k], [txt, cls, ok] = status(it); it.ok = ok; tr.querySelector('[data-sel]').value = it.t;
      const mapping=tr.querySelector('[data-map]'); if(mapping){mapping.value=it.mode;mapping.onchange=()=>{it.mode=mapping.value;refresh();};tr.querySelector('[data-audit]').onclick=()=>{let plan;try{plan=saaPlan(it);}catch{}atlasAudit(it.Pp,plan);};}
      const choice=tr.querySelector('[data-count]');
      if(choice) {
        choice.hidden=!(tgt(it) && reviewSensitivity(tgt(it).hole));
        choice.value=it.imp.countMode||'';
        choice.onchange=()=>{it.imp.countMode=choice.value;refresh();};
      }
      const c = tr.querySelector('[data-st]'); c.textContent = txt; c.className = 'st-' + cls; }); const n = items.filter(i => i.ok).length; d.say(`${n} of ${items.length} file(s) will be applied.`); };
    d.qa('tr[data-k]').forEach(tr => { const it = items[+tr.dataset.k]; tr.querySelector('[data-sel]').onchange = e => { it.t = e.target.value; it.auto = false; if(it.imp) delete it.imp.countMode; refresh(); }; const di = tr.querySelector('[data-dt]'); if (di) di.oninput = e => { it.dt = e.target.value; refresh(); }; });
    if(hasSaa) {
      d.q('#ik_from').onchange=e=>{saaFrom=e.target.value;refresh();};
      d.q('#ik_to').onchange=e=>{saaTo=e.target.value;refresh();};
    }
    const mm = d.q('#ik_mode'); if (mm) mm.value = saaMode; if (mm) mm.onchange = () => { saaMode = mm.value; refresh(); };
    refresh();
    function apply(dlg) {
      const todo = items.filter(i => i.ok); if (!todo.length) { dlg.say('Nothing to apply.'); return; }
      const seen = new Set();
      for (const it of todo.filter(x => x.kind !== 'saa')) {
        const key = csvKey(it);
        if (seen.has(key)) { dlg.say('Duplicate hole and time. Select only one source for each survey.'); return; }
        seen.add(key);
      }
      const incoming=new Map();
      for(const it of todo.filter(x=>x.kind==='saa')) {
        const id=it.t==='new'?'new:'+fileStem(it.name):it.t;
        // Freeze append cutoffs before any file in the batch modifies a log.
        it.chosen=selection(it,saaPlan(it)).indices;
        for(const index of it.chosen){
          const row=it.Pp.datasets[index], key=id+'|'+row.stamp, prior=incoming.get(key);
          if(prior && (prior.mode!==it.mode || !sameAtlas(prior.row,row))){
            dlg.say('Conflicting array files at '+row.stamp+'. Select one source before applying.');
            return;
          }
          incoming.set(key,{mode:it.mode,row});
        }
      }
      if (intakeCtx) intakeCtx.applied = todo.map(i => i.f);
      const touched = new Map(), errs = [], before = new Map(), aliasBefore = cl(prefs.aliases || {}), nBefore = logs.length;
      for (const it of todo) {
        try {
          let L = tgt(it), made = false;
          if (it.t === 'new' && it.kind === 'csv') L = logs.slice(nBefore).find(log => holeName(log.hole) === it.csvName);
          if(it.t==='new' && it.kind==='saa') L=logs.slice(nBefore).find(log=>log.fileName===fileStem(it.name)+'.gtl');
          if (it.t === 'new' && !L) { const h = it.kind === 'csv' ? newMetricCsvLog(it.imp,it.csvName) : atlasLog(it.name,it.Pp,it.mode); if(atlas500(h))h.dtPrecision="classic"; logs.push({ hole: h, base: initialSurvey(h), checked: new Set(), dirty: true, fileName: (it.csvName || fileStem(it.name)) + '.gtl', view: { scales: viewFromFile(h), depth: null }, ghosts: [], corrSet: null, spiralOn: false, env: null }); L = logs[logs.length - 1]; it.t = String(logs.length - 1); made = true; }
          if (it.t === 'new' && L) { made = true; it.t = String(logs.indexOf(L)); }
          if (!made && !before.has(L)) before.set(L, { hole: cl(L.hole), base: L.hole.surveys.indexOf(L.base), checked: L.hole.surveys.map((x, i) => (L.checked.has(x) ? i : -1)).filter(i => i >= 0), dirty: L.dirty });
          const added = [], oldReviews=L.hole.atlasReview?.length||0;
          if (it.kind === 'saa') {
            const idx=saaMode==='day'?selection(it,saaPlan(it)).indices:it.chosen;
            added.push(...applyAtlas(L.hole,it.Pp,it.name,it.mode,idx));
            if(it.Pp.nOk!==it.Pp.datasets.length)errs.push(atlasSummary(it.Pp));

          } else { added.push(addImported(L.hole, it.imp, ...fieldStamp(it.dt), it.name)); it.imp.warnings.forEach(w => errs.push(it.name + ': ' + w)); }
          const reviews=(L.hole.atlasReview?.length||0)-oldReviews;
          if (!added.length && !reviews) continue;
          if(reviews)errs.push(reviews+(reviews===1?' new review record.':' new review records.')+' Save the .opentilt project to keep review data.');
          L.dirty = true; L.checked = new Set([...L.checked, ...thin(added, 20)]); sortSurveys(L.hole); if (made && !L.base) L.base = L.hole.surveys[0];
          const rec = touched.get(L) || { L, n: 0, files: [] }; rec.n += added.length; rec.files.push(it.name); touched.set(L, rec);
          const nm = holeName(L.hole); if (!it.auto || !/hole ID|remembered/.test(it.how || '')) { const key = it.kind === 'saa' && it.serial ? 'saa' + it.serial : normId(fileStem(it.name)); prefs.aliases[key] = nm; }
        } catch (e) { errs.push(`${it.name}: ${e.message}`); }
      }
      lastBatch = { before, aliases: aliasBefore, nBefore, created: logs.slice(nBefore), files: todo.length, added: [...touched.values()].reduce((a, r) => a + r.n, 0), at: Date.now() };
      savePrefs0(); ver++; dlg.close();
      if (!logs.length) { banner(errs); return; }
      const k = li < 0 ? logs.length - 1 : li; li = -1; activate(k);
      intakeResult([...touched.values()], errs);
    }
  }
  let lastBatch = null;
  async function undoBatch(dlg) {
    const B = lastBatch; if (!B) { notify('There is no field-data update to undo in this session.'); return; }
    if (!(await askConfirm('Undo the last field-data update?', `This puts ${B.before.size} log(s) back as they were before the update (${B.added} survey(s) removed)${B.created.length ? ' and closes ' + B.created.length + ' new hole(s) it created' : ''}. Changes you made to those logs since then are lost.`, 'Undo update', true))) return;
    stash(); const act = li >= 0 ? logs[li] : null;
    for (const [L, b] of B.before) { if (!logs.includes(L)) continue; L.hole = cl(b.hole); L.base = L.hole.surveys[b.base] || L.hole.surveys[0]; L.checked = new Set(b.checked.map(i => L.hole.surveys[i]).filter(Boolean)); L.dirty = b.dirty; L.hist = null; L._st = null; L.ghosts = []; L.corrSet = null; }
    logs = logs.filter(L => !B.created.includes(L)); prefs.aliases = B.aliases; savePrefs0(); lastBatch = null;
    li = -1; ver++; qaCache = new WeakMap(); sumCache = null; if (logs.length) activate(Math.max(0, Math.min(logs.indexOf(act), logs.length - 1))); else { hole = null; renderTabs(); render(); }
    if (dlg) dlg.close(); $('status').textContent = 'The field-data update was undone.';
  }
  function intakeResult(recs, errs) {
    const rows = recs.map(r => { const L = r.L; applyReviews(L.hole); let S = null; try { S = summarize(L.hole, L.base, optFor(L.hole), azFor(L.hole), Date.now()); } catch (e) {} return { r, L, S, lv: S ? S.qa.level : 0 }; }).sort((a, b) => b.lv - a.lv);
    const f1v = v => (isFinite(v) ? v.toFixed(1) : 'n/a'), bad = qaMode() === 'off' ? 0 : rows.filter(x => x.lv > 0 && qaShow(x.lv)).length;
    const body = `<div class="info">${recs.length} log(s) updated, ${recs.reduce((s, r) => s + r.n, 0)} new survey(s). ${bad ? `<b style="color:#b3261e">${bad} need a look</b> (QA flagged the latest survey): they are listed first.` : 'No QA flags on the latest surveys.'} Logs are changed in memory only: save them below.</div>
      <table class="sumtbl"><tr><th>Borehole</th><th>New</th><th>Latest</th><th>QA</th><th>Candidate zone</th><th>Net (mm)</th><th>Recent rate (mm/yr)</th><th></th></tr>${rows.map((x, k) => { const S = x.S, m = S && S.main, r90 = m && (m.rates[90] || m.rates.long); return `<tr><td>${esc(holeName(x.L.hole))}</td><td class="n">${x.r.n}</td><td>${S ? esc(surveyShort(S.latest)) : 'n/a'}</td><td>${S ? (qaShow(x.lv) ? `<span class="dot ${['g', 'y', 'r'][x.lv]}"></span>${esc(S.qa.label)}` : '–') : 'n/a'}</td><td>${S && S.zone ? f1v(S.zone.lo) + '–' + f1v(S.zone.hi) + ' m' : 'none'}</td><td class="n">${m ? f1v(m.net) : 'n/a'}</td><td class="n">${r90 ? f1v(r90.rate) : 'n/a'}</td><td><button class="sm" data-open="${logs.indexOf(x.L)}">Open</button></td></tr>`; }).join('')}</table>
      ${errs.length ? `<div class="badc" style="margin-top:6px">${errs.map(esc).join('<br>')}</div>` : ''}`;
    const nameOf = L => (/\.gtl$/i.test(L.fileName) ? L.fileName : L.fileName + '.gtl'), bytesOf = L => textToBytes(gtlText(L.hole, L.base, L.view)), clean = () => { recs.forEach(r => { r.L.dirty = !!r.L.hole.atlasMode; }); stash(); dirty = li >= 0 ? logs[li].dirty : false; renderTabs(); status(); };
    const dd = dialog('Update complete', body, [
      ...(recs.some(r=>isSaaHole(r.L.hole)) ? [{label:'Save project (.opentilt)',onclick:()=>{saveProject();return false;}}] : []),
      { label: 'Save updated .gtl files (ZIP)', onclick: () => { stash(); if (!permitGtlExport(recs.map(r=>r.L.hole))) return false; const z = zipStore(recs.map(r => ({ name: nameOf(r.L), bytes: bytesOf(r.L) }))); download('openTILT_updated_logs_' + new Date().toISOString().slice(0, 10) + '.zip', z, 'application/zip'); clean(); dd.say('ZIP downloaded: unzip it over your logs folder.'); return false; } },
      { label: 'Undo this update', onclick: () => { undoBatch(dd); return false; } },
      { label: 'Update report (CSV)', onclick: () => { download('openTILT_update_report.csv', ['Borehole,New readings,Files,Latest,QA,Candidate zone,Net mm,Recent rate mm/yr'].concat(rows.map(x => { const S = x.S, m = S && S.main, r90 = m && (m.rates[90] || m.rates.long); return [holeName(x.L.hole), x.r.n, x.r.files.join(' + '), S ? surveyShort(S.latest) : '', S ? S.qa.label : '', S && S.zone ? f1v(S.zone.lo) + '-' + f1v(S.zone.hi) + ' m' : '', m ? f1v(m.net) : '', r90 ? f1v(r90.rate) : ''].map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','); })).join('\n'), 'text/csv'); return false; } },
      { label: 'Close', primary: !(intakeCtx && (links.logs || recs.some(r => r.L.handle))) }], { wide: true });
    dd.qa('[data-open]').forEach(b => { b.onclick = () => { dd.close(); activate(+b.dataset.open); }; });
    if (errs.length) banner(errs);
  }
  async function importFiles(files) {
    let saveAfterImport=false;
    const added = [], notes = [];
    for (const f of files) {
      if(atlasSidecars.includes(f.name.toLowerCase()))continue;
      try {
        const text = bytesToText(new Uint8Array(await f.arrayBuffer())), lower = f.name.toLowerCase();
        if (looksLikeVdv(text) || looksLikeRawSaa(text) || looksLikeAtlas3(text)) { const r = await importSaa(text, f.name,files); if (r) { added.push(...r.added); notes.push(...r.notes); if(r.save&&r.added.length)saveAfterImport=true; } continue; }
        if (lower.endsWith('.dat') || lower.endsWith('.txt')) throw new Error('Not a recognised SAA file. openTILT reads processed Measurand gTILT-template and VDV-template .dat files.');
        const imp = lower.endsWith('.rpp') ? readRpp(text) : readRstCsv(text);
        if (!hole) { notes.push(`${f.name} is an RST field file${imp.holeId ? ` for hole ${imp.holeId}` : ''}. Open that hole's .gtl log first, then add the file with Open / Update. (SAA .dat files can be imported without a log.)`); continue; }
        if (reviewSensitivity(hole)) {
          imp.countMode=await new Promise(resolve=>{
            const choice=dialog('Review sensitivity 25,000','<p>'+esc(f.name)+' · Verify the probe and historical counts before selecting a scale. Existing readings are unchanged.</p>'+countSelect(imp),
              [{label:'Skip'}, {label:'Continue',primary:true,onclick:d=>{const mode=d.q('[data-count]').value;if(!mode){d.say('Select a scale or skip.');return false;}resolve(mode);}}],{onclose:()=>resolve('')});
            choice.q('[data-count]').hidden=false;
          });
          if(!imp.countMode) continue;
        }
        const ans = await askText('Survey date and time', `${esc(f.name)}: survey date and time as MMDDYYYY HHMM (taken from the file; correct it if it is not the field date).`, `${imp.date} ${imp.time}`.trim(), 'Import', true);
        if (ans === null) continue;
        const stamp=fieldStamp(ans);
        if (!stamp) { notes.push('Invalid date or start time. Skipped '+f.name); continue; }
        const [date,time]=stamp;
        added.push(addImported(hole, imp, date, time, f.name)); imp.warnings.forEach(w => notes.push(f.name + ': ' + w));
      } catch (e) { notes.push(`Could not import ${f.name}: ${e.message}`); }
    }
    if (added.length) {
      // GTILT-style default for imports: show the new sets (the last one becomes the red latest set)
      checked = new Set([...checked, ...thin(added, 20)]); dirty = true; ver++; record(); renderList(); render();
      notes.unshift(`Imported ${added.length} set(s); ${selected().length} of ${hole.surveys.length} are ticked for plotting. Save a project to retain full SAAV timestamps and coordinates.`);
    }
    banner(notes);
    if(saveAfterImport)saveProject();
  }
  async function openFile(f,quiet) {
    const text=bytesToText(new Uint8Array(await f.arrayBuffer()));
    let h;
    try{h=readGtl(text);}catch(e){lastLoadErr=e.message;return false;}
    if(!isSaaHole(h)&&holeUnits(h)==='M'&&holeConst(h)===12500&&holeInterval(h)===0.25){
      h.nativeAtlas500=await askConfirm('Confirm native ShapeArray geometry',
        f.name+' has a 0.25 m header value. Confirm only if gTILT shows a 500 mm ShapeArray with first reading at 0.25 m. Cancel keeps the existing SI interpretation.','Use 500 mm array');
      if(h.nativeAtlas500 && initialSurvey(h)!==h.surveys[0])h.warnings.push('Undated zero placeholder retained. The first dated survey is the baseline.');
      if(h.nativeAtlas500)h.warnings.push('Confirmed native 500 mm profile. Save a project to remember the spacing.');
    }
    if(atlas500(h))h.dtPrecision='classic';
    addLog(h,f.name);if(!quiet)banner(h.warnings);return h;
  }
  async function openFiles(fs) { const notes = []; bulkLoad = fs.length > 3; try { for (const f of fs) { const h = await openFile(f, true); if (h) h.warnings.forEach(w => notes.push((fs.length > 1 ? f.name + ': ' : '') + w)); else notes.push(`${f.name}: could not be opened (${lastLoadErr || 'not a GTILT-format log'}), skipped.`); } } finally { if (bulkLoad) { bulkLoad = false; if (logs.length) activate(logs.length - 1); if (logs.length >= 4 && document.body.classList.contains('tools-open')) setTimeout(siteOverview, 50); } } if (fs.length) banner(notes); }

  /* ---------- wiring ---------- */
  $('btnOpen').onclick = () => $('fileGtl').click();
  $('fileGtl').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; const fld = fs.filter(f => /\.(rpp|csv|dat|txt)$/i.test(f.name)), gl = fs.filter(f => !fld.includes(f)); if (fld.length && (logs.length || gl.length)) { (async () => { if (gl.length) await openFiles(gl); handleFiles(fld); })(); } else if (fld.length) handleFiles(fld); else openFiles(fs); };
  $('logtabs').addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const t = e.target.closest('.ltab'); if (!t || e.target.closest('[data-x],[data-nav]')) return; e.preventDefault(); if (+t.dataset.i !== li) switchBorehole(+t.dataset.i, '#logtabs .ltab.on'); });
  $('logtabs').addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (x) { closeLog(+x.dataset.x); return; } const t = e.target.closest('.ltab'); if (t && +t.dataset.i !== li) switchBorehole(+t.dataset.i); });
  $('btnImport').onclick = () => $('fileCsv').click();
  $('fileCsv').onchange = e => { handleFiles([...e.target.files]); e.target.value = ''; };
  $('fileImp').onchange = e => { handleFiles([...e.target.files]); e.target.value = ''; };
  $('fileDir').onchange = e => { const fs = [...e.target.files].filter(f => !/^\./.test(f.name)); e.target.value = ''; handleFiles(fs); };
  $('fileComb').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !hole) return;
    try { const o = readGtl(bytesToText(new Uint8Array(await f.arrayBuffer()))), a = combineHoles(hole, o); touch(); banner([`Combined ${f.name}: ${a} new set(s) added; sets are sorted by date.`]); } catch (x) { banner([`Could not combine: ${x.message}`]); }
  };
  $('btnSave').onclick = () => {
    if (!hole) return;
    if (dirtyLogs().length > 1) { saveZip(); return; }
    saveOne();
  };
  function saveZip() { if (!hole) return; stash(); const ch = logs.filter(L => L.dirty); if (!ch.length) { banner(['No logs have unsaved changes.']); return; } if (!permitGtlExport(ch.map(L=>L.hole))) return; const z = zipStore(ch.map(L => ({ name: (/\.gtl$/i.test(L.fileName) ? L.fileName : L.fileName + '.gtl'), bytes: textToBytes(gtlText(L.hole, L.base, L.view)) }))); download('openTILT_changed_logs_' + new Date().toISOString().slice(0, 10) + '.zip', z, 'application/zip'); ch.forEach(L => { L.dirty = !!L.hole.firstDepth || !!L.hole.atlasMode; }); dirty = !!hole.firstDepth || !!hole.atlasMode; renderTabs(); status(); autosaveSoon(); banner([`Saved ${ch.length} changed log${ch.length > 1 ? 's' : ''} in one ZIP in your Downloads folder. Save a project for custom first depths and rotation settings. Re-enter them in gTILT.`]); }
  function saveOne() {
    if (!permitGtlExport([hole])) return;
    const name = fileName.replace(/(\.gtl)?$/i, '') + (dirty ? '_edited' : '') + '.gtl';
    download(name, textToBytes(gtlText(hole, base, view)), 'application/octet-stream'); dirty = !!hole.firstDepth || !!hole.atlasMode; renderTabs(); status(); autosaveSoon();
    banner([`Saved as ${name}. Original untouched. ${isSaaHole(hole)?"GTL clocks use minutes. Save a project for XYZ, seconds and review data.":""} ${hole.firstDepth ? 'Custom first depth is project-only. Save the project and enter '+firstReading(hole)+' m separately in gTILT.' : ''}`]);
  };
  $('fileProj').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) openProject(await f.text()); };
  $('btnAnalyze').onclick = e => {
    if (!hole) return;
    e.stopPropagation();
    menu(e.currentTarget, [
      ['Monitoring summary', () => summaryDialog()],
      ['Movement and rates', movementDialog],
      ['Review latest survey', () => reviewDialog()],
      ['Review all surveys', qaDialog],
      ['SI checksums and correction audit', () => siDialog(true)],
      ['Advanced', [
        ['Site overview (all open holes)', siteOverview],
        ['Candidate movement zones', () => summaryDialog('zones')],
        {h: 'Engineering tools'}, ...engToolItems()
      ]]
    ]);
  };
  const engToolItems = () => [['Probe sensitivity (Cal_A / Cal_B)…', probeDialog], ['Readings and checksums…', () => readingsDialog()], ['Corrections panel (bias, rotation, calibration)', () => $('btnCorrToggle').click()], ['Probe bias helper…', biasDialog], ['Casing spiral…', spiralDialog], ['Compare with GTILT output…', compareOutDialog], ['Calculation audit…', auditDialog], ['Corrections report…', () => reportDialog('Corrections report', corrReport(hole), holeName(hole) + '_corrections.txt')], ['Compare logs…', compareDialog]];
  const exportResultsCsv = () => { const l = selected(); if (!l.length) { notify('Tick at least one survey first.'); return; } download(holeName(hole) + '_results.csv', resultsCsv(hole, l, base, opt), 'text/csv'); };
  const exportTimeCsv = () => { if (!hole.ranges.length) { notify('Define depth ranges first (Axes / scales…).'); return; } download(holeName(hole) + '_time.csv', timeCsv(hole, hole.surveys.filter(surveyWhen), base, hole.ranges, opt), 'text/csv'); };
  $('btnReadings').onclick = () => { if (!hole) { notify('Open a log first.'); return; } readingsDialog(); };
  function toggleTools(show) {
    $('extraTools').hidden = !show;
    document.body.classList.toggle('tools-open', show);
    $('btnTools').setAttribute('aria-expanded',String(show));
  }
  $('btnTools').onclick = () => toggleTools($('extraTools').hidden);
  $('btnFigures').onclick = monitoringFigures;
  $('btnPackage').onclick = packageDialog;
  for (const [id,type] of [['btnProfile','cd'],['btnDTPlot','dt']]) {
    $(id).onclick = () => {
      if (!hole || ptype === type) return;
      choosePlot(type,dir);
    };
  }
  $('btnDTTable').onclick = () => dtTableDialog(true);
  if ($('btnTabulate')) $('btnTabulate').onclick=()=>{if(hole) isTime()?dtTableDialog():tabulateDialog()};
  $('btnOut').onclick = e => {
    if (!hole) return;
    e.stopPropagation();
    menu(e.currentTarget, [
      { h: 'Plots' }, ['Plot PDF (choose pages)…', pdfDialog], ['Batch plot PDF (all open logs)…', batchPdfDialog], ['Save plot as PNG', savePng], ['Print…', () => window.print()],
      { h: 'Reports' }, ['SI profiles and audit PDF…', () => siDialog(false)], ['One-page monitoring sheet…', sheetDialog], ['Slope report package (ZIP)…', () => slopeReportDialog()], ['Summary of readings table…', summaryTableDialog],
      { h: 'Tabulate' },['Tables, headers and checksums…',()=>tabulateDialog()],['Raw vs corrected by zone…',()=>tabulateDialog('review')],
      { h: 'Data' }, ['Displacement-time table…', () => dtTableDialog()], ['Movement table…', () => movementDialog()], ['Results CSV (ticked surveys)', exportResultsCsv], ['Time-history CSV (DT ranges)', exportTimeCsv]
    ]);
  };
  $('btnMore').onclick = e => { e.stopPropagation(); const h = !!hole, adv = !!prefs.ui.adv, H0 = h && li >= 0 && logs[li] ? hist() : null; menu(e.target, [
    h && { h: 'Edit' }, h && [H0 && H0.undo.length ? 'Undo (Ctrl+Z)' : 'Undo (nothing to undo)', undo], h && [H0 && H0.redo.length ? 'Redo (Ctrl+Y)' : 'Redo (nothing to redo)', redo], h && ['Header and subheader…', mainHeaderDialog], h && ['Combine with another .gtl…', () => $('fileComb').click()], h && adv && ['Sort surveys by date', () => { sortSurveys(hole); touch(); }],
    h && { h: 'Site information' }, h && ['Geology and stratigraphy…', stratDialog], h && ['Events and overlays…', eventsDialog], h && ['Alarm levels…', alarmsDialog],
    { h: 'Setup' }, h && ['Instrument settings (azimuth, interval, elevation)…', instrumentDialog], ['Instrument register (slopes, line, status)…', registerDialog], ['Settings backup and restore…', settingsBackupDialog], ['Preferences…', prefsDialog],
    { h: 'Borehole navigation' }, ...[['side', 'Side list'], ['tabs', 'Tabs'], ['float', 'Floating window (drag anywhere)']].filter(([k]) => k !== 'float' || !narrow()).map(([k, l]) => [(navMode() === k ? '● ' : '○ ') + l, () => setNavMode(k)]), { h: 'Help' }, ['Keyboard shortcuts and help…', shortcutsDialog], ['About openTILT…', aboutDialog],
    h && null, h && ['Close this log', () => closeLog(li), 'danger']].filter(x => x !== false && x !== undefined)); };
  $('btnOU').onclick = e => { e.stopPropagation(); menu($('btnOU'), [{ h: 'Open' }, ['Open log(s)…', () => $('btnOpen').click()], ['Open project (.opentilt)…', () => $('fileProj').click()], ['Open linked folder…', openLinkedFolder],
    { h: 'Update' }, ['Import RST CSV…', () => $('btnImport').click()], ['SAA or legacy RPP…', () => $('fileImp').click()], hole?.atlasReview?.length && ['SAAV held frames CSV',()=>atlasAudit({datasets:hole.atlasReview})], ['Update from linked field folder…', updateFromFieldFolder], ['Update from uploaded folder…', () => $('fileDir').click()], lastBatch && ['Undo last field-data update…', () => undoBatch()],
    { h: 'Setup' }, ['Linked-folder setup…', linkDialog], prefs.ui.adv && ['Open and keep a link to one file…', openLinked]].filter(Boolean)); };
  $('btnSaveMenu').onclick = e => { e.stopPropagation(); if (!hole) { notify('Open a log first.'); return; } const nd = dirtyLogs().length, lk = !!(logs[li] && logs[li].handle); menu($('btnSave'), [['Save copy of this log (.gtl)', () => { stash(); saveOne(); }], [`Save changed logs (ZIP)${nd ? ` · ${nd} changed` : ''}`, saveZip], null, ['Save project (.opentilt)…', saveProject]]); };
  $('chkGeo').onchange = e => { prefs.showGeo = e.target.checked; savePrefs(); render(); }; $('chkGeo').checked = prefs.showGeo !== false; $('btnColours').onclick = coloursDialog;
  $('btnCorrToggle').onclick = () => {
    if (!hole) return;
    drawerOpen = !drawerOpen;
    drawer();
    if (drawerOpen) $('closeCorrections').focus();
  };
  $('btnAxes').onclick = e => { e.stopPropagation(); const p = $('axpop'); if (p.style.display === 'block') p.style.display = 'none'; else { if (!p.style.left) p.style.top = Math.round($('ptool').getBoundingClientRect().bottom + 8) + 'px'; p.style.display = 'block'; axPanel(); } };
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('axpop').style.display = 'none'; });
  document.body.classList.toggle('printbars', !!prefs.printBars);
  const togglePrintBars = () => { prefs.printBars = !prefs.printBars; document.body.classList.toggle('printbars', prefs.printBars); savePrefs(); toast(prefs.printBars ? 'Notes will be included when printing.' : 'Notes will be left out when printing.'); };
  $('procSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; opt.native=b.dataset.p==='native'; opt.corr = opt.native || b.dataset.p==='corr'; opt.cmp = b.dataset.p==='corr'; ghosts = []; sumCache = null; render(); if (drawerOpen) drawer(); };
  $('corrBadge').onclick = () => { drawerOpen = true; drawer(); };
  $('timeMono').onchange = e => { prefs.timeMono = e.target.checked; savePrefs0(); render(); };
    $('rateSel').onchange = e => { prefs.rateDays = e.target.value; savePrefs(); render(); };
  /* ---------- quick baseline: compare the latest reading with the previous one, one year ago, or the first ---------- */
  function quickBase(kind) {
    if (!hole) return; const ds = hole.surveys.filter(x => surveyWhen(x) && !x.excluded && !incomplete(x)).sort((a, b) => surveyWhen(a) - surveyWhen(b));
    if (ds.length < 2) { $('status').textContent = 'Needs at least two dated surveys.'; return; }
    const latest = ds[ds.length - 1]; let pick = null;
    if (kind === 'first') pick = ds[0]; else if (kind === 'prev') pick = ds[ds.length - 2];
    else { const t = +surveyWhen(latest) - 365 * 864e5; pick = ds.slice(0, -1).reduce((b, x) => (!b || Math.abs(+surveyWhen(x) - t) < Math.abs(+surveyWhen(b) - t) ? x : b), null); }
    if (!pick || pick === base) { $('status').textContent = 'That is already the baseline.'; return; }
    base = pick; checked.add(base); ghosts = []; record(); renderList(); render(); $('status').textContent = `Baseline is now ${surveyLabel(base)}: plots and the summary compare the latest survey with it.`;
  }
  $('baseQuick').onclick = e => { const b = e.target.closest('[data-bq]'); if (b) quickBase(b.dataset.bq); };
  $('btnBaseChange').onclick = () => { const s = $('baseSel'), on = s.style.display === 'none'; s.style.display = on ? '' : 'none'; $('baseQuick').classList.toggle('show', on); };
  $('sumbar').onclick = () => summaryDialog();
  $('selQuick').onchange = e => {
    const v = e.target.value; e.target.value = ''; if (!hole || !v) return;
    const dated = datedSorted(hole, null).filter(s => true), lastT = dated.length ? surveyWhen(dated[dated.length - 1]).getTime() : 0, span = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5, '1y': 365 * 864e5 };
    if (v === 'period') { periodDialog(); return; }
    if (v === 'm1' || v === 'q1' || v === 'y1') { checked = new Set(pickPeriod({ m1: 'month', q1: 'quarter', y1: 'year' }[v], 'last', 0, null, null, true, true)); renderList(); render(); return; }
    if (v === 'all') checked = new Set(hole.surveys); else if (v === 'none') checked = new Set(); else if (v === 'last10') checked = new Set(hole.surveys.slice(-10));
    else checked = new Set(hole.surveys.filter(s => { const w = surveyWhen(s); return w && w.getTime() >= lastT - span[v]; }));
    renderList(); render();
  };
  $('btnSettings').onclick = e => { e.stopPropagation(); const lay = prefs.layout, sy = prefs.symbols; menu(e.target, [
    ['Colours…', coloursQuickDialog], ['Geology / stratigraphy…', stratDialog], null,
    [`${lay === 'both' ? '● ' : '○ '}Layout: left + right plots`, () => setSel('layoutSel', 'layout', 'both')], [`${lay === 'left' ? '● ' : '○ '}Layout: left plot only`, () => setSel('layoutSel', 'layout', 'left')], [`${lay === 'right' ? '● ' : '○ '}Layout: right plot only`, () => setSel('layoutSel', 'layout', 'right')], null,
    [`${sy === 'auto' ? '● ' : '○ '}Symbols: automatic`, () => setSel('symSel', 'symbols', 'auto')], [`${sy === 'on' ? '● ' : '○ '}Symbols: always`, () => setSel('symSel', 'symbols', 'on')], [`${sy === 'off' ? '● ' : '○ '}Symbols: never`, () => setSel('symSel', 'symbols', 'off')], null,
    [`${prefs.showGeo !== false ? '☑' : '☐'} Show geology`, () => { prefs.showGeo = prefs.showGeo === false; $('chkGeo').checked = prefs.showGeo !== false; savePrefs(); render(); }],
    [`${prefs.ui.loose ? '☐' : '☑'} Trim blank margins around the plot`, () => { prefs.ui.loose = !prefs.ui.loose; uiSave(); render(); }],
    null, ['Axis and scale settings…', () => scalesDialog()], ['Line width and elevation / depth display…', prefsDialog]]); };
  function setSel(id, key, v) { prefs[key] = v; $(id).value = v; savePrefs(); if (key === 'symbols') symSegSync(); if (hole) render(); }
  function symSegSync() { const v = ['on', 'off'].includes(prefs.symbols) ? prefs.symbols : 'auto'; document.querySelectorAll('#symSeg button').forEach(b => { const on = b.dataset.s === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
  $('symSeg').onclick = e => { const b = e.target.closest('button[data-s]'); if (b) setSel('symSel', 'symbols', b.dataset.s); };
  symSegSync();
  $('baseSel').onchange = e => { const s = hole.surveys[+e.target.value]; if (s && incomplete(s)) { notify(`${surveyShort(s)} ends in zero readings (the probe did not reach the bottom, or it was never read), so it cannot be the baseline. Choose another survey.`); e.target.value = String(hole.surveys.indexOf(base)); return; } base = s; checked.add(base); ghosts = []; record(); renderList(); render(); };
  $('btnUndo').onclick = undo; $('btnRedo').onclick = redo; $('btnRefresh').onclick = refreshAll;
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return; const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
    const t = e.target, typing = t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|number|search|)$/.test(t.type)) || t.isContentEditable);
    if (typing && t.value !== undefined && t.value !== t.defaultValue) return;      // let the browser undo the text you are typing
    if (document.querySelector('.ov') && !document.querySelector('.ov #e_tbl')) return;
    e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo();
  });
  $('colorSel').onchange = e => { prefs.colorMode = e.target.value; savePrefs(); if (hole) render(); };
  $('layoutSel').onchange = e => { prefs.layout = e.target.value; savePrefs(); if (hole) render(); };
  $('symSel').onchange = e => { prefs.symbols = e.target.value; savePrefs(); symSegSync(); if (hole) render(); };
  function singleAxis(type){return ['cd','dt','sst','ap','rate'].includes(type);}
  function syncPlotChoice(){
    $('ptype').value=ptype+(dir && singleAxis(ptype)?':B':'');
    for(const b of $('dirSeg').querySelectorAll('[data-d]')){
      b.classList.toggle('on',+b.dataset.d===dir);
      b.setAttribute('aria-pressed',String(+b.dataset.d===dir));
    }
  }
  async function choosePlot(next,axis){
    const edited=pendingRangeEdit();
    if (edited) {
      syncPlotChoice();
      if(next===ptype && axis===dir)return;
      if(!await askConfirm('Unapplied depth ranges','Switch plots and discard unapplied depth ranges?', 'Discard and switch',true)){
        edited.focus();return;
      }
      if(!edited.isConnected)return;
    }
    ptype=next;
    dir=axis;
    ghosts=[];
    render();
  }
  $('ptype').onchange=e=>{
    const [type,axis]=e.target.value.split(':');
    choosePlot(type,singleAxis(type)?Number(axis==='B'):dir);
  };
  $('dirSeg').onclick=e=>{
    const b=e.target.closest('[data-d]');
    if(b)choosePlot(ptype,+b.dataset.d);
  };
  $('btnNth').onclick = () => { if (!hole) return; const n = Math.max(1, parseInt($('nth').value, 10) || 1), last = hole.surveys.length - 1; checked = new Set(hole.surveys.filter((_, i) => i % n === 0 || i === last)); renderList(); render(); };
  $('view').addEventListener('click', e => {
    const ax = e.target.closest('[data-axis]'); if (ax) { scalesDialog(ax.dataset.axis.replace(/^(cd|id|ap)(\d)$/, '$1$2')); return; }
    const st = e.target.closest('[data-set]'); if (st && hole) { const s = hole.surveys[+st.dataset.set]; if (s) { checked.delete(s); renderList(); render(); } }
  });
  window.addEventListener('beforeunload', e => { stash(); if (logs.some(L => L.dirty)) { e.preventDefault(); e.returnValue = ''; } });
  /* ---------- drag and drop (files and folders, anywhere on the page) ---------- */
  let dragDepth = 0;
  const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  window.addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); }, true);
  window.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; document.body.classList.add('dragging'); }, true);
  window.addEventListener('dragleave', e => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging'); }, true);
  window.addEventListener('drop', e => {
    if(!hasFiles(e) && e.target.closest?.('#pdf_order'))return;
    e.preventDefault(); e.stopPropagation(); dragDepth = 0; document.body.classList.remove('dragging');
    if (!hasFiles(e)) return;
    // The browser empties the drop data as soon as this handler returns: grab files AND folder entries now, read them afterwards.
    const dt = e.dataTransfer, items = [...(dt.items || [])].filter(i => i.kind === 'file'), direct = [...(dt.files || [])];
    const entries = items.map(i => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)), files = items.map(i => i.getAsFile()).filter(Boolean);
    collectDropped(entries, files.length ? files : direct).then(fs => handleFiles(fs)).catch(err => banner([`Drop failed: ${err.message || err}`]));
  }, true);
  const readEntries = d => new Promise((res, rej) => { const all = [], rd = d.createReader(), step = () => rd.readEntries(b => { if (!b.length) res(all); else { all.push(...b); step(); } }, rej); step(); });
  const entryFile = en => new Promise((res, rej) => en.file(res, rej));
  async function walkEntry(en, out, depth) {
    if (!en) return;
    if (en.isFile) { try { out.push(await entryFile(en)); } catch (x) {} } else if (en.isDirectory && depth < 4) for (const c of await readEntries(en)) await walkEntry(c, out, depth + 1);
  }
  async function collectDropped(entries, plain) {
    if (!entries.some(en => en && en.isDirectory)) return plain;
    const out = []; for (const en of entries) await walkEntry(en, out, 0); return out.length ? out : plain;
  }
  // Raw logger inputs stay isolated until the operator explicitly requests a new log.
  function rawDestination(matches,out,p,held) {
    return new Promise(resolve=>{
      const dialog=document.createElement('dialog')
      dialog.id='rawUpdate'
      dialog.setAttribute('aria-label','Review matching SAAv logs')
      dialog.style.cssText='width:min(590px,94vw);max-height:90vh;overflow:auto;border:1px solid #b9cdd1;border-radius:14px;padding:24px;color:#153b49;background:white;font:15px/1.5 system-ui'
      dialog.innerHTML='<strong style="color:#006b60">SAAv · Monitoring update</strong><h2 style="margin:8px 0">Review before appending</h2><label>Matching log <select style="width:100%;padding:8px" id="rawTarget"></select></label><p id="rawCutoff"></p><div id="rawCounts" style="display:grid;grid-template-columns:1fr auto;gap:5px 12px;background:#eff6f6;padding:15px;border-radius:8px"></div><details hidden><summary>Historical differences</summary><pre style="max-height:130px;overflow:auto"></pre></details><p id="rawAdvice"></p><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end"><button id="rawCancel">Back</button><button id="rawSeparate">Open separately</button><button class="primary" id="rawAppend" disabled>Append</button></div>'
      document.body.append(dialog)
      const get=k=>dialog.querySelector('#'+k)
      const select=get('rawTarget'), apply=get('rawAppend'),details=dialog.querySelector('details')
      const finish=x=>{dialog.close();dialog.remove();resolve(x)}
      if(matches.length>1)select.add(new Option('Choose the installation…',''))
      matches.forEach((L,i)=>select.add(new Option((logs.indexOf(L)+1)+' · '+L.fileName+' · '+holeName(L.hole)+' · '+L.hole.surveys.length+' surveys',String(i))))
      let current=null
      function refresh(){
        current=null;apply.disabled=true;details.hidden=true
        get('rawCounts').replaceChildren()
        get('rawCutoff').textContent=''
        get('rawAdvice').textContent='Several logs have this serial. Verify the installation and choose one.'
        if(select.value==='')return
        const target=matches[Number(select.value)]
        try{
          const q=rawUpdates.plan(target.hole,p,out.filename,held)
          const staged=rawUpdates.stage(target.hole,p,out.filename,held)
          const stamp=i=>p.datasets[i].stamp
          const entries=[
            ['Newer surveys to append',q.append.length],['Already stored',q.duplicates.length],
            ['Conflicting surveys',q.conflicts.length],['Earlier gaps left unchanged',q.earlier.length],
            ['Previously held times skipped',q.blocked.length],['Held input rows',held.length],
            ['New review records',staged.reviewCount]]
          for(const [label,n] of entries){
            const title=document.createElement('span'),value=document.createElement('strong')
            title.textContent=label;value.textContent=n;get('rawCounts').append(title,value)
          }
          get('rawCutoff').textContent='Latest stored time '+q.cutoff+(q.append.length?' · Append through '+stamp(q.append.at(-1)):'')
          const issues=[...q.conflicts.map(i=>stamp(i)+'  Conflict'),...q.earlier.map(i=>stamp(i)+'  Earlier gap'),...q.blocked.map(i=>stamp(i)+'  Existing hold')]
          details.hidden=!issues.length
          details.querySelector('pre').textContent=issues.join('\n')
          apply.disabled=!q.append.length&&!staged.reviewCount
          apply.textContent=q.append.length?'Append '+q.append.length+(q.append.length===1?' survey':' surveys'):staged.reviewCount?'Save review records':'Up to date'
          get('rawAdvice').textContent=(apply.disabled?'No changes needed. ':'')+'Existing surveys, baseline and plot settings stay in place. Conflicts are retained for review. Save the .opentilt project after updating.'
          current={target,original:target.hole,staged,q}
        }catch(e){get('rawAdvice').textContent=e.message}
      }
      select.onchange=refresh
      dialog.oncancel=e=>{e.preventDefault();finish(null)}
      get('rawCancel').onclick=()=>finish(null)
      get('rawSeparate').onclick=()=>finish('separate')
      apply.onclick=()=>{if(current&&!apply.disabled)finish(current)}
      refresh();dialog.showModal()
    })
  }

  function applyRawUpdate(result){
    const {target:L,original,staged,q}=result
    if(!logs.includes(L)||L.hole!==original)throw Error('The target changed. Review this import again.')
    stash()
    const before=new Map([[L,{hole:cl(original),base:original.surveys.indexOf(L.base),
      checked:original.surveys.map((s,i)=>L.checked.has(s)?i:-1).filter(i=>i>=0),dirty:L.dirty}]])
    lastBatch={before,aliases:cl(prefs.aliases||{}),nBefore:logs.length,created:[],files:1,added:staged.added.length,at:Date.now()}
    L.hole=staged.next
    L.checked=new Set(L.checked)
    if(staged.added.length)L.checked.add(staged.added.at(-1))
    L.dirty=true;L.hist=null;L._cache=null;L._st=null
    li=-1;ver++;activate(logs.indexOf(L));record()
    banner(['Updated '+L.fileName+' · '+staged.added.length+' appended · '+q.duplicates.length+' unchanged · '+q.conflicts.length+' conflicts · '+staged.reviewCount+' new review records. Save project (.opentilt) to retain XYZ and holds.'])
  }


  function rawReview(bundle={logs:[],coeff:[],side:[],reference:[]}) {
    const box=document.createElement('dialog')
    box.id='rawReview'
    box.setAttribute('aria-label','Raw SAAv review')
    box.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 16px"><b>Raw SAAv · research preview</b><button type="button">Close</button></div><iframe title="Raw logger screening" style="flex:1;width:100%;border:0"></iframe>'
    const frame=box.querySelector('iframe')
    const close=()=>{box.close();box.remove()}
    box.oncancel=e=>{e.preventDefault();close()}
    box.querySelector('button').onclick=close
    frame.onload=()=>{
      const win=frame.contentWindow
      win.previewLog=async(out,held)=>{
        const p=await readArrayFile(out.text,out.filename,[new File([out.info],'saa_export_info.txt')])
        if(!box.open||!p.orientationVerified||!atlasProfile(p)||p.nOk!==out.count||p.datasets.length!==out.count)
          throw Error('Classic import did not confirm every screened row.')
        const h=atlasLog(out.filename,p,'GT500')
        h.dtPrecision='classic'
        p.adjustment=p.declaredAdjustment
        stash()
        const matches=rawUpdates.candidates(logs,out.filename)
        if(matches.length){
          const decision=await rawDestination(matches,out,p,held)
          if(!decision||!box.open)return
          if(decision!=='separate'){
            applyRawUpdate(decision)
            close()
            return
          }
        }
        const imported=applyAtlas(h,p,out.filename,'GT500',p.datasets.map((_,i)=>i))
        if(imported.length!==out.count)throw Error('Review timestamp conflicts before plotting.')
        h.atlasReview=held
        const stem=fileStem(out.filename)+'-raw'
        let filename=stem+'.gtl',n=1
        while(logs.some(l=>l.fileName===filename))filename=stem+'-'+(++n)+'.gtl'
        close()
        addLog(h,filename,false)
        checked=new Set(thin(imported,20))
        checked.add(imported[0]);checked.add(imported.at(-1))
        dirty=true;ver++;record();renderList();render()
        banner(['Raw SAAv preview • '+imported.length+' screened surveys • '+held.length+' held. '+(out.reused?'Saved setup applied. ':'')+(out.cached?'Using the saved calibration copy. ':'')+(out.restored?'Includes the saved original baseline. ':'')+'Save the project to retain seconds, XYZ and review records.'])
      }
      win.receiveRaw(bundle)
    }
    frame.srcdoc=rawPreviewDocument
    document.body.append(box)
    box.showModal()
  }
  $('btnRaw').onclick=()=>rawReview()
  async function routeRaw(files) {
    const logs=[],reference=[],coeff=[],side=[],other=[]
    for(const f of files){
      if(/\.dat$/i.test(f.name)){
        const head=await f.slice(0,2048).text()
        if(looksLikeRawSaa(head))logs.push(f)
        else reference.push(f)
      }else if(/\.cal$/i.test(f.name))coeff.push(f)
      else if(/^saa_export_info\.txt$/i.test(f.name))side.push(f)
      else other.push(f)
    }
    if(!logs.length)return false
    if(other.length||side.length>1||reference.length>1){
      banner(['Drop one array at a time with its raw logs, calibration, one saa_export_info.txt and at most one optional processed reference. Other files were left untouched.'])
      return true
    }
    rawReview({logs,reference,coeff,side})
    return true
  }


  async function handleFiles(fs) {
    if(await routeRaw(fs))return;
    if (!fs.length) { banner(['Nothing readable was dropped. Browsers cannot read files that are only in the cloud (OneDrive/SharePoint "online-only") or inside a zip/email: copy the file to a normal folder first, or use Open.']); return; }
    const isOther = f => atlasSidecars.includes(f.name.toLowerCase()) || /\.(rpp|csv|dat|txt)$/i.test(f.name), isGtl = f => /\.(gtl|bh)$/i.test(f.name) || !/\./.test(f.name), skip = fs.filter(f => !isOther(f) && !isGtl(f) && !/\.(opentilt|jtilt)$/i.test(f.name));
    const proj = fs.filter(f => /\.(opentilt|jtilt)$/i.test(f.name)), others = fs.filter(isOther), gs = fs.filter(isGtl);
    const notes = skip.map(f => `${f.name}: skipped (not a .gtl, SAA .dat, .rpp, .csv or .opentilt file)`);
    for (const f of proj) { try { openProject(await f.text()); } catch (x) { notes.push(`${f.name}: ${x.message}`); } }
    const gs2 = others.length ? gs.filter(f => { if (logs.some(L => L.fileName === f.name)) { notes.push(`${f.name}: already open, kept as is.`); return false; } return true; }) : gs;
    try { await openFiles(gs2); } catch (x) { notes.push(`Could not open the log: ${x.message}`); }
    if (others.length) { try { if (logs.length || others.filter(f=>/\.dat$/i.test(f.name)).length>1 || others.some(f => /\.csv$/i.test(f.name))) await intakeFiles(others, notes); else await importFiles(others); } catch (x) { notes.push(`Import failed: ${x.message}`); } }
    if (notes.length) banner(notes);
  }

  /* ---------- keep the screen clean: collapsible panels, compact bars, focus mode ---------- */
  prefs.ui = prefs.ui || { c: { col: true, inst: true, base: true }, sumMin: false, noteMin: false };
  if ((prefs.ui.v || 0) < 2) { prefs.ui.c = { ...prefs.ui.c, base: true }; prefs.ui.v = 2; }
  if ((prefs.ui.v || 0) < 3) { prefs.ui.c = { ...prefs.ui.c, base: false }; prefs.ui.pz = 1; prefs.ui.v = 3; }
  if ((prefs.ui.v || 0) < 4) prefs.ui.v = 4;
  if ((prefs.ui.v || 0) < 5) { prefs.ui.c = { ...prefs.ui.c, col: false }; prefs.ui.v = 5; } /* plot colours panel back on screen */
  const uiSave = () => { try { localStorage.setItem('openTILT.prefs2', JSON.stringify(prefs)); } catch (e) {} };
  document.querySelectorAll('.pnl').forEach(p => { const k = p.dataset.p; p.classList.toggle('c', !!prefs.ui.c[k]); p.querySelector('.ph').onclick = () => { p.classList.toggle('c'); prefs.ui.c[k] = p.classList.contains('c'); uiSave(); }; });
  function panelSums() {
    const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
    set('sum_base', hole && base ? surveyShort(base) : ''); set('sum_col', (PALETTES[prefs.colorMode] || '').split(':')[0]); set('sum_inst', hole ? holeName(hole) + ' · A ' + (holeExtra().az0 || 0) + '°' : '');
    { const ai = $('azIn'); if (ai && document.activeElement !== ai) ai.value = hole ? String(holeExtra().az0 || 0) : ''; } { const ii = $('intIn'); if (ii && document.activeElement !== ii) { const ex = hole ? (prefs.holes[holeName(hole)] || {}) : {}; ii.value = ex.interval ? String(ex.interval) : ''; const g = hole ? typicalGap(hole) : null; ii.placeholder = g ? '~' + g : ''; const ih = $('intHint'); if (ih) { const di = hole ? dueInfo(hole) : null; ih.innerHTML = !di || !isFinite(di.since) ? '' : di.state === 'overdue' ? `Last read ${di.since} d ago · <b style="color:#b3261e">overdue by ${di.late} d</b>` : di.state === 'due' ? `Last read ${di.since} d ago · <b style="color:#8a5a00">due now</b>` : `Last read ${di.since} d ago${di.interval ? ' · next in ' + di.left + ' d' : ''}`; } } } set('sum_sv', hole ? `${selected().length}/${hole.surveys.length}` : '');
  }
  function compactBars() {}
  uiApply();
  $('intIn').onchange = e => { if (!hole) return; const v = parseFloat(String(e.target.value).replace(',', '.')); setInterval_(hole, isFinite(v) && v > 0 ? Math.round(v) : 0); sumCache = null; render(); };
  $('azIn').onchange = e => { if (!hole) return; const v = parseFloat(String(e.target.value).replace(',', '.')); holeExtra().az0 = isFinite(v) ? v : 0; holeExtra().azSet = isFinite(v); savePrefs(); syncSkew(); sumCache = null; render(); };
  $('procNote').onclick = e => { const a = e.target.closest('[data-cx]'); if (!a) return; e.preventDefault(); const k = a.dataset.cx; if (k === 'geo') { stratDialog(); return; }
    if (k === 'base') { const p = document.querySelector('.pnl[data-p="base"]'); if (p && p.classList.contains('c')) { p.classList.remove('c'); prefs.ui.c.base = false; uiSave(); } if (document.body.classList.contains('focus')) focusSet(false); if (!$('baseQuick').classList.contains('show')) $('btnBaseChange').click(); $('baseSel').focus(); }
    else if (k === 'proc') { const raw = !(opt.corr || opt.cmp); document.querySelector('#procSeg [data-p=' + (raw ? 'corr' : 'raw') + ']').click(); }
    else if (k === 'az') instrumentDialog(); };
  const focusSet = on => { document.body.classList.toggle('focus', on); setTimeout(() => window.dispatchEvent(new Event('resize')), 50); };
  /* Alt+Down / Alt+Up: next / previous open instrument in list order (the side list as shown, else tab order); wraps */
  /* one order for ‹ ›, Alt+↑/↓ and "n of N": the side list as shown (sorted, filtered), else the tab / opening order */
  function navOrder() { let order = useSideHoleList() ? [...$('hList').querySelectorAll('.hrow')].map(r => +r.dataset.i) : []; if (!order.includes(li)) order = logs.map((_, i) => i); return order; }
  function hbNavUpdate() { const p = $('hbPos'); if (!p || li < 0) return; if ($('bhSelect')) {p.textContent=(li+1)+' / '+logs.length;return;} const o = navOrder(); p.textContent = `${o.indexOf(li) + 1} of ${o.length}`; p.title = useSideHoleList() && o.length < logs.length ? `${o.length} shown in the instrument list (filtered) of ${logs.length} open` : ''; }
  // Direct navigation shares one draft guard. Report rendering uses activate separately.
  async function switchBorehole(index, focus) {
    const target=logs[index], previous=logs[li], field=pendingRangeEdit();
    if ($('bhSelect')) $('bhSelect').value=String(li);
    if (!target || previous===target) return false;
    if (field) {
      const discard=await askConfirm('Unapplied depth ranges',
        'Switch boreholes and discard unapplied depth ranges?', 'Discard and switch', true);
      if (!discard) { field.focus(); return false; }
      if (!field.isConnected || previous!==logs[li] || logs[index]!==target) return false;
    }
    activate(index);
    if (focus) document.querySelector(focus)?.focus({preventScroll:true});
    return true;
  }
  async function stepInstrument(dir) {
    if (logs.length < 2) return; stash(); const order = navOrder(); if (order.length < 2) return;
    const k = order.indexOf(li), i = order[((k + dir) % order.length + order.length) % order.length]; if (!await switchBorehole(i)) return; $('status').textContent = `${holeName(logs[i].hole)} (${order.indexOf(i) + 1} of ${order.length})`;
  }
  document.addEventListener('keydown', e => { if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return; const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return; if (document.querySelector('.ov') || document.querySelector('.menu') || !hole || logs.length < 2) return; e.preventDefault(); stepInstrument(e.key === 'ArrowDown' ? 1 : -1); });
  document.addEventListener('keydown', e => { if ((e.key !== ']' && e.key !== '[') || e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return; if (document.querySelector('.ov') || !hole) return; goNextAttention(e.key === ']' ? 1 : -1); });
  $('btnFocus').onclick = () => focusSet(!document.body.classList.contains('focus'));
  { const x = document.createElement('button'); x.id = 'focusExit'; x.textContent = 'Exit focus (F)'; x.onclick = () => focusSet(false); document.body.appendChild(x); }
  document.addEventListener('keydown', e => { if (e.key !== 'f' && e.key !== 'F') return; if (e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return; if (document.querySelector('.ov')) return; focusSet(!document.body.classList.contains('focus')); });

  function uiApply() {
    document.body.classList.toggle('adv', !!prefs.ui.adv); document.body.classList.toggle('qa-full', qaMode() === 'full');
    document.querySelectorAll('.pnl').forEach(p => p.classList.toggle('c', !!prefs.ui.c[p.dataset.p]));
    try { status(); } catch (e) {}
    prefs.ui.sumMin = !!prefs.ui.sumMin; prefs.ui.noteMin = !!prefs.ui.noteMin;
  }
  /* ---------- simple / advanced toolbar ---------- */
  const averageTicked = () => { const l = selected(); if (l.length < 2) { notify('Tick at least two sets.'); return; } const s = averageSurveys(l, `Average of ${l.length} sets`); hole.surveys.push(s); checked.add(s); sortSurveys(hole); touch(); };
  const toggleAdv = () => { prefs.ui.adv = !prefs.ui.adv; uiSave(); uiApply(); };
  
  /* ---------- settings backup: everything that lives only in this browser ---------- */
  function settingsBackupDialog() {
    const nH = Object.keys(prefs.holes || {}).length, last = prefs.lastBackup ? new Date(prefs.lastBackup).toLocaleDateString() : 'never';
    const d = dialog('Back up or restore settings', `<div class="info">Your alarm levels, azimuths, survey intervals, review decisions, notes, geology, events, page layouts and field-file matches are kept in this browser, not in the .gtl files. Clearing browser data or switching computer would lose them. A backup file keeps them safe.</div>
      <div class="hint" style="margin:6px 0">Now holding settings for <b>${nH}</b> hole${nH === 1 ? '' : 's'}. Last backup: <b>${esc(last)}</b>.</div>
      <div class="quick" style="gap:8px"><button class="primary" id="sb_exp">Download backup (.json)</button><button id="sb_imp">Restore from a backup…</button></div>
      <div class="hint" style="margin-top:6px">Restoring adds the holes in the backup and replaces the settings of any hole with the same name. Holes not in the backup are left alone. Your .gtl files are never changed.</div>`, [{ label: 'Close' }]);
    d.q('#sb_exp').onclick = () => { const o = { app: 'openTILT', kind: 'settings', version: 1, saved: new Date().toISOString(), prefs: { holes: prefs.holes, aliases: prefs.aliases, layouts: prefs.layouts, pdfPresets: prefs.pdfPresets, analyst: prefs.analyst, qaMode: prefs.qaMode, defInterval: prefs.defInterval, company: prefs.company, project: prefs.project, rateDays: prefs.rateDays, sheetTpl: prefs.sheetTpl, tbl: prefs.tbl } }; download('openTILT_settings_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(o, null, 1), 'application/json'); prefs.lastBackup = Date.now(); savePrefs0(); d.say('Backup downloaded. Keep it with your project files.'); };
    d.q('#sb_imp').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => {
      try { const o = JSON.parse(await i.files[0].text()); if (o.app !== 'openTILT' || o.kind !== 'settings' || !o.prefs) throw new Error('this is not a openTILT settings backup'); const P = o.prefs, nh = Object.keys(P.holes || {}).length;
        if (!(await askConfirm('Restore settings?', `The backup was saved ${new Date(o.saved).toLocaleString()} and holds settings for ${nh} hole(s). Matching holes will take the backup's settings.`, 'Restore'))) return;
        prefs.holes = Object.assign(prefs.holes || {}, P.holes || {}); prefs.aliases = Object.assign(prefs.aliases || {}, P.aliases || {}); prefs.layouts = Object.assign(prefs.layouts || {}, P.layouts || {}); prefs.pdfPresets = Object.assign(prefs.pdfPresets || {}, P.pdfPresets || {});
        for (const k of ['analyst', 'qaMode', 'defInterval', 'company', 'project', 'rateDays', 'sheetTpl', 'tbl']) if (P[k] !== undefined) prefs[k] = P[k]; try { cleanPrefs(); } catch (e) {}
        savePrefs0(); logs.forEach(L => { L._st = null; applyReviews(L.hole); }); sumCache = null; ver++; if (hole) { applyReviews(); renderList(); render(); } d.say(`Restored settings for ${nh} hole(s).`);
      } catch (e) { d.say('Could not restore: ' + e.message); } }; i.click(); };
  }
  /* ---------- reading schedule + site overview (all open holes) ---------- */
  function setInterval_(H, days) { const n = holeName(H), e = (prefs.holes[n] = prefs.holes[n] || { refElev: '' }); if (days > 0) e.interval = days; else delete e.interval; savePrefs(); }
  function datedMs(H) { return H.surveys.map(x => surveyWhen(x)).filter(Boolean).map(d => d.getTime()).sort((a, b) => a - b); }
  function typicalGap(H) { const t = datedMs(H).slice(-7); if (t.length < 3) return null; const g = []; for (let i = 1; i < t.length; i++) g.push((t[i] - t[i - 1]) / DAY); g.sort((a, b) => a - b); return Math.max(1, Math.round(g[Math.floor(g.length / 2)])); }
  function dueInfo(H, now) {
    now = now || Date.now(); const t = datedMs(H); if (!t.length) return { state: 'unknown', since: NaN, interval: null };
    const last = t[t.length - 1], since = Math.floor((now - last) / DAY), set = (prefs.holes[holeName(H)] || {}).interval, def = prefs.defInterval, typ = typicalGap(H);
    const interval = set || def || typ || null, src = set ? 'set' : def ? 'default' : typ ? 'typical' : '';
    if (!interval) return { state: 'unknown', since, last, interval: null, src: '' };
    const grace = Math.max(3, Math.round(interval * 0.1)), left = interval - since;
    const state = since > interval + grace ? 'overdue' : left <= grace ? 'due' : 'ok';
    return { state, since, last, interval, src, left, late: since - interval, due: last + interval * DAY };
  }
  const dueText = di => di.state === 'unknown' ? 'No interval' : di.state === 'overdue' ? `Overdue by ${di.late} d` : di.state === 'due' ? (di.left <= 0 ? 'Due now' : `Due in ${di.left} d`) : `In ${di.left} d`;
  const ovf = { q: '', f: 'all', s: 'att', asc: false, sl: '*' };
  /* alarm-level check for one log (shared by Site Overview and the side list) */
  function alarmFor(L) { let alr = null; try { const A0 = (prefs.holes[holeName(L.hole)] || {}).alarms, f0 = k => ((A0 && A0[k]) || []).filter(x => x.level > 0); if (A0 && L.hole.ranges.length && (f0('dt').length || f0('rate').length) && L.base) { const A = { dt: f0('dt'), rate: f0('rate') }, T = dtTable(L.hole, L.base, optFor(L.hole), L.hole.surveys.filter(x => !x.excluded), L.hole.ranges, 720), k = T.S.length - 1; if (k >= 0) { let w = -1, lab = ''; T.zones.forEach(z => { const v = Math.max(Math.abs(z.a[k]), Math.abs(z.b[k])), r = Math.max(Math.abs(z.ra[k]) || 0, Math.abs(z.rb[k]) || 0), q = Math.max(alarmIdx(A.dt, v), alarmIdx(A.rate, r)); if (q > w) { w = q; lab = (A.dt[q] || A.rate[q] || {}).label || 'level'; } }); alr = { has: true, hit: w >= 0, label: lab }; } } } catch (e) { alr = null; } return alr; }
  function siteRows() {
    stash(); const now = Date.now();
    return logs.map((L, i) => {
      const alr = alarmFor(L);
      let st = null; try { st = calcStat(L); } catch (e) {} const S = st && st.S, m = S && S.main, di = dueInfo(L.hole, now);
      const W = m && m.rates[90] ? 90 : 'long', r = m && (m.rates[90] || m.rates.long) ? { ...(m.rates[90] || m.rates.long), W } : null;
      return { L, i, alr, slope: regOf(L.hole).slope || '', status: regOf(L.hole).status || '', name: holeName(L.hole), S, lv: S ? S.qa.level : 0, flagged: !!(st && st.flagged), di, zone: S && S.zone ? zoneTxt(S.zone) : (S ? 'none' : ''), net: m ? m.net : NaN, max: S ? S.max.mm : NaN, rate: r ? r.rate : NaN, rateNote: recentNote(r), trend: st ? st.trend : '', az: m ? m.az : NaN };
    });
  }
  function siteOverview() {
    if (!logs.length) { notify('Open some logs first.'); return; }
    if (ovPage) ovPage.close();
    const d = dialog('Site overview', `<div class="info" id="so_sum">Calculating…</div><div class="sov"><div class="chips"><input type="text" id="so_q" placeholder="Search holes…" style="width:170px"><select id="so_sl" style="display:none"></select> <span id="so_chips"></span><span style="flex:1"></span><button class="sm" id="so_cols" title="Choose which columns to show">Columns ▾</button><button class="sm" id="so_int">Set survey interval for all…</button><button class="sm" id="so_sheets">Monitoring sheets (PDF)</button><button class="sm" id="so_csv">Download CSV</button></div><div class="scroll"><table class="sumtbl" id="so_t"></table></div><div class="cap" title="Monitoring sheets builds one page per hole in the current list. Intervals you have not set use the hole’s typical spacing; a hole is overdue once it is more than 10% (at least 3 days) past its interval.">Click a row to open the hole · click a heading to sort · click Next survey due to set the interval.</div></div>`, [{ label: hole ? '‹ Back to ' + holeName(hole) : 'Close', primary: true }], { wide: true, page: true, onclose: () => { ovPage = null; } }); ovPage = d;
    let rows = null; if (!['all', 'att', 'over', 'qa', 'alarm', 'unsaved'].includes(ovf.f)) ovf.f = 'all'; if (['due'].includes(ovf.s) === false && !['name','slope','data','last','due','move','rate','alr','zone','trend','att','dir','basis','why','file','unsaved','base'].includes(ovf.s)) ovf.s = 'att';
    const key = { name: r => r.name, slope: r => r.slope || '~', data: r => (qaShow(r.lv) ? r.lv : 0) + (r.flagged ? 0.5 : 0), last: r => (r.di.last || 0), due: r => (r.di.state === 'unknown' ? -1e9 : r.di.since - r.di.interval), move: r => (isFinite(r.net) ? r.net : -1), rate: r => (isFinite(r.rate) ? r.rate : -1), alr: r => (r.alr ? (r.alr.hit ? 2 : 1) : 0), zone: r => (r.zone && r.zone !== 'none' ? r.zone : '~'), trend: r => ({ '↑': 2, '→': 1, '↓': 0 }[r.trend] ?? -1), dir: r => (isFinite(r.az) ? r.az : -1), basis: r => r.rateNote || '', why: r => why(r).length, file: r => r.L.fileName, unsaved: r => (r.L.dirty ? 1 : 0), base: r => (r.L.base && surveyWhen(r.L.base) ? +surveyWhen(r.L.base) : 0), att: r => (r.alr && r.alr.hit ? 8 : 0) + (r.di.state === 'overdue' ? 4 : r.di.state === 'due' ? 1 : 0) + (qaShow(r.lv) ? 2 : 0) + (r.flagged ? 1 : 0) };
    /* three kinds of status, kept apart: Data QA, Monitoring interpretation, Program status */
    const why = r => [qaShow(r.lv) ? { c: 'qa', t: 'Data QA: ' + ['pass', 'review', 'check data'][r.lv] } : null, r.flagged ? { c: 'qa', t: 'Data QA: flagged survey' } : null, r.S && r.S.flip && r.S.flip.affectsNet ? { c: 'qa', t: `Data QA: reading flips ${r.S.flip.places > 1 ? `at ${r.S.flip.places} depths` : `at ${fmt1(r.S.flip.from)}–${fmt1(r.S.flip.to)} m`} inflate net movement` } : null, r.S && (r.S.steps || []).length ? { c: 'qa', t: `Data QA: ${r.S.steps.length} step${r.S.steps.length > 1 ? 's' : ''} in record` } : null,
      r.alr && r.alr.hit ? { c: 'al', t: 'Program: alarm level exceeded' } : null, r.di.state === 'overdue' ? { c: 'pg', t: 'Program: survey overdue' } : null].filter(Boolean);
    const needs = r => why(r).length > 0, anySl = logs.some(L => regOf(L.hole).slope); let hasAl = true;
    const COLS = [
      { k: 'name', l: 'Instrument', fixed: 1, td: r => `<td><b>${esc(r.name)}</b>${fileTag(r.L)}${r.L.dirty ? ' •' : ''}${r.status ? ` <span class="hbst">${esc(r.status)}</span>` : ''}</td>` },
      { k: 'slope', l: 'Slope', def: () => anySl, td: r => `<td>${esc(r.slope)}</td>` },
      { k: 'last', l: 'Last survey', def: 1, td: r => `<td style="white-space:nowrap">${r.di.last ? esc(dFmt(r.di.last)) + ` <span class="hint">${r.di.since} d ago</span>` : 'n/a'}</td>` },
      { k: 'move', l: 'Net since baseline', def: 1, td: r => `<td class="n">${r.S ? `${f1(r.net)} mm${isNaN(r.az) || ovCols().has('dir') ? '' : `<div class="hint">${r.az.toFixed(0)}° ${compass(r.az)}</div>`}` : 'n/a'}</td>` },
      { k: 'dir', l: 'Direction', td: r => `<td>${isNaN(r.az) ? '' : `${String(Math.round(r.az) % 360).padStart(3, '0')}° ${compass(r.az)}`}</td>` },
      { k: 'zone', l: 'Candidate zone', tip: ZONE_TIP, def: 1, td: r => `<td>${r.zone && r.zone !== 'none' ? esc(r.zone) : '<span class="hint">none</span>'}</td>` },
      { k: 'rate', l: 'Recent rate (mm/yr)', tip: 'Annualized vector movement rate from the closest survey at least 90 days before the latest (or since baseline)', def: 1, td: r => `<td class="n">${isFinite(r.rate) ? f1(r.rate) : 'n/a'}${ovCols().has('basis') ? '' : `<div class="hint">${esc(r.rateNote)}</div>`}</td>` },
      { k: 'basis', l: 'Rate basis', td: r => `<td>${esc(r.rateNote)}</td>` },
      { k: 'trend', l: 'Trend', td: r => { const tr = { '↑': 'Recent rate is higher than before', '↓': 'Recent rate is lower than before', '→': 'Recent rate is similar to before' }[r.trend] || ''; return `<td title="${esc(tr)}">${r.trend && r.trend !== '·' ? r.trend : ''}</td>`; } },
      { k: 'data', l: 'Data QA', def: 1, td: r => `<td>${qaMode() === 'off' ? (r.flagged ? '⚑ FLAGGED' : '') : qaShow(r.lv) ? `<span class="dot ${['g', 'y', 'r'][r.lv]}"></span> <span title="${esc(qaPlain(r.lv))}">${['PASS', 'REVIEW', 'CHECK DATA'][r.lv]}</span>` : '<span class="hint">PASS</span>'}${r.flagged && qaMode() !== 'off' ? ' ⚑' : ''}</td>` },
      { k: 'why', l: 'Attention', tip: 'Why the hole needs attention, by kind: Data QA or Program status', def: 1, td: r => `<td>${why(r).map(w => `<span class="wtag ${w.c}">${esc(w.t)}</span>`).join(' ')}</td>` },
      { k: 'alr', l: 'Alarm', def: () => hasAl, td: r => `<td>${r.alr ? (r.alr.hit ? `<b class="al">${esc(r.alr.label)}</b>` : '<span class="hint">none</span>') : '<span class="hint">not set</span>'}</td>` },
      { k: 'file', l: 'File name', td: r => `<td class="hint">${esc(r.L.fileName)}</td>` },
      { k: 'unsaved', l: 'Unsaved', td: r => `<td>${r.L.dirty ? 'unsaved changes' : ''}</td>` },
      { k: 'base', l: 'Baseline', td: r => `<td style="white-space:nowrap">${r.L.base && surveyWhen(r.L.base) ? esc(dFmt(surveyWhen(r.L.base))) : 'n/a'}</td>` },
      { k: 'due', l: 'Next survey due', def: 1, td: r => `<td class="nx ${r.di.state === 'overdue' ? 'od' : r.di.state === 'due' ? 'sn' : ''}" data-i="${r.i}" title="${r.di.interval ? `Read every ${r.di.interval} d${r.di.src === 'typical' ? ' (its typical spacing)' : ''}. ` : ''}Click to set how often this hole is surveyed">${dueText(r.di)}</td>` }];
    const ovCols = () => { const sv = Array.isArray(prefs.ui.ovCols) ? prefs.ui.ovCols : null; return new Set(COLS.filter(c => c.fixed || (sv ? sv.includes(c.k) : (typeof c.def === 'function' ? c.def() : !!c.def))).map(c => c.k)); };
    const shown = () => { const q = ovf.q.toLowerCase(); let a = rows.filter(r => (r.name.toLowerCase().includes(q) || r.L.fileName.toLowerCase().includes(q) || r.slope.toLowerCase().includes(q)) && (ovf.sl === '*' || r.slope === ovf.sl)); if (ovf.f === 'att') a = a.filter(needs); else if (ovf.f === 'over') a = a.filter(r => r.di.state === 'overdue'); else if (ovf.f === 'qa') a = a.filter(r => qaShow(r.lv) || r.flagged); else if (ovf.f === 'alarm') a = a.filter(r => r.alr && r.alr.hit); else if (ovf.f === 'unsaved') a = a.filter(r => r.L.dirty); const k = key[ovf.s] || key.name; a.sort((x, y) => { const p = k(x), q2 = k(y), c = typeof p === 'string' ? p.localeCompare(q2, undefined, { numeric: true }) : p - q2; return ovf.asc ? c : -c; }); return a; };
    const draw = () => {
      hasAl = rows.some(r => r.alr); const on = ovCols(), hd = COLS.filter(c => on.has(c.k));
      const a = shown(), n = rows.length, od = rows.filter(r => r.di.state === 'overdue').length, lk = rows.filter(r => qaShow(r.lv) || r.flagged).length;
      const att = rows.filter(needs).length, al = rows.filter(r => r.alr && r.alr.hit).length, un = rows.filter(r => r.L.dirty).length;
      d.q('#so_sum').innerHTML = `<b>${n}</b> instrument${n > 1 ? 's' : ''} · <b class="${att ? 'sn' : ''}">${att}</b> need attention <span class="sogrp"><span class="wtag qa">Data QA</span> <b>${lk}</b> check${lk === 1 ? '' : 's'}</span><span class="sogrp"><span class="wtag pg">Program</span> <b class="${od ? 'od' : ''}">${od}</b> overdue · <b class="${al ? 'al' : ''}">${al}</b> alarm exceedance${al === 1 ? '' : 's'} · <b>${un}</b> unsaved</span>${Object.keys(prefs.holes || {}).length && !prefs.lastBackup ? ' · <a href="#" id="so_bk">settings not backed up</a>' : ''}`;
      const bk = d.q('#so_bk'); if (bk) bk.onclick = e => { e.preventDefault(); settingsBackupDialog(); };
      d.q('#so_chips').innerHTML = [['all', 'All'], ['att', 'Needs attention'], ['over', 'Overdue'], ['qa', 'Data QA'], ['alarm', 'Alarm'], ['unsaved', 'Unsaved']].map(([k, l]) => `<button class="sm${ovf.f === k ? ' on' : ''}" data-f="${k}">${l}</button>`).join(' ');
      d.q('#so_t').innerHTML = `<tr>${hd.map(c => `<th data-s="${c.k}"${c.tip ? ` title="${esc(c.tip)}"` : ''} class="${ovf.s === c.k ? 'on' + (ovf.asc ? ' asc' : '') : ''}">${c.l}</th>`).join('')}</tr>` + a.map(r => `<tr class="r" data-i="${r.i}">${hd.map(c => c.td(r)).join('')}</tr>`).join('') || `<tr><td colspan="${hd.length}" class="hint">No holes match.</td></tr>`;
    };
    const colMenu = btn => { const on = ovCols(); const set = k => { const cur = ovCols(); if (cur.has(k)) cur.delete(k); else cur.add(k); prefs.ui.ovCols = [...cur]; uiSave(); draw(); };
      menu(btn, [{ h: 'Show columns' }, ...COLS.filter(c => !c.fixed).map(c => [(on.has(c.k) ? '☑ ' : '☐ ') + c.l, () => set(c.k)]), null, ['Reset to the default columns', () => { delete prefs.ui.ovCols; uiSave(); draw(); }]]); };
    setTimeout(() => {
      try { rows = siteRows(); } catch (e) { d.say('Could not calculate: ' + e.message); return; } draw();
      d.q('#so_q').oninput = e => { ovf.q = e.target.value; draw(); };
      { const sl = slopeNames(), sel = d.q('#so_sl'); if (sl.length) { sel.style.display = ''; sel.innerHTML = '<option value="*">All slopes</option>' + sl.map(x => `<option>${esc(x)}</option>`).join('') + '<option value="">(No slope set)</option>'; if (!sl.concat(['', '*']).includes(ovf.sl)) ovf.sl = '*'; sel.value = ovf.sl; sel.onchange = () => { ovf.sl = sel.value; draw(); }; } else ovf.sl = '*'; }
      d.q('#so_cols').onclick = e => { e.stopPropagation(); colMenu(e.currentTarget); };
      d.q('#so_chips').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { ovf.f = b.dataset.f; draw(); } };
      d.q('#so_t').onclick = async e => {
        const th = e.target.closest('th[data-s]'); if (th) { const k = th.dataset.s; if (ovf.s === k) ovf.asc = !ovf.asc; else { ovf.s = k; ovf.asc = k === 'name'; } draw(); return; }
        const nx = e.target.closest('td.nx'); if (nx) { const r = rows[+nx.dataset.i]; const v = await askText('Survey interval', `How often is ${esc(r.name)} read, in days? Leave empty to use its typical spacing${r.di.interval && r.di.src === 'typical' ? ' (now ' + r.di.interval + ' d)' : ''}.`, (prefs.holes[r.name] || {}).interval || '', 'Save', true); if (v === null) return; const n = Math.round(parseFloat(String(v).replace(',', '.'))); setInterval_(r.L.hole, isFinite(n) && n > 0 ? n : 0); r.di = dueInfo(r.L.hole); draw(); return; }
        const tr = e.target.closest('tr.r'); if (tr) { const i = +tr.dataset.i; d.close(); if (i !== li) switchBorehole(i); }
      };
      d.q('#so_int').onclick = async () => { const v = await askText('Survey interval for all holes', 'Default days between surveys for every hole that has no interval of its own. Leave empty to use each hole’s typical spacing.', prefs.defInterval || '', 'Save', true); if (v === null) return; const n = Math.round(parseFloat(String(v).replace(',', '.'))); if (isFinite(n) && n > 0) prefs.defInterval = n; else delete prefs.defInterval; savePrefs(); rows.forEach(r => { r.di = dueInfo(r.L.hole); }); draw(); };
      d.q('#so_sheets').onclick = async () => { const idx = shown().map(r => r.i); if (!idx.length) return; if (idx.length > 30 && !(await askConfirm('Monitoring sheets', `Build ${idx.length} one-page sheets in one PDF? This can take a minute.`, 'Build'))) return; try { await sheetsPdf(idx, d); } catch (e) { d.say(e.message); } };
      d.q('#so_csv').onclick = () => { const q = x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; const out = [['Hole', 'Slope', 'File', 'Data check', 'Flagged', 'Last survey', 'Days since', 'Interval (days)', 'Interval source', 'Next survey due', 'Status', 'Movement since baseline (mm)', 'Direction (deg)', 'Candidate movement zone', 'Recent rate (mm/yr)', 'Rate basis', 'Alarm', 'Attention']].concat(shown().map(r => [r.name, r.slope, r.L.fileName, qaPlain(r.lv), r.flagged ? 'yes' : '', r.di.last ? new Date(r.di.last).toISOString().slice(0, 10) : '', r.di.since, r.di.interval || '', r.di.src || '', r.di.due ? new Date(r.di.due).toISOString().slice(0, 10) : '', dueText(r.di), isFinite(r.net) ? r.net.toFixed(1) : '', isFinite(r.az) ? r.az.toFixed(0) : '', r.zone, isFinite(r.rate) ? r.rate.toFixed(1) : '', r.rateNote, r.alr ? (r.alr.hit ? r.alr.label : 'none exceeded') : 'not set', why(r).map(w => w.t).join('; ')])); download('openTILT_site_overview.csv', out.map(a => a.map(q).join(',')).join('\r\n'), 'text/csv'); };
    }, 30);
  }
  /* ---------- slopes and hole register (which slope, line, installation year and status each hole has) ---------- */
  const REG_STATUS = ['Sheared', 'Blocked', 'Damaged', 'Destroyed', 'Inoperative', 'Replaced', 'Discontinued', 'No discernible movement'];
  const regOf = h => { const e = prefs.holes[holeName(h)]; return (e && e.reg) || {}; };
  function regSet(h, patch) { const n = holeName(h), e = (prefs.holes[n] = prefs.holes[n] || { refElev: '' }); const r = Object.assign({}, e.reg, patch); for (const k of Object.keys(r)) if (r[k] === '' || r[k] == null) delete r[k]; e.reg = r; }
  const firstYear = h => { const t = h.surveys.map(s => surveyWhen(s)).filter(Boolean).map(d => +d).sort((a, b) => a - b)[0]; return t ? new Date(t).getFullYear() : ''; };
  const regYear = h => regOf(h).year || firstYear(h);
  const natCmp = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  const slopeNames = () => [...new Set(logs.map(L => regOf(L.hole).slope).filter(Boolean))].sort(natCmp);
  function parseCsvText(t) {
    const rows = []; let r = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; r.push(f); f = ''; rows.push(r); r = []; } else f += c; }
    if (f !== '' || r.length) { r.push(f); rows.push(r); } return rows.filter(x => x.some(v => String(v).trim() !== ''));
  }
  const csvLine = a => a.map(v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',');
  const REG_COLS = [['Hole', 'name'], ['Slope', 'slope'], ['Line', 'line'], ['Installation year', 'year'], ['Status', 'status'], ['Status as of', 'asOf'], ['Movement depth (m)', 'depth'], ['Comment', 'comment']];
  function registerDialog() {
    if (!logs.length) { notify('Open some logs first.'); return; } stash();
    const d = dialog('Slopes and hole register', `<div class="info">Say which slope each hole belongs to, plus its pipeline line, installation year and status. This is kept in this browser (and in your settings backup), never in the .gtl files. It feeds the <b>Summary of readings table</b>. Leave a box empty if you don’t need it.</div>
      <div class="quick" style="gap:8px;margin:6px 0"><input type="text" id="rg_q" placeholder="Search holes…" style="width:160px"><button id="rg_set" class="sm">Set slope for ticked…</button><button id="rg_imp" class="sm">Import CSV…</button><button id="rg_exp" class="sm">Download CSV</button><span class="hint" id="rg_n"></span></div>
      <div class="sov" style="max-height:52vh;overflow:auto"><table class="tbl" id="rg_t"></table></div><datalist id="rg_sl"></datalist>`, [{ label: 'Done', primary: true }], { wide: true });
    const draw = () => {
      const q = d.q('#rg_q').value.toLowerCase(), rows = logs.map((L, i) => ({ L, i, n: holeName(L.hole) })).filter(r => r.n.toLowerCase().includes(q) || (regOf(r.L.hole).slope || '').toLowerCase().includes(q)).sort((a, b) => natCmp(regOf(a.L.hole).slope || '~', regOf(b.L.hole).slope || '~') || natCmp(a.n, b.n));
      d.q('#rg_sl').innerHTML = slopeNames().map(s => `<option value="${esc(s)}">`).join('');
      const inp = (i, k, v, w, ph) => `<input type="text" data-i="${i}" data-k="${k}" value="${esc(v == null ? '' : v)}" placeholder="${esc(ph || '')}" style="width:${w}px"${k === 'slope' ? ' list="rg_sl"' : ''}>`;
      d.q('#rg_t').innerHTML = `<tr><th></th><th>Hole</th><th>Slope</th><th>Line</th><th>Installed</th><th>Status</th><th>As of</th><th>Movement depth (m)</th><th>Comment</th></tr>` + rows.map(({ L, i, n }) => { const r = regOf(L.hole); return `<tr><td><input type="checkbox" data-t="${i}"></td><td><b>${esc(n)}</b></td><td>${inp(i, 'slope', r.slope, 140)}</td><td>${inp(i, 'line', r.line, 70)}</td><td>${inp(i, 'year', r.year, 56, firstYear(L.hole))}</td>
        <td><select data-i="${i}" data-k="status"><option value="">Active</option>${REG_STATUS.map(s => `<option${r.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></td><td>${inp(i, 'asOf', r.asOf, 92, 'Oct. 2023')}</td><td>${inp(i, 'depth', r.depth, 110, 'automatic')}</td><td>${inp(i, 'comment', r.comment, 190)}</td></tr>`; }).join('') || '<tr><td colspan="9" class="hint">No holes match.</td></tr>';
      d.q('#rg_n').textContent = `${logs.length} hole${logs.length > 1 ? 's' : ''} · ${slopeNames().length} slope${slopeNames().length === 1 ? '' : 's'}`;
    };
    draw(); d.q('#rg_q').oninput = draw;
    const upd = e => { const t = e.target; if (!t.dataset || t.dataset.k === undefined) return; regSet(logs[+t.dataset.i].hole, { [t.dataset.k]: t.value.trim() }); savePrefs0(); holesList(); holebar(); if (t.dataset.k === 'slope') { d.q('#rg_sl').innerHTML = slopeNames().map(s => `<option value="${esc(s)}">`).join(''); d.q('#rg_n').textContent = `${logs.length} hole${logs.length > 1 ? 's' : ''} · ${slopeNames().length} slope${slopeNames().length === 1 ? '' : 's'}`; } };
    d.el.addEventListener('change', upd);
    d.q('#rg_set').onclick = async () => { const ids = d.qa('input[data-t]:checked').map(x => +x.dataset.t); if (!ids.length) { d.say('Tick the holes first.'); return; } const v = await askText('Slope', `Slope name for the ${ids.length} ticked hole${ids.length > 1 ? 's' : ''}? Leave empty to clear it.`, '', 'Set', true); if (v === null || v === undefined) return; ids.forEach(i => regSet(logs[i].hole, { slope: String(v).trim() })); savePrefs0(); holesList(); holebar(); draw(); };
    d.q('#rg_exp').onclick = () => { const out = [csvLine(REG_COLS.map(c => c[0]))]; logs.forEach(L => { const r = regOf(L.hole); out.push(csvLine(REG_COLS.map(([, k]) => k === 'name' ? holeName(L.hole) : r[k]))); }); download('openTILT_hole_register.csv', out.join('\r\n') + '\r\n', 'text/csv'); };
    d.q('#rg_imp').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.csv,text/csv'; i.onchange = async () => {
      try {
        const rows = parseCsvText(await i.files[0].text()), hd = rows[0].map(x => x.trim().toLowerCase()); if (hd.length < 2) throw new Error('needs a header row');
        const col = k => { const lab = REG_COLS.find(c => c[1] === k)[0].toLowerCase(), alt = { name: ['hole', 'instrument', 'instrument id', 'id', 'name'], slope: ['slope', 'site'], line: ['line', 'pipeline'], year: ['installation year', 'installed', 'year'], status: ['status'], asOf: ['status as of', 'as of'], depth: ['movement depth (m)', 'movement depth', 'depth'], comment: ['comment', 'comments', 'notes'] }[k]; return hd.findIndex(h => h === lab || alt.includes(h)); };
        const ix = {}; REG_COLS.forEach(([, k]) => { ix[k] = col(k); }); if (ix.name < 0) throw new Error('no “Hole” column found');
        const key = s => String(s).trim().toLowerCase(); let hit = 0, other = 0;
        for (const r of rows.slice(1)) { const nm = (r[ix.name] || '').trim(); if (!nm) continue; const L = logs.find(L => key(holeName(L.hole)) === key(nm)); const patch = {}; REG_COLS.forEach(([, k]) => { if (k !== 'name' && ix[k] >= 0) patch[k] = (r[ix[k]] || '').trim(); });
          if (L) { regSet(L.hole, patch); hit++; } else { const n = nm, e = (prefs.holes[n] = prefs.holes[n] || { refElev: '' }); const o = Object.assign({}, e.reg, patch); for (const k of Object.keys(o)) if (o[k] === '') delete o[k]; e.reg = o; other++; } }
        savePrefs0(); holesList(); holebar(); draw(); d.say(`Imported: ${hit} open hole${hit === 1 ? '' : 's'} updated${other ? `, ${other} more kept for holes that are not open now` : ''}.`);
      } catch (e) { d.say('Could not read that CSV: ' + e.message); }
    }; i.click(); };
    return d;
  }
  /* ---------- Summary of slope inclinometer readings (the table for the report) ---------- */
  const AP_MON = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  const apMonYr = t => { const d = new Date(t); return AP_MON[d.getMonth()] + ' ' + d.getFullYear(); };
  const apDate = t => { const d = new Date(t); return `${AP_MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
  const TBL_DEF = { n: 1, title: 'Table {n}: Summary of Slope Inclinometer Readings at {slope}', dec: 0, extras: true, lastRead: true, notes: '', years: '', heads: {}, rm: 'vec', mnote: true };
  const TBL_HEADS = [['id', 'Instrument\nID'], ['depth', 'Movement\nDepth (m)'], ['year', 'Installation\nYear'], ['per', 'Annualized Movement Rate per Monitoring Period (mm/year)'], ['since', 'Annualized Movement\nRate Since SI Installation\n(mm/year)'], ['cum', 'Cumulative\nMovement Since SI Installation\n(mm)'], ['az', 'Movement Azimuth (°)'], ['tot', 'Total Depth from T.O.P. (m)'], ['stick', 'Stick-Up (m)'], ['nrd', 'No. of SI Readings from T.O.P.'], ['com', 'Comments']];
  /* the numbers for one hole: depth zones summed per survey (A and B), then siteRow() */
  function tblHoleRow(L, years, dec) {
    const h = L.hole, base = L.base, r = regOf(h), name = holeName(h); let note = null;
    const sets = h.surveys.filter(s => surveyWhen(s) && !s.excluded); applyReviews(h);
    let ranges = h.ranges.length ? h.ranges : null, auto = '';
    if (!ranges) { let z = null; try { const st = calcStat(L); z = st.S && st.S.zone; } catch (e) {} if (z) { ranges = [[z.lo, z.hi]]; auto = f1(z.peakDepth != null ? z.peakDepth : (z.lo + z.hi) / 2); } else { const p = holePts(h); ranges = [[Math.min(...p), Math.max(...p)]]; } } else auto = ranges.map(x => `${f1(Math.min(x[0], x[1]))}–${f1(Math.max(x[0], x[1]))}`).join(', ');
    let R = null, pts = [];
    if (base && surveyWhen(base) && sets.length) { try { const T = dtTable(h, base, optFor(h), sets, ranges, 24); pts = T.S.map((s, i) => ({ t: surveyWhen(s).getTime(), a: T.zones.reduce((q, z) => q + z.a[i], 0), b: T.zones.reduce((q, z) => q + z.b[i], 0) })); R = siteRow(pts, { years, dec, az0: azFor(h), t0: surveyWhen(base).getTime(), rateMode: prefs.tbl && prefs.tbl.rm === 'dist' ? 'dist' : 'vec' }); } catch (e) { note = e.message; } }
    const yrNum = +regYear(h) || 0, active = !r.status, N = holeN(h), iv = holeInterval(h), last = R && R.last;
    const cells = (R ? R.years : years.map(y => ({ y, text: '', rate: null }))).map(c => {
      if (!R || (c.rate == null && c.span == null) || c.text === '') { return { t: (!active || (yrNum && c.y < yrNum)) ? 'N/A' : 'No Read.' }; }
      const per = c.span != null && (c.span < 300 || c.span > 430) ? `Annualized movement rate calculated between ${apMonYr(c.from)} and ${apMonYr(c.to)}.` : null; return { t: c.text, fn: per };
    });
    const st = r.status ? r.status + (r.asOf ? ' as of ' + r.asOf : '') + '.' : '';
    const com = [st, r.comment || '', last && prefs.tbl.lastRead ? `Last read ${apDate(last)}.` : ''].filter(Boolean).join(' ');
    return { name, depth: r.depth || auto, year: yrNum || '', cells, since: R && R.since ? R.since.text || 'N/A' : 'N/A', cum: R && R.cum ? R.cum.text : 'N/A', az: R && R.az != null ? Math.round(R.az) + '' : 'N/A', tot: N && iv ? +(N * iv).toFixed(2) : '', stick: isFinite(holeOffset(h)) ? holeOffset(h) : '', nrd: N || '', com, err: note, nS: sets.length, hasData: !!R, status: r.status || '' };
  }
  /* the table as a plain model: head rows, body rows, footnotes (shared by the preview, Word, Excel and CSV) */
  function tblModel(slope, rows, cfg, years, tno) {
    const H = k => (cfg.heads[k] !== undefined ? cfg.heads[k] : TBL_HEADS.find(x => x[0] === k)[1]), ex = cfg.extras, lines = [...new Set(logs.filter(L => regOf(L.hole).slope === slope).map(L => regOf(L.hole).line).filter(Boolean))];
    const title = cfg.title.replace(/\{n\}/g, tno).replace(/\{slope\}/g, slope || 'holes without a slope').replace(/\{lines\}/g, lines.join(' & '));
    const head1 = [{ t: H('id'), rs: 2 }, { t: H('depth'), rs: 2 }, { t: H('year'), rs: 2 }, { t: H('per'), cs: years.length }, { t: H('since'), rs: 2 }, { t: H('cum'), rs: 2 }, { t: H('az'), rs: 2 }].concat(ex ? [{ t: H('tot'), rs: 2 }, { t: H('stick'), rs: 2 }, { t: H('nrd'), rs: 2 }] : [], [{ t: H('com'), rs: 2 }]);
    const head2 = years.map(y => ({ t: String(y) }));
    const letters = [], L26 = i => String.fromCharCode(65 + (i % 26)), body = rows.map(r => {
      const yc = r.cells.map(c => { let sup = ''; if (c.fn) { let k = letters.indexOf(c.fn); if (k < 0) { letters.push(c.fn); k = letters.length - 1; } sup = L26(k); } return { t: c.t, sup }; });
      return [{ t: r.name, b: true }, { t: String(r.depth) }, { t: String(r.year) }].concat(yc, [{ t: r.since }, { t: r.cum }, { t: r.az }], ex ? [{ t: String(r.tot) }, { t: String(r.stick) }, { t: String(r.nrd) }] : [], [{ t: r.com, left: true }]);
    });
    const mnote = cfg.mnote === false ? [] : [{ t: cfg.rm === 'dist' ? 'Annualized movement rates per monitoring period are the change in resultant distance from the baseline between surveys, per 365.25-day year (older workbook method; it can understate movement when the direction changes).' : 'Annualized movement rates are vector movement rates: the size of the change in resultant displacement (A and B) between surveys, per 365.25-day year. The rate since installation is net vector movement from the baseline divided by the elapsed time.' }];
    const notes = letters.map((f, k) => ({ sup: L26(k), t: f })).concat(mnote, cfg.notes.split('\n').map(s => s.trim()).filter(Boolean).map(s => ({ t: s })));
    return { title, head: [head1, head2], body, notes, ncol: head1.reduce((q, c) => q + (c.cs || 1), 0) };
  }
  const nl2br = s => esc(s).replace(/\n/g, '<br>');
  function tblHtml(m, inline) {
    const bd = 'border:1px solid #000;padding:2px 5px;', cs = (c, extra) => `${c.rs ? ` rowspan="${c.rs}"` : ''}${c.cs ? ` colspan="${c.cs}"` : ''} style="${bd}text-align:${c.left ? 'left' : 'center'};vertical-align:middle;${extra || ''}"`;
    const th = c => `<td${cs(c, 'font-weight:bold;background:#e7e6e6;')}>${nl2br(c.t)}</td>`, td = c => `<td${cs(c, c.b ? 'font-weight:bold;' : '')}>${nl2br(c.t)}${c.sup ? `<sup>${c.sup}</sup>` : ''}</td>`;
    return `<p style="font:bold 11pt Arial;margin:8px 0 4px">${nl2br(m.title)}</p><table style="border-collapse:collapse;font:10pt Arial;margin:0 0 6px" border="1" cellspacing="0" cellpadding="3">`
      + m.head.map(r => `<tr>${r.map(th).join('')}</tr>`).join('') + m.body.map(r => `<tr>${r.map(td).join('')}</tr>`).join('') + `</table>`
      + m.notes.map(n => `<p style="font:9pt Arial;margin:1px 0">${n.sup ? `<sup>${n.sup}</sup> ` : ''}${esc(n.t)}</p>`).join('');
  }
  const tblText = m => [m.title].concat([m.head[0].map(c => c.t.replace(/\n/g, ' ')).join('\t')], m.body.map(r => r.map(c => c.t + (c.sup ? ' (' + c.sup + ')' : '')).join('\t')), m.notes.map(n => (n.sup ? n.sup + ' ' : '') + n.t)).join('\n');
  function tblCsv(models) { return models.map(m => { const hd = [], ys = m.head[1].map(c => c.t); let yi = 0; for (const c of m.head[0]) { if (c.cs) { for (let k = 0; k < c.cs; k++) hd.push(c.t.replace(/\n/g, ' ') + ' ' + ys[yi++]); } else hd.push(c.t.replace(/\n/g, ' ')); } return [csvLine([m.title]), csvLine(hd)].concat(m.body.map(r => csvLine(r.map(c => c.t + (c.sup ? ' (' + c.sup + ')' : '')))), m.notes.map(n => csvLine([(n.sup ? '(' + n.sup + ') ' : '') + n.t]))).join('\r\n'); }).join('\r\n\r\n') + '\r\n'; }
  /* a minimal .xlsx (one sheet per slope): merged headers, borders, superscript footnote letters */
  function tblXlsx(models) {
    const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), colL = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
    const names = []; const sheets = models.map((m, k) => {
      const grid = [], merges = [], occ = {}; let r = 0; const put = (r0, c0, c) => { grid.push([r0, c0, c]); };
      const layout = (rows, r0, hdr) => rows.forEach((row, ri) => { let c0 = 0; for (const c of row) { while (occ[(r0 + ri) + ',' + c0]) c0++; const rs = c.rs || 1, cs = c.cs || 1; for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) occ[(r0 + ri + a) + ',' + (c0 + b)] = 1; put(r0 + ri, c0, { ...c, hdr, rs, cs }); if (rs > 1 || cs > 1) merges.push(`${colL(c0)}${r0 + ri + 1}:${colL(c0 + cs - 1)}${r0 + ri + rs}`); c0 += cs; } });
      layout([[{ t: m.title, title: true }]], 0, false); merges.push(`A1:${colL(m.ncol - 1)}1`); layout(m.head, 1, true); layout(m.body, 3, false); const last = 3 + m.body.length; m.notes.forEach((n, i) => put(last + i, 0, { t: n.t, sup: n.sup, note: true }));
      const byRow = {}; grid.forEach(([a, b, c]) => { (byRow[a] = byRow[a] || []).push([b, c]); });
      const rowsX = Object.keys(byRow).map(Number).sort((a, b) => a - b).map(a => `<row r="${a + 1}">` + byRow[a].sort((x, y) => x[0] - y[0]).map(([b, c]) => {
        const ref = colL(b) + (a + 1), sty = c.title ? 3 : c.note ? 4 : c.hdr ? 2 : c.left ? 5 : 1;
        const cellsFill = (c.rs > 1 || c.cs > 1) && !c.title ? Array.from({ length: c.cs }, (_, q) => q ? `<c r="${colL(b + q)}${a + 1}" s="${sty}"/>` : '').join('') : '';
        const SUP = `<r><rPr><vertAlign val="superscript"/><sz val="10"/><rFont val="Arial"/></rPr><t>${X(c.sup)}</t></r>`, TXT = `<r><t xml:space="preserve">${X(c.note ? ' ' + c.t : c.t)}</t></r>`;
        if (c.sup) return `<c r="${ref}" s="${sty}" t="inlineStr"><is>${c.note ? SUP + TXT : TXT + SUP}</is></c>${cellsFill}`;
        if (/^-?\d+(\.\d+)?$/.test(c.t) && !c.hdr && !c.left) return `<c r="${ref}" s="${sty}"><v>${c.t}</v></c>${cellsFill}`;
        return `<c r="${ref}" s="${sty}" t="inlineStr"><is><t xml:space="preserve">${X(c.t)}</t></is></c>${cellsFill}`;
      }).join('') + '</row>').join('');
      let nm = (m.slope || 'Table ' + (k + 1)).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 28).trim() || 'Table'; while (names.includes(nm.toLowerCase())) nm = nm.slice(0, 25) + ' ' + (k + 1); names.push(nm.toLowerCase());
      const widths = Array.from({ length: m.ncol }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 0 ? 14 : i === m.ncol - 1 ? 46 : 13}" customWidth="1"/>`).join('');
      return { nm, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths}</cols><sheetData>${rowsX}</sheetData><mergeCells count="${merges.length}">${merges.map(q => `<mergeCell ref="${q}"/>`).join('')}</mergeCells><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>` };
    });
    const hdr = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RN = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const styles = `${hdr}<styleSheet xmlns="${NS}"><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const files = [
      { name: '[Content_Types].xml', text: `${hdr}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { name: '_rels/.rels', text: `${hdr}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RN}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: 'xl/workbook.xml', text: `${hdr}<workbook xmlns="${NS}" xmlns:r="${RN}"><sheets>${sheets.map((s, i) => `<sheet name="${X(s.nm)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', text: `${hdr}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RN}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${RN}/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', text: styles }].concat(sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: s.xml })));
    return zipStore(files.map(f => ({ name: f.name, bytes: new TextEncoder().encode(f.text) })));
  }
  function copyRich(html, text, d) {
    const ok = () => d.say('Copied. Paste it into Word, Excel or an email.');
    try { if (navigator.clipboard && window.ClipboardItem) { navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).then(ok, () => legacy()); return; } } catch (e) {}
    legacy();
    function legacy() { const el = document.createElement('div'); el.contentEditable = 'true'; el.style.cssText = 'position:fixed;left:-9999px;top:0;background:#fff'; el.innerHTML = html; document.body.appendChild(el); const rg = document.createRange(); rg.selectNodeContents(el); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg); let good = false; try { good = document.execCommand('copy'); } catch (e) {} sel.removeAllRanges(); el.remove(); if (good) ok(); else d.say('Your browser blocked copying. Use Download Excel instead.'); }
  }
  function tblBuild(groups, cfg, years, no) {
    const models = [];
    for (const g of groups) { const Ls = logs.filter(L => (regOf(L.hole).slope || '') === g).sort((a, b) => natCmp(holeName(a.hole), holeName(b.hole))); if (!Ls.length) continue; const rows = Ls.map(L => tblHoleRow(L, years, cfg.dec)); const m = tblModel(g, rows, cfg, years, no++); m.slope = g; m.errs = rows.filter(r => r.err).map(r => r.name + ': ' + r.err); models.push(m); }
    return models;
  }
  const tblYearsDefault = () => { let y = 0; logs.forEach(L => L.hole.surveys.forEach(x => { const w = surveyWhen(x); if (w) y = Math.max(y, w.getFullYear()); })); return y ? [y - 2, y - 1, y] : []; };
  /* ---------- one-click report for a slope: table + monitoring sheets + plots, in one ZIP ---------- */
  function slopeReportDialog(pre) {
    if (!logs.length) { notify('Open some logs first.'); return; } stash();
    const sl = slopeNames(), unset = logs.filter(L => !regOf(L.hole).slope).length;
    if (!sl.length && !unset) return;
    const d = dialog('Report for a slope', `<div class="info">Builds one ZIP for a slope: the summary table (Excel), a monitoring sheet for each hole (PDF) and the plots of each hole (PDF, directions A and B). Everything uses what is currently set for each hole: ticked surveys, baseline, depth ranges, alarms and your notes. Check it before it goes out.</div>
      <div class="quick" style="gap:12px;margin:8px 0;flex-wrap:wrap"><label>Slope<br><select id="sr_sl">${sl.map(x => `<option>${esc(x)}</option>`).join('')}${unset ? `<option value="">${sl.length ? '(No slope set)' : 'All open holes'}</option>` : ''}</select></label></div>
      <div style="display:flex;flex-direction:column;gap:4px"><label><input type="checkbox" id="sr_t" checked> Summary table (.xlsx)</label><label><input type="checkbox" id="sr_s" checked> Monitoring sheets (PDF, one page per hole)</label><label><input type="checkbox" id="sr_p" checked> Plots (PDF, cumulative and incremental, A and B for each hole)</label></div>
      <div class="hint" style="margin-top:8px" id="sr_n"></div>`, [{ label: 'Close' }, { label: 'Build report (ZIP)', primary: true, onclick: () => { build(); return false; } }], { wide: false });
    if (pre !== undefined) d.q('#sr_sl').value = pre;
    const idxOf = () => { const g = d.q('#sr_sl').value; return logs.map((L, i) => i).filter(i => (regOf(logs[i].hole).slope || '') === g); };
    const count = () => { d.q('#sr_n').textContent = `${idxOf().length} hole${idxOf().length === 1 ? '' : 's'} in this slope.`; }; count(); d.q('#sr_sl').onchange = count;
    async function build() {
      const idx = idxOf(); if (!idx.length) { d.say('No holes in this slope.'); return; } const g = d.q('#sr_sl').value, files = [], orig = li, safe = (g || 'All holes').replace(/[^\w\-. ]+/g, '_').trim();
      const wantT = d.q('#sr_t').checked, wantS = d.q('#sr_s').checked, wantP = d.q('#sr_p').checked; if (!wantT && !wantS && !wantP) { d.say('Tick at least one item.'); return; }
      try {
        const pdfOf = async (svgs, what) => { const imgs = await jpegPages(svgs, d, what); return new Uint8Array(await makePdf(imgs).arrayBuffer()); };
        if (wantT) { d.say('Building the table…'); prefs.tbl = Object.assign({}, TBL_DEF, prefs.tbl || {}); prefs.tbl.heads = prefs.tbl.heads || {}; const cfg = prefs.tbl, years = (cfg.years ? cfg.years.split(/[,\s]+/).map(Number).filter(y => y > 1900 && y < 2200) : []).length ? cfg.years.split(/[,\s]+/).map(Number).filter(y => y > 1900 && y < 2200) : tblYearsDefault(); const ms = tblBuild([g], cfg, years, cfg.n); if (ms.length) files.push({ name: `${safe}_summary_table.xlsx`, bytes: tblXlsx(ms) }); }
        const sheets = [], plots = [];
        for (let k = 0; k < idx.length; k++) { d.say(`Hole ${k + 1} of ${idx.length}…`); await new Promise(r => setTimeout(r, 0)); activate(idx[k]);
          if (wantS) { const sv = sheetSvg({ note: (prefs.holes[holeName(hole)] || {}).sheetNote }); if (sv) sheets.push(sv); }
          if (wantP) for (const dr of [0, 1]) { const sv = pageSvg('cd', dr); if (sv) plots.push(sv); } }
        activate(orig);
        if (wantS && sheets.length) { d.say('Making the monitoring sheets…'); files.push({ name: `${safe}_monitoring_sheets.pdf`, bytes: await pdfOf(sheets, 'Monitoring sheet') }); }
        if (wantP && plots.length) { d.say('Making the plots…'); files.push({ name: `${safe}_plots.pdf`, bytes: await pdfOf(plots, 'Plot page') }); }
        if (!files.length) { d.say('Nothing could be built: the holes need data and, for sheets, enough readings.'); return; }
        download(`${safe}_report_${new Date().toISOString().slice(0, 10)}.zip`, zipStore(files), 'application/zip'); d.say(`Saved a ZIP with ${files.length} file${files.length > 1 ? 's' : ''}: ${files.map(f => f.name).join(', ')}.`);
      } catch (e) { try { activate(orig); } catch (x) {} d.say('Could not build the report: ' + e.message); }
    }
    return d;
  }
  function summaryTableDialog() {
    if (!logs.length) { notify('Open some logs first.'); return; } stash();
    prefs.tbl = Object.assign({}, TBL_DEF, prefs.tbl || {}); prefs.tbl.heads = prefs.tbl.heads || {}; const cfg = prefs.tbl;
    const sl = slopeNames(), unset = logs.filter(L => !regOf(L.hole).slope).length;
    let lastY = 0; logs.forEach(L => L.hole.surveys.forEach(s => { const w = surveyWhen(s); if (w) lastY = Math.max(lastY, w.getFullYear()); }));
    const defYears = lastY ? [lastY - 2, lastY - 1, lastY].join(', ') : '';
    const d = dialog('Summary of readings table', `<div class="info">One table per slope, laid out like your report table. Rates are annualized vector movement rates of the depth range you defined for each hole (or its candidate movement zone if none is defined), from the resultant of A and B. Always check the numbers against your own judgement before they go in a report.</div>
      <div class="quick" style="gap:10px;align-items:end;flex-wrap:wrap;margin:6px 0">
        <label>Slope<br><select id="st_sl"><option value="*">All slopes (${sl.length}${unset ? ' + ' + unset + ' without a slope' : ''})</option>${sl.map(s => `<option>${esc(s)}</option>`).join('')}${unset && sl.length ? '<option value="">(No slope set)</option>' : ''}</select></label>
        <label>First table number<br><input type="number" id="st_n" min="1" style="width:70px" value="${cfg.n}"></label>
        <label>Years (comma separated)<br><input type="text" id="st_y" style="width:150px" value="${esc(cfg.years || defYears)}"></label>
        <label>Decimals<br><select id="st_d"><option value="0">0 (whole numbers)</option><option value="1">1</option><option value="2">2</option></select></label>
        <label>Rate method<br><select id="st_rm"><option value="vec">Vector change between surveys</option><option value="dist">Change in distance from baseline (older workbooks)</option></select></label>
        <button id="st_reg" class="sm">Slopes and hole register…</button></div>
      <div class="quick" style="gap:14px;margin:4px 0"><label><input type="checkbox" id="st_x"> Total depth, stick-up and readings columns</label><label><input type="checkbox" id="st_lr"> “Last read …” in Comments</label><label><input type="checkbox" id="st_mn"> Rate-method note under each table</label></div>
      <details class="shedit"><summary>✎ Edit title, headings and notes</summary><div style="margin-top:6px"><label>Title (use {n}, {slope}, {lines})<br><input type="text" id="st_title" style="width:100%" value="${esc(cfg.title)}"></label><div id="st_heads" style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin-top:6px"></div>
        <label style="display:block;margin-top:6px">Extra notes under every table (one per line)<br><textarea id="st_notes" rows="2" style="width:100%">${esc(cfg.notes)}</textarea></label><div class="hint">A blank box stays blank. Footnote letters for periods that are not about 12 months are added automatically.</div></div></details>
      <div id="st_prev" style="max-height:44vh;overflow:auto;border:1px solid var(--line,#ccc);padding:6px;margin-top:8px;background:#fff;color:#000"></div>`,
      [{ label: 'Copy for Word', onclick: () => { out(); copyRich(cur.html, cur.text, d); return false; } }, { label: 'Download Excel (.xlsx)', onclick: () => { out(); if (!cur.models.length) return false; download('openTILT_summary_tables.xlsx', tblXlsx(cur.models), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); return false; } }, { label: 'Download CSV', onclick: () => { out(); if (!cur.models.length) return false; download('openTILT_summary_tables.csv', '\ufeff' + tblCsv(cur.models), 'text/csv'); return false; } }, { label: 'Close', primary: true }], { wide: true });
    d.q('#st_x').checked = !!cfg.extras; d.q('#st_lr').checked = !!cfg.lastRead; d.q('#st_d').value = String(cfg.dec || 0); d.q('#st_rm').value = cfg.rm === 'dist' ? 'dist' : 'vec'; d.q('#st_mn').checked = cfg.mnote !== false;
    d.q('#st_heads').innerHTML = TBL_HEADS.map(([k, v]) => `<label style="font-size:11px">${esc(v.replace(/\n/g, ' '))}<br><textarea rows="1" data-h="${k}" style="width:100%">${esc(cfg.heads[k] !== undefined ? cfg.heads[k] : v)}</textarea></label>`).join('');
    let cur = { models: [], html: '', text: '' };
    function out() {
      cfg.n = Math.max(1, +d.q('#st_n').value || 1); cfg.years = d.q('#st_y').value.trim(); cfg.dec = +d.q('#st_d').value; cfg.extras = d.q('#st_x').checked; cfg.lastRead = d.q('#st_lr').checked; cfg.rm = d.q('#st_rm').value; cfg.mnote = d.q('#st_mn').checked; cfg.title = d.q('#st_title').value; cfg.notes = d.q('#st_notes').value;
      d.qa('[data-h]').forEach(t => { const def = TBL_HEADS.find(x => x[0] === t.dataset.h)[1]; if (t.value === def) delete cfg.heads[t.dataset.h]; else cfg.heads[t.dataset.h] = t.value; }); savePrefs0();
      const years = (cfg.years || defYears).split(/[,\s]+/).map(Number).filter(y => y > 1900 && y < 2200); if (!years.length) { d.say('Enter at least one year, e.g. 2023, 2024, 2025.'); cur = { models: [], html: '', text: '' }; return; }
      const sel = d.q('#st_sl').value, groups = sel === '*' ? sl.concat(unset ? [''] : []) : [sel]; const models = tblBuild(groups, cfg, years, cfg.n);
      cur = { models, html: models.map(m => tblHtml(m)).join('<br>'), text: models.map(tblText).join('\n\n') };
      d.q('#st_prev').innerHTML = cur.html || '<div class="hint">No holes in this selection.</div>'; const er = models.flatMap(m => m.errs); if (er.length) d.say('Could not calculate: ' + er.join('; '));
    }
    d.el.addEventListener('change', out); d.el.addEventListener('input', e => { if (e.target.matches('[data-h],#st_title,#st_notes,#st_y,#st_n')) { clearTimeout(out.t); out.t = setTimeout(out, 350); } });
    d.q('#st_reg').onclick = () => { const r = registerDialog(); const cl = r.close; r.close = () => { cl(); d.close(); summaryTableDialog(); }; };
    setTimeout(out, 20); return d;
  }
  /* ---------- hole list (many instruments) ---------- */
  /* jump between holes that need attention: overdue, flagged, or a data check */
  function attention(L) { const st = calcStat(L), di = dueInfo(L.hole), r = []; if (qaShow(st.lv)) r.push('data check'); if (st.flagged) r.push('flagged'); if (di.state === 'overdue') r.push('overdue'); return r; }
  async function goNextAttention(dir) {
    if (logs.length < 2) { $('status').textContent = 'Open more than one log to jump between holes.'; return; } stash(); const n = logs.length;
    for (let k = 1; k < n; k++) { const i = ((li + (dir || 1) * k) % n + n) % n, r = (() => { try { return attention(logs[i]); } catch (e) { return []; } })(); if (r.length) { if (!await switchBorehole(i)) return; $('status').textContent = `${holeName(logs[i].hole)}: ${r.join(', ')}.`; return; } }
    $('status').textContent = 'No other hole is overdue, flagged or has a data check.';
  }
  let hScrolled = -2; const hfilt = { q: '', f: 'all', s: 'name', touched: false, shut: new Set() }; let hQueue = [], hTimer = null;
  const statKey = L => [ver, JSON.stringify((prefs.holes[holeName(L.hole)] || {}).alarms || ''), L.hole.surveys.length, L.hole.surveys.indexOf(L.base), opt.corr, opt.cmp, L.hole.surveys.filter(s => s.excluded).length].join('|');
  function calcStat(L) {
    const key = statKey(L); if (L._st && L._st.key === key) return L._st;
    let S = null; try { applyReviews(L.hole); S = summarize(L.hole, L.base, optFor(L.hole), azFor(L.hole), Date.now()); } catch (e) {}
    const m = S && S.main, r = m && (m.rates[90] || m.rates.long), a = m && m.acc, ex = prefs.holes[holeName(L.hole)] || {};
    L._st = { key, S, lv: S ? S.qa.level : 0, rate: r ? r.rate : NaN, trend: !a ? '·' : a.flag ? (a.now > a.before ? '↑' : '↓') : '→', flagged: Object.values(ex.reviews || {}).some(x => x.status === 'flagged'), alr: alarmFor(L) };
    return L._st;
  }
  function holesList() {
    floatApply(); const side = useSideHoleList(), pnl = $('holesPnl'); pnl.style.display = side ? '' : 'none'; $('holesNav').innerHTML = side && navMode() !== 'float' ? navSeg(true) : ''; const hfn = document.querySelector('#holeFloat .hfnav'); if (hfn) hfn.innerHTML = side && navMode() === 'float' ? navSeg(true) : '';
    if (!side) { $('hList').innerHTML = ''; hbNavUpdate(); return; } stash();
    const box = $('hList'), q = hfilt.q.toLowerCase(); let stale = 0;
    let rows = logs.map((L, i) => { const fresh = L._st && L._st.key === statKey(L); if (!fresh) stale++; return { L, i, st: L._st || { lv: 0, rate: NaN, trend: '', flagged: false }, fresh }; }).filter(r => holeName(r.L.hole).toLowerCase().includes(q) || r.L.fileName.toLowerCase().includes(q));
    /* Needs attention: same rule as Site Overview: a Data QA warning you can see, a flagged survey, an alarm exceedance, or an overdue survey */
    if (hfilt.f === 'review') rows = rows.filter(r => (r.fresh && qaShow(r.st.lv)) || r.st.flagged || (r.st.alr && r.st.alr.hit) || dueInfo(r.L.hole).state === 'overdue'); if (hfilt.f === 'unsaved') rows = rows.filter(r => r.L.dirty);
    const eff = hfilt.touched ? hfilt.s : (logs.some(L => regOf(L.hole).slope) ? 'slope' : hfilt.s); if ($('hSort').value !== eff) $('hSort').value = eff; const slOf = r => regOf(r.L.hole).slope || '';
    if (eff === 'slope') rows.sort((a, b) => (slOf(a) ? 0 : 1) - (slOf(b) ? 0 : 1) || natCmp(slOf(a), slOf(b)) || natCmp(holeName(a.L.hole), holeName(b.L.hole))); else if (eff === 'rate') rows.sort((a, b) => (isFinite(b.st.rate) ? b.st.rate : -1) - (isFinite(a.st.rate) ? a.st.rate : -1)); else if (eff === 'qa') rows.sort((a, b) => b.st.lv - a.st.lv); else rows.sort((a, b) => holeName(a.L.hole).localeCompare(holeName(b.L.hole), undefined, { numeric: true }));
    let lastG = null; const grp = r => { if (eff !== 'slope') return ''; const g = slOf(r); if (g === lastG) return ''; lastG = g; const n = rows.filter(x => slOf(x) === g).length; return `<div class="hgrp" data-g="${esc(g)}"><span>${hfilt.shut.has(g) ? '▸' : '▾'} ${esc(g || 'No slope set')}</span><span>${n}</span></div>`; };
    box.innerHTML = rows.map(r => grp(r) + (eff === 'slope' && hfilt.shut.has(slOf(r)) ? '' : `<div class="hrow${r.i === li ? ' on' : ''}" data-i="${r.i}" role="button" tabindex="0"${r.i === li ? ' aria-current="true"' : ''} aria-label="${esc(holeName(r.L.hole))}${r.L.dirty ? ', unsaved changes' : ''}"><span class="dot ${r.fresh && qaShow(r.st.lv) ? ['g', 'y', 'r'][r.st.lv] : ''}" style="${r.fresh && qaShow(r.st.lv) ? '' : 'background:#e3e6eb'}" title="${r.fresh && qaShow(r.st.lv) ? ['Data QA: pass', 'Data QA: REVIEW: an automated check found something worth a look in the latest survey', 'Data QA: CHECK DATA: automated checks suggest the latest survey may be bad (e.g. checksum failures, A/B swap). Open Review to look at it and accept, flag or exclude it.'][r.st.lv] : 'No Data QA warning for the latest survey'}"></span><span class="nm" title="${esc(r.L.fileName)}">${esc(holeName(r.L.hole))}${fileTag(r.L)}${r.L.dirty ? ' •' : ''}${r.st.flagged && qaMode() === 'full' ? ' ⚑' : ''}</span><span class="rt">${(() => { const di = dueInfo(r.L.hole); return di.state === 'overdue' ? `<span class="odc" title="Survey overdue by ${di.late} d">overdue</span> ` : ''; })()}${r.fresh && isFinite(r.st.rate) ? r.st.rate.toFixed(1) + ' mm/yr' + (r.st.trend && r.st.trend !== '·' ? ' ' + r.st.trend : '') : r.fresh ? '' : '…'}</span><button type="button" class="x" data-x="${r.i}" title="Close this log" aria-label="Close ${esc(r.L.fileName)}">×</button></div>`)).join('') || '<div class="hint" style="padding:6px">No instruments match.</div>';
    $('sum_holes').textContent = `${rows.length}/${logs.length}`; hbNavUpdate();
    if (hScrolled !== li) { hScrolled = li; const on = box.querySelector('.hrow.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }
    if (stale && !hTimer) { hQueue = logs.filter(L => !(L._st && L._st.key === statKey(L))); hTimer = setTimeout(function step() { const L = hQueue.shift(); if (L && logs.includes(L)) { try { calcStat(L); } catch (e) {} } if (hQueue.length) hTimer = setTimeout(step, 15); else { hTimer = null; holesList(); } }, 15); }
  }
  $('hList').onclick = e => { const g = e.target.closest('.hgrp'); if (g) { const k = g.dataset.g; if (hfilt.shut.has(k)) hfilt.shut.delete(k); else hfilt.shut.add(k); holesList(); return; } const x = e.target.closest('[data-x]'); if (x) { e.stopPropagation(); closeLog(+x.dataset.x); return; } const r = e.target.closest('.hrow'); if (r && +r.dataset.i !== li) switchBorehole(+r.dataset.i); };
  $('hList').onkeydown = e => { if (e.key !== 'Enter' && e.key !== ' ') return; const r = e.target.closest('.hrow'); if (!r || e.target.closest('[data-x]')) return; e.preventDefault(); if (+r.dataset.i !== li) switchBorehole(+r.dataset.i, '#hList .hrow.on'); };
  /* navigation toggle (panel header and tab strip): real buttons, keyboard operable, does not re-render plots */
  document.addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (!b) return; e.stopPropagation(); e.preventDefault(); setNavMode(b.dataset.nav); }, true);
  addEventListener('resize', () => { clearTimeout(window.__hfR); window.__hfR = setTimeout(() => { if (logs.length >= 2) navApply(); }, 200); });
  $('hSearch').oninput = e => { hfilt.q = e.target.value; holesList(); }; $('hFilter').onchange = e => { hfilt.f = e.target.value; holesList(); }; $('hSort').onchange = e => { hfilt.s = e.target.value; hfilt.touched = true; holesList(); };
  /* ---------- command search (Ctrl+K) ---------- */
  function commands() {
    const H = !!hole, c = (t, run, k, need) => ({ t, run, k: k || '', need }), clickId = id => () => $(id).click();
    const setPt = v => () => choosePlot(v,dir);
    const list = [
      c('Open log(s)…', clickId('btnOpen')), c('Linked folders (logs and field files)', linkDialog, 'onedrive folder link connect'), c('Update from field files folder', updateFromFieldFolder, 'new csv field onedrive'), c('Open all logs from linked folder', openLinkedFolder, 'onedrive folder'), c('Import RST CSV…', clickId('btnImport'), 'csv field'), c('Import SAA or legacy RPP…', clickId('fileImp'), 'rpp saa dat'), c('Update logs from a folder…', () => $('fileDir').click(), 'batch patch folder drop'), c('Save .gtl', clickId('btnSave'), '', 'hole'),
      c('Save project (.opentilt)', saveProject, '', 'hole'), c('Open project (.opentilt)…', () => $('fileProj').click()), 
      c('Monitoring summary', () => summaryDialog(), 'dashboard rates movement', 'hole'), c('Candidate movement zones', () => summaryDialog('zones'), 'shear detect', 'hole'), c('Review latest survey', () => reviewDialog(), 'accept exclude flag qa', 'hole'), c('Review log', reviewLogDialog, '', 'hole'),
      c('Review surveys (data checks, latest survey, decisions)', qaDialog, 'checksum quality', 'hole'), c('QA/QC messages: hidden, alerts or full (Preferences)', prefsDialog, 'hide qa settings clean display'), c('Readings and checksums…', () => readingsDialog(), 'edit', 'hole'), c('Movement analysis', movementDialog, 'compare two surveys direction', 'hole'),
      c('Displacement vs time table (A and B)', dtTableDialog, 'dt tabulate', 'hole'), c('Alarm levels…', alarmsDialog, 'trigger', 'hole'), c('Probe bias and checksum helper…', biasDialog, '', 'hole'), c('Compare with GTILT output…', compareOutDialog, 'verify out', 'hole'),
      c('Summary of readings table (per slope, for the report)', summaryTableDialog, 'report table word excel annualized rate'), c('Report for a slope (table, sheets and plots in one ZIP)', () => slopeReportDialog(), 'one click report slope zip pdf'), c('Slopes and hole register', registerDialog, 'slope line installation year status'), c('Compare logs / monitoring table', compareDialog, 'all holes', 'hole'), c('Next hole to check (overdue, flagged, data check)', () => goNextAttention(1), 'next review queue jump'), c('Previous hole to check', () => goNextAttention(-1), 'back'), c('Undo last field-data update', () => undoBatch(), 'batch revert folder', ''), c('Back up or restore settings', settingsBackupDialog, 'export import prefs alarms'), c('Site overview: all holes, overdue surveys', siteOverview, 'triage table due overdue schedule interval'), c('Monitoring events and overlays…', eventsDialog, 'rainfall', 'hole'), c('Calculation audit', auditDialog, 'trust confidence', 'hole'), c('Geology / stratigraphy…', stratDialog, '', 'hole'),
      c('Main header…', mainHeaderDialog, '', 'hole'), c('Spiral data…', spiralDialog, '', 'hole'), c('Corrections panel', clickId('btnCorrToggle'), 'za zb rota cal bias sensitivity', 'hole'), c('Probe sensitivity (Cal_A / Cal_B)…', probeDialog, 'sensitivity factor calibration probe serial cal_a cal_b', 'hole'), c('Plot colours…', coloursQuickDialog, 'colour color palette survey latest red'), c('Axes and zoom panel', clickId('btnAxes'), 'scale range', 'hole'), c('Plot settings', clickId('btnSettings'), 'layout symbols', 'hole'),
      c('Select surveys by month / period…', periodDialog, 'tick', 'hole'), c('One-page monitoring sheet…', sheetDialog, 'report print pdf summary page', 'hole'), c('SI profiles and audit PDF…', () => siDialog(false), 'classic inclinalysis checksums histogram', 'hole'), c('Export plots to PDF…', pdfDialog, '', 'hole'), c('Batch PDF: all open logs…', batchPdfDialog, '', 'hole'), c('Save plot as PNG', savePng, 'image', 'hole'), c('Print…', () => window.print(), '', 'hole'),
      c('Plot: cumulative + incremental', setPt('cd'), '', 'hole'), c('Plot: casing profile (AP)', setPt('ap'), '', 'hole'), c('Plot: resultant', setPt('res'), '', 'hole'), c('Plot: displacement vs time (DT)', setPt('dt'), '', 'hole'), c('Plot: shear strain vs time (SST)', setPt('sst'), '', 'hole'), c('Plot: rate vs time', setPt('rate'), '', 'hole'), c('Plot: plan view', setPt('xy'), '', 'hole'),
      c('Direction A', () => document.querySelector('#dirSeg [data-d="0"]').click(), '', 'hole'), c('Direction B', () => document.querySelector('#dirSeg [data-d="1"]').click(), '', 'hole'), c('Raw view', () => document.querySelector('#procSeg [data-p=raw]').click(), '', 'hole'), c('Corrected view', () => document.querySelector('#procSeg [data-p=corr]').click(), '', 'hole'),
      c('Focus mode', () => focusSet(!document.body.classList.contains('focus')), 'hide panels'), c('Advanced tools on/off', toggleAdv, 'simple toolbar'), c('Undo', undo), c('Redo', redo), c('Refresh', refreshAll, 'redraw'), c('Include notes when printing on/off', togglePrintBars, 'print corrected raw qa strip'), c('Average the ticked surveys into a new set', averageTicked, 'mean combine', 'hole'), c('Preferences…', prefsDialog, 'settings heading')];
    logs.forEach((L, i) => { const r = regOf(L.hole), x = c('Go to hole: ' + holeName(L.hole), () => switchBorehole(i), 'switch open ' + L.fileName + ' ' + (r.slope || '') + ' ' + (r.line || '')); x.hole = true; x.n = holeName(L.hole); x.hk = (holeName(L.hole) + ' ' + L.fileName + ' ' + (r.slope || '') + ' ' + (r.line || '')).toLowerCase(); x.sub = [r.slope, r.line ? 'Line ' + r.line : ''].filter(Boolean).join(' · '); list.push(x); });
    return list.filter(x => !x.need || H);
  }
  function palette(pre, holesOnly) {
    if (typeof pre !== 'string') pre = ''; if ($('pal')) return; const all = commands().filter(x => !holesOnly || x.hole); const ov = document.createElement('div'); ov.id = 'pal';
    ov.innerHTML = `<div class="box"><input type="text" id="palIn" placeholder="${holesOnly ? 'Jump to a hole: type part of its name or slope…' : 'Type a command or a hole name…'}" autocomplete="off"><div id="palList"></div></div>`; document.body.appendChild(ov);
    const inp = ov.querySelector('#palIn'), box = ov.querySelector('#palList'); let sel = 0, cur = [];
    const draw = () => { const ws = inp.value.toLowerCase().split(/\s+/).filter(Boolean); cur = all.filter(x => { const s = holesOnly && x.hk ? x.hk : (x.t + ' ' + x.k).toLowerCase(); return ws.every(w => s.includes(w)); }).sort((a, b) => { const nm = x => (x.n || x.t).toLowerCase(), sa = ws.length && nm(a).startsWith(ws[0]) ? 0 : 1, sb = ws.length && nm(b).startsWith(ws[0]) ? 0 : 1; return sa - sb; }).slice(0, holesOnly ? 30 : 12); sel = Math.min(sel, Math.max(0, cur.length - 1)); box.innerHTML = cur.length ? cur.map((x, i) => `<div class="it${i === sel ? ' on' : ''}" data-i="${i}"><span>${esc(x.hole && holesOnly ? x.n : x.t)}${x.hole && x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></div>`).join('') : '<div class="none">No matching command.</div>'; };
    const close = () => ov.remove(), run = i => { const x = cur[i]; if (!x) return; close(); setTimeout(() => { try { x.run(); } catch (e) { banner(['Could not run: ' + e.message]); } }, 0); };
    inp.oninput = () => { sel = 0; draw(); }; box.onclick = e => { const it = e.target.closest('.it'); if (it) run(+it.dataset.i); };
    ov.onmousedown = e => { if (e.target === ov) close(); };
    inp.onkeydown = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown') { sel = Math.min(cur.length - 1, sel + 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); } else if (e.key === 'Enter') run(sel); };
    if (pre) inp.value = pre; draw(); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
  }
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); palette(); } });
  /* start typing anywhere to jump to a hole (F, [ and ] keep their own jobs) */
  document.addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !/[a-z0-9\/]/i.test(e.key) || /^[fF]$/.test(e.key)) return; const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName) || t.isContentEditable)) return; if (document.querySelector('.ov') || $('pal') || logs.length < 2) return; e.preventDefault(); palette(e.key === '/' ? '' : e.key, true); });
  /* ---------- right-click menu on the plot ---------- */
  $('view').addEventListener('contextmenu', e => {
    if (!hole || !prefs.ui.adv) return; /* plot right-click menu only with advanced controls on */ e.preventDefault(); const S = currentSummary(), latest = datedSorted(hole, base).pop(), c = id => () => $(id).click();
    const anchor = { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY - 4 }) };
    menu(anchor, [['Axes and zoom…', c('btnAxes')], [opt.corr || opt.cmp ? 'Switch to Raw view' : 'Switch to Corrected view', () => document.querySelector('#procSeg [data-p=' + (opt.corr || opt.cmp ? 'raw' : 'corr') + ']').click()],
      S && S.zone ? ['Highlight the candidate movement zone', () => { hilite = { lo: S.zone.lo, hi: S.zone.hi }; render(); }] : null, hilite && hilite.lo !== undefined ? ['Clear zone highlight', () => { hilite = -1; render(); }] : null, null,
      ['Add a monitoring event…', eventsDialog], latest && latest !== base ? ['Exclude the latest survey…', async () => { const n = await askText('Exclude the latest survey', 'Exclude it from interpretation. Why?', '', 'Exclude'); if (n !== null) setReview(latest, 'excluded', n); }] : null, latest && latest !== base ? ['Flag the latest survey for review…', async () => { const n = await askText('Flag the latest survey', 'Note: what should be checked?', '', 'Flag'); if (n !== null) setReview(latest, 'flagged', n); }] : null, null,
      ['Save plot as PNG', savePng], ['Print…', () => window.print()], ['Focus mode', () => focusSet(!document.body.classList.contains('focus'))], ['Search commands (Ctrl+K)', palette]]);
  });

  /* ---------- welcome screen, help and tour ---------- */
  function emptyWorkspace() {
    return '<div class="empty-open"><button class="primary" id="pickWorkspace">Open files</button>' +
      '<p>Drop a log, project or supported readings here</p>' +
      '<small>GTL · openTILT · RST CSV · RPP · SAAv DAT</small>' +
      '<small>Preview · Verify results independently. Recovery data may remain in this browser.</small></div>';
  }
  $('workspaceFiles').onchange = async e => {
    const files = Array.from(e.target.files);
    e.target.value = '';
    if (files.length) await handleFiles(files);
  };
  function shortcutsDialog() {
    dialog('Keyboard shortcuts and tips', `<div class="kb"><kbd>Ctrl + K</kbd><span>Search every command or jump to a hole</span><kbd>F</kbd><span>Focus mode: hide panels, show only the plot</span><kbd>Alt + ↓ / ↑</kbd><span>Next / previous open instrument, in list order (wraps around)</span><kbd>] / [</kbd><span>Jump to the next / previous instrument that is overdue, flagged or has a data check</span><kbd>Ctrl + Z / Y</kbd><span>Undo / redo</span><kbd>?</kbd><span>This list</span><kbd>Right-click</kbd><span>On the plot, with advanced controls on (Preferences): axes, zoom, exclude or flag the latest survey</span><kbd>Double-click</kbd><span>A survey in the list: open its corrections</span><kbd>Drop files</kbd><span>Drop .gtl, .rpp, .csv, .dat or a whole folder anywhere</span></div>
      <p class="hint" style="margin-top:12px">Nothing changes your original files. "Save copy" downloads a new .gtl. QA/QC messages and screen settings are under <b>More → Preferences</b>; advanced options are under <b>More</b>.</p>`, [{ label: 'Close', primary: true }]);
  }
  function aboutDialog() { dialog('About openTILT', '<p>openTILT reads and writes GTILT .gtl logs, imports RST .csv / legacy .rpp and Measurand SAA .dat data, and gives plots, tables and monitoring summaries. Candidate movement zones, QA flags and rates are screening aids: confirm them against the profiles and your site information.</p><p class="hint">Your original files are never changed.</p>', [{ label: 'Close', primary: true }]); }
  $('btnHelp').onclick = e => { e.stopPropagation(); menu(e.target, [['Keyboard shortcuts and tips', shortcutsDialog], ['Search every command (Ctrl+K)', palette], ['What is this? (about openTILT)', () => dialog('About openTILT', '<p>openTILT reads and writes GTILT .gtl logs, imports RST .csv / legacy .rpp and Measurand SAA .dat data, and gives plots, tables and monitoring summaries. Candidate movement zones, QA flags and rates are screening aids: confirm them against the profiles and your site information.</p><p class="hint">Your original files are never changed.</p>', [{ label: 'Close', primary: true }])]]); };
  document.addEventListener('keydown', e => { if (e.key !== '?') return; const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return; if (document.querySelector('.ov')) return; shortcutsDialog(); });
  /* plot size */
  const zoomApply = () => { const z = +prefs.ui.pz || 1, v = $('view'); if (z === 1) { v.removeAttribute('data-z'); v.style.removeProperty('--pz'); } else { v.setAttribute('data-z', '1'); v.style.setProperty('--pz', z); } $('zoomSel').value = String(z); };
  $('zoomSel').onchange = e => { prefs.ui.pz = +e.target.value; uiSave(); zoomApply(); };
  /* small screens: side panels slide in */
  const sideSet = on => document.body.classList.toggle('sideopen', on);
  $('btnSide').onclick = () => sideSet(!document.body.classList.contains('sideopen')); $('btnSideClose').onclick = () => sideSet(false);
  $('view').addEventListener('click', () => { if (document.body.classList.contains('sideopen')) sideSet(false); });
  /* accessibility: names for icon-only controls, pressed state of toggles */
  function a11y() {
    $('btnMore').setAttribute('aria-haspopup', 'menu'); ['btnAnalyze', 'btnOut'].forEach(id => { const b = $(id); if (b) b.setAttribute('aria-haspopup', 'menu'); });
    document.querySelectorAll('#dirSeg button, #procSeg button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false'));
    document.querySelectorAll('.menu').forEach(m => { m.setAttribute('role', 'menu'); m.querySelectorAll('div:not(.mh)').forEach(d => { d.setAttribute('role', 'menuitem'); d.tabIndex = 0; }); });
    $('sumbar').setAttribute('role', 'status'); $('list').setAttribute('role', 'group'); $('list').setAttribute('aria-label', 'Surveys');
  }
  new MutationObserver(a11y).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('keydown', e => activeMenu?.keydown(e), true);
  zoomApply(); a11y();
  window.__openTILT = { movement: movementDialog, holeExtra: () => holeExtra(), movementRows: () => { syncSkew(); return movementTable(hole, selected().filter(s => s !== base), base, opt, moveLevel, azBase()); }, load, openFiles, closeLog, activate, get logs() { return logs; }, get li() { return li; }, load2: load, importFiles, get hole() { return hole; }, get opt() { return opt; }, setType: t => { ptype = t; $('ptype').value = t; render(); }, setDir: d => { dir = d; render(); }, get state() { return { ptype, dir, base, checked, corrSet }; }, openDrawer: () => { drawerOpen = true; drawer(); }, readings: readingsDialog, scales: scalesDialog, applyCorrection, setCorrSet: s => { corrSet = s; drawer(); }, render };
  render(); offerRecovery();
})();

