# VWP register and manual readings (P4.0-4.2)

This is a local staging module. The main browser interface does not load it yet. The separate [calculation preview](vwp-calculations.md) consumes staged observations. Staging alone does not compute engineering quantities. Keep private workbooks, certificates, log files and normalized CSVs outside the repository.

## Try the offline check

Use Node to print the blank headers, then supply UTF-8 CSV copies. The checker reads without writing and prints aggregate counts. Exit status 0 indicates staging without holds, 1 indicates held data, and 2 indicates an input or usage error. Review flags can remain even when exit status is 0.

```sh
node tools/vwp-stage.mjs --register
node tools/vwp-stage.mjs --readings
node tools/vwp-stage.mjs register.csv manual.csv previous.csv
node tests/vwp.js
```

Synthetic register example

```csv
id,serial,revision,source,status,pressureUnit,unit,k,method,cf,initial,initialTempC
Demo-A,0001,v1,workbook,active,kPa,B,1,linear,0.12,1000,8
```

Synthetic reading example

```csv
serial,revision,time,hz,reading,unit,tempC,source
0001,v1,2025-01-02 09:30:00,990,980.1,B,7,manual
```

## Field mapping

- Use exact serial strings with leading zeros and a unique revision per serial. Keep the installation or tip label in id. Supply revision for readings when more than one exists. Do not infer revision from row order or file year. An inactive instrument stays in the register and its observations require review.
- Source is workbook, certificate or manual. It describes provenance only. Keep the original source and its cell or page references privately. Check against the same serial, pressure units and installation. Never substitute a shipped zero for an installation reading.
- Specify status as active or decommissioned. Preserve pressureUnit as kPa or MPa. Preserve the original scaling and signs for cf, tk, a, b and c. Record method as linear or polynomial, and convention as the source equation convention. Preserve installation initial, initialTempC, initialBaro, baroUnit, tipM, groundM and datum separately. An incomplete profile can stage observations with review flags.
- Use B for standard B readings or LU with an explicit positive k. Frequency checks use k times Hz squared divided by 1000, with k equal to one for B. If both Hz and a reading are present, differences above 1e-8 reading units trigger review, including possible display rounding. This is a conservative consistency check, not a sensor accuracy tolerance.
- Use ISO dates or local timestamps to minutes or seconds. Date-only entries retain day precision. Normalize time zones externally before combining histories. Supply hz or reading with unit. Optional tempC and baro keep their original values. Specify mbar, kPa or MPa for baro. Leave missing numbers empty. Keep notes verbatim. Any note other than a plain Reading label holds that row for review.
- Preserve imported pressure and issued tables separately for future comparison. Never map a pressure-only logger channel into the raw reading column. Native XLSX, PDF and logger parsing are outside this module.

## Integration

Call VwpImport.stage(profiles, observations) with plain objects, or parse CSV text using VwpImport.csv(text, 'register') and VwpImport.csv(text, 'readings'). A future browser integration can load src/vwp.js locally. Node can require the same module. Reconcile the combined original history each time. Retain all returned raw rows, including repeats and holds. Each row carries parsed values, blocking issues and review flags. A staged reading is eligible for inspection only. Conflicting readings at one serial and instant hold the whole group.

## Validation boundary

Offline Node and browser checks agreed on 244 candidate profiles covering 243 serials. The sample contained 233 observations, with 164 staged, 56 repeats and 13 held. Two annual extracts included missing observations. Other holds included source cautions, missing readings and an identity discrepancy. Nine matching certificates supported the four checked coefficient fields after unit normalization. Three other certificates had no exact serial match in the sampled register. The register remains provisional. Before computing pressure, independently verify calculation conventions, zeros, corrections and units for each profile, then compare against archived spreadsheet and issued values.
