// Optional local service for running the native pair on this computer.
// It serves only the bundled app. No user-supplied paths or executables.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, nativeRun, machine } from './bench/measure.js';
import { validate } from './bench/stats.js';

const port = Number(process.env.PORT || 4177);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw Error('Invalid port');
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
let busy = false;
const server = createServer(async (req, res) => {
  const fail = (code, s) => {
    res.writeHead(code, { 'Content-Type': 'text/plain' });
    res.end(s);
  };
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('X-Frame-Options', 'DENY');
  if (req.headers.host !== host) return fail(403, 'Use ' + origin);
  if (req.url === '/' && req.method === 'GET') {
    const html = readFileSync(join(root, 'Bloodsport.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html.replace('data-native="no"', 'data-native="yes"'));
  }
  if (req.url !== '/benchmark' || req.method !== 'POST') return fail(404, 'Unknown path');
  if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
    return fail(403, 'Local access only');
  if (busy) return fail(409, 'A native run is already active.');
  let config;
  try {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 1024) return fail(400, 'Request too large');
    }
    config = validate(JSON.parse(raw), 100000000);
    if (config.pairs > 40) throw Error();
  } catch {
    return fail(400, 'Unsupported benchmark settings.');
  }
  if (busy) return fail(409, 'A native run is already active.');
  busy = true;
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  const send = (data) => res.write(JSON.stringify(data) + '\n');
  try {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    res.flushHeaders();
    const result = await nativeRun(config, (progress) => send({ progress }), controller.signal);
    send({ result });
  } catch (error) {
    if (!controller.signal.aborted) send({ error: error.message });
  } finally {
    res.end();
    busy = false;
  }
});
machine(); // Fail locally if native executables are absent.
server.listen(port, '127.0.0.1', () => {
  console.log('Bloodsport is running at ' + origin + '/  (Ctrl+C to stop)');
  if (process.env.BLOODSPORT_OPEN === '1' && process.platform === 'darwin')
    spawn('/usr/bin/open', [origin + '/'], { stdio: 'ignore' }).unref();
});
