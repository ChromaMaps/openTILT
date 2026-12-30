# VWP calculation and comparison preview (P4.3–4.4)

Local backend only. Keep field data and detailed results outside Git. The browser app does not load this preview. A match to a workbook checks arithmetic under stated assumptions. It cannot confirm installation conditions, original sensor calibration or suitability for engineering use.

## Running a comparison

Start with the [staging schema](vwp-import.md). Print current register headers with `node tools/vwp-stage.mjs --register`. In addition to the raw calibration fields, explicitly fill the following columns in a private copy.

| Column | Values and meaning |
| --- | --- |
| method | linear or polynomial |
| convention | rst for the B-unit equation below, lu for the signed LU equation below |
| temperature | apply or omit |
| barometric | apply or omit |
| zeroMode | polynomial only, installation or supplied |
| kPaPerM | positive water unit weight, required for head |
| datum | vertical reference common to tipM and groundM, required for elevation and depth |

Run `node tools/vwp-calc.mjs REGISTER.csv READINGS.csv` for counts. Add `--details` before the files only in a private local session. It prints original data, coefficients, outputs and review flags. Exit 1 means blocked profiles, held rows or missing pressures. Inspect the head, elevation and depth counts separately. Exit 2 indicates an input or usage error. Passing exit status does not clear review flags.

For manual input call `VwpCalc.calculate(profiles, observations)`. Load src/vwp.js before src/vwp-calc.js. The module repeats staging across the entire supplied history. Repeats and held observations return null calculations. Unspecified methods, ambiguous revisions, missing correction choices and missing required inputs prevent a pressure result. Profile choices apply to one revision. Split revisions before changing a zero, coefficient or correction policy. No corrections are inferred from missing data.

## Equations and units

Let L be the observation in the profile's units and L0 the site zero. A frequency-only observation uses the register conversion factor. Preserve the sign on each coefficient. Scale raw pressure and temperature contributions from the stated pressureUnit to kPa exactly once.

| Term | rst | lu |
| --- | --- | --- |
| Linear | CF × (L0 − L) | CF × (L − L0) |
| Polynomial | A × L² + B × L + C | A × L² + B × L + C |
| Temperature addition | Tk × (T − T0) | −CT × (T − T0), with CT in tk |
| Barometric addition | S0 − S | S0 − S |

Convert each barometric value independently to kPa before subtracting. Input mbar, kPa and MPa use multipliers 0.1, 1 and 1000. An omitted correction contributes zero and generates a review note. Choose omission only when justified for the source. The RST equations follow the calibration-sheet convention. Verify applicability against the actual instrument certificate.

Installation mode derives C as −(A × L0² + B × L0). Supplied mode uses the stored C. Both retain the alternate constant and report the supplied zero residual where available. A difference above 0.000001 kPa triggers review. Shipped zeros and initial site zeros are distinct.

Head is pressure divided by kPaPerM. Piezometric elevation is tipM plus head. Depth is groundM minus that elevation. These quantities retain their sign. No default datum, unit weight, or ground elevation is assumed. A piezometric elevation describes the instrument response and may differ from a water table.

## Comparing separate sources

Call `VwpCalc.compare(row, reference)` once per source on a returned reading. Supply source, serial, revision, time, method, field and numeric value. Supply matching datum for elevationM and depthM. Other supported fields are rawKPa, pressureKPa and headM. The caller verifies source context and unit conversions. Keep all results. Each contains a copy of the reference, the recomputed value, signed difference (calculated minus reference), tolerance and status. Identity mismatch throws. Missing or nonnumeric references, incompatible methods or datums and unavailable calculations cannot pass. The absolute comparison tolerance of 0.000001 kPa or m detects spreadsheet arithmetic differences. It is not a field accuracy specification or an alarm threshold.

## Validation record

- The supplied manufacturer spreadsheet has two worked examples. Both linear results matched. The polynomial barometric term has the reverse sign to the certificate convention. Calculated minus workbook pressure was −1.0 kPa and +3.6 kPa. Reversing that term in the independent comparison explained both differences. The engine uses initial minus current.
- In the manual sample, 164 staged observations matched archived pressures for both methods. The historical sheets omitted barometric correction. The historical polynomial constants for three profiles differ from the installation-derived constants by roughly 0.73 to 1.42 kPa. Reproducing those sheets used their supplied constants. Do not transfer that choice to new installations without review.
- The respective workbooks used 9.807 or 9.81 kPa/m and different pressure methods for head. All 62 directly available head values, 164 depth values and 162 numeric elevations matched. Two source elevations contained error text and remain unavailable. The comparison used a common local workbook reference, without independent survey verification.
- Separately, 97,764 complete historical rows were evaluated individually with the coefficients stored on each row. Initial barometric readings were interpreted as mbar and current pressures as kPa. For each method 97,720 pressures and heads matched. The same 44 rows differed by up to 42.032 kPa. They belong to one instrument with a temperature correction note and a QA exemption. The cause is unresolved. This replay does not test timestamp matching, prove data quality or authorize previously withheld data. Keep those results out of automatic acceptance.

Run `node tests/vwp.js` and `node tests/vwp-calc.js` for the public synthetic checks. No private fixtures are shipped.
