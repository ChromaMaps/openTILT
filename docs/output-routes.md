# Tables, figures and geology

Select **Profile** for the displacement plots and **DT Plot** for ordinary displacement over time. Choose A or B. **DT Table** opens the depth-range displacements and rates.

**Figures PDF** previews two landscape pages for the selected direction. The first page shows cumulative displacement on the left and incremental displacement on the right for the ticked surveys, even if your screen layout shows one panel. The second page shows ordinary displacement over time for all included dated surveys. Apply depth ranges first and check the plotted depths and processing mode in the preview. Print or download the pair from this window.

Open **Tools** to reveal Analyze, Tabulate, Report, Readings, Corrections and More. Tools also reveals the movement summary, plot colours, Classic compare and Focus. Active comparison settings and data warnings remain visible. For a different page order, both directions or additional plots, choose **Report → Plot PDF**.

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

## Switch boreholes and plots

With multiple logs open, choose a borehole by name and file or use the adjacent arrows. **Plot Type** includes paired A and B plots and separate direction choices for cumulative/incremental, displacement/time and shear strain/time. **DT Plot** keeps the selected direction.

**Raw SAAv** stays in the top bar. Drop one array's raw TOA5 .dat files into the highlighted area, select any required calibration and settings, then choose **Check inputs**. A saved setup is only for the same installation. Use the main workspace for processed exports. Geometry, orientation and adjustment checks still apply.

## Build a monitoring package

Open **Batch plot** or **Figures PDF → Build package**. Choose boreholes and use the arrows to set print order. Searching only filters the list. **Select matches** replaces the selection with the filtered results. Clear the search to reorder. The open log order stays unchanged. Choose the first figure number, an optional heading and A, B or A then B. Each direction adds a paired profile page and a time page. Numbering continues across instruments. The package omits the source path. Review the instrument headers, geology and notes for private text before sharing.

- **Profile surveys** uses the selected inclusive calendar years. Ticked uses the existing selection. Last per month, last per year and all dated use eligible dated surveys independently of the ticks. The baseline is kept as the reference.
- **Profile legend** changes labels only. Every date supports up to 28 profiles per instrument. First and last keeps all plotted curves. Automatic follows the current colour scheme.
- **Time plots** include eligible history through the last selected year, including readings before the first year. Each instrument uses its own applied ranges and baseline. Check the selection and review the preview before downloading or printing. A failed instrument blocks the package until resolved or deselected.
- **Saved templates** are local to the browser and origin. They include the heading, numbering, years, direction and profile choices. They exclude instrument selections and readings. The heading is stored as typed. Save under a new name to keep an alternate layout.

### Annual comparison

This table and CSV give one row per instrument, plotted depth range and available reporting year. It uses both directions, regardless of profile ticks or direction. A year ends at its last included dated survey. The start is the previous available year-end or the baseline for the first interval. Missing years are skipped. Review the timestamps, particularly if a time was assumed. Elapsed days use the recorded clock without seasonal clock shifts.

The two rates answer different questions. Vector rate is the length of the change in A and B multiplied by 365.25 and divided by elapsed days. Signed rate is the change in distance from baseline multiplied by 365 and divided by elapsed days. Moving back toward the baseline can give a negative signed rate even when vector movement is substantial.

These comparison columns do not reproduce every workbook convention. For the existing slope summary with combined ranges and spreadsheet export, use **Tools → Report → Summary of readings table**. DT Table keeps its own rate settings.
