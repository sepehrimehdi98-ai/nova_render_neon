# Connected, responsive score charts — 2026-12-05

The shared teacher/student score chart previously broke its line at each exam with no result. Two observed scores separated by a missing result therefore appeared as isolated dots. The chart now connects observed scores in exam order, without generating a value or a marker for missing/hidden results. A genuine zero remains a plotted score. Empty, invalid and out-of-range values are omitted; a single observation remains a single point.

The teacher class chart, teacher learner detail, student personal performance and the administrator's shared progress view use the same component. Primary results use a continuous blue line and class comparison uses a separate dashed line. Touch/click or keyboard focus selects a point and displays its exam title and score below the plot. A Persian data table preserves all exam rows, including missing results, and a note explains the connection policy.

A ResizeObserver measures the available container width. The SVG uses that width instead of a fixed 460-pixel mobile minimum, with readable axis text, adaptive tick density and a 220-pixel mobile plot height. Narrow cards have reduced padding and stacked selected-result details. Values retain the existing 0–100 storage scale and 0–20 display scale; no backend results or learner records are changed.

Verification: ten UI/component checks passed, including the sparse-data regression, real zero versus missing/invalid values, chart coordinate bounds at 240/280/360/620 pixels, comparison visibility, focusable point controls, selected-result labels and empty/single-point states. Frontend typechecking and production builds for all three portals passed. These checks do not constitute a physical-device/browser visual inspection.
