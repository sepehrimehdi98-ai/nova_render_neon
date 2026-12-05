# Lesson Python runtime: live browser verification — 2026-12-06

## Reproduction and correction

The live public check page uses the same PythonRunner as lessons, without accessing an account or saving code. Before the final change, a trivial hello/loop example spent a long time in full Pyodide initialization. A fresh versioned-asset download also reached its timeout in the live browser. Parallel downloads and progress indicators alone were therefore insufficient for the reported slow initial run.

The default for introductory examples is now a real lightweight MicroPython WebAssembly runtime, explicitly labelled `سریع (MicroPython)`. The optional `کامل (CPython)` mode retains Pyodide for full CPython/library compatibility. MicroPython is not represented as fully interchangeable with CPython; the interface explains when to choose the full mode. Unsupported libraries or language differences may require full mode, whose initial download still depends on network/device speed.

The compressed lightweight JavaScript/WASM pair is 231,352 bytes, compared with 5,546,472 bytes for the full initial runtime asset set (95.8% less transfer payload). Both are hosted on the existing portal; no external execution service or paid resource is used. Each run has a fresh globals dictionary and its own input/output buffers; the runtime itself is reused in a worker. Cancellation and the execution time limit remain in the main page so a Python loop cannot freeze its controls. This is browser execution, not a server sandbox or a new AI execution service.

Authenticated student/teacher shells prewarm the lightweight runtime, respecting the browser's data-saving preference. Full mode has versioned asset caching, download progress, initialization-error handling and no automatic full download in the default mode. The result footer displays elapsed request time; failed initialization no longer gets a misleading ready badge.

## Live browser results

On the deployed student portal's `/runtime-check.html`, browser controls were used to verify:

- Default mode was visibly MicroPython. The first clicked hello/Persian-text/loop sample returned `سلام نووا`, `0`, `1`, `2`, with the UI request timer showing 1.39 seconds.
- Repeating the sample showed 0.02 seconds.
- `print(int(input()) + 2)` with input `5` returned `7`.
- `while True: pass` remained confined to the worker. Stop returned the interface to idle with the stopped message.
- Running the valid hello/loop example after stopping returned the correct output, with 0.01 seconds displayed.

These are cloud desktop browser observations, not timings measured on the user's phone or Iranian connection. Prewarming can begin before the click, so 1.39 seconds is the displayed request duration, not a claimed complete cold-navigation time.

## Automated checks and release

Twenty-one real Python cases, including all current presentation lesson examples and sample solutions, matched independently executed CPython output. The cases include Persian Unicode, input/prompts, multiple inputs, variables, loops, comprehensions, functions, classes, math and large integers. Exceptions and a later successful run were also checked.

The final full suite passed 118 test cases; frontend typechecking and all three production portal builds passed. An earlier full run failed an existing conversation-history assertion (`sawHistory`); its isolated rerun and the final full suite passed. No backend conversation-history behavior was changed in this task.

Code commit `bd17c13ee5d907237450698027828e0e48f6ca58` became live on the API and all three portal services. The public check page remains available to reproduce browser execution without credentials. Official MicroPython API reference: https://github.com/micropython/micropython/blob/master/ports/webassembly/README.md. The npm dependency is pinned to `@micropython/micropython-webassembly-pyscript@1.29.0-6`.
