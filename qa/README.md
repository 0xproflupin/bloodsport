# Independent correctness checks

Run from the project root after building. These checks use Python 3.9+ and Node 22+. They never contribute timing samples.

```sh
python3 qa/check.py --wasm
python3 qa/check.py --extended --wasm --json audit.json
```

The first command runs the standard suite. The extended run adds longer sequences, more random seeds, a completely occupied order pool, a single sweep through 65,534 makers, and volume above 2³². The optional JSON file records the exact executable, WebAssembly module, adapter and input hashes. A run fails if the engine artifacts change during testing.

For an additional tape in the [binary format](../SPEC.md), include `--tape path.bin`. Add `--only-tapes` to skip built-in tapes. Omitting `--wasm` runs only the native checks. To use alternative builds, pass both native paths before the flags and both module paths immediately after `--wasm`, Rust first in each pair.

## What the tests compare

- `reference.py` uses sorted price lists and Python ordered maps. The two measured implementations use fixed order slots and linked queues. The reference checks price order, book crossings, the order index and conservation of quantity separately for each side.
- `cases.py` builds hand-selected edge cases, all words of length three over a seven-action subset (length four in extended mode), and seeded random tapes. The short words are separated by cleanup cancels. This is bounded coverage of selected transitions.
- `check.py` compares the ten integer summary fields for each native build in single-pass and batch-profile modes. It checks profile lengths, malformed inputs and missing files. On trace cases it also compares every event with the oracle. Large and user-provided tapes use final state so that a deep book is scanned once.
- `wasm-check.mjs` invokes each module through its browser interface. It checks empty state, resets, one-step or chunked execution, repeated reports and one-shot replay. Every comparison includes all 8,192 depth entries, including empty prices.
- The two rolling hashes summarize ordered fills and resting orders. Equal summaries are useful evidence, with possible collisions. The checks do not prove that every internal transition was correct. On a mismatch, the runner prints the input path and retains the tested prefix for replay.

## Reproduce the benchmark expectations

```sh
python3 qa/verify.py
```

This separate, longer check streams the benchmark generator's exact bytes through the Python oracle. It verifies SHA-256 digests, independent event counts, best prices, live order counts and every final summary field against `verified.json`. It skips timing and writes no large tapes to disk. Each 1,000,000-event input is checked at seed 42. The mixed stream continues to 100,000,000 events. Each scenario also runs for 5,000,000 events at seeds 104729, 982451653 and 2309.

To inspect a proposed change to the generator or protocol, write new expectations separately with `python3 qa/verify.py --write candidate.json` and compare the two files. The reference checks expected outputs for the specified inputs. It cannot establish that a synthetic workload represents traffic from a live exchange.
