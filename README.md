# openTILT

An offline desktop browser workspace for slope inclinometers (SI), ShapeArray (SAAV) and vibrating wire piezometers (VWP).

**Development status** — SI and SAAV preview. VWP and multi-source reconciliation are planned. No validated engineering release is available.

## Run the preview

Download the repository ZIP, extract it and open **index.html** in a desktop browser. Keep the src directory beside it. No installation or server is needed. Use trusted local files only. Start with Open a log for GTL or Add field data for processed Atlas_3 DAT files. Raw accelerometer records require preprocessing.

Use file selection or drag and drop. Direct writes and linked folders are disabled in this preview, even where legacy controls are visible. Save a separate copy and keep your originals. Recovery data and settings can persist in the browser profile. Use a dedicated profile for confidential work.

Run `node tests/core.js` to check the synthetic examples. The checks cover segment order, signed axis increments, a generated GTL round trip and two rejected inputs. They do not establish equivalence to third-party software.

## Review decisions

- Keep log values, workbook values and published values separately. Show their units, source, date, baseline, precision and differences. Record reviewer decisions without replacing source values.
- For VWP, start with a blank calibration register and manual readings. Track calibration revision, method, units and applicable corrections. Show the raw input alongside pressure and head. Flag missing prerequisites instead of assuming zero.
- Match reference figure and table layouts with neutral branding. Validate computed values independently of visual comparison.
- Before enabling overwrites, verify a timestamped backup against the original, check for external edits, re-read the output and test restoration. Abort if any pre-write check fails.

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
