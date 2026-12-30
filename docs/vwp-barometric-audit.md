# P4.4D — RST barometric correction audit

Review date 2026-12-30. Scope is the [VW2106 workbook listed by RST](https://support.rstinstruments.com/support/solutions/articles/63000249541-vw-piezometer-kpa-mpa-calculation-spreadsheet), the supplied calibration evidence and historical calculation checks. No manufacturer acknowledgement has been received. No calculation code or source workbook was changed.

## Reproducing the finding

The [published attachment](https://support.rstinstruments.com/helpdesk/attachments/63003869250) matched the supplied workbook byte for byte. Its SHA-256 was `B1F91EC9CF9D7715BF5F4622E791742BC2EBA44DE9B81641C32CF8FB6823F337`. This identifies the reviewed file if RST later updates the attachment.

On both tabs, B22 and B23 specify an additive initial-minus-current term. The calibration sheets agree. The initial barometers for the two paths have the same value in each delivered example.

| Cells | Observed operation |
| --- | --- |
| I11 → J11 | Initial K7 less current E11, scaled by H7 and added |
| R11 → S11 | Current E11 less initial S7, scaled by H7 and added |
| J7, R7, E10, G7 and A33 | Millibar inputs and per-millibar conversion |
| A30 | Labels the barometer values as kPa, conflicting with those input labels |

After scaling the complete examples to kPa, certificate minus spreadsheet was zero for both linear examples, −1.0 kPa for the MPa polynomial example and +3.6 kPa for the kPa polynomial example. Both differences are exactly twice the expected barometric term to numerical precision. The proposed expression for RST to check in R11 is `=$H$7*($S$7-E11)` on both tabs. H7 expects mbar, with factors of 0.0001 MPa/mbar and 0.1 kPa/mbar. Entering kPa as if they were mbar gives only one tenth of the intended correction when both inputs use kPa.

## Decision and limits

Retain the certificate convention in [the preview](vwp-calculations.md). Verify the serial-specific calibration, installation, target pressure reference and logger processing before deciding whether to apply atmospheric compensation. The VW2106 readout manual supplied for this review did not resolve the sign question. No correction notice or replacement was identified in the public material checked.

For an ideal open water column with fixed head and a sealed absolute reference, a 2 kPa rise in atmospheric pressure raises indicated pressure by 2 kPa. Subtraction cancels the change. The opposite sign creates a false 4 kPa rise, about 0.408 m at 9.81 kPa/m. For a working vented gauge reference or an already compensated channel, avoid applying atmospheric compensation twice. A sealed borehole or delayed formation response may require site-specific interpretation. See [independent instrumentation guidance, sections 6.3–6.4](https://www.geokon.com/content/manuals/4500/topics/06_data_reduction.htm). Sensor configuration was not verified for each field installation.

Run `node tests/vwp-barometric.js` for 108 synthetic cases spanning both pressure units, both methods, all supported initial and current barometer units and rising, falling and constant pressure. The test separately exercises omitted, missing and unspecified corrections.

## Private data review, aggregate results only

- Screened 34 monitoring workbooks for relevant labels and formulas. Reviewed the identified calculation paths and tested complete numeric rows. This does not establish how external loggers or pasted values were processed.
- The previously staged 164 manual observations reproduced both archived pressure methods without a barometric term. Omission alone cannot establish whether correction was appropriate.
- In a separate historical check sheet, all 162 formula pairs expressed initial minus current. Of 113 numeric output pairs, 106 had sufficient inputs and matched. Seven lacked calibration factors and initial barometric pressure. Exclude those seven from validation even though Excel returned numbers.
- In the master table, for each pressure method 97,720 of 97,764 complete records matched initial minus current at 0.000001 kPa tolerance. No discrepant record matched reversed or omitted correction. The same 44 records remain unresolved. The temperature note and QA exemption do not prove causation. The replay interpreted initial values as mbar and current values as kPa. It tested saved values, not every project's sensor configuration.

## Draft technical inquiry — unsent

**Subject — VW2106 workbook barometric correction and input units**

Hello RST Technical Support,

Could you confirm the intended polynomial barometric correction in the VW2106 spreadsheet attached to support article 63000249541? On both the MPa and kPa tabs, B22 and B23 describe initial minus current. I11 follows this convention. R11 uses the opposite order and S11 adds it. Should R11 use `=$H$7*($S$7-E11)` on both tabs?

Could you also confirm that K7, S7 and E11 take millibars? A30 says kPa, while the input headings and H7 conversion factors indicate millibars. Is there a revised workbook or technical notice covering these points?

Thank you.
