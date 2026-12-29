#!/usr/bin/env python3
"""Stream benchmark inputs through the independent oracle without storing tapes."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
from reference import Book, RECORD

HERE = Path(__file__).resolve().parent
PLAN = {
    "mixed": {42: (1_000_000, 100_000_000)},
    "churn": {42: (1_000_000,)},
    "crash": {42: (1_000_000,)},
    "deep": {42: (1_000_000,)},
}
for runs in PLAN.values():
    for seed in (104729, 982451653, 2309):
        runs[seed] = (5_000_000,)


def replay(scenario: str, seed: int, lengths: tuple[int, ...]):
    """Use one continuous stream when two tapes are prefixes of the same input."""
    command = ["node", HERE / "generate.mjs", scenario, str(seed), *map(str, lengths)]
    book = Book()
    digest = hashlib.sha256()
    counts = [0] * 7
    apply = book.apply
    rows = []
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            for target in lengths:
                while book.events < target:
                    size = RECORD.size * min(250_000, target - book.events)
                    chunk = proc.stdout.read(size)
                    if len(chunk) != size:
                        raise ValueError(f"Short tape after {book.events} events: {proc.stderr.read()!r}")
                    digest.update(chunk)
                    for event in RECORD.iter_unpack(chunk):
                        counts[event[0]] += 1
                        apply(event)
                    if book.events % 10_000_000 == 0:
                        print(f"  {scenario} seed {seed}, {book.events:,} events", flush=True)
                summary = book.snapshot()[0]
                if summary.rejects:
                    raise ValueError(f"Unexpected rejected events: {summary}")
                metadata = json.loads(proc.stderr.readline())
                state = {"bid": summary.bid, "ask": summary.ask, "live": summary.live}
                if metadata != {"n": target, "counts": counts, "state": state}:
                    raise ValueError(f"Generator metadata disagrees at {summary}: {metadata}")
                rows.append({"scenario": scenario, "n": target, "seed": seed,
                             "sha256": digest.hexdigest(), "counts": counts.copy(),
                             "summary": dict(zip(summary._fields, map(str, summary)))})
                print(f"Checked {scenario} seed {seed}, {target:,} events, "
                      f"{summary.fills:,} fills, {summary.live:,} live", flush=True)
            if proc.stdout.read(1) or proc.wait() != 0:
                raise ValueError(f"Unexpected generator output: {proc.stderr.read()!r}")
        except BaseException:
            proc.kill()
            raise
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", type=Path, help="save new expected results instead of comparing them")
    args = parser.parse_args()
    rows = []
    for scenario, runs in PLAN.items():
        for seed, lengths in runs.items():
            rows.extend(replay(scenario, seed, lengths))
    if args.write:
        args.write.write_text(json.dumps(rows, indent=2) + "\n")
        print(f"Wrote {len(rows)} oracle results to {args.write}")
    else:
        expected = json.loads((HERE / "verified.json").read_text())
        if rows != expected:
            sys.exit("FAIL benchmark inputs or expected results changed")
        print(f"PASS {len(rows)} benchmark inputs against verified.json")


if __name__ == "__main__":
    main()
