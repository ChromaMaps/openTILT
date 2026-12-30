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
