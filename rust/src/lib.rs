//! Single-instrument, single-writer matching book. The CLI and browser share
//! Book::process. All queue storage is allocated before matching begins.
#![deny(unsafe_op_in_unsafe_fn)]

#[cfg(target_arch = "wasm32")]
mod browser;
#[cfg(test)]
mod tests;

pub type Record = [u8; 16];
pub const PRICES: usize = 4096;
const SLOTS: usize = 1 << 16;
const MAX_PRICE: u16 = (PRICES - 1) as u16;
const SELL: u16 = 1 << 12;

// Higher rank always wins. Bids use the actual tick, asks its reflection.
// The transformation is its own inverse on valid (nonzero) prices.
#[inline(always)]
fn orient(bid: bool, price: u16) -> u16 {
    if bid { price } else { PRICES as u16 - price }
}

/// A zero link terminates a queue. A zero quantity marks an unused slot.
/// The low 12 bits of key hold the rank. Bit 12 selects the sell side.
#[derive(Clone, Copy, Default)]
struct Order {
    next: u16,
    prev: u16,
    qty: u16,
    key: u16,
}

#[derive(Clone, Copy, Default)]
struct Level {
    head: u16,
    tail: u16,
}

struct Side {
    levels: Box<[Level; PRICES]>,
    occupied: [u64; 64],
    blocks: u64,
    best: u16,
}

// Avoid a 512 KiB temporary on the wasm stack when creating the order table.
fn zeroed<T: Default + Clone, const N: usize>() -> Box<[T; N]> {
    vec![T::default(); N]
        .into_boxed_slice()
        .try_into()
        .unwrap_or_else(|_| unreachable!())
}

#[inline(always)]
fn highest(bits: u64) -> usize {
    debug_assert_ne!(bits, 0);
    (63 - bits.leading_zeros()) as usize
}

impl Side {
    fn new() -> Self {
        Self {
            levels: zeroed(),
            occupied: [0; 64],
            blocks: 0,
            best: 0,
        }
    }

    #[inline(always)]
    fn occupy(&mut self, rank: u16) {
        let block = (rank >> 6) as usize;
        self.occupied[block] |= 1u64 << (rank & 63);
        self.blocks |= 1u64 << block;
        self.best = self.best.max(rank);
    }

    #[inline(always)]
    fn vacate(&mut self, rank: u16) {
        let block = (rank >> 6) as usize;
        self.occupied[block] &= !(1u64 << (rank & 63));
        if self.occupied[block] == 0 {
            self.blocks &= !(1u64 << block);
        }
        if self.best == rank {
            // If this block still has an order it must contain the new best.
            // Otherwise the summary bitmap locates the next nonempty block.
            self.best = if self.occupied[block] != 0 {
                (block * 64 + highest(self.occupied[block])) as u16
            } else if self.blocks == 0 {
                0
            } else {
                let block = highest(self.blocks);
                (block * 64 + highest(self.occupied[block])) as u16
            };
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Counters {
    events: u64,
    fills: u64,
    volume: u64,
    notional: u64,
    rejects: u64,
    fill_hash: u64,
}

pub struct Book {
    orders: Box<[Order; SLOTS]>,
    sides: [Side; 2], // bids, asks
    counts: Counters,
}

#[inline(always)]
fn pack(a: u16, b: u16, price: u16, qty: u16) -> u64 {
    ((a as u64) << 48) | ((b as u64) << 32) | ((price as u64) << 16) | (qty as u64)
}

impl Default for Book {
    fn default() -> Self {
        Self {
            orders: zeroed(),
            sides: [Side::new(), Side::new()],
            counts: Counters::default(),
        }
    }
}

impl Book {
    pub fn reset(&mut self) {
        self.orders.fill(Order::default());
        for side in &mut self.sides {
            side.levels.fill(Level::default());
            side.occupied = [0; 64];
            side.blocks = 0;
            side.best = 0;
        }
        self.counts = Counters::default();
    }

    #[inline(always)]
    fn remove(&mut self, id: u16, order: Order) {
        let bid = order.key & SELL == 0;
        let rank = order.key & MAX_PRICE;
        let side = &mut self.sides[(!bid) as usize];
        let level = &mut side.levels[rank as usize];
        if order.prev == 0 {
            level.head = order.next;
        } else {
            self.orders[order.prev as usize].next = order.next;
        }
        if order.next == 0 {
            level.tail = order.prev;
        } else {
            self.orders[order.next as usize].prev = order.prev;
        }
        if level.head == 0 {
            side.vacate(rank);
        }
        self.orders[id as usize].qty = 0;
    }

    #[inline(always)]
    fn place(
        &mut self,
        counts: &mut Counters,
        bid: bool,
        id: u16,
        rank: u16,
        market: bool,
        mut qty: u16,
    ) {
        // The two prices cross iff their ranks sum to at least PRICES.
        // A market order receives rank 4095, crossing every nonempty level.
        let limit = PRICES as u16 - rank;
        let opposite = &mut self.sides[bid as usize];
        while opposite.best >= limit {
            let best = opposite.best;
            let level = &mut opposite.levels[best as usize];
            let maker_id = level.head;
            let maker = &mut self.orders[maker_id as usize];
            let trade = qty.min(maker.qty);
            let price = orient(!bid, best);
            counts.fills += 1;
            counts.volume += trade as u64;
            counts.notional += (price as u32 * trade as u32) as u64;
            counts.fill_hash =
                counts.fill_hash.rotate_left(9) ^ pack(maker_id, id, price, trade) ^ counts.events;
            qty -= trade;
            maker.qty -= trade;
            if maker.qty == 0 {
                // Executions always remove the head of a FIFO queue.
                level.head = maker.next;
                if maker.next == 0 {
                    level.tail = 0;
                    opposite.vacate(best);
                } else {
                    self.orders[maker.next as usize].prev = 0;
                }
            }
            if qty == 0 {
                return;
            }
        }
        if !market {
            let side = &mut self.sides[(!bid) as usize];
            let level = &mut side.levels[rank as usize];
            let prev = level.tail;
            level.tail = id;
            if prev == 0 {
                level.head = id;
                side.occupy(rank);
            } else {
                self.orders[prev as usize].next = id;
            }
            self.orders[id as usize] = Order {
                next: 0,
                prev,
                qty,
                key: rank | if bid { 0 } else { SELL },
            };
        }
    }

    #[inline(always)]
    fn dispatch(&mut self, counts: &mut Counters, op: u32, id: u32, price: u32, qty: u32) -> bool {
        if !(1..SLOTS as u32).contains(&id) {
            return false;
        }
        let id = id as u16;
        let old = self.orders[id as usize];
        let valid_size = (1..=u16::MAX as u32).contains(&qty);
        let valid_price = (1..=MAX_PRICE as u32).contains(&price);
        let (bid, rank, market) = match op {
            1..=4 if old.qty == 0 && valid_size && (op > 2 || valid_price) => {
                let bid = op & 1 == 1;
                let market = op > 2;
                let rank = if market {
                    MAX_PRICE
                } else {
                    orient(bid, price as u16)
                };
                (bid, rank, market)
            }
            5 if old.qty != 0 => {
                self.remove(id, old);
                return true;
            }
            6 if old.qty != 0 && valid_size && valid_price => {
                let bid = old.key & SELL == 0;
                let rank = orient(bid, price as u16);
                if old.key & MAX_PRICE == rank && qty as u16 <= old.qty {
                    self.orders[id as usize].qty = qty as u16;
                    return true;
                }
                self.remove(id, old);
                (bid, rank, false)
            }
            _ => return false,
        };
        self.place(counts, bid, id, rank, market, qty as u16);
        true
    }

    pub fn apply(&mut self, record: &Record) {
        self.run(std::slice::from_ref(record));
    }

    pub fn run(&mut self, records: &[Record]) {
        self.process(records.iter());
    }

    fn process<'a>(&mut self, records: impl Iterator<Item = &'a Record>) {
        // Keep the running totals local to the batch so the compiler can hold
        // them in registers across events, especially in the wasm build.
        let mut counts = self.counts;
        for record in records {
            let (words, _) = record.as_chunks::<4>();
            if !self.dispatch(
                &mut counts,
                u32::from_le_bytes(words[0]),
                u32::from_le_bytes(words[1]),
                u32::from_le_bytes(words[2]),
                u32::from_le_bytes(words[3]),
            ) {
                counts.rejects += 1;
            }
            counts.events += 1;
        }
        self.counts = counts;
    }

    /// Traverse live levels at report time. The callback receives zero-based
    /// side, price, and level total. It can be a no-op for CLI output.
    pub fn summary(&self, mut level_total: impl FnMut(usize, usize, u32)) -> [u64; 10] {
        let c = &self.counts;
        let (mut live, mut hash) = (0u64, 0u64);
        for (index, side) in self.sides.iter().enumerate() {
            let mut blocks = side.blocks;
            while blocks != 0 {
                let block = highest(blocks);
                blocks &= !(1 << block);
                let mut prices = side.occupied[block];
                while prices != 0 {
                    let bit = highest(prices);
                    prices &= !(1 << bit);
                    let rank = block * 64 + bit;
                    let mut id = side.levels[rank].head;
                    let price = orient(index == 0, rank as u16);
                    let mut total = 0;
                    while id != 0 {
                        let order = self.orders[id as usize];
                        total += order.qty as u32;
                        live += 1;
                        hash = hash.rotate_left(9) ^ pack(index as u16 + 1, id, price, order.qty);
                        id = order.next;
                    }
                    level_total(index, price as usize, total);
                }
            }
        }
        let ask = self.sides[1].best;
        [
            c.events,
            c.fills,
            c.volume,
            c.notional,
            c.rejects,
            c.fill_hash,
            live,
            hash,
            self.sides[0].best as u64,
            if ask == 0 {
                0
            } else {
                orient(false, ask) as u64
            },
        ]
    }
}
