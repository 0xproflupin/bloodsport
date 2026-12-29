// Stream the production generator's input bytes, bypassing both engines.
// Keep live IDs and the BBO as a separate, small cross-check on stderr.
import { once } from 'node:events';
import { endianness } from 'node:os';
import { makeGenerator } from '../bench/tape.js';

if (endianness() !== 'LE') throw Error('Tape generation needs a little-endian host');
const [, , scenario, seed, ...lengths] = process.argv;
const tape = makeGenerator(scenario, Number(seed));
let n = 0;
for (const target of lengths.map(Number)) {
  while (n < target) {
    const count = Math.min(250000, target - n);
    const bytes = Buffer.from(tape.generate(count).buffer);
    if (!process.stdout.write(bytes)) await once(process.stdout, 'drain');
    n += count;
  }
  process.stderr.write(JSON.stringify({n, counts: tape.counts, state: tape.state()}) + '\n');
}
