# Tables, figures and geology

Select **Profile** for the displacement plots and **DT Plot** for ordinary displacement over time. Choose A or B. **DT Table** opens the depth-range displacements and rates.

**Figures PDF** previews two landscape pages for the selected direction. The first page shows cumulative displacement on the left and incremental displacement on the right for the ticked surveys, even if your screen layout shows one panel. The second page shows ordinary displacement over time for all included dated surveys. Apply depth ranges first and check the plotted depths and processing mode in the preview. Print or download the pair from this window.

Open **Tools** to reveal Analyze, Tabulate, Report, Readings, Corrections, Raw SAAv and More. For a different page order, both directions or additional plots, choose **Report → Plot PDF**.

Use **Tabulate** to inspect or copy values. Use **Report** to compose figures and download files. The table shortcuts under Report still open the corresponding tables.

| Task | Route | Scope |
| --- | --- | --- |
| A/B displacement and rates | DT Table or Report → Displacement-time table | Selected depth ranges, baseline and rate settings. Tabulate on a time plot retains its time-table route. |
| Profiles, headers, checksums, drawing records | Tabulate or Report → Tables, headers and checksums | Select a table before copying, printing or saving CSV. Drawing coordinates are stored GTL values. |
| Compare processing | Report → Raw vs corrected by zone | Review paired results before exporting. |
| Movement | Report → Movement table | Selected depth and surveys. Rates depend on the time interval. |
| Numeric exports | Report → Results CSV or Time-history CSV | Ticked surveys or DT ranges. These exports have different columns. |
| Figures | Report → Plot PDF, Batch plot PDF, PNG or Print | A single plot, a chosen page sequence or multiple logs. Check page order and scale before issue. |
| Review and delivery | Report → SI profiles and audit PDF, One-page monitoring sheet, Summary of readings table or Slope report package | Choose the appropriate audit, sheet, workbook or ZIP. |
| Less frequent analysis tools | Analyze → Advanced | Includes site overview, candidate movement zones, probe, correction and comparison tools. |

## Exchange a drawing with gTILT

1. Open the geology link above the plot. Add layer bounds in metres below the reference. Choose both panels or a single panel for markers.
2. Select **Include boundaries and labels in the GTL copy** and save a copy. Use the geology JSON download or a project for layer colours. GTL line and label records do not contain the shaded layer model.
3. After a native edit, reopen the GTL. If **Review changed geology** appears, openTILT uses the file drawings for plots and GTL copies. Inspect those drawings or download the separate browser layers. Starting a new list affects the same hole name in this browser.
4. Check labels, depth limits and units on both panels. Native printer fonts, custom palettes and shading may differ. Keep the original if a drawing block is unreadable.

The synthetic exchange check used a 500 m reference, layers at 0–2 and 2–4 m and a right-only marker at 3 m. The native editor changed the first label to size 11. Reopening and saving in the same browser must retain seven drawing records including that size change. This example does not establish general printer or drawing parity.
