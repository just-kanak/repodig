(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const data = JSON.parse($('data').textContent);
  const { buildWorld, AIR, ROCK, BEDROCK, rng } = World;
  const { T, STRATA, AGENT, shade, canvas } = Art;
  const w = buildWorld(data), { W, H, idx } = w;
  const rand = rng('art' + data.name), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CAMP = W / 2;

  // el('p', {class: 'x'}, 'text', child): always sets text, never HTML, because
  // commit messages can contain anything.
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) k.startsWith('on') ? n.addEventListener(k.slice(2), v) : n.setAttribute(k, v);
    n.append(...kids.filter((k) => k != null));
    return n;
  }
  const num = (n) => n.toLocaleString('en');
  const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many || one + 's'}`;
  const date = (ts) => new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  function age(days) {
    if (days < 1) return 'less than a day';
    if (days < 60) return plural(Math.round(days), 'day');
    if (days < 730) return plural(Math.round(days / 30.4), 'month');
    return plural(Math.round(days / 36.525) / 10, 'year');
  }

  // Art, made once
  const rocks = w.eras.map((_, e) => [0, 1, 2, 3].map((v) => Art.rockTile(e, v, rand)));
  const art = Art.ITEMS(), gems = {};
  for (const a of Object.keys(AGENT)) gems[a] = Art.gem(AGENT[a]);
  const manStand = Art.miner('stand'), manWalk = Art.miner('walk');
  for (const f of w.fossils) f.art = Art.fossil(f.species, f.w, f.h, rand);
  const variant = Uint8Array.from({ length: W * (H + 3) }, () => rand() * 4);

  // Everything that changes
  const me = { x: CAMP - 0.35, y: -0.8, vx: 0, vy: 0, w: 0.7, h: 0.8, face: 1, ground: true };
  const G = { mode: 'start', lamp: 100, haul: 0, bank: 0, drill: 0, battery: 0, lantern: 0, deepest: 0, dug: 0, won: false, dig: null, inCamp: true,
    got: { ai: 0, fix: 0, plain: 0, revert: 0, coffee: 0 }, agents: {}, finds: [] };
  const maxLamp = () => 100 + G.battery * 70;
  const digTime = (y) => (0.27 + 0.16 * y / H) * [1, 0.72, 0.52, 0.38, 0.28][G.drill];
  const sight = () => 4.6 + G.lantern * 1.6;
  const keys = new Set();
  let pointer = null, bits = [], floats = [], shake = 0, clock = 0, sayTimer, findTimer;

  // Sound
  let audio = null, sound = true;
  function beep(freq, len, type = 'square', vol = 0.05, slide = 0, delay = 0) {
    if (!sound || !audio) return;
    const t = audio.currentTime + delay, o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
  }
  const tune = (notes, gap = 0.09) => notes.forEach((f, i) => beep(f, 0.22, 'triangle', 0.09, 0, i * gap));

  const solid = (x, y) => {
    if (x < 0 || x >= W) return true;
    if (y < 0) return false;
    return y >= H || w.tile[idx(x, y)] !== AIR;
  };
  const hits = (x, y) => {
    for (let ty = Math.floor(y); ty <= Math.floor(y + me.h - 1e-4); ty++)
      for (let tx = Math.floor(x); tx <= Math.floor(x + me.w - 1e-4); tx++) if (solid(tx, ty)) return true;
    return false;
  };

  function input() {
    let l = keys.has('ArrowLeft') || keys.has('a'), r = keys.has('ArrowRight') || keys.has('d');
    let u = keys.has('ArrowUp') || keys.has('w') || keys.has(' '), d = keys.has('ArrowDown') || keys.has('s');
    if (pointer) { // hold anywhere: the miner heads that way
      const p = toWorld(pointer.x, pointer.y), dx = p.x - (me.x + me.w / 2), dy = p.y - (me.y + me.h / 2);
      if (Math.hypot(dx, dy) > 0.5) {
        if (Math.abs(dx) > 0.5 && Math.abs(dx) > Math.abs(dy) * 0.45) dx > 0 ? (r = true) : (l = true);
        if (Math.abs(dy) > 0.5 && Math.abs(dy) > Math.abs(dx) * 0.45) dy > 0 ? (d = true) : (u = true);
      }
    }
    return { l, r, u, d };
  }

  function update(dt) {
    clock += dt;
    if (G.mode !== 'play') return;
    const k = input(), cx = me.x + me.w / 2, tx = Math.floor(cx), ty = Math.floor(me.y + me.h / 2);

    // Digging: push into rock and it gives way
    let want = null;
    const foot = Math.floor(me.y + me.h + 0.05);
    if (k.d && me.ground && solid(tx, foot)) want = [tx, foot];
    else if ((k.l || k.r) && solid(tx + (k.r ? 1 : -1), ty) && Math.abs(k.r ? tx + 1 - (me.x + me.w) : me.x - tx) < 0.08) want = [tx + (k.r ? 1 : -1), ty];
    else if (k.u && solid(tx, ty - 1) && me.y - ty < 0.1) want = [tx, ty - 1];
    if (want && want[0] >= 0 && want[0] < W && want[1] >= 0 && want[1] < H && w.tile[idx(...want)] === ROCK) {
      if (!G.dig || G.dig.x !== want[0] || G.dig.y !== want[1]) G.dig = { x: want[0], y: want[1], t: 0 };
      const it = w.items[w.itemAt[idx(...want)]];
      G.dig.need = digTime(want[1]) * (it && it.type === 'revert' ? 2.6 : 1);
      const before = Math.floor(G.dig.t / 0.07);
      G.dig.t += dt; G.lamp -= dt * 1.9;
      if (Math.floor(G.dig.t / 0.07) !== before) { beep(90 + Math.random() * 60, 0.05, 'square', 0.025); puff(want[0] + 0.5, want[1] + 0.5, rockColor(...want), 2); }
      if (want[1] === foot && k.d) me.x += (tx + 0.5 - me.w / 2 - me.x) * Math.min(1, dt * 14); // line up with the shaft
      if (G.dig.t >= G.dig.need) breakTile(...want);
    } else G.dig = null;

    // Resting on the lip of a hole: holding down slides you in
    if (k.d && me.ground && !solid(tx, foot)) { const nx = me.x + Math.sign(tx + 0.5 - cx) * dt * 3; if (!hits(nx, me.y)) me.x = nx; }

    // Moving
    const speed = 5.6;
    me.vx += ((k.r - k.l) * speed - me.vx) * Math.min(1, dt * 16);
    if (k.r !== k.l) me.face = k.r ? 1 : -1;
    if (k.u) { me.vy = Math.max(-7.5, me.vy - 42 * dt); if (me.y > 0) G.lamp -= dt * 0.9; if (Math.random() < 0.25) bits.push({ x: cx - me.face * 0.3, y: me.y + me.h, vx: (Math.random() - 0.5) * 2, vy: 4, life: 0.25, c: '#ffd34d' }); }
    me.vy = Math.min(13, me.vy + 24 * dt);
    let nx = me.x + me.vx * dt;
    if (hits(nx, me.y)) { nx = me.vx > 0 ? Math.floor(nx + me.w) - me.w - 0.001 : Math.floor(nx) + 1.001; if (hits(nx, me.y)) nx = me.x; me.vx = 0; }
    me.x = nx;
    let ny = me.y + me.vy * dt; me.ground = false;
    if (hits(me.x, ny)) {
      if (me.vy > 0) { ny = Math.floor(ny + me.h) - me.h - 0.001; me.ground = true; } else ny = Math.floor(ny) + 1.001;
      if (hits(me.x, ny)) ny = me.y;
      me.vy = 0;
    }
    me.y = Math.max(-9, ny);
    me.ground = me.ground || (me.vy >= 0 && hits(me.x, me.y + 0.02));

    const row = Math.floor(me.y + me.h / 2);
    G.deepest = Math.max(G.deepest, row);
    for (const c of w.caves) if (!c.seen && Math.abs(row - c.y) < 2 && Math.abs(cx - c.x) < 6) { c.seen = true; say(`A cavern: ${age(c.days)} without a single commit`); }
    if (row >= 1) G.lamp -= dt * 0.8;
    if (G.lamp <= 0) return goHome(true);

    const home = row < 1 && Math.abs(cx - CAMP) < 3.2;
    if (home !== G.inCamp) { G.inCamp = home; if (home) arrive(); else $('camp').hidden = true; }
  }

  const rockColor = (x, y) => STRATA[w.eraOf[w.layer[idx(x, y)]] % STRATA.length];
  function puff(x, y, c, n) { for (let i = 0; i < n; i++) bits.push({ x, y, vx: (Math.random() - 0.5) * 7, vy: -Math.random() * 5, life: 0.35 + Math.random() * 0.3, c }); }
  function float(x, y, text) { floats.push({ x, y, text, life: 1 }); }

  function breakTile(x, y) {
    const i = idx(x, y);
    w.tile[i] = AIR; G.dig = null; G.dug++;
    puff(x + 0.5, y + 0.5, rockColor(x, y), 9); beep(150, 0.1, 'square', 0.05, -90);
    const f = w.fossils[w.fossilAt[i]];
    if (f) {
      f.left--;
      if (!f.left) unearth(f); else beep(500 + (f.w * f.h - f.left) * 60, 0.1, 'triangle', 0.08);
    }
    const it = w.items[w.itemAt[i]];
    if (it) collect(it); else showCommit(data.commits[w.layer[i]]);
  }

  function collect(it) {
    const c = data.commits[it.commit], x = it.x + 0.5, y = it.y;
    it.got = true;
    if (it.type === 'first') { showCommit(c); return win(); }
    if (it.type === 'coffee') { G.got.coffee++; G.lamp = Math.min(maxLamp(), G.lamp + 25); float(x, y, 'Late-night coffee: lamp charged'); beep(330, 0.25, 'triangle', 0.09, 400); return showCommit(c, 'coffee'); }
    const worth = { plain: 10, fix: 15, ai: 25, revert: 40 }[it.type];
    G.haul += worth; G.got[it.type]++;
    if (it.type === 'ai') G.agents[c.a] = (G.agents[c.a] || 0) + 1;
    float(x, y, '+' + worth);
    beep(it.type === 'ai' ? 880 : 620, 0.16, 'triangle', 0.09, 300);
    showCommit(c, it.type);
  }

  function showCommit(c, type) {
    const lead = { ai: `Signed by ${c.a}`, fix: 'A bug, squashed', revert: 'A revert: hard rock', coffee: 'Committed between midnight and 5am' }[type];
    const log = $('log');
    log.replaceChildren(el('small', null, `${date(c.ts)}, ${c.hash}${lead ? '. ' + lead : ''}`), c.s || '(no message)');
    log.style.setProperty('--swatch', type === 'ai' ? AGENT[c.a] : STRATA[w.eraOf[data.commits.indexOf(c)] % STRATA.length]);
    log.hidden = false;
  }

  function plate(f, maxW, maxH) {
    const c = canvas(f.art.width, f.art.height); c.getContext('2d').drawImage(f.art, 0, 0);
    const s = Math.max(1, Math.floor(Math.min(maxW / c.width, maxH / c.height)));
    c.style.width = c.width * s + 'px'; c.setAttribute('aria-hidden', 'true');
    return c;
  }
  function facts(f) {
    return [el('h2', null, f.latin), el('div', { class: 'path' }, f.path),
      el('dl', null,
        el('dt', null, 'Lived'), el('dd', null, f.born === null ? 'Longer than the records go back' : age((f.died - f.born) / 86400)),
        el('dt', null, 'Died'), el('dd', null, date(f.died)),
        el('dt', null, 'Size'), el('dd', null, plural(f.lines, 'line')),
        el('dt', null, 'Cause'), el('dd', null, f.last || '(no message)'))];
  }

  function unearth(f) {
    f.found = true; G.finds.push(f); G.haul += f.worth;
    float(f.x + f.w / 2, f.y, '+' + f.worth);
    puff(f.x + f.w / 2, f.y + f.h / 2, '#f6ecd2', 14); if (!calm) shake = 0.25;
    tune(f.w > 2 ? [392, 523, 659, 784, 1047] : [523, 659, 784]);
    const box = $('find');
    box.replaceChildren(el('div', { class: 'plate' }, plate(f, 260, 120)), ...facts(f));
    box.hidden = false; clearTimeout(findTimer); findTimer = setTimeout(() => { box.hidden = true; }, 7000);
  }

  function say(text) { $('say').textContent = text; clearTimeout(sayTimer); sayTimer = setTimeout(() => { $('say').textContent = ''; }, 3600); }

  function goHome(dead) {
    if (G.mode !== 'play') return;
    if (dead) { const lost = Math.ceil(G.haul / 2); G.haul -= lost; say(`Your lamp died. You were hauled up${lost ? ` and dropped $${num(lost)}` : ''}.`); beep(300, 0.6, 'sawtooth', 0.06, -240); }
    else beep(300, 0.4, 'triangle', 0.08, 500);
    me.x = CAMP - me.w / 2; me.y = -0.801; me.vx = me.vy = 0; G.dig = null; keys.clear(); pointer = null;
    G.inCamp = true; arrive();
  }

  function arrive() {
    G.bank += G.haul; if (G.haul) tune([523, 784]); G.haul = 0; G.lamp = maxLamp();
    $('find').hidden = true; drawCamp();
  }

  const UPGRADES = [
    { key: 'drill', name: 'Sharper drill', what: 'Digs faster', max: 4, cost: (l) => [80, 260, 600, 1200][l] },
    { key: 'battery', name: 'Bigger battery', what: 'Longer trips', max: 4, cost: (l) => [60, 200, 480, 1000][l] },
    { key: 'lantern', name: 'Brighter lamp', what: 'See further into rock', max: 3, cost: (l) => [70, 220, 520][l] },
  ];
  function drawCamp() {
    const box = $('camp'), focus = document.activeElement && document.activeElement.dataset.key;
    box.replaceChildren(el('h2', null, `Camp: $${num(G.bank)} to spend`), ...UPGRADES.map((u) => {
      const lvl = G[u.key], full = lvl >= u.max, cost = u.cost(lvl);
      const b = el('button', { 'data-key': u.key, 'aria-label': full ? `${u.name}, fully upgraded` : `Buy ${u.name} for $${cost}`, onclick: () => {
        if (G.bank < cost) return;
        G.bank -= cost; G[u.key]++; G.lamp = maxLamp(); tune([440, 660, 880], 0.06); drawCamp(); } }, full ? 'Maxed' : '$' + num(cost));
      if (full || G.bank < cost) b.disabled = true;
      return el('div', { class: 'up' }, u.name, b, el('span', null, `${u.what} (${lvl} of ${u.max})`));
    }));
    const stop = ride();
    if (stop) box.append(el('button', { onclick: takeLift }, 'Ride the lift back down'));
    box.hidden = false;
    if (focus) { const b = box.querySelector(`[data-key=${focus}]`); if (b && !b.disabled) b.focus(); }
  }
  // The lift stops at the lowest spot you have already opened up.
  function ride() {
    for (let y = Math.min(H - 1, G.deepest); y > 3; y--) for (let x = 0; x < W; x++)
      if (w.tile[idx(x, y)] === AIR && w.visited[idx(x, y)] && solid(x, y + 1)) return { x, y };
    return null;
  }
  w.visited = new Uint8Array(W * (H + 3));
  function takeLift() {
    const s = ride(); if (!s || !G.inCamp || G.mode !== 'play') return;
    me.x = s.x + 0.5 - me.w / 2; me.y = s.y + 1 - me.h - 0.001; me.vx = me.vy = 0;
    G.inCamp = false; $('camp').hidden = true; beep(700, 0.5, 'triangle', 0.08, -450); $('view').focus();
  }

  // Dialogs
  let lastFocus = null;
  function dialog(...kids) {
    if ($('veil').hidden) lastFocus = document.activeElement;
    G.mode = 'dialog'; $('find').hidden = true; keys.clear(); pointer = null;
    $('dialog').replaceChildren(...kids); $('veil').hidden = false; $('dialog').scrollTop = 0; $('dialog').focus();
  }
  function closeDialog() { $('veil').hidden = true; G.mode = 'play'; last = performance.now(); if (lastFocus && lastFocus.isConnected) lastFocus.focus(); }

  function journal() {
    if (G.mode !== 'play') return;
    const detail = el('div', { class: 'detail' });
    const sorted = [...G.finds].sort((a, b) => b.lines - a.lines);
    const shelf = el('div', { id: 'shelf' }, ...sorted.map((f) => {
      const b = el('button', { 'aria-label': f.path, 'aria-pressed': 'false', onclick: () => { shelf.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', o === b)); detail.replaceChildren(...facts(f)); } }, plate(f, 76, 66));
      return b;
    }));
    dialog(el('h2', null, `${G.finds.length} of ${w.fossils.length} fossils found`),
      el('p', null, G.finds.length ? `Each one is a file ${data.name} used to have. Pick one to read about it.` : w.fossils.length ? 'Every fossil is a deleted file. Bigger files left bigger bones. Dig out all of its squares to collect it.' : 'No files were ever deleted from this repo, so there are no fossils down here.'),
      shelf, detail,
      el('div', { class: 'row', style: 'margin-top:16px' }, el('button', { onclick: closeDialog }, 'Keep digging'), G.dug ? el('button', { class: 'quiet', onclick: () => results(false) }, 'Make a picture to share') : null));
    if (shelf.firstChild) shelf.firstChild.click();
  }

  function win() {
    G.won = true; G.bank += G.haul; G.haul = 0;
    tune([523, 659, 784, 1047, 1319], 0.13);
    results(true);
  }

  function results(won) {
    const pic = drawCard(), s = data.stats, file = `repodig-${data.name}.png`;
    const c = data.commits[data.commits.length - 1];
    const note = el('p', { role: 'status', style: 'margin:12px 0 0' });
    const text = `I dug through ${plural(s.commits, 'commit')} of ${data.name} and unearthed ${plural(G.finds.length, 'deleted file')}. https://github.com/just-kanak/repodig`;
    const img = el('img', { id: 'cardpic', src: pic.toDataURL('image/png'), alt: `Picture of the dig: ${text}` });
    dialog(el('h2', null, won ? (data.partial ? 'You reached the oldest commit on record' : 'You found the first commit') : 'Your dig so far'),
      won ? el('p', null, `${date(c.ts)}: ${c.s || '(no message)'}`) : null, img,
      el('div', { class: 'row' },
        el('button', { onclick: () => pic.toBlob((b) => { const a = el('a', { href: URL.createObjectURL(b), download: file }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); note.textContent = `Saved ${file}`; }) }, 'Save picture'),
        el('button', { class: 'quiet', onclick: () => navigator.clipboard.writeText(text).then(() => { note.textContent = 'Copied'; }, () => { note.textContent = text; }) }, 'Copy text'),
        el('button', { class: 'quiet', onclick: closeDialog }, 'Keep digging')), note);
  }

  // A share picture: the repo's whole history as bent strata, with your best find in it.
  function drawCard() {
    const cw = 1200, ch = 630, px = 6, c = canvas(cw, ch), g = c.getContext('2d'), n = data.commits.length;
    const s = canvas(cw / px, ch / px), q = s.getContext('2d');
    for (let x = 0; x < s.width; x++) for (let y = 0; y < s.height; y++) {
      const f = (y + Math.sin(x * 0.045) * 7 + Math.sin(x * 0.12 + 2) * 2) / s.height;
      const i = Math.max(0, Math.min(n - 1, Math.floor(f * n))), base = STRATA[w.eraOf[i] % STRATA.length];
      q.fillStyle = (x * 7 + y * 13) % 11 === 0 ? shade(base, -0.18) : base; q.fillRect(x, y, 1, 1);
      if (data.commits[i].a && (x * 31 + i * 17) % 29 === 0) { q.fillStyle = AGENT[data.commits[i].a]; q.fillRect(x, y, 1, 1); }
    }
    g.imageSmoothingEnabled = false; g.drawImage(s, 0, 0, cw, ch);
    const best = [...G.finds].sort((a, b) => (a.species === 'coprolite') - (b.species === 'coprolite') || b.lines - a.lines)[0];
    g.fillStyle = '#2a1a3c'; g.fillRect(48, 48, 640, 534);
    const face = (z) => { g.font = `${z}px "Jersey 10", system-ui, sans-serif`; };
    const fit = (t, max) => { while (t.length > 4 && g.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + '…'; return t; };
    let z = 104; do { face(z); z -= 6; } while (g.measureText(data.name).width > 560 && z > 44);
    g.fillStyle = '#ffd34d'; g.fillText(fit(data.name, 560), 84, 144);
    face(40); g.fillStyle = '#e3ebe4';
    const st = data.stats, pct = Math.round(st.ai / st.commits * 100);
    [plural(st.commits, 'commit') + ' deep', G.won ? 'Reached the very bottom' : `Dug ${Math.round(Math.max(0, G.deepest) / H * 100)}% of the way down`,
      `${G.finds.length} of ${plural(w.fossils.length, 'fossil')} found`,
      st.ai ? `${pct < 1 ? 'Under 1' : pct}% of commits signed by AI` : 'No commits signed by AI'].forEach((t, i) => g.fillText(fit(t, 570), 84, 214 + i * 50));
    if (best) { face(32); g.fillStyle = '#b9aee0'; g.fillText('Best find', 84, 444); g.fillStyle = '#e3ebe4'; g.fillText(fit(best.path, 570), 84, 482); }
    face(32); g.fillStyle = '#ffd34d'; g.fillText('github.com/just-kanak/repodig', 84, 548);
    const a = best ? best.art : gems.Claude, k = Math.floor(Math.min(420 / a.width, 400 / a.height)), ax = 944 - a.width * k / 2, ay = 315 - a.height * k / 2;
    g.fillStyle = '#2a1a3ccc'; g.fillRect(736, 48, 416, 534); g.drawImage(a, Math.max(746, ax), ay, Math.min(396, a.width * k), a.height * k * Math.min(1, 396 / (a.width * k)));
    return c;
  }

  // Drawing
  const view = $('view'), ctx = view.getContext('2d'), dark = canvas(1, 1), dk = dark.getContext('2d');
  view.tabIndex = -1; view.style.outline = 'none';
  let VW, VH, scale, cam = { x: 0, y: -8 };
  function resize() {
    scale = Math.max(2, Math.round(Math.max(innerWidth / (24 * T), innerHeight / (17 * T))));
    VW = view.width = dark.width = Math.ceil(innerWidth / scale); VH = view.height = dark.height = Math.ceil(innerHeight / scale);
    view.style.width = VW * scale + 'px'; view.style.height = VH * scale + 'px';
    ctx.imageSmoothingEnabled = false;
  }
  addEventListener('resize', resize); resize();
  const toWorld = (px, py) => ({ x: (px / scale + cam.x) / T, y: (py / scale + cam.y) / T });

  const rail = $('core'), rc = rail.getContext('2d'); rail.width = 10; rail.height = H;
  const railBase = canvas(10, H);
  { const g = railBase.getContext('2d'); for (let y = 0; y < H; y++) for (let x = 0; x < 10; x++) { g.fillStyle = rockColor(x + 8, y); g.fillRect(x, y, 1, 1); } }

  function draw(dt) {
    const tx = me.x * T + me.w * T / 2 - VW / 2, ty = me.y * T - VH * (me.y < 1 ? 0.52 : 0.44), e = Math.min(1, dt * 9);
    if (G.mode === 'start') { cam.x = CAMP * T - VW * (innerWidth > 720 ? 0.68 : 0.5); cam.y = -VH * 0.5; }
    else { cam.x += (tx - cam.x) * e; cam.y += (ty - cam.y) * e; if (Math.abs(ty - cam.y) > VH * 2) { cam.x = tx; cam.y = ty; } }
    shake = Math.max(0, shake - dt);
    const ox = Math.round(cam.x + (shake ? (Math.random() - 0.5) * 5 : 0)), oy = Math.round(cam.y + (shake ? (Math.random() - 0.5) * 5 : 0));
    const g = ctx;

    // Sky: flat printed bands
    const horizon = -oy;
    if (horizon > 0) {
      ['#7fb6c4', '#9cc7c4', '#c0d6bd', '#e6dfb2', '#f3cf98'].forEach((c, i) => { const y0 = i ? horizon - (5 - i) * 26 : 0; g.fillStyle = c; g.fillRect(0, y0, VW, horizon - y0 + 1); });
      g.fillStyle = '#fff3c9'; const sx = Math.round(VW * 0.8), sy = horizon - 92; for (let r = -11; r <= 11; r++) { const hw = Math.floor(Math.sqrt(121 - r * r)); g.fillRect(sx - hw, sy + r, hw * 2, 1); }
      for (const [col, amp, base, sp, f] of [['#8aa9a5', 16, 34, 0.2, 0.031], ['#5e8685', 10, 16, 0.45, 0.047]]) { g.fillStyle = col; for (let x = 0; x < VW; x++) { const wx = x + ox * sp, h = base + Math.sin(wx * f) * amp * 0.6 + Math.sin(wx * f * 2.7) * amp * 0.4; g.fillRect(x, horizon - Math.round(h), 1, Math.round(h)); } }
    }

    const x0 = Math.floor(ox / T), x1 = Math.ceil((ox + VW) / T), y0 = Math.max(0, Math.floor(oy / T)), y1 = Math.ceil((oy + VH) / T);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const sx = x * T - ox, sy = y * T - oy;
      if (x < 0 || x >= W || y >= H) { g.fillStyle = '#3b2a52'; g.fillRect(sx, sy, T, T); if ((x * 7 + y * 5) % 3 === 0) { g.fillStyle = '#4a3764'; g.fillRect(sx + 3, sy + 5, 7, 3); } continue; }
      const i = idx(x, y), era = w.eraOf[w.layer[i]];
      if (w.tile[i] === AIR) { g.fillStyle = shade(STRATA[era % STRATA.length], -0.72); g.fillRect(sx, sy, T, T); if ((variant[i] + x) % 3 === 0) { g.fillStyle = shade(STRATA[era % STRATA.length], -0.62); g.fillRect(sx + 4, sy + 6, 5, 2); } continue; }
      g.drawImage(rocks[era][variant[i]], sx, sy);
      if (y > 0) { const up = w.eraOf[w.layer[idx(x, y - 1)]]; if (up !== era) { g.fillStyle = shade(STRATA[era % STRATA.length], -0.45); g.fillRect(sx, sy, T, 1); } }
      g.fillStyle = '#2a1a3c';
      if (y > 0 && w.tile[idx(x, y - 1)] === AIR) g.fillRect(sx, sy, T, 2);
      if (y < H - 1 && w.tile[idx(x, y + 1)] === AIR) g.fillRect(sx, sy + T - 1, T, 1);
      if (x > 0 && w.tile[idx(x - 1, y)] === AIR) g.fillRect(sx, sy, 1, T);
      if (x < W - 1 && w.tile[idx(x + 1, y)] === AIR) g.fillRect(sx + T - 1, sy, 1, T);
      if (y === 0) { g.fillStyle = '#4d7a4a'; g.fillRect(sx, sy, T, 4); g.fillStyle = '#74a45a'; g.fillRect(sx, sy, T, 2); for (let b = variant[i]; b < T; b += 5) g.fillRect(sx + b, sy - 1, 1, 2); }
    }
    for (const f of w.fossils) if (!f.found && f.y + f.h > y0 && f.y < y1 + 1) {
      if (f.left === f.w * f.h) g.globalAlpha = 0.82;
      g.drawImage(f.art, f.x * T - ox, f.y * T - oy); g.globalAlpha = 1;
    }
    for (const it of w.items) if (!it.got && it.y >= y0 && it.y <= y1) {
      const a = it.type === 'ai' ? gems[data.commits[it.commit].a] : art[it.type];
      g.drawImage(a, Math.round(it.x * T + (T - a.width) / 2 - ox), Math.round(it.y * T + (T - a.height) / 2 - oy));
    }
    if (G.dig) { const p = G.dig.t / G.dig.need, sx = G.dig.x * T - ox, sy = G.dig.y * T - oy; g.fillStyle = '#2a1a3c'; for (let k = 0; k < p * 9; k++) g.fillRect(sx + (k * 7 + 3) % 14, sy + (k * 5 + 4) % 13, 1 + k % 3, 2); }

    if (horizon > 0) drawCampsite(g, CAMP * T - ox, horizon);

    {
      const moving = Math.abs(me.vx) > 0.6 && me.ground && Math.floor(clock * 9) % 2, a = moving ? manWalk : manStand, bob = G.dig ? Math.floor(clock * 22) % 2 : 0;
      const sx = Math.round(me.x * T - ox + me.w * T / 2), sy = Math.round((me.y + me.h) * T - oy) - a.height + bob;
      g.save(); g.translate(sx, sy); g.scale(me.face, 1); g.drawImage(a, -6, 0);
      const down = G.dig && G.dig.y > me.y + me.h - 0.1, up = G.dig && G.dig.y < me.y - 0.5; g.fillStyle = '#d5dbe8';
      if (down) { g.fillRect(-2, 12, 4, 2); g.fillRect(-1, 14, 2, 2); } else if (up) { g.fillRect(-1, -4, 2, 4); } else { g.fillRect(5, 7, 4, 3); g.fillRect(9, 8, 2, 1); }
      g.restore();
    }
    bits = bits.filter((b) => (b.life -= dt) > 0);
    for (const b of bits) { b.vy += 18 * dt; b.x += b.vx * dt; b.y += b.vy * dt; g.fillStyle = b.c; g.fillRect(Math.round(b.x * T - ox), Math.round(b.y * T - oy), 2, 2); }

    // Dark, except for the lamp and whatever glows
    const row = me.y + me.h / 2, gloom = G.mode === 'start' ? 0 : Math.min(0.86, Math.max(0, (row - 1.5) / 9));
    if (gloom > 0) {
      dk.globalCompositeOperation = 'source-over'; dk.clearRect(0, 0, VW, VH); dk.fillStyle = `rgba(28,15,52,${gloom})`; dk.fillRect(0, Math.max(0, horizon), VW, VH);
      dk.globalCompositeOperation = 'destination-out';
      const light = (x, y, r, a) => { const q = dk.createRadialGradient(x, y, r * 0.25, x, y, r); q.addColorStop(0, `rgba(0,0,0,${a})`); q.addColorStop(1, 'rgba(0,0,0,0)'); dk.fillStyle = q; dk.fillRect(x - r, y - r, r * 2, r * 2); };
      const low = G.lamp < maxLamp() * 0.2 && !calm ? 0.85 + Math.sin(clock * 20) * 0.08 : 1;
      light(me.x * T + 6 - ox, me.y * T + 6 - oy, sight() * T * 1.35 * low, 1);
      for (const it of w.items) if (!it.got && it.type === 'ai' && it.y >= y0 - 1 && it.y <= y1 + 1) light(it.x * T + 8 - ox, it.y * T + 8 - oy, 15, 0.8);
      light(w.goal.x * T + 8 - ox, w.goal.y * T + 8 - oy, 40, G.won ? 0 : 0.9);
      g.drawImage(dark, 0, 0);
    }
    g.textAlign = 'center'; g.font = '10px "Jersey 10", system-ui, sans-serif';
    floats = floats.filter((f) => (f.life -= dt * 0.8) > 0);
    for (const f of floats) { const x = Math.round(f.x * T - ox), y = Math.round(f.y * T - oy - (1 - f.life) * 18); g.fillStyle = '#2a1a3c'; g.fillText(f.text, x + 1, y + 1); g.fillStyle = '#ffe27a'; g.fillText(f.text, x, y); }

    rc.drawImage(railBase, 0, 0);
    rc.fillStyle = '#f6ecd2'; for (const f of G.finds) rc.fillRect(Math.floor(f.x / W * 9), f.y, 1, 1);
    rc.fillStyle = '#2a1a3c'; const my = Math.max(1, Math.min(H - 2, Math.round(row))); rc.fillRect(0, my - 1, 10, 3); rc.fillStyle = '#fff'; rc.fillRect(0, my, 10, 1);
  }

  function drawCampsite(g, x, h) {
    const r = (dx, dy, ww, hh, c) => { g.fillStyle = c; g.fillRect(Math.round(x + dx), Math.round(h + dy), ww, hh); };
    for (let i = 0; i < 20; i++) { r(-62 - i, -21 + i, i * 2 + 2, 1, i % 6 < 3 ? '#c2415c' : '#e3ebe4'); }
    for (let i = 0; i < 12; i++) r(-61 - i * 0.4, -12 + i, i * 0.8 + 1, 1, '#2a1a3c');
    r(24, -42, 2, 42, '#6a4a3a'); r(44, -42, 2, 42, '#6a4a3a'); r(22, -44, 26, 3, '#8f6448'); for (let i = 0; i < 18; i++) { r(25 + i, -40 + i, 2, 1, '#8f6448'); r(43 - i, -20 + i, 2, 1, '#8f6448'); }
    r(34, -41, 1, 26, '#2a1a3c'); r(30, -16, 9, 6, '#4f5f7a'); r(31, -15, 7, 1, '#8fa0b8');
    r(60, -11, 14, 11, '#8f6448'); r(60, -7, 14, 1, '#6a4a3a'); r(63, -17, 8, 6, '#a97a56');
  }

  function hud() {
    const row = Math.max(0, Math.min(H - 1, Math.floor(me.y + me.h / 2))), c = data.commits[w.layer[idx(Math.max(0, Math.min(W - 1, Math.floor(me.x + 0.35))), row)]];
    const above = me.y + me.h / 2 < 0.2;
    $('era').textContent = above ? data.name : w.eras[w.eraOf[data.commits.indexOf(c)]].name;
    $('depth').textContent = above ? 'Dig down to go back in time' : `${num(Math.max(1, Math.round(c.f * data.stats.commits)))} of ${plural(data.stats.commits, 'commit')} down`;
    const p = Math.max(0, G.lamp / maxLamp() * 100); $('lamp').firstChild.style.width = p + '%'; $('lamp').classList.toggle('low', p < 20); $('lamp').setAttribute('aria-valuenow', Math.round(p));
    $('cash').textContent = `Carrying $${num(G.haul)}\nBanked $${num(G.bank)}`;
    $('b-home').hidden = above;
  }

  function begin() {
    if (!audio) try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* silent is fine */ }
    G.mode = 'play'; $('start').hidden = true; $('hud').hidden = $('tools').hidden = false; view.focus();
    say(matchMedia('(pointer: coarse)').matches ? 'Hold below the miner to dig' : 'Hold the down arrow to dig');
  }
  function startScreen() {
    const s = data.stats, touch = matchMedia('(pointer: coarse)').matches;
    const lines = [`${plural(s.commits, 'commit')} of rock, back to ${date(s.first)}.`];
    if (s.deleted) lines.push(`${plural(s.deleted, 'deleted file')} ${s.deleted === 1 ? 'is' : 'are'} buried down there.`);
    lines.push(s.ai ? `${num(s.ai)} of the commits ${s.ai === 1 ? 'was' : 'were'} signed by AI, and those glow.` : 'None of the commits were signed by AI.');
    const go = el('button', { onclick: begin }, 'Start digging');
    $('start').replaceChildren(el('h1', null, data.name), el('p', null, lines.join(' ')),
      touch ? el('p', null, 'Hold anywhere on the screen and the miner digs that way. Hold above to fly.')
        : el('p', null, el('kbd', null, '←'), ' ', el('kbd', null, '↓'), ' ', el('kbd', null, '→'), ' to dig, ', el('kbd', null, '↑'), ' to fly, ', el('kbd', null, 'H'), ' to return to camp'), go);
    go.focus();
  }

  // Input
  const norm = (k) => (k.length === 1 ? k.toLowerCase() : k);
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (G.mode === 'dialog') {
      if (e.key === 'Escape') closeDialog();
      if (e.key === 'Tab') { const f = [...$('dialog').querySelectorAll('button')], i = f.indexOf(document.activeElement); if (f.length) { e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); } }
      return;
    }
    if (G.mode !== 'play') return;
    const k = norm(e.key), onButton = document.activeElement && document.activeElement.tagName === 'BUTTON';
    if (k === ' ' && onButton) return;
    if (/^(Arrow(Up|Down|Left|Right)| )$/.test(k)) e.preventDefault();
    if (e.repeat) return;
    if (k === 'h') { if (!G.inCamp) goHome(false); } else if (k === 'j') journal(); else if (k === 'm') toggleSound(); else keys.add(k);
  });
  addEventListener('keyup', (e) => keys.delete(norm(e.key)));
  addEventListener('blur', () => { keys.clear(); pointer = null; });
  view.addEventListener('pointerdown', (e) => { if (G.mode === 'play') { pointer = { x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); } });
  view.addEventListener('pointermove', (e) => { if (pointer) pointer = { x: e.clientX, y: e.clientY }; });
  for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => { pointer = null; });
  view.addEventListener('contextmenu', (e) => e.preventDefault());
  function toggleSound() { sound = !sound; $('b-sound').textContent = sound ? 'Sound on' : 'Sound off'; $('b-sound').setAttribute('aria-pressed', sound); }
  $('b-home').onclick = () => { goHome(false); view.focus(); };
  $('b-journal').onclick = journal; $('b-sound').onclick = toggleSound;

  const STEP = 1 / 120;
  let last = performance.now(), owed = 0;
  function tick() {
    update(STEP);
    if (G.mode === 'play' && me.y > 0) w.visited[idx(Math.floor(me.x + 0.35), Math.min(H - 1, Math.floor(me.y + 0.4)))] = 1;
  }
  function frame(now) {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
    for (owed += dt; owed >= STEP; owed -= STEP) tick(); // fixed steps, so every screen plays the same
    draw(dt); if (G.mode !== 'start') hud();
    requestAnimationFrame(frame);
  }
  startScreen();
  document.fonts.ready.then(() => requestAnimationFrame(frame));

  // For tests and tinkering in the console
  window.repodig = { state: G, world: w, me, data, step: (n) => { while (n--) tick(); }, keys, goHome, takeLift, buy: (k) => { const b = $('camp').querySelector(`[data-key=${k}]`); if (b && !b.disabled) b.click(); }, card: drawCard };
})();
