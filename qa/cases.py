"""Reproducible tapes. These are test inputs, never timing samples."""
from __future__ import annotations

from itertools import product
from random import Random
from typing import Iterable, Iterator, NamedTuple

from reference import Book, Event, RECORD, MAX_ID, MAX_PRICE, MAX_QTY

U32 = 0xffffffff


class Case(NamedTuple):
    name: str
    data: bytes
    trace: bool = True


def pack(events: Iterable[Event]) -> bytes:
    return b"".join(RECORD.pack(*event) for event in events)


def boundary_prices() -> Iterator[Event]:
    # Cross word and group boundaries in either direction. Leave gaps and
    # delete interior, best and last levels before sweeping both sides.
    prices = sorted({n + delta for n in (1, 32, 64, 128, 256, 512, 1024, 2048, 3072, 4032, 4095)
                     for delta in (-1, 0, 1) if 1 <= n + delta <= MAX_PRICE})
    for p in prices:
        yield (1 if p < 2048 else 2, p, p, p + 7)
    for p in prices[1::2]:
        yield (5, p, U32, U32)
    for p in (2048, 2047, 1, 4095):
        yield (5, p, 0, 0)
    for op in (3, 4):
        yield (op, 65535, U32, 65535)


def invalid() -> Iterator[Event]:
    yield (1, 19, 70, 23)
    yield (2, 20, 80, 24)
    for op in range(1, 7):
        for order_id in (0, MAX_ID + 1, U32):
            yield (op, order_id, 78, 9)
    for op in (1, 2, 3, 4):
        for order_id in (19, 20):
            yield (op, order_id, 80, 8)
        for qty in (0, MAX_QTY + 1, U32):
            yield (op, 1, 80, qty)
    for op in (1, 2, 6):
        for price in (0, MAX_PRICE + 1, U32):
            yield (op, 19 if op == 6 else 1, price, 2)
    for qty in (0, MAX_QTY + 1, U32):
        yield (6, 19, 81, qty)
    for op in (0, 7, 8, 257, U32):
        yield (op, 19, 80, 1)
    yield (5, 7, U32, 0)
    yield (6, 7, 80, 2)
    yield (6, 19, 80, 24)
    yield (5, 20, U32, U32)


def tiny_exhaustive(length: int) -> Iterator[Event]:
    """All words of a fixed alphabet, with explicit cleanup between words."""
    alphabet = ((1, 1, 2, 2), (1, 2, 2, 1), (2, 2, 3, 1), (4, 3, 0, 1),
                (5, 1, 0, 0), (6, 1, 3, 3), (6, 1, 2, 1))
    for word in product(alphabet, repeat=length):
        yield from word
        yield (5, 1, 0, 0)
        yield (5, 2, 0, 0)


def random_events(seed: int, count: int) -> Iterator[Event]:
    """Bias toward live IDs and the current spread to exercise real transitions."""
    rng = Random(seed)
    state = Book()
    for _ in range(count):
        op = rng.choices((1, 2, 3, 4, 5, 6), weights=(27, 27, 5, 5, 17, 19))[0]
        order_id = rng.randint(1, 256)
        if state.location and op in (5, 6) and rng.random() < 0.93:
            order_id = rng.choice(tuple(state.location))
        price = rng.randint(2035, 2060)
        qty = rng.randint(1, 100)
        if op == 6 and order_id in state.location and rng.randrange(2):
            side, price = state.location[order_id]
            old = state.levels[side][price][order_id]
            qty = rng.choice((max(1, old - 1), old, old + 1))
        if rng.randrange(12) == 0:
            price = rng.choice((0, 1, 63, 64, 65, 4095, 4096, U32))
        if rng.randrange(20) == 0:
            qty = rng.choice((0, 1, 65535, 65536, U32))
        if rng.randrange(20) == 0:
            order_id = rng.choice((0, 1, 65535, 65536, U32))
        if rng.randrange(50) == 0:
            op = rng.getrandbits(32)
        event = (op, order_id, price, qty)
        state.apply(event)
        yield event


def all_ticks() -> Iterator[Event]:
    for p in range(1, MAX_PRICE + 1):
        yield (1 if p % 2 else 2, p, ((p + 1) // 2) if p % 2 else 2048 + p // 2, p)


def profile_edge() -> Iterator[Event]:
    # Exactly one full profile batch. The taker at record 4,096 removes
    # 4,095 distinct prices. A following record tests the unprofiled tail.
    for price in range(1, MAX_PRICE + 1):
        yield (1, price, price, 1)
    yield (4, MAX_ID, U32, MAX_PRICE)


def largest_sweep() -> Iterator[Event]:
    # Every possible maker ID except the taker's. A residual market lot
    # must be discarded even after 65,534 fills in a single call.
    for order_id in range(1, MAX_ID):
        yield (2, order_id, 1 + (order_id * 61) % MAX_PRICE, 1)
    yield (3, MAX_ID, U32, MAX_QTY)


def huge_level() -> Iterator[Event]:
    for order_id in range(1, MAX_ID + 1):
        yield (1, order_id, MAX_PRICE, MAX_QTY)


def wide_counters() -> Iterator[Event]:
    yield from huge_level()
    yield (5, MAX_ID, 0, 0)
    for _ in range(MAX_ID - 1):
        yield (4, MAX_ID, 0, MAX_QTY)
    for _ in range(4):
        yield (1, 1, MAX_PRICE, MAX_QTY)
        yield (4, MAX_ID, 0, MAX_QTY)


def standard_cases(extended: bool) -> Iterator[Case]:
    yield Case("empty", b"")
    yield Case("fifo-and-residual", pack([
        (1, 10, 101, 2), (1, 11, 101, 3), (1, 12, 102, 4),
        (1, 13, 100, 5), (2, 14, 101, 6), (2, 15, 101, 5),
        (3, 10, 0, 11), (4, 10, U32, 80), (3, 10, 99, 17),
    ]))
    yield Case("amend-priority", pack([
        (2, 1, 101, 5), (2, 2, 101, 4), (2, 3, 101, 4),
        (6, 1, 101, 3), (6, 1, 101, 3), (3, 4, U32, 1),
        (6, 1, 101, 4), (3, 4, 0, 5), (6, 3, 102, 1),
        (6, 3, 101, 1), (1, 4, 101, 4), (5, 3, 9, 9),
    ]))
    yield Case("replace-cross-and-reuse", pack([
        (2, 7, 90, 4), (2, 9, 92, 3), (1, 5, 86, 6),
        (6, 5, 92, 8), (6, 5, 93, 4), (2, 7, 100, 7),
        (6, 7, 90, 6), (5, 7, U32, U32), (5, 7, 1, 1),
        (1, 7, 90, 2), (2, 5, 90, 2), (1, 5, 120, 9),
    ]))
    yield Case("unlink-head-middle-tail", pack([
        (1, 1, 1, 1), (1, 2, 1, 2), (1, 3, 1, 3), (1, 4, 1, 4),
        (1, 5, 1, 5), (5, 3, 0, 0), (5, 5, 0, 0), (5, 1, 0, 0),
        (6, 4, 1, 6), (1, 1, 1, 2), (4, 65535, 0, 20),
    ]))
    yield Case("bounds-and-ignored-fields", pack([
        (1, MAX_ID, 1, MAX_QTY), (2, MAX_ID - 1, MAX_PRICE, MAX_QTY),
        (3, 1, U32, MAX_QTY), (5, MAX_ID, U32, U32),
        (1, MAX_ID, MAX_PRICE, MAX_QTY), (2, 1, 1, MAX_QTY),
        (3, 1, 0, MAX_QTY), (4, 1, 0, MAX_QTY),
    ]))
    yield Case("reject-without-mutation", pack(invalid()))
    yield Case("sparse-ticks", pack(boundary_prices()))
    yield Case("every-tick", pack(all_ticks()), trace=False)
    batch = pack(profile_edge())
    yield Case("exact-batch", batch, trace=False)
    yield Case("one-record-tail", batch + RECORD.pack(2, 1, 1, 17), trace=False)
    yield Case("bounded-words", pack(tiny_exhaustive(4 if extended else 3)))
    for seed in range(12 if extended else 3):
        yield Case(f"random-{seed}", pack(random_events(seed, 3000 if extended else 600)))
    if extended:
        yield Case("full-order-pool", pack(huge_level()), trace=False)
        yield Case("maximal-single-sweep", pack(largest_sweep()), trace=False)
        yield Case("above-u32-volume", pack(wide_counters()), trace=False)
