# Rust matcher

The native CLI and browser module call the same `Book::process` in [src/lib.rs](src/lib.rs). It consumes 16-byte records in their original order. See [the shared protocol](../SPEC.md) for validation, priority, fills and output fields.

## Build and test

Run these commands in this directory with Cargo on your path. The measured build used Rust 1.101.0.

```sh
rustup target add wasm32-unknown-unknown
./build.sh
cargo test --locked --lib
./engine /path/to/events.bin
```

Use `./build.sh native` or `./build.sh wasm` for one artifact. The package has no external crates. Both targets use optimization level 3, ThinLTO, one codegen unit and abort-on-panic. Native builds default to the local CPU. Set `RUST_CPU=generic` to override this. The browser build enables SIMD128, matching the Blood target. It imports no host functions.

The CLI times matching, including decoding, validation and fill accounting. Initialization, file I/O, the final book traversal and printing are outside the timer. Append `trace` for a report after every event, or `profile` for separate 4,096-event batch times. In WebAssembly, call `prepare(n)`, reacquire the memory buffer and write all records before calling `run`. The input allocation is reused. `report()` exposes the results and per-price depths.

## Book design

- IDs address a fixed table of 65,536 eight-byte slots. ID zero terminates links. Each live order records the previous and next ID, remaining quantity, and side plus price rank. Direct links allow cancellation anywhere in a queue in constant time.
- Price rank is the bid tick or 4,096 minus the ask tick. Higher ranks have priority on both sides. A bid and ask cross exactly when their ranks sum to at least 4,096. Market orders use the maximum rank and discard any remainder.
- A 64-bit summary bitmap identifies nonempty blocks of 64 ranks. One more bitmap within each block identifies the live price levels. The engine caches each side's best rank. Removing the best takes at most two highest-set-bit operations, regardless of gaps between prices.
- Event and fill counters stay local during a batch. Reporting walks active prices in descending rank, then follows FIFO links. It converts each rank back to a price before updating the book digest and depth totals.

Seven Rust tests exercise maker-price fills, size changes, repricing, rejection, cancellations, maximum quantity and book invariants. The deterministic invariant test checks links, unique membership, both bitmap tiers, cached best prices and uncrossed quotes at 128 points in a 32,768-event stream. The independent [Python and WebAssembly checks](../qa/check.py) cover both engines together.

## Replaying the Rust tuning experiment

The original version already used eight-byte slots, linked queues and occupancy bitmaps. It stored ordinary prices on both sides and specialized placement by side. The tuned version uses reflected asks, one shared placement loop and local counters. Development trials used seed 88617. The recorded comparison below used a separate seed of 143987.

Run the following with Node.js 22+, Cargo, Bash and `patch` on a little-endian host. The script builds both versions in a temporary directory, runs the Rust tests for each, and leaves the project artifacts alone. [initial.patch](tuning/initial.patch) reconstructs the earlier implementation and its corresponding internal invariant checks.

```sh
node tuning/replay.mjs > my-tuning-run.json
```

Each tape has 2,000,000 events. Each row in [samples.json](tuning/samples.json) gives the first implementation, then the initial and tuned elapsed times in nanoseconds. The first four pairs warm up each runtime. The next 20 pairs alternate the first runner within randomized ABBA or BAAB blocks. Native runs start a fresh process. Node reuses the WebAssembly instance for each version and copies the same input before timing. Every pass must agree on all ten result fields and reject zero events.

| Workload | Native initial → tuned, ns/event | Native speedup | Node WASM initial → tuned, ns/event | Node WASM speedup |
| --- | ---: | ---: | ---: | ---: |
| Mixed market | 12.69 → 11.06 | 1.145× | 14.19 → 11.72 | 1.208× |
| Flash crash | 11.69 → 10.27 | 1.147× | 13.45 → 10.87 | 1.235× |
| Quote churn | 9.71 → 8.13 | 1.191× | 11.69 → 9.46 | 1.239× |
| Deep book | 14.06 → 11.91 | 1.179× | 16.49 → 13.21 | 1.243× |

These are local development measurements on an Apple M4 Pro with Node.js 22.23.4. Times are medians of whole-pass times divided by event count. Speedups are medians of paired initial-to-tuned elapsed time ratios, so they may differ slightly from ratios of the displayed medians. The geometric mean across the four speedups is 1.166× native and 1.231× in Node. These ratios compare two Rust versions only. Results will vary by hardware, runtime and background activity. On macOS a clean rebuild can change the Mach-O UUID and code signature even with identical machine code.
