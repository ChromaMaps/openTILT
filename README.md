# openTILT

[Launch openTILT](https://chromamaps.github.io/openTILT/) · [SAAV roadmap and developer handoff](CLAUDE.md) · [Download offline ZIP](https://github.com/ChromaMaps/openTILT/archive/refs/heads/main.zip)

An offline desktop browser workspace for slope inclinometers (SI), ShapeArray (SAAV) and vibrating wire piezometers (VWP).

**Development status** — SI and SAAV preview. VWP is available as a [separate monitoring preview](https://chromamaps.github.io/openTILT/openTILT-VWP.html). Multi-source reconciliation is still in development. No validated engineering release is available.

## VWP calculator

Open [openTILT-VWP.html](openTILT-VWP.html) in current Chrome or Edge and choose **Try example**. For offline use, extract the repository ZIP and open the same file from disk. The calculator includes PDF.js 5.6.205 and its license. No server or installation is required.

Calculate one instrument at a time. Choose a readable single-page calibration PDF or enter its factors manually. Confirm the serial, units, channel, installation zero and correction choices before calculation. Image-only scans require manual entry. Save the project JSON before closing to keep settings and history. Review all held rows. Field logger assignments and site-specific stress assumptions require independent verification.

For multiple instruments, import supported annual workbooks or add calculated results to a monitoring project. Select **Compare instruments and build a batch report** to review trends, export a summary CSV or print a PDF. Held, repeated and pressure-only rows are excluded from calculated summaries. See [monitoring workflows and limits](docs/vwp-monitoring.md).

See [logger inputs](docs/vwp-loggers.md), [calculation limits](docs/vwp-calculations.md) and the [barometric correction audit](docs/vwp-barometric-audit.md). To rebuild with pdfjs-dist@5.6.205 available to Node, run `node tools/build-vwp.cjs` from the repository root.

## Run the preview

Download the repository ZIP, extract it and open **index.html** in a desktop browser. Keep the src directory beside it. No installation or server is needed. Use trusted local files only. Drop a supported file onto the blank canvas or choose **Open files**. Use **Open / Update** for dedicated import and folder actions. Press **Ctrl+K** to search commands. Use **Raw SAAv** for the [experimental TOA5 workflow and validation limits](docs/raw-validation.md). For a Measurand VDV-template DAT, select the file together with the saa_export_info.txt from the same export. Only metric, vertical, FAR arrays with 500 mm segments, zero azimuth offset and no adjustment or the cyclical adjustment are accepted.

Use file selection or drag and drop. Direct writes and linked folders are disabled in this preview, even where legacy controls are visible. Save a separate copy and keep your originals. Recovery data and settings can persist in the browser profile. Use a dedicated profile for confidential work.

Run `node tests/core.js` to check the synthetic examples. The checks cover segment order, signed axis increments, a generated GTL round trip and two rejected inputs. They do not establish equivalence to third-party software.

## Comparing reports with gTILT Classic

Use **Classic compare** for the tested gTILT Plus 3.72 configuration with zero shift and rotation enabled, depth adjustment off and no calibration multipliers applied. Check the spiral switch, axis rotation, survey selection, baseline and probe sensitivity separately. **Corrected** retains the normal openTILT calibration and depth workflow for displacement. Absolute position uses the casing shape including the ticked initial survey and skips calibration and depth adjustment in both modes. Switching views does not rewrite the readings.

- Choose **DT Table** beside Tabulate for A/B displacement and rates. If no ranges exist, enter a top and bottom depth first. The button opens the ordinary table even from a resultant plot.
- Choose **Tabulate** for profile coordinates, instrument checks, stored corrections, headers and geology. In a time plot, Tabulate opens the DT table. Select **Latest increment** when the native report uses that setting. Other tables opens the raw versus corrected review.
- Classic compare models single-precision rotation and absolute accumulation, and rounds latest-increment timestamps to single-precision days since January 1, 1980. This behavior was inferred from comparison files. Very close start times can coincide, leaving the rate blank. Check the original clocks before reporting. One irregular-interval test differed by 0.0001 mm/day at printed precision.
- **Report → Plot PDF** starts with paired cumulative and incremental profiles followed by A and B time plots. Use the arrows to order pages and save a layout for batch export. Calendar dates appear above DT plots and elapsed calendar days below.
- Open **Geology and stratigraphy** to inspect native GTL drawings. X runs from 0 to 100 across a panel. Direction labels use page units from the bottom. Drawing placements, font sizes and color numbers are retained. The preview supports default black and color 15 blue. Custom palettes and printer typography may differ. Recheck early openTILT drawings saved with millimetre X coordinates before reuse.
- Keep originals and compare a saved copy in gTILT before relying on exchanged reports. Native file compatibility tests do not establish engineering validity.

## SI review and reports

Open a metric SI log and choose the baseline. Use **Analyze → SI checksums and correction audit** to inspect a survey. The four pages show raw opposing-face sums, two cumulative comparisons on matched scales, and a formula audit. The raw side retains plot rotation. The active side follows the current switches for both surveys. With corrections off, the two sides should agree. Audit CSV includes stored faces, source positions, endpoint holds, active parameters, flags and displacement by reading. Keep the PDF with the CSV for survey identification.

Use **Report → SI profiles and audit PDF** for ticked surveys. The default gTILT Classic format pairs cumulative and incremental displacement by axis. Inclinalysis style pairs A and B by displacement type. Both use a fixed bottom and automatic scales in groups of up to eight surveys. Preview the pages before exporting. Scales can change between groups. These are neutral layout approximations. Local report files can include identifiers from the open log.

### Correction limits

- Checksums use unmodified readings. Flags screen for review only. The threshold is the larger of three times the existing axis guide and six times the scaled median absolute deviation.
- Depth correction is experimental. Use up to nine ascending reading-number and compression pairs in metres with CMP!. Include 1,0 to ramp from zero. With no row 1 specified, the first offset applies from the second row to the first knot in the tested 3.72 build. Interpolate each face at the shifted position, hold endpoints and round to whole counts. The strain column is diagnostic only.
- Legacy CMQ! can indicate previously corrected data. The engine skips additional depth adjustment and the SI review requires original readings. Invalid active patterns block the new reports.
- Calibration multiplies each biased face difference by one plus its axis adjustment. Enter 0.01 in the correction panel for a 1% increase. GTL writes Cal_A=1.01. Legacy CALA=.01 remains an adjustment. Underscored values below 0.5 in magnitude retain the earlier adjustment interpretation and block new SI reports until checked. Spiral interpolation assumes zero at the first reading and treats subsequent zero entries as gaps. The tested SPIRAL=1 format stores twelve metadata lines and one cumulative angle per reading. GTL copies retain recognized angles and edits. A newly created block uses the first survey timestamp as a placeholder. Preserve the actual spiral survey record separately. The apply switch is off when opening GTL files. Save a project to retain that switch.

Run `node tests/core.js`, `node tests/review.js` and `node tests/vdv.js` for synthetic regression checks. Vendor output parity remains unverified.

### gTILT Plus 3.72 comparison

- The desktop application opened exported GTL copies. Synthetic checks covered bias shifts, both rotation signs and overlapping corrections. Rotation uses A minus RotA times the unbiased B difference and B plus RotB times the unbiased A difference.
- An anonymized field comparison covered two follow-up surveys, two axes, 53 depths and both incremental and cumulative displacement. All 424 values agreed within 0.0005 mm of the three-decimal coordinate export.
- Eight synthetic depth patterns matched 159 of 160 incremental values. One midpoint differed by 0.01 mm. Check depth-adjusted reports independently.
- Native calibration multipliers appeared in the desktop editor but did not change the tested coordinate dumps. openTILT applies the multipliers. Keep the two outputs separate for review. These tests do not establish full vendor equivalence.

## Review decisions

- Keep log values, workbook values and published values separately. Show their units, source, date, baseline, precision and differences. Record reviewer decisions without replacing source values.
- For VWP, start with a blank calibration register and manual readings. Track calibration revision, method, units and applicable corrections. Show the raw input alongside pressure and head. Flag missing prerequisites instead of assuming zero.
- Match reference figure and table layouts with neutral branding. Validate computed values independently of visual comparison.
- Before enabling overwrites, verify a timestamped backup against the original, check for external edits, re-read the output and test restoration. Abort if any pre-write check fails.

## gTILT Classic defaults

New SI sessions use the gTILT Classic angle convention and the 24-hour rate option. Explicitly saved settings take precedence. These settings cover the SI calculations below. The preview still requires independent verification.

- **Main header** separates the reading interval, shallowest cable mark and casing stickup. The first plotted centre is the shallowest mark minus half the interval minus the stickup. Later centres are one interval apart. The final zero point is a plotting anchor. For a standalone GTL with no project override the shallowest mark defaults to one interval. Confirm the value against the field record. A CSV with a mismatched first depth cannot be added to the log.
- **Instrument settings** accepts clockwise skew from A0 (Classic), counterclockwise rotation from A+ (RST), or an absolute compass bearing. Switching the input convention preserves the plot bearing. Enter the surveyed A0 azimuth before interpreting geographic directions. The RST option changes angle entry only.
- **Rate vs time** and **Displacement vs time table** offer the Classic 24-hour method. With a gap of at least a day, the rate is the latest increment divided by elapsed days. For shorter gaps, fit a straight line from the latest survey at least 48 hours old through the previous survey. Subtract the fitted position 24 hours earlier from the current position. With less than 48 hours of history the preview uses available earlier readings. The first distinct interval uses its own daily rate, and zero-duration intervals have no rate. Keep the same set of surveys in comparisons.
- **Save project** to retain custom first depth, angle convention and plot settings. Standalone GTL copies do not encode these project overrides. Re-enter them in gTILT before comparing. The application does not change raw readings to implement these settings.

Method references include GTILT Plus 3.57 manual pp. 2-2 to 2-5, version comparison pp. 4–7, and RST Inclinalysis ICM0074G p. 22. Run `node tests/core.js` for synthetic regression and depth checks.

## CSV field imports

RST metric CSV is the default. New logs require depth and reading units in metres, a positive first cable mark and 0.5 m intervals. Confirm the borehole ID, baseline and casing offset (initially zero). Open the original GTL first to extend an existing history. Check any flagged extra bottom readings before applying the import. The importer rejects incomplete faces, unexpected column order, nonmetric readings and irregular spacing.

RST's [metric MEMS manual](https://rstinstruments.com/wp-content/uploads/ICM0083L-MEMS-Digital-Inclinometer-System-Instruction-Manual.pdf) specifies an instrument constant of 25,000 and a probe sensitivity of 12,500. New metric SI logs use 12,500 at 30 degrees. Existing GTL sensitivity values are preserved. A metric SI header showing 25,000 is flagged for review. Changing the sensitivity alone rescales the entire history. Verify the stored counts and probe documentation first.

## gTILT interoperability

Keep using gTILT alongside openTILT. Preserve original GTL files and exchange separate copies. Unchanged numeric rows retain original spacing. This preview is not certified for gTILT calculation parity. Before relying on edited exports, reopen copies in gTILT and compare survey count, dates, sign, depth, probe serial, sensitivity settings, baseline, corrected readings, plotted profiles and reported precision.

**Current sensitivity workflow** — Use gTILT's default import as the reference. Leave sensitivity settings as imported in gTILT. No routine manual calibration entry is required. For validation, import the same field file into separate copies of the same starting log in each program. Compare the stored readings, corrections and displacement profiles before accepting equivalence. Flag differences for review.

The hole constant, raw RPP sensitivity inputs and survey calibration corrections are distinct. Search for **Probe sensitivity** to inspect them. Raw RPP A/B values remain in the portable project and recovery snapshot. A GTL copy alone does not carry this extra project metadata. New RPP imports start without the preceding survey's correction text or probe serial. Review corrections after each import, including repeat readings with the same probe. Verify prior imports from earlier builds. No automatic sensitivity conversion is assumed.

### Compare time plots

Open one GTL log, select its baseline and processing settings, then use **Search → Compare with GTILT output**. Select the corresponding PRN or OUT export. Check the hole ID, axes and baseline. Paired displacement exports use separate A and B columns. A single-direction displacement/rate export also supports rate differences. Explicit depth labels take priority for this comparison only. Missing surveys and unavailable zones remain unresolved. Agreement within rounding applies only to the listed displacements printed to three decimals. It does not validate an entire log, rate series or correction model.

### Import changes

### Desktop import checks

For 0.5 m metric logs at 12,500 sensitivity, openTILT uses 50,000 counts per metre of CSV displacement and retains RPP counts. The synthetic RPP instrument constant was 25,000. Both imports matched all 80 stored faces in gTILT Plus 3.72.

A destination sensitivity of 25,000 requires an explicit choice. Check the probe record and a known survey before importing. Changing the header rescales historical results.

- RPP with instrument constant 25,000 prompted for ×2 compensation. Choosing Yes matched all 40 counts. Unchanged and historical ×4 remain separate options. Unsupported combinations at this sensitivity are skipped.
- CSV at 25,000 stored 10,000 counts per metre in this desktop test, a tenth of the 100,000 predicted by the metric formula. Choosing the observed scale reproduced all 40 counts. The reason for the discrepancy is unresolved. Do not assume that reproducing stored counts establishes physical accuracy.
- The SI report shows rounded checksum means and population deviations alongside sample statistics. The two tested whole-log summaries matched for both axes.
- Twenty spiral-adjusted cumulative coordinates matched to 0.001 mm on a synthetic 0–90 degree profile, including after reopening an openTILT-generated GTL in gTILT.

Existing files are unchanged. Review prior imports from 25,000 logs before combining them with new surveys. RPP row-count mismatches stop the affected import.

## Agreed design direction

- Redesign the desktop workspace around region → pipeline → slope → instrument, with a portable project file and local autosave.
- Import workbooks, calculate locally and export editable Excel tables. Generate a complete annual reporting package in one action.
- Support linear and polynomial VWP calibration per instrument. Present pressure, hydraulic head, groundwater elevation and depth, with explicit units and elevation references.
- Suggest SI movement zones for manual approval. Allow thresholds by instrument and zone. Synchronize SI, SAAV, VWP and precipitation plots.
- Offer both a downloadable offline build and a GitHub Pages edition. Keep user data local in both. Do not bundle educational modules or real projects.

## Intended workflow

1. Open a local project or start with an empty instrument register. Group instruments by site and borehole. Keep source IDs separate from display names.
2. Preview files and map columns, units, dates and instrument IDs. Show ambiguous matches and conflicting readings before merging. Preserve the original inputs.
3. Review displacement and water pressure together on a common time axis. Keep calibration, orientation, baselines, corrections and exclusions visible for each instrument.
4. Generate neutral printable figures and editable summary tables. Trace each reported value to its source, calculation settings and review status.

## Release plan

| Stage | Work | Evidence required |
| --- | --- | --- |
| 1. Offline foundation | Local files, portable project, shared register, no remote dependencies | Open with networking disabled. Save and reopen without losing settings or observations. |
| 2. SI | GTL, RPP and CSV import, checksums, A/B profiles, resultant and rates | Compare depths, signs, reference ends, baseline changes and reported precision. Test unusual headers and fixed-width records. |
| 3. SAAV | Segment order, sensor orientation, axis mapping and rotation | Verify known movements on both axes, including reversed order and a 90-degree rotation. |
| 4. VWP | Calibration records, readings, pressure, temperature and head | Compare linear and polynomial examples independently. Flag missing units, calibration or datum. Keep raw readings accessible. |
| 5. Reporting | Linked time plots, depth profiles, PDF printing and XLSX tables | Compare values before rounding and inspect page size, scales, legends, pagination and table footnotes. |
| 6. Release review | Cross-browser testing, privacy review and regression suite | Inspect tracked files and the distribution. Confirm repeat imports do not duplicate observations. Record known limitations. |

## Data handling

Keep field data, reports and calibration certificates outside this repository. Use fictional instruments and synthetic readings for tests and issue reports. Do not include real identifiers, coordinates, embedded datasets, screenshots of field records or local paths in commits. Review the staged diff even when ignore rules are active.

The first release targets file exchange. Direct device connections are outside its scope.
