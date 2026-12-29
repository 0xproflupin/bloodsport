# Blood matcher

[book.blood](book.blood) implements the [shared matching protocol](../SPEC.md) once. The native CLI and the browser module both call `process`. The matching engine has no external package dependencies. The optional model checker pins Blood’s own `verify` package.

## Build and test

Use Blood 0.0.26 on your path. The native build uses local Clang and defaults to `BLOOD_CPU=native`. Set `BLOOD_CPU=generic` if you need a portable binary. For the browser build, use a Clang with a WebAssembly backend and a compatible `wasm-ld`. Apple Clang lacks that backend. On this Mac the measured browser build used [WASI SDK 33](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-33) with LLVM 22.1.0. Set `WASI_SDK_PATH` to the extracted SDK directory. The target is freestanding `wasm32-unknown-unknown` and imports no host functions.

Run these commands from this directory.

```sh
blood check
blood lint
blood test
blood test --release
blood test --release --seeds 256
blood test --release --guard
blood test --release --guard=underflow
./build.sh
./model/run.sh
./engine /path/to/events.bin
```

Use `./build.sh native` or `./build.sh wasm` for one artifact. Both use optimization level 3 and thin link-time optimization. The compiler’s release diagnostics flag a loop-vectorization issue in Clang 23.1.0 and 23.1.6. The recorded build avoids both versions.

The native CLI reads a complete input file and times the matching loop with the monotonic `std.perf.now_ns()` clock. Append `trace` for a report after every event, or `profile` for separate measurements of 4,096-event batches. File I/O, book allocation, final traversal and printing stay outside the measured loop.

In the browser, [adapter.js](adapter.js) translates the common `prepare/run/report` interface into Blood’s checked `std.hot` handles and memory slices. `prepare(n)` resets the book and allocates host-visible buffers. Reacquire the linear memory view after calling it. `run(start,count)` submits a contiguous range in tape order. `report()` computes the final digest and all depth totals. `dispose()` releases both buffers and the handle. The adapter has no matching logic.

## How the book works

- A 65,536-slot table uses zero for the null link. An eight-byte order holds its previous and next links, quantity, and a tag combining the original price and side. Clearing the tag frees the ID. Two links allow constant-time cancellation at any position.
- Each side has 4,096 levels. Bid rank equals its tick. Ask rank equals 4,096 minus its tick. Higher ranks execute first on either side. Two limits cross when their ranks sum to at least 4,096. This lets buy and sell orders share one sweep loop.
- Each 64-bit occupancy word indexes 64 ranks. A summary word indexes the nonempty words. When the best level empties, one or two highest-set-bit scans locate the next live price.
- Each call borrows the order table once as a mutable slice. The checked sum of the previous event count and batch length also bounds every event index used to compute fill fingerprints. Bounds checks, wire validation and checked cumulative counters remain active.

Seven tests in [book_tests.blood](book_tests.blood) cover multi-price fills, priority, re-entry, invalid requests, sparse books, the maximum legal depth and seeded histories. Each history audits links, occupancy, best prices, unique ID membership and the spread eight times over 512 requests. A test-only allocation budget checks that processing a prepared request performs zero heap allocations and zero buffer copies. Independent [Python and WebAssembly QA](../qa/check.py) also exercise the two languages together.

## Memory checks

All seven tests passed in both Blood guard modes and in separate native AddressSanitizer runs for development and release. A further release run passed all 256 seeded histories under AddressSanitizer. The six fixed cases run in the full suite and are skipped when selecting seeds.

The Apple sanitizer runtime stalled before `main` in minimal C and Blood programs on the test Mac. [LLVM issue 200447](https://github.com/llvm/llvm-project/issues/200447) describes the same startup stack. For these checks only, we used conda-forge Clang 23.1.7 with its matching compiler-rt 23.1.7. The benchmark binaries stayed unchanged.

To repeat on Apple Silicon, point `BLOOD_CC` at the Clang executable in that environment. Run this block from the Blood project directory. The subshell keeps sanitizer settings separate from normal builds.

```sh
(
  set -e
  export SDKROOT="$(xcrun --sdk macosx --show-sdk-path)"
  export BLOOD_CC="/path/to/llvm-environment/bin/clang-23"
  export BLOOD_TEST_CC=clang BLOOD_NO_VERDICT_CACHE=1 BLOOD_JOBS=1
  blood test --asan --engine native --dev
  blood test --asan --engine native --release
  blood test --asan --engine native --release --seeds 256
)
```

## Model checking and the priority counterexample

[model/run.sh](model/run.sh) copies the current matcher into a temporary package with [the specification](model/main.blood). It fetches the locked verification dependency, checks and builds the verifier, runs it, then byte-compares its JSON output with [witness.json](model/witness.json). The engine sources are untouched.

The specification is a sorted list with three IDs, prices 63 and 64, sizes one and two, and both sides. It offers all six operations, including ID collisions and missing-ID requests. Blood’s `verify` package exhaustively explores the finite graph and checks for crossed prices, duplicate IDs, invalid values and unsorted orders. It finds **673 reachable states and 11,628 legal transitions**. The edge conformance check starts from an empty book and replays paths through the actual binary-record processing loop, comparing queue state and refusals.

The counts can be cross-checked by hand. With zero, one, two or three open orders there are respectively 1, 24, 168 and 480 possible sorted queues. Each free ID admits 12 new-order requests. Each live ID admits four replacements and one cancellation. That gives 36, 29, 22 and 15 legal requests per state in those four groups.

As a negative control, a test double deliberately lets an increased order retain priority. The checker finds a three-request witness. Two buys of one lot arrive at tick 63. The first order then increases to two lots. Order 2 should now lead the queue. The test double incorrectly keeps order 1 first.

The graph covers the specified finite domain. Conformance observes queue state, best ranks and refusals. It does not establish correctness for all prices, sizes or histories, or prove the implementation’s financial or operational safety. The mutation exists only in the isolated checker.

## Replaying the tuning experiment

With Node.js 22+, Blood, the WebAssembly toolchain and `patch` available, run the following on a little-endian host.

```sh
node tuning/replay.mjs > my-tuning-run.json
```

[initial.patch](tuning/initial.patch) reconstructs the original engine and adapts the tests to its internal layout. The initial engine already used eight-byte orders, constant-time unlinking, FIFO queues, occupancy bitmaps and best-price caches. Pilot runs explored inlining, cached counters, occupancy updates and rank arithmetic. The tuned version mirrors ask ticks, uses fixed price arrays, borrows order storage as a mutable slice and checks the event count once per batch. This reduced redundant capacity checks in WebAssembly and side-dependent branching on both targets. Replacing all checked counters with wrapping arithmetic showed mixed results in the pilots, so the final cumulative counters stay checked.

The replay builds and tests both implementations in isolated directories. The pilot seed was 42. The recorded tuning comparison uses seed 143987 and 2,000,000 events per workload. This follows [the Rust tuning protocol](../rust/README.md). Four warm-up pairs precede 20 measured pairs, with randomized ABBA or BAAB blocks. Native trials use fresh processes. Node reuses the WebAssembly instances. Every pass must agree on all ten result fields and record zero rejects.

| Workload | Native initial → tuned, ns/event | Native speedup | Node WASM initial → tuned, ns/event | Node WASM speedup |
| --- | ---: | ---: | ---: | ---: |
| Mixed market | 14.22 → 10.84 | 1.309× | 21.61 → 11.33 | 1.902× |
| Flash crash | 13.34 → 9.97 | 1.335× | 20.78 → 10.91 | 1.899× |
| Quote churn | 11.44 → 7.89 | 1.452× | 18.12 → 9.27 | 1.955× |
| Deep book | 15.83 → 12.25 | 1.297× | 24.00 → 12.55 | 1.913× |

These are Blood-only development measurements on an Apple M4 Pro with Node.js v22.23.4. Each time is the median elapsed time divided by the event count. Each speedup is the median of paired initial-to-tuned elapsed-time ratios. The geometric means across the four speedups are 1.347× native and 1.917× in Node. [Raw samples](tuning/samples.json) include warm-ups and run order. These tuning measurements are separate from the final cross-language comparison. The identical Rust tuning tapes and result fields provide an extra cross-check.
