# Validation record

The archived series was run on 2026-12-29 UTC. Native and WebAssembly file hashes are in [qa.json](qa.json). The [per-run CSV](runs.csv) includes the execution-order split and links each condition to its exact input by SHA-256.

| Check | Result |
|---|---|
| Blood release and Rust release unit tests | Seven tests passed in each language |
| Blood memory checks | Both guard modes passed. Separate Clang 23.1.7 sanitizer tests passed, including 256 seeded histories. See [Blood memory checks](../blood/README.md#memory-checks) |
| Independent matcher | 27 tapes and 325,007 events. Native comparisons included 50,571 intermediate summaries per engine |
| WebAssembly snapshots | 50,707 checks per engine, each covering 8,192 depth slots |
| Bounded model | 673 states and 11,628 transitions. Replaying a deliberately incorrect priority rule produced the same three-action counterexample |
| Reference inputs | Python replay covered all 17 distinct scenario, length and seed configurations, including 100M events |
| Recorded series | All 65 language comparisons and four same-binary controls passed the receipt audit |
| Interface | Chrome, Playwright WebKit and Playwright Firefox passed offline and local-server interactions. Each test checked 12 viewport widths across four pages |
| Large run | Chrome reran the 100M stream against the native service through the UI. All ten fields and the event stream matched the original stress run |
| Packaging | A clean build reproduced the bundled HTML byte for byte on this host |

The front-end tests exercise the editable order book, queue priority witness, graph tooltips, run history, exports, trial cancellation and invalid server requests. The responsiveness assertion checks horizontal overflow. It does not constitute accessibility certification. Timing data from UI tests is excluded from the archived results.

See [the guide](../README.md#rebuild-and-reproduce) for reproduction commands and [the protocol](../PROTOCOL.md) for limitations.

## Interface refresh

The revised local and standalone interfaces passed the interaction suite on Chrome, Playwright WebKit and Playwright Firefox. Each run checked 48 page and viewport combinations. Additional Chrome checks covered toolbar text at 32 widths, the accessibility of the default and expanded views and all three dialogs, and an eight-pair native replay of the 100-million-event stress input. All ten output fields, input counts, final generator state and input hash matched the archived stress run. No measurements from these checks were added to the performance results.

The [compiler experiment](guard.json) records separate builds of copies of the engines with a logging helper inserted. Only the unmodified builds contribute benchmark data.
