# Python execution and Persian reports — 2026-12-05

## Changes

Lesson code boxes share one Python WebAssembly worker per page instead of downloading and initializing a separate runtime per box and discarding it after 60 seconds. Visible-code prewarming remains bounded and respects the existing data-saving preference. Jobs execute serially; each execution receives a new Python globals dictionary and its own stdin/output buffers. Stop, timeout and unmount cancel the appropriate job. Stopping an active job discards its worker; other queued jobs resume with a fresh runtime. Late output from a discarded worker is ignored. This is isolation of ordinary variables, not a new security boundary or a server execution service.

Python assets are precompressed during builds. Portal and combined-app static servers negotiate gzip, retain the original JavaScript/WebAssembly MIME type, vary caches by Accept-Encoding and support clients that request uncompressed assets. The main WebAssembly download shrinks from 8,647,684 to 2,866,043 bytes (66.9% smaller). First use still depends on network and device speed; subsequent code boxes reuse the already loaded runtime. Runtime state lasts for the page lifetime and uses one worker's memory.

Teacher/admin class reporting adds a clearly labelled Persian HTML download. Personal reports default to Persian, preserve the optional English export, and include structured tables, Persian numerals, Jalali dates and Iran-local times. Scores include both 100- and 20-point scales; hidden/missing results remain distinct from zero. Activity appears in minutes. Reports are self-contained UTF-8 documents with RTL, mobile and print styles, without external assets. Names and user-authored lesson/exam titles are preserved rather than translated. CSV exports retain a UTF-8 BOM, now use Persian column names and Iran-local dates, and keep numeric values suitable for spreadsheet calculation. Raw JSON remains a separately labelled machine-readable export.

## Verification

111 automated checks passed, including real execution of the bundled Python runtime, sequential reuse, separate variables/stdin, Python errors, cancellation, timeout recovery, stale-worker results and HTTP compression negotiation. In this execution environment, cold initialization was about 0.96–1.12 seconds, and four warmed Python examples took about 9–12 milliseconds in total. These are local runtime measurements, not mobile network/browser timings.

All three production portal builds and frontend typechecking passed. Report tests verify Persian labels/digits, Iran-local times, table structure, zero/missing scores, HTML escaping, spreadsheet formula protection, CSV encoding and the actual downloadable HTML Blob. Persian personal/class HTML and exam CSV were also generated from the production presentation course's report data (seven exams and 25 daily rows for the selected learner). Physical-phone visual inspection remains outstanding.
