# Offline monitoring preview · P4.7A–D

Build with Node, the existing pdfjs-dist dependency and `node tools/build-vwp.cjs openTILT-Monitoring.html`. Open the single file in a current desktop Chromium browser. Use copies and keep JSON and exports private. No automatic save.

1. Import supported annual XLSX workbooks together, or enter one sensor using manual settings or a readable certificate. Confirm site zero, signs, units, method, temperature, barometer and elevation datum. Save instrument stores the settings in memory.
2. Load an instrument revision and paste dated readings or pick a logger channel. Suggestions use prior channel associations or exact certificate serial, units and factors. Verify deployment dates for each batch. Split files covering a channel reassignment before importing. The calculator processes one sensor at a time.
3. Calculate and review, then add results to the project. Save project downloads JSON. Open project replaces the working session and recalculates the stored observations. A profile change creates a revision. Repeated identical source rows are ignored. Distinct sources remain traceable. Conflicting observations for one serial and timestamp are held. Date-only readings are separate from timed readings.
4. Review history and export the comparison CSV. Results CSV covers only the active calculation. Dated surface and stress histories remain calculator-only. Project files contain extracted values and source labels, not original files. Preserve original certificates, logger files and workbooks separately.

## Workbook assumptions and limits

The reader recognizes single-instrument RST sheets, two row-based calibration tables and paired monitoring sheets linked by serial to a summary. Other layouts, charts and unrecognized sheets are excluded. It reads cached cells only. Check Excel recalculation and layout before importing. No formula evaluation or automatic change to site policy. Dates use the workbook epoch and nearest second. The paired time series retains midnight. Date-only tables omit midnight.

RST assumes B, supplied polynomial C and temperature correction. LU assumes K of 1.0156 and installation zero, with linear pressure driving levels. The paired and LU layouts use 9.81 kPa/m and other RST layouts use 9.807. Workbook barometer correction is omitted. These choices require verification for every new workbook. A stored initial pressure alone cannot establish the air correction. Ground and tip are fixed within each profile. No default stress or Ru is inferred.

Differences exceeding 0.000001 in the displayed units are flagged and held for numerical review. This is a comparison tolerance, not an engineering criterion. A pressure-only row can check derived head and elevation but cannot validate calibration. Missing comparisons are indicated separately. Review flags may overlap row states. Conflicting and discrepant rows may still display diagnostic calculations. Never aggregate held rows or repeated sources into reports. The quick calculator has no project-level conflict check until results are added.

Validation used synthetic tests and offline round trips on copies. A physical channel assignment and independent field acceptance remain pending.

## P4.8 review, channel evidence and reports

Use the instrument selector, optional inclusive dates and Plot selected instrument. Print from the report with the optional full readings table. The figures show calculated pressure, piezometric elevation and depth below ground, with increasing depth downwards. Times stay on the recorded clock. Held and pressure-only rows interrupt lines. Missing measurements between available timestamps are unknown. A line does not prove continuity. Table flags identify C offsets, unavailable Excel comparisons and logger warnings. Save the full comparison CSV alongside any draft.

The history review lists differing fields at conflicting timestamps and identifies saved pressure pairs consistent with reversed linear subtraction and no temperature correction. This diagnostic cannot establish the intended formula. Keep the original holds.

Logger evidence compares exact timestamps, B and temperature against calculated non-logger observations with B values. It excludes duplicate logger times. No match automatically assigns a sensor. Reusing one channel for different profiles at an identical timestamp holds all affected rows in the monitoring project. Check actual channel wiring and deployment intervals separately. Project diagnostics run when history is assembled and reopened. The single-batch calculator is independent.

## P4.9 comparison plots, summaries and batch reports

Open Compare instruments and build a batch report. Select one or more instrument revisions. The same inclusive date range applies to every output. Build the report to enable summary CSV and batch printing. Changing the report selection or dates invalidates the previous output. Use the individual plots and readings checkboxes to choose the level of detail.

Each summary shows the latest and previous calculated observations in the interval, their signed change (latest minus previous), and the minimum, maximum and available count for each measure. The summary uses the observation dates shown even if a level is unavailable. It never fills missing values from an older reading. The CSV preserves numeric precision. Revision histories remain separate. An empty revision stays in the summary only. Unassigned rows remain in the comparison CSV.

Comparison plots group up to four nonempty profiles in selection-list order. Lines retain recorded times and interrupt at holds or pressure-only observations. Overlay elevations only after confirming the common datum. The preview also requires nonempty matching datum labels within each comparison group. Depth uses each local ground elevation. Check date alignment, correction choices and deployment records before interpreting differences across sensors. All printed pages are drafts for review.
