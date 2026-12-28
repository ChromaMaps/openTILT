// Private paired check. Reads two processed exports, prints counts and optionally writes the exceptions.
//   node tools/compare-vdv.mjs VDV.dat GTILT.dat
//   node tools/compare-vdv.mjs VDV.dat GTILT.dat --map '{"xy":1,"z":1,"x":1,"y":1,"order":"same"}' --out ../private/exceptions.csv
// The first form only lists how each interpretation scores. Choose the map from the export settings and Viewer evidence.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url), core = require('../src/core.js'), vdv = require('../src/vdv.js')
const [a, b, ...rest] = process.argv.slice(2), opt = n => rest.includes(n) ? rest[rest.indexOf(n) + 1] : ''
if (!a || !b) throw Error('Give the VDV file, then the gTILT-template file.')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = opt('--out')
if (out) {
  const target = path.resolve(out), rel = path.relative(root, fs.realpathSync(path.dirname(target)))
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw Error('Write field results outside the repository.')
  if (fs.existsSync(target)) throw Error('Output exists. Choose a new name.')
}
const v = vdv.parseVdv(fs.readFileSync(a, 'latin1')), g = core.parseAtlas3(fs.readFileSync(b, 'latin1'))
console.log({ vdvRecords: v.records.length, vdvReadable: v.nOk, vertices: v.vertices.length, decimals: v.decimals, rowsBeforeHeader: v.preamble.length,
  rowsAfterHeader: v.afterHeader.length, variantNames: v.variants.length, otherColumns: v.other, gtiltRecords: g.datasets.length, gtiltAccepted: g.nOk, gtiltHeld: g.datasets.length - g.nOk })
if (!opt('--map')) console.table(vdv.screenVdv(v, g).slice(0, 12))
else {
  const r = vdv.compareVdv(v, g, JSON.parse(opt('--map')))
  const { exceptions, grid, onlyVdv, onlyGtilt, ambiguous, unreadable, guard, ...summary } = r
  console.dir({ ...summary, onlyVdv: onlyVdv.length, onlyGtilt: onlyGtilt.length, ambiguous: ambiguous.length, unreadable: unreadable.length,
    guard: { vdv: guard.vdv, gtilt: guard.gtilt, disagree: guard.disagree.length }, exceptions: exceptions.length }, { depth: 4 })
  console.table(grid)
  if (out) {
    const lines = ['status,time,quantity,vertex,vdv_source,vdv_as_tested,gtilt,difference']
    const add = (status, list) => list.forEach(s => lines.push(status + ',' + s))
    add('only in VDV', onlyVdv); add('only in gTILT', onlyGtilt); add('repeated time', ambiguous); add('unreadable', unreadable)
    guard.disagree.forEach(d => lines.push(['guard differs', d.stamp, 'segments', '', d.vdv.join('|'), '', d.gtilt.join('|'), ''].join(',')))
    exceptions.forEach(e => lines.push(['outside printed precision', e.stamp, e.quantity, e.vertex, e.vdv, e.vdvAsTested, e.gtilt, e.difference].join(',')))
    fs.writeFileSync(out, lines.join('\r\n'), { flag: 'wx' })
  }
}
