# openTILT handoff and SAAV roadmap

**Checkpoint — 27 December 2026.** P2.7 is on main at [7e12cb7](https://github.com/ChromaMaps/openTILT/commit/7e12cb79031d1996755a2a9e5b1ccb0cbaa6fb69). P3 is planned. Start with **P3.0 and P3.1 together** when integration is requested. No raw conversion work has been approved for this phase.

[Launch the public preview](https://chromamaps.github.io/openTILT/) · [Current capabilities and limitations](README.md)

## Start here

1. Read the current README and check main for changes since this checkpoint. Keep changes in openTILT. Leave GeoTilt and vwp-reader alone.
2. Keep the desktop browser app usable offline by opening index.html with the src folder beside it. Preserve local file processing and the existing network restrictions. GitHub Pages serves the public preview from main at the repository root.
3. Use synthetic fixtures in GitHub. Keep field logs, screenshots, calibration files, client references, private paths and vendor outputs outside this public repository. Work from copies and preserve originals. Never infer access to private data or software from this document.
4. Run `node tests/core.js` and `node tests/review.js`. Check the browser too. Exercise import, tabulation, PDF ordering and GTL save/reopen. Record coverage, software versions and unresolved differences before changing phase status.

## Current SI baseline

- CSV is the preferred field input. Keep RPP compatibility. A metric instrument constant of 25,000 gives 12,500 at 30 degrees. Preserve stored sensitivities and flag questionable values for review.
- Preserve Classic figures, movable pages, DT tabulation and native GTL header, subheader and drawing records. Classic compare is a separate comparison setting. See the README for its correction and clock assumptions.
- Prior local checks in the tested configurations matched 115 readable GTL round trips, 3,198 field absolute coordinates and 465 DT displacement values. One zero-interval file was excluded. Of 438 latest-increment rates, one irregular synthetic interval differed by 0.0001 mm/day. These comparisons do not establish engineering acceptance or general printer parity.
- Keep gTILT, spreadsheet and issued table values separately when they disagree. Flag differences for human review. Keep VWP in the longer-term plan, starting with the calibration register and manual readings. Exclude the VWP study lab.

## SAAV implementation path

The preview already imports some processed Atlas_3 data. Inspect `parseAtlas3`, `saaToReadings`, `saaStamp` and `newHoleFromSaa` in src/core.js plus `pickSaa`, `importSaa` and bulk intake in src/workspace.js. Figures live in src/plots.js. Check src/review.js before reusing SI-specific checks for arrays.

Keep full-precision Cartesian coordinates, original timestamps, units, reference end, segment order and lengths, axis convention, source format, transformation settings and diagnostics. Derive gTILT-equivalent readings only for compatibility. Distinguish logger data from processed files by structure because both can use the .dat extension.

| Phase | Work | Evidence needed to proceed |
| --- | --- | --- |
| P3.0 | Use SAASuite as a reference. Record Raw2Data version, export template, units, baseline, reference end, orientation, adjustments and filtering. | Generate gTILT and VDV exports from the same private test history and settings. Retain a settings record and independent Viewer checks. |
| P3.1 | Validate and extend processed gTILT template import. Reuse the existing parser where appropriate. | Check timestamps, station count, units, X/Y signs, depth alignment and both axes against gTILT. Verify duplicate imports and GTL round trips. |
| P3.2 | Add a VDV adapter using a confirmed export. | Match equivalent stations and times to P3.1 before rounding. Explain missing or differently referenced fields. Never silently guess units. |
| P3.2a | Check VDV interoperability with Cambio Earth using a known successful import. | Reconcile the same readings across Raw2Data, openTILT and Cambio before claiming compatibility. See the checks below. |
| P3.3 | Compute incremental, cumulative, absolute, resultant and DT profiles. | Test known displacements, reversed segment order, fixed-end reversal, 90-degree rotation and unequal lengths. Flag unsupported geometry. |
| P3.4 | Handle long histories, incremental imports and survey selection. | Reimporting identical records adds none. Preserve conflicts, gaps and original timestamps. Test responsiveness on large files. Keep folder monitoring optional. |
| P3.5 | Add array-specific diagnostics and review. | Check missing or invalid segments, temperature, discontinuities and communication gaps where available. Keep raw observations and review decisions separate. |
| P3.6 | Reuse geology, Classic figures, reorderable PDF pages, tables and GTL exchange. | Compare printed dates, scales, legends, zone bounds and displacement/rates. Offer SI overlays only after verifying common datum and orientation. |
| P3.7 | Later feasibility study for direct raw logger .dat conversion without SAASuite. | Establish whether documented calibration, temperature, orientation and geometry inputs are sufficient. Keep experimental output separate from reporting. |
| P3.8 | Independently validate any new converter. | Use held-out arrays, dates and settings. Compare intermediate and final values to manufacturer output and independent checks. Require reviewed tolerances and record unresolved limits. |

## P3.2a — Cambio Earth VDV comparison

**Planned, unverified.** During P3.0, retain a private copy of a Measurand VDV template .dat file already accepted by Cambio and the corresponding import settings and results. Prefer a numeric table over a screenshot. Start with read-only review. Keep account, project and instrument details out of GitHub.

1. Compare the original export with the file supplied to Cambio. Record any renaming, column mapping, unit conversion or other preprocessing. Distinguish processed VDV data from raw logger data.
2. Match counts, timestamps and time zones, segment order, depth datum, fixed end, axis signs, rotation and units. Check whether plotted values represent positions or changes from a baseline. Record filtering, averaging and any re-zeroing.
3. Compare signed movement on both axes at the top, middle and bottom for the first, middle and latest common times, then compare the full overlap where available. Check a known movement and gaps or duplicates. Preserve source values and explain differences before applying a tolerance.
4. Keep shared VDV parsing independent of the destination. Add a selectable mapping only for demonstrated differences, with a synthetic regression test. Recheck the gTILT path. If no differences are found, document the shared settings.
5. If outbound VDV files are later requested, validate a synthetic openTILT export in an authorized test environment before claiming write compatibility. Reading an existing import does not establish export support. No production uploads or automatic synchronization are part of this review.

## First working session

Use a local copy of one representative array project. Confirm that calibration matches the instrument. Record whether it is a casing retrofit or direct installation, segment geometry, logging interval, clock basis, reference end, baseline policy and adjustments. Generate both exports into separate directories. A confirmed VDV sample is still needed. Compare first, middle and latest readings at top, middle and bottom before processing the full history.

Confirm with the owner whether to use a single baseline or an averaged period, how to select surveys for reporting, whether to overlay prior manual SI histories, and whether folder monitoring is wanted. Do not infer these choices from the sample files. Agree on numerical tolerances before claiming compatibility.

## Manufacturer references

- [Raw2Data workflow](https://support.measurand.com/support/solutions/articles/19000029999)
- [gTILT template](https://support.measurand.com/support/solutions/articles/19000025359)
- [VDV template](https://support.measurand.com/support/solutions/articles/19000025356)
- [Raw logger structure](https://support.measurand.com/support/solutions/articles/19000156985)
- [Calibration files](https://support.measurand.com/support/solutions/articles/19000024416)
- [Conversion adjustments](https://support.measurand.com/support/solutions/articles/19000046931)
