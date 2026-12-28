# openTILT handoff and SAAV roadmap

**Checkpoint — P3.1D preview.** Plot and table checks cover processed Atlas_3, vertical FAR, zero azimuth offset and 500 mm segments. P3.2 is in progress and blocked on a confirmed VDV export. See the P3.2 status below. Physical NEAR, rotation and general engineering acceptance remain open. No raw conversion.

### P3.2 status — reader and pair checker ready, no VDV evidence yet

**Blocked on:** a processed VDV-template export paired with the processed gTILT-template export of the same history and settings. A content search of the owner's reference folders found none. Files kept under a VDV folder name are headerless absolute XYZ with segment length and reference columns, which is the gTILT-template layout. Judge files by structure, not by folder name.

**What Measurand documents:** VDV exports require a header and expect "diff (XY), Z". The named columns are `Sensor_dX_###` and `Sensor_dY_###` (vertex relative to the previous vertex) and `Sensor_Z_###` (vertex position). Units, signs, vertex order, rows around the header, adjustment tags and printed decimals are still unconfirmed for the VDV template.

**Added, not connected to the app:**
- `src/vdv.js` reads columns by name, keeps the source text of every value and holds missing, short, duplicate and conflicting records. It never scales, re-signs or fills. `index.html` does not load it.
- `tools/compare-vdv.mjs` compares a pair before rounding. Without `--map` it lists how each unit, sign, order and axis interpretation scores and chooses none. With `--map` it reports unmatched, repeated and held times, the top, middle and bottom grid, and every value outside printed precision. It refuses to write results inside the repository.
- `tests/vdv.js` is synthetic. The layout around the documented column names is invented, so a pass does not show that a real VDV export will read correctly.

**Checks at this checkpoint:** the existing Node suites pass and application files are unchanged from `51dabbf`. The private P3.1D checks reproduced 24 displacements, 18 rates and the published coordinate limits, with 920 frames accepted and 245 held. A synthetic array import ran in Chromium from a local file with networking disabled.

**Findings to carry forward:**
- One held frame sits at the 540 mm limit on its second flagged segment. Unrounded coordinates flag 57 frames there and the five-decimal export flags 56. The total stays at 245 because another segment fails in all of them. A VDV export with other decimals can flag segments differently. The checker lists such differences and never releases a hold.
- Classic counts depend on float32 absolute coordinates. Rebuilding those from rounded dX and dY changed some net counts by one in a private simulation, 67 of 88,320 at five decimals and 4,505 at three. Exact native faces from VDV alone should not be promised. Decide whether VDV frames may enter a Classic log or stay a separate source.
- A headered export with a TOA5 banner would currently be reported as raw logger data. Correct the message once the real header is known.

**Next, once the pair arrives:** run the checker without a map, choose the map from the export settings and Viewer evidence, then run it with `--map` and `--out` to a private folder. Agree tolerances with the owner. Only then connect single and bulk import, reimport, project reload, GTL round trips and reports.

**Owner decisions still open:** single or averaged baseline, survey selection for reports, overlay of manual SI histories, folder monitoring, numerical tolerances.

### P3.1D results

- A fresh synthetic gTILT export matched at printed precision for 104 absolute, 78 cumulative and 78 incremental values across A and B. A separate three-zone test with opposite signs and unequal magnitudes matched 24 displacements and 18 defined daily rates. The first rate is undefined in the calculation. Native gTILT prints zero.
- Checked 920 accepted surveys against GTL counts and processed ShapeArray Viewer Cartesian coordinates by vertex, using two baselines and five zones. All 18,400 signed zone displacements and 18,380 rates passed independent GTL checks. Rates use source wall-clock seconds. Nine intervals previously collapsed under Classic time rounding. SI retains its Classic clock.
- Maximum differences from unrounded processed coordinates were below 0.079 mm absolute, 0.010 mm incremental and 0.100 mm cumulative and zone displacement. These are observations for this reference only. Nominal vertices and segment centres differ from Viewer elevations. Screen layout and native sub-day time rounding are outside this comparison. The 245 geometry holds remain excluded.

### Using the preview

- Import a processed DAT. Verify the FAR reference, vertical orientation, zero azimuth offset and 500 mm spacing before accepting Classic. The DAT alone cannot establish orientation. Legacy imports remain separate. Rebuild from the original processed history in a new log to migrate an earlier mapping.
- For optional adjustment verification, drop one processed DAT with its matching saa_export_info.txt, SAACR_Raw2Data_Processing.Log, ArrayAdjustmentsSaa.mat, multi_saa_allcart.mat and multi_saa_allcart_no_adjustments.mat. The reader supports the tested uncompressed little-endian MAT v5 layout. Missing, ambiguous or unsupported evidence gives unknown status. Review CSV lists individual segment failures. A verified adjustment never overrides geometry holds.
- Save the .opentilt project for XYZ, timestamps to seconds and held frames. GTL clocks retain minutes. openTILT adds a survey remark to support reopening with seconds when the remark survives. Older records matched only by minute are held for review. For a native GTL confirm 0.25 m shallowest reading and 0.5 m interval in the gTILT Main Header before selecting the array option. No global SI depth reinterpretation.
- Classic uses base-first points, +X and −Y, C = 12,500, float32 coordinates before subtraction and round-to-even for net counts and the reverse face. Private tests matched all 223,680 individual native faces including review-only frames. Geometry admitted 920 frames and held 245. This verifies stored readings for one reference history. Compare plot depths, baseline, A/B displacement and time tables independently before relying on reports.
- Run both Node suites below. Synthetic browser checks covered second-resolution imports, repeat imports, project reload and an incremental update.

[Launch the public preview](https://chromamaps.github.io/openTILT/) · [Current capabilities and limitations](README.md)

## Start here

1. Read the current README and check main for changes since this checkpoint. Keep changes in openTILT. Leave GeoTilt and vwp-reader alone.
2. Keep the desktop browser app usable offline by opening index.html with the src folder beside it. Preserve local file processing and the existing network restrictions. GitHub Pages serves the public preview from main at the repository root.
3. Use synthetic fixtures in GitHub. Keep field logs, screenshots, calibration files, client references, private paths and vendor outputs outside this public repository. Work from copies and preserve originals. Never infer access to private data or software from this document.
4. Run `node tests/core.js`, `node tests/review.js` and `node tests/vdv.js`. Check the browser too. Exercise import, tabulation, PDF ordering and GTL save/reopen. Record coverage, software versions and unresolved differences before changing phase status.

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
| P3.2 | Import the Measurand VDV template directly and offline. | Compare with paired gTILT exports, known synthetic movements and independent calculations. Verify units, axes, depths and timestamps before rounding. Explain differences and flag unknown settings. |
| P3.3 | Compute incremental, cumulative, absolute, resultant and DT profiles. | Test known displacements, reversed segment order, fixed-end reversal, 90-degree rotation and unequal lengths. Flag unsupported geometry. |
| P3.4 | Handle long histories, incremental imports and survey selection. | Reimporting identical records adds none. Preserve conflicts, gaps and original timestamps. Test responsiveness on large files. Keep folder monitoring optional. |
| P3.5 | Add array-specific diagnostics and review. | Check missing or invalid segments, temperature, discontinuities and communication gaps where available. Keep raw observations and review decisions separate. |
| P3.6 | Reuse geology, Classic figures, reorderable PDF pages, tables and GTL exchange. | Compare printed dates, scales, legends, zone bounds and displacement/rates. Offer SI overlays only after verifying common datum and orientation. |
| P3.7 | Later feasibility study for direct raw logger .dat conversion without SAASuite. | Establish whether documented calibration, temperature, orientation and geometry inputs are sufficient. Keep experimental output separate from reporting. |
| P3.8 | Independently validate any new converter. | Use held-out arrays, dates and settings. Compare intermediate and final values to manufacturer output and independent checks. Require reviewed tolerances and record unresolved limits. |

## VDV validation and optional external checks

openTILT must import and process VDV files offline without an external monitoring platform, account, API or proprietary service. Base the implementation on Measurand template exports and independent checks. P3.2 can proceed to P3.3 without an external comparison.

For P3.2, verify record counts, time zones, segment order, depth datum, fixed end, signed axes, rotation, units, baseline and filtering. Compare both axes at the top, middle and bottom for first, middle and latest readings, then check the full overlap. Include missing and duplicate records. Retain original values and investigate unexplained differences.

As an optional read-only test, compare the same VDV file with existing results from a third-party viewer if available. Check preprocessing, averaging and re-zeroing before interpreting any discrepancy. Treat differences as review items. Change shared calculations only when independent evidence supports the change. Keep project details and third-party outputs private. No platform-specific integration, uploads or synchronization are planned.

## Claude handoff for P3.2

Start from the P3.1D code checkpoint `4133a8a` or newer main. Review intervening changes before editing. Run both Node suites first. Keep the existing Classic mapping, SI clock and geometry guard unchanged. Do not run raw conversion.

1. **Confirm the pair.** Find an existing processed Measurand VDV export and the matching processed gTILT template export from the same history and settings. Record version, units, clock basis, installation geometry, reference end, axes, adjustments, filtering and baseline. A confirmed pair is still needed. If unavailable, request the pair and work on synthetic test scaffolding only. Do not guess column meanings or treat a generic CSV as verified VDV.
2. **Compare before rounding.** Follow the comparison grid above. Record counts of unmatched, duplicated and held timestamps separately. Keep both source values and explain residuals. Check signed A and B independently. Never fill missing values with zero or silently choose a conflicting record.
3. **Implement the offline preview once verified.** Detect by structure, preserve the original values and provenance, and route uncertain records to review. Exercise single and bulk import, reimport, incremental updates, project reload, GTL round trips, plot and table agreement, and PDF ordering. Include a same-minute pair with distinct seconds.
4. **Leave a reproducible checkpoint.** Publish only synthetic tests, code and aggregate results. Report the commit, tests, unsupported cases and remaining decisions here. Keep reference evidence local. Do not claim general compatibility based on one installation.

Confirm with the owner whether to use a single baseline or an averaged period, how to select surveys for reporting, whether to overlay prior manual SI histories, and whether folder monitoring is wanted. Do not infer these choices from the sample files. Agree on numerical tolerances before claiming compatibility.

## Manufacturer references

- [Raw2Data workflow](https://support.measurand.com/support/solutions/articles/19000029999)
- [gTILT template](https://support.measurand.com/support/solutions/articles/19000025359)
- [VDV template](https://support.measurand.com/support/solutions/articles/19000025356)
- [Raw logger structure](https://support.measurand.com/support/solutions/articles/19000156985)
- [Calibration files](https://support.measurand.com/support/solutions/articles/19000024416)
- [Conversion adjustments](https://support.measurand.com/support/solutions/articles/19000046931)
