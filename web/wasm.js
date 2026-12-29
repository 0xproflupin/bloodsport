import { adapt } from '../blood/adapter.js';
import { fields, engines } from '../bench/stats.js';

export const unpack = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export async function loadModules(payload) {
  const out = {};
  await Promise.all(
    engines.map(async (key) => {
      const { instance } = await WebAssembly.instantiate(unpack(payload[key].wasm), {});
      out[key] = key === 'blood' ? adapt(instance) : instance.exports;
    }),
  );
  return out;
}
export function copyIn(engine, words) {
  const ptr = engine.prepare(words.length / 4);
  new Uint32Array(engine.memory.buffer, ptr, words.length).set(words);
}
export function read(engine) {
  const ptr = engine.report();
  const values = new BigUint64Array(engine.memory.buffer, ptr, fields.length);
  const summary = Object.fromEntries(fields.map((name, i) => [name, values[i].toString()]));
  const depths = new Uint32Array(engine.memory.buffer, ptr + 80, 8192).slice();
  return { summary, depths };
}
export function checkDepth(a, b) {
  for (let j = 0; j < a.length; j++)
    if (a[j] !== b[j]) throw Error('Depth mismatch at tick ' + (j % 4096));
}
