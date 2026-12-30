# SAAv raw research preview through P3.9U

Choose Raw SAAv or drop TOA5 logs for one array. Supply the original matching calibration and export settings or confirm installation parameters manually. Confirm the original baseline. Review holds before plotting. Save a project for seconds, XYZ and review history. The reference filter matches timestamps only.

Calibration library scans the chosen folder and Arrays. Check contents before use. Saved setups can retain their own folder links, calibration text, baseline and held times after you forget the shared link. Forget setups separately. Recheck the current file after a calibration change.

Only vertical FAR, metric 500 mm, unadjusted or supported cyclical installations are in scope. Automatic antirotation, bias shift and zero-ends adjustment remain blocked. Software reversal does not validate a physical NEAR installation.

## Reference checks

- Ten calibration versions had paired data. Legacy 3.7.1 has neither hardware field. The other nine require SAAV hardware 001.
- Across 60 exports from 50 arrays, 112,501 comparisons matched printed component precision and hold decisions. Counts include overlapping exports. Another 1,805 source times were missing, disputed or invalid. Nine other exports lacked context, duplicated a pair or failed identity, baseline or format checks.
- VDV prints horizontal steps. Compare steps to 0.000005 mm and vertical coordinates to 0.005 mm plus numerical noise. Accumulating rounded steps exceeded 0.0001 mm horizontal difference on 45 surveys, peaking below 0.000141 mm.
- On 22 complete gTILT-format histories from 17 arrays, 18,748 screened surveys round-tripped through openTILT. All 1,785,921 printed XYZ values and derived face readings matched. The two-file import into native gTILT covered one installation with 920 shared surveys and 245 geometry holds.
- Archived native ShapeArray tables matched 279,188 cumulative and 139,594 incremental A/B coordinates, including software reversal and rotation for cumulative. Manual SI cumulative and incremental tables matched within half a printed increment. Two manual absolute values exceeded that tolerance by less than 0.0003 mm.
- Six latest-increment tables covered two zone sets and 1,184 surveys. All 14,208 A/B displacement cells matched. Of 14,088 comparable A/B rates, 13 differed by up to 0.0013 mm/day. Two resultant displacement cells and 61 resultant rates also differed. In a separate 24-hour set A/B rates matched and 11 resultant rates differed. Classic timing remains an estimate. Verify native results before reporting.

Run `node tools/build-raw.cjs` after editing src/raw. Commit the generated src/raw-preview.js with its sources. Run individual tests with Node. The optional report test uses Playwright with Edge or REPORT_BROWSER=chrome. Open index.html offline and try the synthetic Raw SAAv example. Keep field files outside this repository.

## P3.12A, C and E backend audit

Run `node tests/backend-review.js` for synthetic checks. These diagnostics do not change the browser interface, conversion, timing, printed values or export eligibility.

### Classic displacement-time precision

`dtPrecisionReview` in `tools/audit-dt.cjs` compares alternate rounding paths for Classic 500 mm array data. For latest-increment tables it marked 15 A/B rates including all 13 differences from the archived native tables. It caught 37 of 61 differing resultant rates. For 24-hour resultant rates it caught 4 of 11. An unmarked cell is no guarantee of agreement. Check the native table before using a rate in a report. Two latest resultant displacement differences also remain. The separate manual SI profile comparison had two absolute differences in 2,318 cumulative, incremental and absolute cells combined.

### Adjustment screening

Run `node tools/audit-raw.cjs SETTINGS_FILE [...]` on local copies. It prints counts only. Exit 0 means all settings passed this check, 1 means blocked slots or invalid files, and 2 means a usage or read error. Identity errors invalidate the whole file in this inventory. Each remaining array slot goes through the converter's settings checks. An earlier failure can mask adjustment flags. Multiple enabled flags can count against one blocked slot. Passing settings alone does not validate hardware, raw records or the baseline.

Of 28 settings files, two failed identity-list checks. Of the 55 slots in the others, 50 specified cyclical adjustment, two were unadjusted and three failed other settings checks. No usable paired examples established the three unsupported corrections. Synthetic checks exercise all eight flag combinations. Hardware 002 remains unverified.

- Antirotation targets roll with little tilt change. Require original settings, affected intervals, baseline, raw history, calibration and matching manufacturer exports with the adjustment off and on.
- Bias shift targets sensor-axis instability. Verify affected axes, segments and correction intervals against paired exports before considering implementation.
- Zero-ends assumes two stationary endpoints in horizontal 2D mode. It is outside the vertical FAR workflow.

See [Measurand's adjustment guide](https://support.measurand.com/support/solutions/articles/19000046931-applying-adjustments-to-data-using-saacr-raw2data). Keep unsupported conversions blocked and use processed exports.

### Reference benchmark

Use `benchmark(datasets, input, model, segments, format)` from `tools/audit-raw.cjs` after independently verifying the paired array, settings and baseline. Pass parsed reference datasets, the completed raw reader, its history model, segment count and either `gt` or `vdv`. Review coverage before interpreting precision. Missing or disputed times never enter the coordinate comparison. Matched geometry holds remain in the screening comparison. A thrown error invalidates the run.

The rerun covered 24 gTILT-format and 36 VDV exports. Of 114,306 reference times, 112,501 had exact matches, including 676 held comparisons across overlapping exports. All 4,835,251 compared vertices met printed component precision with no screening changes. The unavailable times comprised 1,802 zero XYZ triplets, one invalid numeric record, one conflict and one missing second. No timestamps were shifted. The native comparisons used saved tables. Physical NEAR remains pending.
