// Blood uses opaque u64 handles for owned state. Keep the JS adapter purely
// about lifetimes and passing slices. All book logic and reporting run in Wasm.
const RECORD_BYTES = 16;
const REPORT_BYTES = 10 * 8 + 4096 * 2 * 4;

export function adapt(instance) {
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  let handle = 0n, input = 0, output = 0, capacity = 0;

  function allocate(bytes) {
    const ptr = e.blood_alloc(bytes, 16) >>> 0;
    if (!ptr) throw new RangeError("Blood WebAssembly allocation failed");
    return ptr;
  }

  function dispose() {
    if (handle) e.drop_book(handle);
    if (input) e.blood_free(input, Math.max(RECORD_BYTES, capacity * RECORD_BYTES));
    if (output) e.blood_free(output, REPORT_BYTES);
    handle = 0n;
    input = output = capacity = 0;
  }

  function prepare(n) {
    if (!Number.isInteger(n) || n < 0 || n > 0x0fffffff) throw new RangeError("Invalid record count");
    dispose();
    capacity = n;
    try {
      handle = e.new_book();
      output = allocate(REPORT_BYTES);
      input = allocate(Math.max(RECORD_BYTES, n * RECORD_BYTES));
      return input;
    } catch (err) {
      dispose();
      throw err;
    }
  }

  function run(start, count) {
    if (!handle || !Number.isInteger(start) || !Number.isInteger(count) ||
        start < 0 || count < 0 || start + count > capacity) {
      throw new RangeError("Invalid record range");
    }
    e.run_batch(handle, input + start * RECORD_BYTES, count * RECORD_BYTES);
  }

  function report() {
    if (!handle) throw new Error("Call prepare() first");
    e.snapshot(handle, output, REPORT_BYTES);
    return output;
  }

  return { memory: e.memory, prepare, run, report, dispose };
}
