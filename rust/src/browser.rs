//! Single-threaded, import-free wasm ABI. Callers must use the current
//! memory.buffer after prepare, write only inside the input region, and copy
//! reports before the next call that can overwrite them.
use crate::{Book, PRICES, Record};
use std::cell::RefCell;

#[repr(C, align(8))]
#[derive(Clone, Copy)]
struct Input(Record);

#[repr(C)]
struct Report {
    numbers: [u64; 10],
    depths: [[u32; PRICES]; 2],
}

struct Runtime {
    book: Book,
    input: Vec<Input>,
    report: Report,
}

thread_local! {
    static STATE: RefCell<Runtime> = RefCell::new(Runtime {
        book: Book::default(),
        input: Vec::new(),
        report: Report { numbers: [0; 10], depths: [[0; PRICES]; 2] },
    });
}

// SAFETY: This cdylib owns its three ABI names. No symbol is exported twice.
#[unsafe(no_mangle)]
pub extern "C" fn prepare(n: usize) -> *mut u8 {
    STATE.with_borrow_mut(|state| {
        state.book.reset();
        state.input.resize(n, Input([0; 16]));
        state.input.as_mut_ptr().cast()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn run(start: usize, count: usize) {
    STATE.with_borrow_mut(|state| {
        state
            .book
            .process(state.input[start..][..count].iter().map(|e| &e.0));
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn report() -> *const u64 {
    STATE.with_borrow_mut(|state| {
        let report = &mut state.report;
        report.depths.fill([0; PRICES]);
        report.numbers = state.book.summary(|side, price, total| {
            report.depths[side][price] = total;
        });
        report.numbers.as_ptr()
    })
}
