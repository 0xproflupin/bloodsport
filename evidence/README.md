# What Blood caught

Open [the interactive evidence](https://0xproflupin.github.io/bloodsport/evidence.html) for three recorded compiler tests, the [native chart](../docs/native.png) and seven new throughput comparisons. The [main project](../README.md) includes the unchanged Rust and Blood implementations, the browser playground and the full benchmark. Measurements are local to one Apple M4 Pro. The workloads are synthetic.

## Compiler experiment

Our standard Blood 0.0.26 release build enforced a useful distinction. A logging helper can run at startup, where the program already declares the standard I/O service. Calling the same helper in the matching loop failed to compile because the matcher lacked the service. See [Blood’s description of typed effects](https://blood-lang.org/#effects).

We compiled temporary copies of the actual programs using their release settings. Both original binaries logged zero debug lines on four input events. Adding one helper call to startup yielded one line in each. Adding a second call site inside the event loop yielded a Blood service-wiring error and five Rust lines. Every successful variant gave the same ten result fields. [Recorded diffs and outputs](../receipts/guard.json) include compiler versions, unmodified source hashes, actual inputs and diagnostics. The four-event elapsed times serve no performance purpose.

We also enabled Rust Clippy’s print_stderr lint as an error. It rejected the macro in the shared helper in both logging variants. This comparison covers stock releases of these two engines and one opt-in lint. Rust projects can apply other policies. Blood can explicitly allow I/O by changing the function’s requirements. The test demonstrates one concrete guard against accidental logging. It cannot establish overall language safety.

## File size and matching speed

The tested native Blood command-line executable was 185,139 bytes, 48.3% smaller than Rust’s 358,016 bytes. The chart uses decimal kB. Both target the local CPU at optimization level three with ThinLTO. Both link to macOS libSystem. The rounded relative difference survived running strip -S -x on copies of both binaries. [File details](sizes.json) include hashes and segment sizes. These numbers include runtime and CLI code and say nothing about RAM, the size of the matcher alone or the best attainable size under another build configuration.

On the original mixed market, the respective medians were 90.78 and 91.20 million input events per second. The [measurement plan](../PROTOCOL.md) gives the timing boundary, order and definitions. The median rate for each language is the median of three within-seed medians. The observed numbers are within 1% of each other. We did not test equivalence within a 1% margin.

## Quote churn follow-up

We selected this workload after seeing the original four-market benchmark. Blood had a 1.9% native lead here. We fixed seven new seeds in the [follow-up runner](recheck.mjs), kept the same binaries and settings, and kept the results separate from the original experiment. Each seed has five million events, four warm-up pairs and 24 measured pairs in randomized ABBA or BAAB blocks. Both engines thus ran 35 million distinct input positions apiece across the seven tapes, replayed for 840 million measured event submissions per engine. The seven estimates reflect only this generator and one host.

For each measured pair, divide Rust elapsed time by Blood elapsed time. For each seed, exponentiate the median of the log ratios. Take the median of the seven seed estimates. Blood’s paired throughput advantage was 2.20%, with seed estimates from 1.51% to 2.49%. Six individual nominal 95% sign intervals excluded a tie. The remaining interval crossed it. Intervals are descriptive, assume independent pairs and have no multiple-testing correction. We make no universal speed claim. Rust led on native deep books, the 100-million-event mixed stress test and all four primary workloads in each of three browser runtimes.

[CSV](recheck.csv) lists all seven experiments and the two controls. For the control rows the two language columns stand for slots A and B, both using the executable in the control column. Both control intervals include one. The two order-split columns report paired ratios for runs with slot A first versus slot B first. JSON files retain the raw nanoseconds. The [independent order book](../qa/reference.py) reproduced all seven outcomes. See the [replay log](oracle.txt).

## Reproduction

From this directory, with Node 22+ and Python 3.10+, audit the recordings and optionally replay all 35 million events through the independent Python book.

```sh
node check.mjs ..
python3 oracle.py ..
```

Use an empty directory for fresh measurements. The native benchmark requires the pinned Apple Silicon binaries and a compatible Mac. The file inspection uses macOS developer tools. Rebuilding the compiler demonstration requires Blood 0.0.26, Rust 1.101.0, Cargo and Clippy on PATH. Temporary sources and compiler caches used for these edits never replace the originals.

```sh
mkdir new-run
cd new-run
node ../recheck.mjs ../..
python3 ../oracle.py ../..
python3 ../sizes.py ../..
python3 ../../qa/guard.py ../..
```

The [companion page](../docs/evidence.html) is a record of the saved results. Regenerate both published pages from the project root with `npm ci` and `npm run pages`. Its checks fix the observed pattern of the original seven results. A fresh timing experiment may yield different results.
