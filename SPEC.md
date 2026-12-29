# Bloodsport matching protocol v1

One continuous, initially empty book. Single-threaded price-time priority. Fixed storage for order slots (IDs 1..65535) and price ticks 1..4095. All inputs little-endian binary, no header. One event is four u32 words (op,id,price,qty).

- 1 limit buy, 2 limit sell. Reject if ID invalid or already live, price outside range, or qty outside 1..65535. Execute against best eligible passive orders at maker prices, FIFO within price. Rest residual at tail.
- 3 market buy, 4 market sell. Same validation except price ignored. Sweep opposite side, discard unfilled remainder, never rest.
- 5 cancel. Valid live ID required. Ignore price and quantity. Unlink order.
- 6 replace. Valid live ID and valid price and quantity required. Quantity is new remaining size. Same price and non-increasing size keeps priority. Otherwise unlink and re-enter as new limit on original side with same ID, may cross.
- All other ops rejected. Rejection counts once with no book change. IDs immediately reusable once no longer live. No fees, accounts, persistence or networking.

## Required results

Maintain u64 fill count, volume (one-sided sum of traded lots), notional (price * traded lots), reject count, fillHash. Each individual maker execution increments fills once. fillHash starts 0. For event index i (zero-based), on each fill in order:
```
packed = (makerId << 48) | (takerId << 32) | (makerPrice << 16) | tradedQty
fillHash = rotl64(fillHash, 9) XOR packed XOR i
```
At end (outside timing), compute live count and bookHash traversing buys high to low then sells low to high, FIFO within each level. bookHash starts 0. Per order:
```
packed = (side << 48) | (id << 32) | (price << 16) | remainingQty
bookHash = rotl64(bookHash, 9) XOR packed
```
side 1 buy, 2 sell. Bit packing uses u64. Best bid and ask 0 if absent.

## Native CLI

`engine INPUT.bin [trace]` print one ASCII space-separated line of unsigned decimal integers terminated by newline:
```
events fills volume notional rejects fillHash live bookHash bid ask elapsedNs
```
Time only matching loop incl. fill counters/hash with monotonic clock, excluding initialization, reading, final scan and output. In trace mode print this same format after EACH input event (time can be 0, no extra final line). Fail nonzero on file errors and incomplete records. Benchmark and trace must use same matching code.

## Browser ABI

Export memory and functions with i32 parameters/results unless void. `prepare(n)` resets all state incl. event index and returns byte offset for n input records (16*n bytes). `run(start,count)` processes the specified range of input records in order, no reset, void. `report()` returns byte offset of ten little-endian u64 results in same order as native (excluding elapsedNs), followed by 4096 u32 bid quantities then 4096 u32 ask quantities indexed by price. All scanning outside timed run. Allow at least 1,000,000 events, preferably 10M. Communicate ABI issues early.

Native `engine INPUT.bin profile` is a separate pass. It writes the same summary then a second line of space-separated nanoseconds for each full 4096-event batch. The tail is processed but excluded from batch percentiles. This distribution is **batch service time**, never single-order latency.
