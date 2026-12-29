#!/usr/bin/env python3
"""Differential correctness checks for the two native engines and optional WASM builds."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
from cases import Case, standard_cases
from reference import Book, RECORD, Result, U64

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
LANGUAGES = ("rust", "blood")


class Mismatch(Exception):
    """An observed difference, including the earliest checked failing prefix."""
    def __init__(self, message: str, events: int | None = None):
        super().__init__(message)
        self.events = events


def check_oracle():
    # Independent hand-worked example. The first fill executes at 100, not
    # the taker's limit of 99. Its low word is quantity 3 XOR event index 1.
    book = Book()
    book.apply((1, 1, 100, 8))
    book.apply((2, 2, 99, 3))
    book.apply((1, 1, 105, 42))  # duplicate ID
    expected = Result(3, 1, 3, 300, 1, 0x0001000200640002,
                      1, 0x0001000100640005, 100, 0)
    if book.snapshot() != (expected, {100: 5}, {}):
        raise AssertionError("Reference failed manual maker-price example")
    book.apply((1, 2, 100, 4))
    book.apply((6, 1, 100, 6))  # size increase loses priority
    book.apply((4, 3, 0, 4))
    if list(book.levels[1][100].items()) != [(1, 6)]:
        raise AssertionError("Reference failed manual FIFO example")


def wasm_state(snapshot):
    result, bids, asks = snapshot
    # Decimal strings avoid JS conversion to imprecise doubles.
    return [list(map(str, result)), list(bids.items()), list(asks.items())]


def oracle(data: bytes, trace: bool, trace_file: Path | None):
    if len(data) % RECORD.size:
        raise ValueError(f"partial input, expected a multiple of {RECORD.size} bytes")
    book = Book()
    states, summaries = [], []
    for event in RECORD.iter_unpack(data):
        book.apply(event)
        if trace:
            snapshot = book.snapshot()
            summaries.append(snapshot[0])
            if trace_file:
                states.append(wasm_state(snapshot))
    if trace_file:
        trace_file.write_text(json.dumps(states, separators=(",", ":")))
    return book.snapshot(), summaries


def invoke(command, timeout=120):
    try:
        return subprocess.run(command, capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired as error:
        raise Mismatch(f"timed out after {timeout}s") from error


def unsigned(line: bytes, count: int, events: int | None = None):
    parts = line.split(b" ") if line else []
    if len(parts) != count or any(len(p) > 20 or not p.isdigit() for p in parts):
        raise Mismatch(f"expected {count} unsigned fields, got {line[:150]!r}", events)
    numbers = list(map(int, parts))
    if any(n > U64 for n in numbers):
        raise Mismatch("integer outside u64 range", events)
    return numbers


def compare(line: bytes, expected: Result):
    values = unsigned(line, len(expected) + 1, expected.events)
    diff = [f"{field} was {actual}, expected {wanted}"
            for field, actual, wanted in zip(Result._fields, values, expected)
            if actual != wanted]
    if diff:
        raise Mismatch(", ".join(diff), expected.events)


def native(exe: Path, path: Path, final: Result, summaries: list[Result] | None):
    modes = ["trace"] if summaries is not None else []
    for mode in modes + ["", "profile"]:
        response = invoke([exe, path] + ([mode] if mode else []))
        try:
            if response.returncode != 0:
                raise Mismatch(f"exit {response.returncode}: {response.stderr[:350]!r}")
            if response.stdout and not response.stdout.endswith(b"\n"):
                raise Mismatch("missing final newline")
            lines = response.stdout.splitlines()
            expected_count = {"": 1, "profile": 2, "trace": final.events}[mode]
            if len(lines) != expected_count:
                raise Mismatch(f"returned {len(lines)} lines, expected {expected_count}")
            if mode == "trace":
                for actual, expected in zip(lines, summaries):
                    compare(actual, expected)
            else:
                compare(lines[0], final)
                if mode == "profile":
                    unsigned(lines[1], final.events // 4096)
        except Mismatch as exc:
            raise Mismatch(f"{mode or 'one-shot'}: {exc}", exc.events) from exc


def check_bad_files(exe: Path, temp: Path):
    path = temp / "missing.bin"
    for n in (None, 1, 15, 17, 31):
        if n is not None:
            path = temp / "partial.bin"
            path.write_bytes(bytes(n))
        result = invoke([exe, path])
        if result.returncode <= 0:
            description = "missing file" if n is None else f"file of {n} bytes"
            raise Mismatch(f"{exe}: {description} should fail cleanly, exit was {result.returncode}")


def failure(label, path: Path, issue: Mismatch):
    data = path.read_bytes()
    if issue.events is not None:
        data = data[:issue.events * RECORD.size]
    out = Path(tempfile.mkdtemp(prefix="bloodsport-case-")) / "prefix.bin"
    out.write_bytes(data)
    last = f"\nLast event {RECORD.unpack_from(data, len(data) - RECORD.size)}" if data else ""
    return Mismatch(f"{label} at {len(data) // RECORD.size} events: {issue}{last}\nReplay input {out}")


def wasm(module: Path, language: str, cases: list, directory: Path) -> int:
    path = directory / "wasm.json"
    path.write_text(json.dumps(cases, separators=(",", ":")))
    response = invoke(["node", HERE / "wasm-check.mjs", module, path, language], timeout=300)
    if response.returncode:
        try:
            err = json.loads(response.stderr.splitlines()[-1])
            test = cases[err["index"]]
        except (ValueError, IndexError, KeyError):
            raise Mismatch(f"{module}: WASM exit {response.returncode}: {response.stderr[:500]!r}")
        issue = Mismatch(err["message"], err["events"])
        label = f'{language} WASM {test["name"]} {err["phase"]}'
        raise failure(label, Path(test["input"]), issue)
    return json.loads(response.stdout)["checks"]


def suite(args):
    if not args.only_tapes:
        yield from standard_cases(args.extended)
    for file in args.tape:
        yield Case(file.name, file.read_bytes(), trace=False)


def hashes(args):
    result = {}
    for i, lang in enumerate(LANGUAGES):
        record = {"nativeSha256": hashlib.sha256(args.engines[i].read_bytes()).hexdigest()}
        if args.wasm:
            record["wasmSha256"] = hashlib.sha256(args.wasm[i].read_bytes()).hexdigest()
            if lang == "blood":
                adapter = ROOT / "blood/adapter.js"
                record["adapterSha256"] = hashlib.sha256(adapter.read_bytes()).hexdigest()
        result[lang] = record
    for key in ("nativeSha256", "wasmSha256"):
        if key in result["rust"] and result["rust"][key] == result["blood"][key]:
            raise Mismatch(f"two identical builds submitted under different names ({key})")
    return result


def run(args, temp: Path):
    check_oracle()
    machines = hashes(args)
    for exe in args.engines:
        check_bad_files(exe, temp)
    manifest, passed = [], []
    traces = events = 0
    for index, case in enumerate(suite(args)):
        path = temp / f"{index}.bin"
        path.write_bytes(case.data)
        trace_file = temp / f"{index}.json" if case.trace and args.wasm else None
        final, summaries = oracle(case.data, case.trace, trace_file)
        for lang, exe in zip(LANGUAGES, args.engines):
            try:
                native(exe, path, final[0], summaries if case.trace else None)
            except Mismatch as issue:
                raise failure(f"{lang} {case.name}", path, issue) from issue
        if args.wasm:
            manifest.append({"input": str(path), "name": case.name,
                             "final": wasm_state(final), "trace": str(trace_file) if trace_file else None})
        result = final[0]
        passed.append({"name": case.name, "sha256": hashlib.sha256(case.data).hexdigest(),
                       "traced": case.trace, "result": dict(zip(Result._fields, map(str, result)))})
        traces += len(summaries)
        events += result.events
        print(f"  {case.name:<28} {result.events:>10,} events  {result.fills:>9,} fills"
              f"  {'per event' if case.trace else 'final state'}", flush=True)
    snapshots = {}
    if args.wasm:
        for lang, module in zip(LANGUAGES, args.wasm):
            snapshots[lang] = wasm(module, lang, manifest, temp)
    if hashes(args) != machines:
        raise Mismatch("Engine artifacts changed during the test. Rerun with stable builds.")
    print(f"PASS native Rust and Blood, {len(passed)} tapes, {events:,} events,"
          f" {traces:,} intermediate states per engine")
    for lang, count in snapshots.items():
        machines[lang]["wasmSnapshots"] = count
        print(f"PASS {lang} WASM, {count:,} snapshots including all 8,192 depth slots", flush=True)
    if args.json:
        args.json.write_text(json.dumps({"engines": machines, "events": events,
                                         "traceRows": traces, "cases": passed}, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engines", nargs="*", type=Path, metavar="EXE",
                        help="native Rust and Blood paths, in that order")
    parser.add_argument("--wasm", nargs="*", type=Path, metavar="FILE",
                        help="also check WASM, optionally supply both modules, Rust first")
    parser.add_argument("--extended", action="store_true", help="larger adversarial and random tests")
    parser.add_argument("--tape", type=Path, action="append", default=[], help="extra binary tape, final only")
    parser.add_argument("--only-tapes", action="store_true", help="skip built-in tapes, requires --tape")
    parser.add_argument("--json", type=Path, help="save a machine-readable result after a passing run")
    args = parser.parse_args()
    if args.only_tapes and not args.tape:
        parser.error("--only-tapes requires --tape")
    for key, filename in (("engines", "engine"), ("wasm", "engine.wasm")):
        paths = getattr(args, key)
        if paths is None:
            continue
        paths = paths or [ROOT / lang / filename for lang in LANGUAGES]
        if len(paths) != 2:
            parser.error(f"provide two {filename} paths, Rust followed by Blood")
        paths = [p.resolve() for p in paths]
        for p in paths:
            if not p.is_file():
                parser.error(f"missing {p}, build both engines first")
        if paths[0].samefile(paths[1]):
            parser.error(f"{filename} paths refer to the same file")
        setattr(args, key, paths)
    try:
        with tempfile.TemporaryDirectory(prefix="bloodsport-check-") as tmp:
            run(args, Path(tmp))
    except (Mismatch, OSError, ValueError) as error:
        sys.exit(f"FAIL {error}")


if __name__ == "__main__":
    main()
