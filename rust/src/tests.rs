use super::*;

fn send(book: &mut Book, fields: [u32; 4]) {
    let mut record = [0; 16];
    for (target, value) in record.as_chunks_mut::<4>().0.iter_mut().zip(fields) {
        target.copy_from_slice(&value.to_le_bytes());
    }
    book.apply(&record);
}

fn stats(book: &Book) -> [u64; 10] {
    book.summary(|_, _, _| {})
}

#[test]
fn maker_price_fifo_and_partial_remainder() {
    let mut book = Book::default();
    for msg in [
        [2, 7, 101, 5],
        [2, 8, 100, 2],
        [2, 4, 100, 3],
        [1, 5, 103, 8],
    ] {
        send(&mut book, msg);
    }
    let h1 = 0x0008_0005_0064_0002u64 ^ 3;
    let h2 = h1.rotate_left(9) ^ 0x0004_0005_0064_0003 ^ 3;
    let h3 = h2.rotate_left(9) ^ 0x0007_0005_0065_0003 ^ 3;
    assert_eq!(
        stats(&book),
        [4, 3, 8, 803, 0, h3, 1, 0x0002_0007_0065_0002, 0, 101]
    );
}

#[test]
fn same_price_sizing_changes_priority_only_on_increase() {
    let mut book = Book::default();
    for size in [4, 5, 6] {
        book.reset();
        for msg in [[1, 2, 21, 5], [1, 3, 21, 1], [6, 2, 21, size], [4, 1, 0, 1]] {
            send(&mut book, msg);
        }
        let expected = if size > 5 { 3 } else { 2 };
        assert_eq!(book.counts.fill_hash >> 48, expected);
        assert_eq!(book.orders[3].qty, u16::from(size <= 5));
    }
}

#[test]
fn repricing_crosses_and_rests_on_the_original_side() {
    let mut book = Book::default();
    for msg in [[2, 65535, 130, 5], [1, 1, 100, 4], [6, 65535, 90, 9]] {
        send(&mut book, msg);
    }
    assert_eq!(
        stats(&book),
        [
            3,
            1,
            4,
            400,
            0,
            0x0001_ffff_0064_0006,
            1,
            0x0002_ffff_005a_0005,
            0,
            90
        ]
    );
}

#[test]
fn rejected_events_cannot_change_the_book_or_fill_log() {
    let mut book = Book::default();
    send(&mut book, [1, 1, 100, 7]);
    let before = stats(&book);
    for msg in [
        [1, 0, 1, 1],
        [1, 65536, 1, 1],
        [1, 1, 1, 1],
        [2, 2, 4096, 1],
        [2, 2, 0, 1],
        [2, 2, 100, 65536],
        [3, 1, 0, 1],
        [4, 2, 1, 0],
        [4, u32::MAX, 1, 1],
        [5, 3, 1, 1],
        [6, 1, 0, 1],
        [6, 1, 100, u32::MAX],
        [6, 2, 100, 1],
        [0, 1, 1, 1],
        [u32::MAX, 1, 1, 1],
    ] {
        send(&mut book, msg);
        let now = stats(&book);
        assert_eq!(now[1..4], before[1..4]);
        assert_eq!(now[4], now[0] - 1);
        assert_eq!(now[5..], before[5..]);
    }
}

#[test]
fn cancellation_and_sweep_across_sparse_price_blocks() {
    let mut book = Book::default();
    for (side, market) in [(1, 4), (2, 3)] {
        book.reset();
        for (i, price) in [4095, 64, 1, 64, 64, 63, 2048, 64].into_iter().enumerate() {
            send(&mut book, [side, i as u32 + 1, price, 1]);
        }
        // Remove middle, head and tail of price 64. ID 5 should remain.
        for id in [4, 2, 8] {
            send(&mut book, [5, id, u32::MAX, u32::MAX]);
        }
        assert_eq!(book.orders[5].prev, 0);
        assert_eq!(book.orders[5].next, 0);
        send(&mut book, [market, 4, u32::MAX, 65535]);
        let state = stats(&book);
        assert_eq!(state[1..=4], [5, 5, 6271, 0]);
        assert_eq!(state[6..], [0; 4]);
        send(&mut book, [side, 4, 1, 65535]);
        assert_eq!(book.orders[4].qty, 65535);
    }
    book.reset();
    assert_eq!(stats(&book), [0; 10]);
}

#[test]
fn maximum_level_aggregate_fits_u32() {
    let mut book = Book::default();
    for id in 1..=65535 {
        send(&mut book, [2, id, 4095, 65535]);
    }
    let mut totals = Vec::new();
    let state = book.summary(|side, price, total| totals.push((side, price, total)));
    assert_eq!(state[6], 65535);
    assert_eq!(totals, [(1, 4095, 4_294_836_225)]);
}

fn assert_invariants(book: &Book) {
    let mut seen = vec![false; SLOTS];
    for (s, side) in book.sides.iter().enumerate() {
        let mut prices = [0u64; 64];
        let mut blocks = 0;
        let mut best = 0;
        for (p, level) in side.levels.iter().enumerate() {
            let mut id = level.head;
            let mut prev = 0;
            if id != 0 {
                assert_ne!(p, 0);
                best = p as u16;
                prices[p / 64] |= 1 << (p % 64);
                blocks |= 1 << (p / 64);
            }
            while id != 0 {
                let order = book.orders[id as usize];
                assert_ne!(order.qty, 0);
                assert_eq!(order.prev, prev);
                assert_eq!(order.key as usize, p | (s << 12));
                assert!(!seen[id as usize]);
                seen[id as usize] = true;
                prev = id;
                id = order.next;
            }
            assert_eq!(prev, level.tail);
        }
        assert_eq!(side.best, best);
        assert_eq!(side.occupied, prices);
        assert_eq!(side.blocks, blocks);
    }
    let [bid, ask] = &book.sides;
    assert!(bid.best == 0 || ask.best == 0 || bid.best + ask.best < PRICES as u16);
    for (order, live) in book.orders.iter().zip(seen) {
        assert_eq!(order.qty != 0, live);
    }
}

#[test]
fn deterministic_command_stream_preserves_links_masks_and_live_ids() {
    let mut book = Book::default();
    let mut seed = 0x51c0ffe3u32;
    let mut random = || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed
    };
    for i in 0..32768 {
        let id = random() % 1024 + 1;
        let price = random() % 4095 + 1;
        let qty = random() % 65535 + 1;
        let op = if book.orders[id as usize].qty == 0 {
            [1, 2, 1, 2, 1, 2, 3, 4][random() as usize % 8]
        } else {
            [5, 6, 6, 6][random() as usize % 4]
        };
        send(&mut book, [op, id, price, qty]);
        if i % 256 == 255 {
            assert_invariants(&book);
        }
    }
    assert_eq!(book.counts.rejects, 0);
}
