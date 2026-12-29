# Bloodsport

Send identical orders to two limit order books written from scratch in [Blood](https://blood-lang.org/) and [Rust](https://www.rust-lang.org/). Both engines use price-time priority. Change the workload, compare paired trials or place an order and watch both books update.

**[Run the benchmark](https://0xproflupin.github.io/bloodsport/)** · [Try the order book](https://0xproflupin.github.io/bloodsport/#book) · [Explore the compiler experiment](https://0xproflupin.github.io/bloodsport/evidence.html)

[![Bloodsport benchmark comparing Blood and Rust on the same orders](docs/preview.png)](https://0xproflupin.github.io/bloodsport/)

## What stood out

- **Mixed market.** On one Apple M4 Pro, Blood processed 90.78 million events per second and Rust processed 91.20 million. No consistent lead emerged.
- **Workload matters.** Blood led by 2.2% in a [seven-seed quote churn follow-up](evidence/). Rust led by 3.4% on deep books and by 3.1% on the [100-million-event run](docs/stress.png). Rust led on all four primary workloads in each of the three tested browser runtimes.
- **Beyond throughput.** The [native Blood executable](docs/native.png) was 48.3% smaller. When we moved a logging call into the matching loop, the Blood compiler rejected the undeclared I/O requirement. The standard Rust release build accepted the call. [Inspect the edits and compiler output](receipts/guard.json).

These findings describe these builds, synthetic inputs and hardware. The [measurement plan](PROTOCOL.md) explains what the timings cover.

## Start here

[Open the web app](https://0xproflupin.github.io/bloodsport/) to explore recorded native results and run both engines in WebAssembly. For an offline copy, [download Bloodsport.html](https://github.com/0xproflupin/bloodsport/raw/refs/heads/main/Bloodsport.html) and open it in a browser with WebAssembly SIMD, BigInt and worker support. The single file contains both engines, the benchmark worker, charts, fonts and all 65 recordings.

For fresh native trials, use Node.js 22 or newer. The prebuilt executables target Apple M4 Pro on macOS. On other systems, [rebuild the engines](#rebuild-and-reproduce) before running native trials.

```sh
git clone https://github.com/0xproflupin/bloodsport.git
cd bloodsport
npm start
```

Open [the local app](http://127.0.0.1:4177/). You can also use [Open Bloodsport.command](Open%20Bloodsport.command) on macOS. The server listens on loopback only. Stop it with Ctrl+C. Use `PORT=4277 npm start` to choose another port. Running the prebuilt app needs no npm dependencies.

- **Benchmark** starts with a recorded native result. Choose a market and event count. Settings holds the trial-pair count and seed. While exploring recordings, an exact match updates the preview immediately. Run benchmark starts a fresh comparison. The offline file runs WebAssembly. The local server also offers Native. Keep the tab visible during a run.
- **Throughput, Time and Ratio** change the chart. The first two also change the large scores. Select a trial with the pointer, touch or arrow keys. Switch the vertical scale to start at zero. Open **Outputs matched** for the ten verified fields and **Details** for variation, batch times, file sizes, event mix and the paired interval.
- **Results** compares each market across three seeds. Expand a market to open the recorded trials. Compare runtimes separately. File sizes describe the bundled builds, including the CLI or the WebAssembly bindings.
- **Order book** sends each request to both browser matchers. Try a sweep, change an order size or trade through the spread. Both engines must agree on all depth slots and the FIFO and fill digests. Open the Matched row to compare hashes.
- **Method** starts with the queue-priority example. Both engines execute the correct path. The broken rule is an intentional negative control. Expand the other sections to see the timing protocol, compiler versions and [recorded logging experiment](receipts/guard.json). To replay that experiment, run [guard.py](qa/guard.py) with Python 3 from an empty working directory, passing the absolute path to this project as its argument. This requires Blood, Rust, Cargo and Clippy.
- **History** reopens recorded measurements and your runs in this tab. **Export** saves raw JSON, paired CSV or a shareable PNG. Session history clears on reload. All results stay on your device.

## What we measured

The timing boundary is a single matching loop. Both implementations decode the same messages, validate them, maintain the book, execute orders, update counters and compute a rolling fill digest. No network, persistence, account or margin processing is included. A market sweep may have many fills, a cancel has none. **An event is an input message.** This benchmark is specific to a bounded single instrument with up to 65,535 live order IDs and 4,095 ticks.

The 65 recorded cross-language conditions contain 1,548 measured pairs. Each engine replayed 7.344 billion events, counting repeated inputs. Warm-ups, controls, batch profiles, tuning experiments and UI smoke tests are excluded from those figures.

The [measurement plan](PROTOCOL.md) defines the scenarios, ordering, statistical estimators and limitations. The [wire contract](SPEC.md) defines matching and rejection behavior. Inspect the [raw measurements](results/), [same-binary controls](controls/), [flat CSV](receipts/runs.csv) and [QA receipt](receipts/qa.json).

### Native results on Apple M4 Pro

Median millions of input events per second. Each workload ran three streams of five million events. Every stream had four warm-up pairs and 24 measured pairs. Each displayed speed is the median of three per-seed medians.

| Synthetic market | Blood | Rust | Paired comparison |
|---|---:|---:|---|
| Mixed market | 90.78 | 91.20 | No consistent lead |
| Flash crash | 97.41 | 98.79 | Rust directionally faster, one interval includes parity |
| Quote churn | 127.01 | 124.48 | Blood +1.9% |
| Deep book | 80.23 | 83.32 | Rust +3.4% |

The percentage is the middle of the three per-seed paired speed multipliers, oriented toward the leader. It can differ from the ratio of the two speed columns. We call a consistent lead only if all three individual nominal 95% intervals exclude one in the same direction. Each of the four same-executable control intervals included one. The largest absolute departure of a control point estimate from one was about 0.65%. Machine noise can be larger on another run.

The [100-million-event stress tape](results/mixed-100m-42.json) produced 44,884,534 fills, 918,910,578 traded lots and 5,546 resting orders with zero rejections. Across 12 measured pairs the median matching times were 1.091 s in Blood and 1.054 s in Rust. Rust’s paired throughput lead was about 3.1%. The time to generate and read the 1.6 GB input is excluded.

### Browser results

The recorded browser runs use the actual standalone HTML, one worker, the same two WebAssembly binaries and the same event bytes. On headless Chrome 159, Rust led by approximately 6–7% across the four primary workloads. Browser results are sensitive to the optimizer, clock and execution environment. The Results tab also includes exploratory runs with Playwright WebKit 26.5 and Firefox 151. These are automation builds. WebKit and Firefox advanced the clock in 1 ms steps on this Mac. At short durations a single tick can hide or exaggerate a small lead. Chrome’s observed step was 0.1 ms. The browser UI suppresses batch percentiles for coarse clocks. Raw samples, including rounded zeros in coarse batch profiles, remain available for auditing.

Absolute throughput was unusually low for both matchers in this Playwright Firefox build. We kept the observations and did not establish the cause. Do not use these measurements to rank browsers. Compare the languages within each recorded environment. A separate Node WebAssembly tuning experiment in each engine README compared initial and optimized code within that language.

### Scope and limitations

- One 14-core Apple M4 Pro with 48 GB RAM, running macOS 27.3.1 on battery, with ordinary background activity. The OS scheduled the threads. No performance-core affinity or fixed frequency. Native times use monotonic clocks. Each CLI invocation starts fresh, whereas a browser trial reuses an instantiated module and resets the book.
- The data is synthetic. The generator uses a shadow book to select active IDs, limit orders around a drifting center, market sweeps, cancellations and replacements. It biases toward passive orders below 92% of the target live count and trims above 108%. Targets and price widths differ by market. Inspect [the generator](bench/tape.js) for exact probabilities and [the summary CSV](receipts/runs.csv) for each tape hash.
- Both implementations use bounds checks, mirrored ask ranks, two levels of occupancy bits and packed eight-byte order slots. Blood keeps its checked cumulative arithmetic. Rust uses ordinary optimized release overflow semantics. Input quantities, counts and the benchmark sizes keep counters within their ranges. Native targets use level 3 optimization, ThinLTO and native CPU features. Both browser targets enable SIMD128. The compilers, runtimes and generated instructions differ.
- Confidence intervals are descriptive. Replaying a fixed tape does not create independent markets. The run-level interval assumes independent pairs and does not account for comparisons across conditions. Profiles time entire 4,096-event groups in a separate pass, never individual events.
- The release records contain ten matching summary fields. Order-sensitive 64-bit digests can collide. [The independent oracle](qa/README.md), full-depth comparisons, per-event traces, generator checks and [Blood’s bounded model](blood/README.md) complement each other. The model covers 673 reachable states and 11,628 legal transitions under a three-ID, two-price, two-size specification. It makes no universal correctness guarantee.
- Blood 0.0.26 is pre-alpha. This is an experiment with simulated orders. Do not connect it to real funds.

## Rebuild and reproduce

Versions are captured in [toolchains.json](toolchains.json). The experiment used Rust 1.101.0, Blood 0.0.26, Apple Clang 17, WASI SDK 33 and Node 22.23.4. See the [Rust](rust/README.md) and [Blood](blood/README.md) notes for build requirements, unit tests and reproducible tuning comparisons. The two engines have no runtime package dependencies. Set `WASI_SDK_PATH` to a compatible WASI SDK installation if your default Clang lacks WebAssembly support. The optional conformance replay fetches the locked Blood verification library.

```sh
npm ci
rustup target add wasm32-unknown-unknown
npm run build
npm test
npm run test:extended
bash blood/model/run.sh
npm run test:ui
```

`npm run build` regenerates the two native and two WebAssembly artifacts and bundles the UI. `npm run bundle` just packages the existing artifacts. A clean rebuild can change whole-file hashes due to platform metadata. The original recorded results keep the identifiers of the precise measured binaries. The UI test defaults to Google Chrome. Use `QA_STRESS=1 npm run test:ui` to rerun the 100M stream through the interface with eight measured pairs and compare the output to the saved 12-pair test. With matching Playwright browsers installed, use `PW_BROWSER=webkit npm run test:ui` or `PW_BROWSER=firefox npm run test:ui`. Run the following to verify receipts or create fresh data in a new directory, from a little-endian host.

```sh
# Validate the recorded timings and compare against stored oracle expectations.
npm run audit:results
# Also check the byte identity of the distributed executables and adapter.
# Run this against the original distributed binaries.
node bench/audit.js --artifacts
# Check the compiler experiment and all quote churn follow-up recordings.
npm run audit:evidence
# Recompute all independent oracle expectations in a stream.
python3 qa/verify.py

# A single workload, arguments are scenario, events, pairs, seed, destination.
node bench/measure.js mixed 1000000 24 42 local.json
# Use a .bin path to emit just the input bytes, without timing.
node bench/measure.js crash 1000000 24 42 events.bin
rust/engine events.bin
blood/engine events.bin

# Complete suites. Run sequentially on a quiet machine.
node bench/suite.js fresh
node bench/browser.js fresh/results
npx playwright install webkit firefox
PW_BROWSER=webkit node bench/browser.js fresh/results
PW_BROWSER=firefox node bench/browser.js fresh/results
```

The complete suite includes 100M events and needs space for the temporary 1.6 GB tape, memory for one native process at a time, and working headroom. Fresh measurements never overwrite the saved series. Browser runs verify the bundled modules against the current engine files. The QA scripts require Python 3.9+ with only its standard library.

## Publishing the demo

Run `npm ci` and `npm run pages` to rebuild the standalone app and the two static pages in [docs](docs/). GitHub Pages serves that directory from `main`. The browser runs the matching engines on the visitor’s device. The native server stays local.

## Project map

| Location | Contents |
|---|---|
| [blood](blood/) | Blood matcher, CLI, browser ABI adapter, tests and conformance checker |
| [rust](rust/) | Rust matcher, CLI, browser bindings and tests |
| [bench](bench/) | Deterministic input, paired timing, statistical calculations, suite drivers and audit |
| [qa](qa/) | Independent Python reference, adversarial tests, browser automation, stored expectations |
| [web](web/) | Offline UI, result charts, worker and interactive book |
| [receipts](receipts/) | Machine-readable QA evidence and flat results |
| [evidence](evidence/) | Compiler trials, file size checks, quote churn follow-up and replay instructions |
| [docs](docs/) | Static demo, evidence page and charts |

Inter and JetBrains Mono are bundled locally. Runtime notices are under [notices](notices/). The [Inter](web/fonts/inter-LICENSE.txt) and [JetBrains Mono](web/fonts/jetbrains-mono-LICENSE.txt) license texts are included in the HTML and source folder.
