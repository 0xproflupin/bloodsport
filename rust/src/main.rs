use bloodsport_rust::{Book, Record};
use std::env;
use std::io::{self, BufWriter, Write};
use std::time::Instant;

const BATCH: usize = 4096;

fn timed(book: &mut Book, records: &[Record]) -> u128 {
    let start = Instant::now();
    book.run(records);
    start.elapsed().as_nanos()
}

fn emit(out: &mut impl Write, book: &Book, elapsed: u128) -> io::Result<()> {
    for value in book.summary(|_, _, _| {}) {
        write!(out, "{value} ")?;
    }
    writeln!(out, "{elapsed}")
}

fn main() -> io::Result<()> {
    const USAGE: &str = "usage: engine INPUT.bin [trace|profile]";
    let mut args = env::args_os().skip(1);
    let path = args.next().ok_or_else(|| io::Error::other(USAGE))?;
    let mode = args.next().unwrap_or_default();
    if args.next().is_some() || !(mode.is_empty() || mode == "trace" || mode == "profile") {
        return Err(io::Error::other(USAGE));
    }
    let bytes = std::fs::read(path)?;
    let (records, tail) = bytes.as_chunks::<16>();
    if !tail.is_empty() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "incomplete event",
        ));
    }
    let mut out = BufWriter::new(io::stdout().lock());
    let mut book = Book::default();
    if mode == "trace" {
        for event in records {
            book.apply(event);
            emit(&mut out, &book, 0)?;
        }
    } else if mode == "profile" {
        let mut samples = Vec::with_capacity(records.len() / BATCH);
        let mut total = 0;
        for batch in records.chunks(BATCH) {
            let elapsed = timed(&mut book, batch);
            total += elapsed;
            if batch.len() == BATCH {
                samples.push(elapsed);
            }
        }
        emit(&mut out, &book, total)?;
        for (i, sample) in samples.iter().enumerate() {
            if i != 0 {
                write!(out, " ")?;
            }
            write!(out, "{sample}")?;
        }
        writeln!(out)?;
    } else {
        let elapsed = timed(&mut book, records);
        emit(&mut out, &book, elapsed)?;
    }
    out.flush()
}
