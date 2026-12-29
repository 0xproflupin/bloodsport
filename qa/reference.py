"""Independent executable specification of SPEC.md using Python's ordered maps.

Orders are grouped by side and price. Prices are sorted with bisect and each
price has an OrderedDict from ID to remaining quantity. No bitsets, arena,
native implementation, workload generator or browser code are reused here.
"""
from __future__ import annotations

from bisect import insort
from collections import OrderedDict
from struct import Struct
from typing import NamedTuple

RECORD = Struct("<IIII")
BUY, SELL, MARKET_BUY, MARKET_SELL, CANCEL, REPLACE = range(1, 7)
MAX_ID, MAX_PRICE, MAX_QTY = 65535, 4095, 65535
U64 = (1 << 64) - 1

Event = tuple[int, int, int, int]


class Result(NamedTuple):
    events: int
    fills: int
    volume: int
    notional: int
    rejects: int
    fillHash: int
    live: int
    bookHash: int
    bid: int
    ask: int


def fold(previous: int, a: int, b: int, c: int, d: int) -> int:
    """Rotate by 9 and mix four unsigned 16-bit words, most significant first."""
    return ((previous << 9) & U64) ^ (previous >> 55) ^ (a << 48) ^ (b << 32) ^ (c << 16) ^ d


class Book:
    def __init__(self):
        self.levels: dict[int, dict[int, OrderedDict[int, int]]] = {BUY: {}, SELL: {}}
        self.prices: dict[int, list[int]] = {BUY: [], SELL: []}
        self.location: dict[int, tuple[int, int]] = {}
        self.events = self.fills = self.volume = self.notional = 0
        self.rejects = self.fill_hash = 0
        # Net accepted quantity per side, including traded lots and excluding
        # cancellations, removed size and discarded market remainders.
        self.net = {BUY: 0, SELL: 0}

    def best(self, side: int) -> int:
        levels = self.prices[side]
        return (levels[-1] if side == BUY else levels[0]) if levels else 0

    def _add(self, side: int, order_id: int, price: int, qty: int):
        levels = self.levels[side]
        if price not in levels:
            insort(self.prices[side], price)
            levels[price] = OrderedDict()
        levels[price][order_id] = qty
        self.location[order_id] = (side, price)

    def _unlink(self, order_id: int):
        side, price = self.location.pop(order_id)
        queue = self.levels[side][price]
        del queue[order_id]
        if not queue:
            del self.levels[side][price]
            self.prices[side].remove(price)

    def apply(self, event: Event):
        op, order_id, price, qty = event
        event_index = self.events
        self.events += 1
        old = self.location.get(order_id)
        if op in (CANCEL, REPLACE):
            if old is None:
                self.rejects += 1
                return
            side, old_price = old
            old_queue = self.levels[side][old_price]
            old_qty = old_queue[order_id]
            if op == CANCEL:
                self.net[side] -= old_qty
                self._unlink(order_id)
                return
            if not (1 <= price <= MAX_PRICE and 1 <= qty <= MAX_QTY):
                self.rejects += 1
                return
            self.net[side] += qty - old_qty
            if price == old_price and qty <= old_qty:
                old_queue[order_id] = qty
                return
            self._unlink(order_id)
            market = False
        elif op in (BUY, SELL, MARKET_BUY, MARKET_SELL):
            market = op in (MARKET_BUY, MARKET_SELL)
            if (old is not None or not 1 <= order_id <= MAX_ID
                    or not 1 <= qty <= MAX_QTY or (not market and not 1 <= price <= MAX_PRICE)):
                self.rejects += 1
                return
            side = BUY if op in (BUY, MARKET_BUY) else SELL
            self.net[side] += qty
        else:
            self.rejects += 1
            return

        other = SELL if side == BUY else BUY
        while qty and self.prices[other]:
            execution_price = self.best(other)
            if not market:
                if side == BUY and price < execution_price:
                    break
                if side == SELL and price > execution_price:
                    break
            queue = self.levels[other][execution_price]
            maker = next(iter(queue))
            traded = min(qty, queue[maker])
            self.fills += 1
            self.volume += traded
            self.notional += execution_price * traded
            self.fill_hash = fold(self.fill_hash, maker, order_id, execution_price, traded) ^ event_index
            qty -= traded
            if traded == queue[maker]:
                self._unlink(maker)
            else:
                queue[maker] -= traded
        if qty:
            if market:
                self.net[side] -= qty
            else:
                self._add(side, order_id, price, qty)

    def snapshot(self) -> tuple[Result, dict[int, int], dict[int, int]]:
        """Independently check conservation, price order and both order indexes."""
        bid, ask = self.best(BUY), self.best(SELL)
        if ask and bid >= ask:
            raise AssertionError(f"Crossed book at event {self.events}: {bid}/{ask}")
        book_hash = count = 0
        depth: dict[int, dict[int, int]] = {BUY: {}, SELL: {}}
        for side in (BUY, SELL):
            levels = self.levels[side]
            if sorted(levels) != self.prices[side]:
                raise AssertionError(f"Price index disagrees at event {self.events}")
            for price in sorted(levels, reverse=side == BUY):
                queue = levels[price]
                if not queue:
                    raise AssertionError(f"Empty level {price} at event {self.events}")
                depth[side][price] = sum(queue.values())
                for order_id, qty in queue.items():
                    if self.location.get(order_id) != (side, price) or not 1 <= qty <= MAX_QTY:
                        raise AssertionError(f"Invalid order {order_id} at event {self.events}")
                    count += 1
                    book_hash = fold(book_hash, side, order_id, price, qty)
            if sum(depth[side].values()) + self.volume != self.net[side]:
                raise AssertionError(f"Unbalanced lots on side {side} at event {self.events}")
        if count != len(self.location):
            raise AssertionError(f"Unlinked order at event {self.events}")
        result = Result(self.events, self.fills, self.volume, self.notional, self.rejects,
                        self.fill_hash, count, book_hash, bid, ask)
        return result, depth[BUY], depth[SELL]
