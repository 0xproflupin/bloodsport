import { engines, fields } from '../bench/stats.js';
import { loadModules, read, checkDepth } from './wasm.js';
import { icon, logo, selectValue, hex, fmt, $, name, escapeText as esc } from './art.js';

export async function initBook(payload) {
  $('book').innerHTML = `<div class="heading"><div><h1>Order book</h1>
    <p>Send an order to both browser engines and compare the fills.</p></div>
    <button id="resetBook" class="bordered">${icon('reset', 16)}Reset book</button></div>
    <details class="parity panel"><summary><span id="bookStatus" aria-live="polite"></span><span class="book-check">Compare hashes</span>${icon('chevron', 15)}</summary><div id="books"></div></details>
    <div class="book-grid">
      <div class="panel ticket">
        <div class="panel-title"><h2 id="entryTitle">New order</h2><button class="link" id="clearEdit" hidden>Cancel edit</button></div>
        <form id="ticket">
          <div class="switch" id="side" role="group" aria-label="Side"><button type="button" data-value="buy">Buy</button><button type="button" data-value="sell">Sell</button></div>
          <div class="switch" id="kind" role="group" aria-label="Order type"><button type="button" data-value="limit">Limit</button><button type="button" data-value="market">Market</button></div>
          <label>Price <span>ticks</span><input type="number" id="price" min="1" max="4095" value="2048" required></label>
          <label>Quantity <span>lots</span><input type="number" id="size" min="1" max="65535" value="30" required></label>
          <button id="place" class="primary" type="submit">Send to both ${icon('arrow')}</button>
        </form>
        <button id="sweep" class="bordered" title="Market buy up to the first three ask levels">${icon('bolt', 16)}Sweep asks</button>
        <p class="muted">Pick a price from market depth. Unfilled market orders expire.</p>
      </div>
      <section class="panel ladder"><div class="panel-title"><h2>Market depth</h2><span class="soft">7 levels per side</span></div>
        <div class="level header"><span>Price</span><span>Size</span><span>Cumulative</span></div>
        <div id="levels"></div>
      </section>
      <section class="panel tape"><div class="panel-title"><h2>Activity</h2><span id="tapeCount" class="soft"></span></div><div id="activity" aria-live="polite"></div></section>
    </div>
    <section class="panel orders"><div class="panel-title"><h2 id="openCount">Resting orders</h2><span class="soft">Best price first · FIFO</span></div>
    <div class="table-wrap"><table><thead><tr><th>Order</th><th>Side</th><th>Price</th><th>Lots left</th><th>Actions</th></tr></thead><tbody id="resting"></tbody></table></div></section>`;
  const modules = await loadModules(payload);
  let nextId = 1,
    side = 'buy',
    kind = 'limit',
    editing = 0,
    current = null,
    orders = [],
    activity = [],
    count = 0;
  const buffers = {};
  const LIMIT = 65535;
  function setForm() {
    if (editing) {
      const order = orders.find((o) => o.id === editing);
      if (!order) editing = 0;
      else {
        side = order.side;
        kind = 'limit';
        $('price').value = order.price;
        $('size').value = order.size;
      }
    }
    selectValue('side', side);
    selectValue('kind', kind);
    $('entryTitle').textContent = editing ? 'Replace #' + editing : 'New order';
    $('clearEdit').hidden = !editing;
    $('price').disabled = kind === 'market';
    $('place').innerHTML = (editing ? 'Replace on both' : 'Send to both') + icon('arrow');
    $('ticket')
      .querySelectorAll('button[data-value]')
      .forEach((b) => (b.disabled = !!editing));
  }
  function send(op, id, p, q, isSeed = false) {
    if (count >= LIMIT) throw Error('Playground session full. Reset the book.');
    const states = {};
    for (const k of engines) {
      const m = modules[k];
      const dst = new Uint32Array(m.memory.buffer, buffers[k] + count * 16, 4);
      dst.set([op, id, p, q]);
      m.run(count, 1);
      states[k] = read(m);
    }
    const { blood, rust } = states;
    if (fields.some((f) => blood.summary[f] !== rust.summary[f]))
      throw Error('Mismatched summaries. Reset the book.');
    checkDepth(blood.depths, rust.depths);
    const s = blood.summary,
      prev = current?.summary;
    const lots = +s.volume - (prev?.volume || 0),
      fills = +s.fills - (prev?.fills || 0);
    if (+s.rejects) throw Error('Unexpected rejection. Reset the book.');
    // Reconstruct editable FIFO rows solely from the verified execution quantities.
    // Compare the resulting lines with every depth level AND the engines' queue digest.
    const old = orders.find((o) => o.id === id),
      buy = old ? old.side === 'buy' : op === 1 || op === 3;
    const isBid = buy ? 'buy' : 'sell';
    const same = op === 6 && old.price === p && q <= old.size;
    if (same) old.size = q;
    else if (old) orders.splice(orders.indexOf(old), 1);
    let balance = lots;
    let computedFill = BigInt(prev?.fillHash || 0);
    const matched = [];
    for (const o of orders) {
      if (!balance) break;
      if (o.side === isBid) continue;
      const fill = Math.min(balance, o.size);
      computedFill =
        BigInt.asUintN(64, (computedFill << 9n) | (computedFill >> 55n)) ^
        (BigInt(o.id) << 48n) ^
        (BigInt(id) << 32n) ^
        (BigInt(o.price) << 16n) ^
        BigInt(fill) ^
        BigInt(count);
      o.size -= fill;
      balance -= fill;
      matched.push('#' + o.id + ' · ' + fill + ' @ ' + o.price);
    }
    if (balance || matched.length !== fills || computedFill !== BigInt(s.fillHash))
      throw Error('Execution display mismatch.');
    orders = orders.filter((o) => o.size);
    if (!same && [1, 2, 6].includes(op) && q > lots)
      orders.push({ id, side: isBid, price: p, size: q - lots });
    orders.sort((a, b) =>
      a.side !== b.side
        ? a.side === 'buy'
          ? -1
          : 1
        : a.side === 'buy'
          ? b.price - a.price
          : a.price - b.price,
    );
    let hash = 0n;
    const depths = new Uint32Array(8192);
    for (const o of orders) {
      const bid = o.side === 'buy';
      depths[(bid ? 0 : 4096) + o.price] += o.size;
      hash =
        BigInt.asUintN(64, (hash << 9n) | (hash >> 55n)) ^
        ((bid ? 1n : 2n) << 48n) ^
        (BigInt(o.id) << 32n) ^
        (BigInt(o.price) << 16n) ^
        BigInt(o.size);
    }
    if (hash !== BigInt(s.bookHash)) throw Error('FIFO display mismatch.');
    checkDepth(blood.depths, depths);
    current = blood;
    count++;
    if (!isSeed) {
      const market = op === 3 || op === 4;
      const description =
        op === 5 ? 'Cancelled' : op === 6 ? 'Replaced' : (market ? 'Market ' : 'Limit ') + isBid;
      const info = op === 5 ? 'Order removed' : fmt(q) + (market ? ' lots' : ' @ ' + fmt(p));
      const outcome = fills
        ? `${fmt(lots)} traded · ${fills} fill${fills === 1 ? '' : 's'}`
        : op === 5
          ? ''
          : market
            ? 'No liquidity'
            : same
              ? 'Priority kept'
              : 'Resting';
      const residual = market && lots < q ? ' · ' + fmt(q - lots) + ' expired' : '';
      activity.unshift({
        id,
        description,
        info,
        outcome: outcome + residual,
        matched,
        side: isBid,
      });
      if (activity.length > 60) activity.pop();
      editing = 0;
      setForm();
      render(states);
    }
    return states;
  }
  function render(states) {
    const { summary: s, depths } = current;
    $('bookStatus').innerHTML =
      `<span class="good">${icon('shield', 17)}Matched</span><span>${fmt(count)} events · ${fmt(s.fills)} ${+s.fills === 1 ? 'fill' : 'fills'}</span>`;
    $('books').innerHTML = engines
      .map(
        (k) =>
          `<div>${logo(k, 21)} <strong>${name(k)}</strong><small>Book</small><code>${hex(states[k].summary.bookHash)}</code><small>Fills</small><code>${hex(states[k].summary.fillHash)}</code></div>`,
      )
      .join('');
    function levels(buy) {
      const start = buy ? +s.bid : +s.ask,
        list = [];
      let total = 0;
      for (let i = start; i > 0 && i <= 4095 && list.length < 7; i += buy ? -1 : 1) {
        const size = depths[i + (buy ? 0 : 4096)];
        if (size) {
          total += size;
          list.push({ p: i, size, total });
        }
      }
      return list;
    }
    const bids = levels(true),
      asks = levels(false);
    const max = Math.max(1, asks.at(-1)?.total || 0, bids.at(-1)?.total || 0);
    function ladder(list, side) {
      const rows = list.map(
        (o) =>
          `<button data-p="${o.p}" class="level ${side}" style="--depth:${(o.total / max) * 100}%"><span>${fmt(o.p)}</span><span>${fmt(o.size)}</span><span>${fmt(o.total)}</span></button>`,
      );
      while (rows.length < 7) rows.push('<div class="level empty">—</div>');
      return (side === 'sell' ? rows.reverse() : rows).join('');
    }
    const spread = +s.ask && +s.bid ? fmt(s.ask - s.bid) + ' ticks' : '—';
    $('levels').innerHTML =
      ladder(asks, 'sell') +
      `<div class="spread"><span>Spread</span><strong>${spread}</strong></div>` +
      ladder(bids, 'buy');
    $('sweep').disabled = !asks.length;
    $('sweep').onclick = () =>
      safe(() => send(3, nextId++, 0, Math.min(65535, asks[Math.min(asks.length, 3) - 1].total)));
    $('tapeCount').textContent = fmt(count - 16) + (count === 17 ? ' action' : ' actions');
    $('activity').innerHTML =
      activity
        .map(
          (
            a,
          ) => `<div class="action"><div><strong class="${a.side}">${a.description} #${a.id}</strong><span>${a.info}</span></div>
      <small>${a.outcome}</small>${a.matched.length ? `<div class="matches">${a.matched.join('<br>')}</div>` : ''}</div>`,
        )
        .join('') +
      `<div class="initial-book">${icon('layers', 26)}<strong>Book initialized</strong><small>Both engines started with the same 16 orders across 14 prices.</small></div>`;
    $('activity').scrollTop = 0;
    $('openCount').textContent = `Resting orders (${orders.length})`;
    $('resting').innerHTML =
      orders
        .map(
          (
            o,
          ) => `<tr><td>#${o.id}</td><td class="${o.side}">${o.side === 'buy' ? 'Buy' : 'Sell'}</td><td>${fmt(o.price)}</td><td>${fmt(o.size)}</td>
      <td><button class="link" data-edit="${o.id}" aria-label="Replace order ${o.id}">Replace</button><button class="icon" data-cancel="${o.id}" title="Cancel order" aria-label="Cancel order ${o.id}">${icon('close', 16)}</button></td></tr>`,
        )
        .join('') || '<tr><td>No open orders</td></tr>';
  }
  function safe(fn) {
    try {
      fn();
    } catch (error) {
      $('bookStatus').innerHTML =
        `<span class="blood">${esc(error.message)} Reset to continue.</span>`;
      $('book')
        .querySelectorAll('button:not(#resetBook)')
        .forEach((b) => (b.disabled = true));
    }
  }
  function reset() {
    $('book')
      .querySelectorAll('button')
      .forEach((b) => (b.disabled = false));
    for (const k of engines) buffers[k] = modules[k].prepare(LIMIT);
    orders = [];
    activity = [];
    current = null;
    count = 0;
    nextId = 1;
    editing = 0;
    const sizes = [12, 15, 20, 37, 28, 50, 41, 56];
    let last;
    for (let i = 0; i < 8; i++) {
      const d = Math.max(0, i - 1);
      last = send(1, nextId++, 2047 - d, sizes[i] + 2 * i, true);
      last = send(2, nextId++, 2049 + d, sizes[i] + 3, true);
    }
    side = 'buy';
    kind = 'limit';
    $('price').value = 2048;
    $('size').value = 30;
    setForm();
    render(last);
  }
  $('side').onclick = (e) => {
    const v = e.target.closest('button')?.dataset.value;
    if (v) {
      side = v;
      setForm();
    }
  };
  $('kind').onclick = (e) => {
    const v = e.target.closest('button')?.dataset.value;
    if (v) {
      kind = v;
      setForm();
    }
  };
  $('levels').onclick = (e) => {
    const p = e.target.closest('[data-p]')?.dataset.p;
    if (p) {
      kind = 'limit';
      setForm();
      $('price').value = p;
    }
  };
  $('resting').onclick = (e) => {
    const { edit, cancel } = e.target.closest('button')?.dataset || {};
    if (edit) {
      editing = +edit;
      setForm();
      $('price').focus();
      $('price').select();
    }
    if (cancel) safe(() => send(5, +cancel, 0, 0));
  };
  $('clearEdit').onclick = () => {
    editing = 0;
    setForm();
  };
  $('ticket').onsubmit = (e) => {
    e.preventDefault();
    const op = editing ? 6 : (side === 'buy' ? 1 : 2) + (kind === 'market' ? 2 : 0);
    safe(() =>
      send(op, editing || nextId++, kind === 'market' ? 0 : +$('price').value, +$('size').value),
    );
  };
  $('resetBook').onclick = () => safe(reset);
  safe(reset);
}
