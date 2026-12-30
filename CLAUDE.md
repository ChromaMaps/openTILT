# openTILT handoff and SAAV roadmap

### P3.9U research preview

See [raw workflow and remaining limits](docs/raw-validation.md). This supersedes earlier deferrals for supported raw files only. Keep geometry holds and unverified hardware blocked. Check short intervals and resultant rounding against native tables.

### P3.3D / P3.4A–B FAR preview

Physical NEAR is pending by owner decision. The software reversal check alone does not verify a field installation. Keep raw conversion, mapping changes and geometry overrides out of this work. Three fresh native tables still used latest increment. The manufacturer's worked example matched 18 of 19 lookback rates with inferred clock ticks. Native 24-hour parity is open. Of the 72 remaining latest-increment differences after clock simulation, 53 were daily resultants and 19 were short intervals.

Single-file creation shows the proposed baseline and last selection, with optional project download. Above 1,500 records, pages contain 250 rows and selection spans the whole history. For updates, all unseen surveys remains the default. Append uses the latest stored survey before the batch. Inclusive dates filter new surveys only. Review records are retained for the entire input. Save the project after updates to preserve XYZ and holds. GTL-only one-count conflicts still require the original project. Multi-array VDV settings remain blocked pending separate verification.

Offline checks covered a synthetic 5,000-record picker and a private FAR project with one initial survey, 918 later surveys and one backfill. Saving and reopening preserved the baseline and all 245 holds. Repeat import found 920 duplicates. Test the preview before deployment. Large multi-array settings, physical NEAR and native lookback remain separate follow-ups.

### P3.3A–C comparison preview

For confirmed 500 mm arrays, Compare with GTILT output now shows a second rate estimate for explicit latest-increment and 24-hour tables. It truncates to GTL minutes and simulates Single days since 1980. The source clock, blank rates and strict review flags remain intact. Across six native latest-increment tables, 119 of 191 differing zone rates agreed under this clock, counting matching blanks. The remaining 72 require review. Independent 24-hour arithmetic passed 21,294 checks including 270 regressions. The installed program continued to export latest increment. Confirm the basis in the output before treating a new export as native 24-hour evidence.

An independent sum of signed native increments in hundredths of a millimetre reproduced all 69,797 openTILT magnitudes and 68,614 defined directions within 1e-9 mm and degrees. The other 1,183 vectors were zero. Substituting 0.001 mm for a zero A component reproduces eight of nine angle outliers at print precision. This is a diagnostic hypothesis only. Keep the measured components and atan2. Single precision and decimal rounding experiments reduced but did not eliminate magnitude differences.

The comparison dialog now reads single resultant time tables, keeps repeated-time rows with a blank rate group, and reports one-sided rates. For complete date sequences it pairs rows in survey order and warns about repeated printed times. Review partial histories manually. Explicit export times must match. This changes comparison only. The importer, geometry holds, rate calculations and plots are unchanged.

On a private native GTL with confirmed 500 mm geometry, two three-zone selections gave 14,208 matching A/B displacements. All 139,594 incremental and 139,712 absolute coordinates matched at print precision, including the initial survey only for absolute. The native latest-increment clock and stored-minute or original-second clocks produce different rates on short intervals. Recomputing from signed readings with original seconds passed 21,294 latest-increment checks. An independent implementation of the 24-hour lookback agreed on the same history. The native tables used latest increment, so an independent native 24-hour export is still needed.

Keep strict review thresholds. Peak resultant differences were below 0.00051 mm for time tables and 0.00061 mm for the depth plot. Nine nonzero depth angles differed by more than 0.001 degree after wrapping, including eight with near-zero A and tiny B. Investigate before claiming parity. Keep zero movement direction undefined. Physical NEAR is still open.

### P3.3 verification in progress

The P3.2A–C release is on main at ed05150. The new offline comparison tool and tests do not change the app's import mapping. Run `node tests/orientation.js` alongside the three existing suites. The asymmetric test cases cover both quarter turns, re-referencing, zero movement, reflected axes, ambiguous inputs and reversed hold indices.

Raw2Data 5.27.0 reproduced the FAR control byte for byte. Independent gTILT and VDV exports at NEAR zero and FAR +90 each passed 1,184 surveys (69,856 vertices). At NEAR, reverse the vertices and subtract the new reference on all three axes, keeping signed Z. At +90 the export is (Y, -X, Z). Maximum resultant displacement differences were below 0.00003 mm for NEAR and zero for rotation. The offline checker now rejects the opposite turn and a reflected Z.

GTILT PLUS imported each processed gTILT file separately. Reversing NEAR vertex order before Classic face generation, without subtracting the origin again, matched all 274,688 native face values per file. With the known 500 mm profile explicitly selected, cumulative A and B from saved GTLs matched both native coordinate tables at all 59 depths across 1,183 non-baseline surveys per file. Resultants matched magnitudes derived from those A/B tables. GTL clocks are minute-only, so compare full ordered histories and preserve source seconds separately.

The third FAR control passed 1,155 paired surveys. Forty one-count differences among 87,780 segment-axis values gave a 0.01 mm peak with the initial baseline and 0.02 mm with a middle baseline, which flagged 27 surveys. Keep the 0.01 mm review threshold and all 245 holds on the first array. These tests do not establish physical NEAR installation behavior or DT rates.

1. Keep each processed export and its settings separate. On the same installation and time span, change only the reference end for NEAR at zero degrees or only the azimuth for FAR at 90 degrees. Confirm units, reference flag, azimuth, five-decimal precision, adjustment and time basis manually.
2. Run `node tools/check-orientation.cjs near FAR.dat NEAR.dat NEAR-VDV.dat` and repeat with `rot90` and its corresponding files. Use `control` with the original FAR file as both gTILT inputs for the third FAR pair. The tool compares processed 500 mm data only. It reports candidate transformations, checks signed coordinates and resultant displacement, and excludes held frames from orientation scoring. A nonzero exit requires investigation.
3. Next compare DT tables at matched rounded clocks and test repeated minutes. Preview any proposed importer change before deployment. Keep physical NEAR verification separate. Never release existing holds based on this comparison.

### P3.2A–C on main

P3.2C adds segment frequency, proximity to the length limit, duplicate stored clock checks, stricter orientation and export settings, stored and incoming faces for GTL review, and the peak axis, depth and values for paired comparisons. All 182 one-count differences in the two test histories straddled Classic rounding boundaries. Do not change stored values to force equality. All 245 geometry holds still apply. One additional segment crossed the guard at full precision on an already-held frame. A near-limit annotation is informational only. The adjustment comparison does not establish a physical cause.

Built from a7ca953. The earlier P3.2 comparison below used the first and middle baselines. Across all accepted survey pairs the largest A/B difference was 0.02 mm on both references. Keep 0.01 mm as the review threshold. Cross-template intake compares cumulative components and resultant magnitudes relative to the selected shared baseline, falling back to the earliest shared survey. The all-baseline span covers A/B components only. These diagnostics use Classic counts before optional user corrections.

Use the original .opentilt project for paired updates. GTL alone lacks the source coordinates needed to resolve one-count conflicts. Apply review-only batches and save the project to retain evidence. Missing gTILT settings require manual selection of the mapping. Contradictory settings block import. For SAAV latest-increment DT tables, check seconds and measured change before interpreting normalized rates. The .OUT layout remains unchanged.

Keep all geometry holds. P3.3 verification is in progress. See the processed export checks above. The live mapping remains unchanged.

**Checkpoint — P3.1D preview.** Plot and table checks cover processed Atlas_3, vertical FAR, zero azimuth offset and 500 mm segments. P3.2 VDV import is live. See the P3.2 status below. Next is P3.3. Physical NEAR, rotation and general engineering acceptance remain open. No raw conversion.

### P3.2 status — VDV import validated on two paired arrays and live

**Approved:** the owner accepted a 0.01 mm difference for VDV imports and approved the merge on Dec 27, 2026. Codex continues from here.

**How the pairs were made:** with the owner's permission, the owner's installed Raw2Data 5.27.0 exported the VDV template from private copies. openTILT does no raw conversion. For array 1 the gTILT template was also re-exported and was byte-identical to the original reference export. For array 2 the VDV export was compared with the existing gTILT export.

**VDV template layout:** line 1 is a TOACI1 banner holding the format notation and `(corr: )` adjustment tags. Line 2 is the header. Columns are TIMESTAMP, RECORD, all `Sensor_dX_###`, all `Sensor_dY_###`, then all `Sensor_Z_###`. Steps are in mm and Z in m, with five decimals. Vertex 1 is the reference end and is zero. The file does not state the reference end, installation, azimuth or segment length.

| Paired check | Array 1 | Array 2 |
| --- | --- | --- |
| Segments, adjustment | 48, cyclical | 58, none |
| Frames matched, unmatched, repeated | 1165, 0, 0 | 1184, 0, 0 |
| dX and dY values within printed precision | 111,840 of 111,840 | 137,344 of 137,344 |
| Largest dX or dY difference | 0.00001 mm | 0.00001 mm |
| Z values identical | 57,085 | 69,856 |
| Accepted and held, same frames in both formats | 920 and 245 | 1184 and 0 |
| Classic net counts that differ by one | 67 of 88,320 | 115 of 137,344 |
| Largest cumulative displacement difference | 0.01 mm | 0.01 mm |

Only one combination of unit, sign, order and axis matched each pair. Array 1 was also checked against the unrounded processed coordinates. Every dX, dY and Z value was within half of its last printed digit and every timestamp matched.

**Implementation:**
- `src/vdv.js` reads the file and applies the verified interpretation. `readArrayFile` serves single and bulk import. Frames go through `parseAtlas3`, so the geometry guard, duplicate rule and review list are shared and unchanged.
- The matching `saa_export_info.txt` is required because the VDV file omits installation settings. Import is refused for NEAR, non-vertical, nonzero azimuth, absent or slaved segments, imperial units, other segment lengths, other adjustments, or a header that disagrees with the settings file.
- Frames store `format: 'vdv'`. Their original steps can be recovered exactly from the saved coordinates.
- `sameAtlas` compares a VDV frame with a gTILT-template frame step by step at printed precision. Reimporting either format over the other adds nothing. A larger difference is held as a conflict. Same-format comparison is unchanged.
- `tools/compare-vdv.mjs` repeats the paired check for new arrays and refuses to write inside the repository.

**Tests:** all three Node suites pass. The private P3.1D checks reproduce 24 displacements, 18 rates and the published limits. Offline Chromium checks covered refusal without the settings file, single and bulk import, reimport in both formats, project save and reload, and the plot. PDF ordering code was not changed or retested. Printed VDV output was not compared with native gTILT.

**Known differences:**
- Classic counts depend on float32 absolute coordinates. VDV steps are rounded separately, so some counts differ by one. Do not claim exact native faces from a VDV file. Prefer the gTILT template when exact stored counts matter.
- After reopening a GTL without its project, coordinates are gone. Importing the other format can then hold frames with one-count differences as conflicts.
- One held frame of array 1 sits at the 540 mm limit on its second flagged segment. Unrounded coordinates flag 57 frames there and both exports flag 56. The total stays at 245.
- Folders kept under a VDV name can contain gTILT-template files. Judge files by structure.

### Codex starts here

1. Read `AGENTS.md`, then card #38 in the private command center. The card names the private folder that holds the paired exports, a start note and a repeatable check.
2. Work from a fresh clone of main. Older local copies predate the VDV import.
3. Run the three Node suites. Then run the private check and confirm 920 accepted and 245 held before changing import code.
4. Start with P3.3 below. Ask the owner before controlling the computer or running Raw2Data. Nothing is half finished in this repository.

### Next steps

1. **P3.3 geometry.** See the verification results above. Keep unsupported settings blocked pending separate validation and owner preview.
2. **P3.4 long histories.** Test the larger private arrays, survey selection, incremental updates and speed. Fix the case where a GTL reopened without its project reports one-count VDV differences as conflicts.
3. **P3.5 array diagnostics.** Show held segments, gaps, sudden steps and temperature where available. Keep all holds until the owner reviews them.
4. **P3.6 reports.** Compare VDV and gTILT-template figures, tables and PDF pages with native gTILT, including page order. Add manual SI overlays only after checking datum and orientation.
5. **VWP.** Start with the calibration register and manual readings.
6. **P3.7 and P3.8 raw conversion.** Feasibility only, after the steps above.

**Owner decisions still open:** single or averaged baseline, survey selection for reports, overlay of manual SI histories, folder monitoring.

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

## P3.2 working rules, kept for later phases

Start from the P3.1D code checkpoint `4133a8a` or newer main. Review intervening changes before editing. Run both Node suites first. Keep the existing Classic mapping, SI clock and geometry guard unchanged. Do not run raw conversion.

1. **Confirm the pair.** Find an existing processed Measurand VDV export and the matching processed gTILT template export from the same history and settings. Record version, units, clock basis, installation geometry, reference end, axes, adjustments, filtering and baseline. Two private pairs are confirmed. If they are unavailable, request the pair and work on synthetic test scaffolding only. Do not guess column meanings or treat a generic CSV as verified VDV.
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
