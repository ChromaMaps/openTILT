# P4.5 logger import preview

Local backend only. No browser interface changes. Work on copies. Do not put field files, station labels, mappings, calibration coefficients or exported details in Git.

Run `node tools/vwp-logger.mjs FILE.dat FILE.csv` to inspect one or more files. Counts apply before channel mapping. Exit 1 indicates holds or sequence warnings, 2 indicates an input error. Review clock differences even if the exit status is zero. Run `node tests/vwp-logger.js` for synthetic checks.

## Frontend integration

Load src/vwp.js, src/vwp-calc.js, then src/vwp-logger.js. In Node use require('./src/vwp-logger'). Parse each original text with VwpLogger.parse(text). Retain info, header, samples, original text and gaps locally. Each sample has a channelKey built from format, station, logger serial and channel. Display raw strings as text. Distinguish empty inputs, held records, unmapped channels and readings pending calibration.

Pass the full file set, confirmed mappings, register, manual observations and optional context into VwpLogger.reconcile(files, mappings, profiles, manual, context). Use records to display every sample, including unmatched and invalid rows. Only mapped records with usable timestamps can enter batch. Show result.state, issues, review and calculation issues before allowing further use. Reconcile the entire history on append.

Each mapping requires channelKey, serial, revision and confirmed set to true. Obtain serial and revision from the sensor installation record. A logger serial is not a piezometer serial. Optionally set from (inclusive) and until (exclusive) using YYYY-MM-DD HH:mm:ss. Overlapping mappings block that observation. Logger pressure is retained as a reference only. Existing calculations use the registered sensor convention.

## Supported inputs

- Campbell CR300 TOA5 VWP_Table with matching sampled Bunits(n), VW_Temp(n) and kPa(n) columns. The channel index joins the three quantities even if their order changes. Preserve missing channels and zero pressure values. Do not infer a calibrated output from a zero.
- RST DT2011B fixed-interval single-channel export with disabled engineering conversion. Keep full B precision, compare against the displayed B reading, and use the sensor temperature in degrees Celsius. Thermistor resistance and logger temperature remain separate. A count mismatch or unsupported header fails the file. Invalid timestamps, reset/status flags, missing data and inconsistent B readings require review.
- Keep the recorded local clock. The DT clock difference is download computer time minus logger time in seconds. No time zone conversion, shifting, interpolation or gap filling. Confirm clock bases before pairing external observations. Sequence warnings are diagnostic.

## External data

Set barometerSource on a mapping and provide context.barometers entries with source, time, numeric value and unit (kPa, MPa or mbar). Only exact source and second matches are used. Missing pressure remains unavailable when correction is required. Never insert a typical pressure or use a logger temperature field as a barometer.

Supply context.ground entries with source, sensor serial, revision, from, datum and numeric groundM. With a history for a revision, use the latest survey effective at the reading. Retain registerDepthM separately. A missing earlier survey or mismatched datum leaves depth unavailable. Changing ground does not move the registered tip or change calculated piezometric elevation. No terrain sampling or pore-pressure ratio calculation is implemented. A ratio requires a separately verified stress model and dated inputs.

## Evidence boundary

Five private RST examples contained 8,338 records including 170 invalid placeholders. Three Campbell files contained four timestamps across the files and six candidate channel readings, with 14 empty channel slots. All 8,174 candidate observations repeated exactly on reimport using synthetic mappings. No field calibration mapping or pressure result was certified. Obtain deployment records, overlapping logger and historical table values, and aligned pressure data before validating field results.
