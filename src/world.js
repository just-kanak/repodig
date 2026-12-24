// Lays history out as rock. Pure and seeded, so a repo always gives the same mine.
(function (root) {
  'use strict';
  const W = 32, AIR = 0, ROCK = 1, BEDROCK = 2;

  function rng(seed) {
    let h = 2166136261;
    for (const ch of seed) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function eraNamer(spanDays) {
    return (ts) => {
      const d = new Date(ts * 1000), y = d.getUTCFullYear(), m = d.getUTCMonth();
      if (spanDays > 1460) return String(y);
      if (spanDays > 400) return ['Early', 'Spring', 'Summer', 'Late'][Math.floor(m / 3)] + ' ' + y;
      if (spanDays > 45) return MONTHS[m] + ' ' + y;
      if (spanDays > 12) { const w = new Date(d - ((d.getUTCDay() + 6) % 7) * 864e5); return 'Week of ' + w.getUTCDate() + ' ' + MONTHS[w.getUTCMonth()]; }
      return d.getUTCDate() + ' ' + MONTHS[m];
    };
  }

  function sizeOf(f) {
    if (f.species === 'coprolite') return f.lines > 1000 ? [2, 2] : [1, 1];
    if (f.lines > 1200) return [4, 3];
    if (f.lines > 350) return [3, 2];
    if (f.lines > 70) return [2, 2];
    return [1, 1];
  }

  const ENDINGS = { ammonite: 'oceras', fish: 'ichthys', snake: 'ophis', fern: 'opteris', trilobite: 'aspis', shell: 'oconcha', bone: 'otherium', dino: 'osaurus', coprolite: 'olithus' };
  const EPITHETS = { js: 'javascriptus', jsx: 'reactus', ts: 'typescriptus', tsx: 'reactus', py: 'pythonicus', rb: 'rubicundus', css: 'cascadens', scss: 'cascadens', html: 'hypertextus', md: 'documentatus', json: 'configuratus', yml: 'configuratus', yaml: 'configuratus', toml: 'configuratus', rs: 'ferrugineus', go: 'gopheri', sh: 'testudinis', c: 'antiquus', h: 'antiquus', svg: 'pictus', png: 'pictus' };
  function latinName(path, species) {
    const file = path.split('/').pop();
    let stem = file.replace(/^\./, '').replace(/\..*$/, '').replace(/[^\p{L}]/gu, '').toLowerCase().slice(0, 12) || 'anonym';
    stem = stem.replace(/[aeiou]+$/, '') || stem;
    const ext = (file.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
    return stem[0].toUpperCase() + stem.slice(1) + ENDINGS[species] + ' ' + (EPITHETS[ext] || 'vulgaris');
  }

  function buildWorld(data) {
    const rand = rng(data.name + data.stats.first);
    const list = data.commits, n = list.length;
    const H = Math.max(44, Math.min(250, Math.ceil(n / 3.5) + 30));
    const size = W * (H + 3);
    const tile = new Uint8Array(size).fill(ROCK), layer = new Uint16Array(size);
    const itemAt = new Int32Array(size).fill(-1), fossilAt = new Int16Array(size).fill(-1);
    const items = [], fossils = [], caves = [], eras = [];
    const idx = (x, y) => y * W + x;

    // Bent layers: each column shifts a little, like folded rock.
    const p1 = rand() * 6, p2 = rand() * 6;
    const bend = (x, y) => Math.sin(x * 0.24 + p1 + y * 0.03) * 1.7 + Math.sin(x * 0.61 + p2) * 0.7;
    const eraName = eraNamer((data.stats.last - data.stats.first) / 86400);
    const eraOf = list.map((c) => {
      const name = eraName(c.ts);
      if (!eras.length || eras[eras.length - 1].name !== name) eras.push({ name, row: Math.min(H - 1, Math.floor(c.f * H)) });
      return eras.length - 1;
    });
    let cursor = 0;
    const byRow = [];
    for (let q = 0; q < H * 4; q++) { // quarter-row lookup from depth to commit
      while (cursor < n - 1 && list[cursor + 1].f <= q / (H * 4)) cursor++;
      byRow.push(cursor);
    }
    for (let y = 0; y < H + 3; y++) for (let x = 0; x < W; x++) {
      const q = Math.max(0, Math.min(H * 4 - 1, Math.round((y + bend(x, y)) * 4)));
      layer[idx(x, y)] = byRow[q];
      if (y >= H) tile[idx(x, y)] = BEDROCK;
    }

    // Quiet spells in the history become open caverns.
    for (const g of data.gaps) {
      const y0 = Math.round(g.f * H);
      if (y0 < 7 || y0 > H - 7 || caves.some((c) => Math.abs(c.y - y0) < 9)) continue;
      const cx = 7 + rand() * (W - 14), rx = 5 + rand() * 4, ry = 1.6 + rand() * 1.2;
      for (let y = y0 - 4; y <= y0 + 4; y++) for (let x = 1; x < W - 1; x++) {
        if (((x - cx) / rx) ** 2 + ((y - y0) / (ry + Math.sin(x * 1.7) * 0.4)) ** 2 < 1) tile[idx(x, y)] = AIR;
      }
      caves.push({ x: cx, y: y0, days: g.days });
    }

    // The first commit sits at the very bottom, in the middle.
    const goal = { x: W >> 1, y: H - 1 };
    const free = (x, y) => x >= 0 && x < W && y >= 1 && y < H && tile[idx(x, y)] === ROCK &&
      itemAt[idx(x, y)] < 0 && fossilAt[idx(x, y)] < 0 && !(x === goal.x && y === goal.y);

    const budget = Math.floor(H / 2.6);
    const bands = {}; // one big cleanup shouldn't fill a layer wall to wall
    data.fossils.forEach((f) => {
      const band = Math.floor(f.f * H / 8);
      if (fossils.length >= budget || (bands[band] || 0) >= 5) return;
      bands[band] = (bands[band] || 0) + 1;
      const [w, h] = sizeOf(f);
      const species = w === 4 ? 'dino' : f.species;
      for (let t = 0; t < 40; t++) {
        const x = 1 + Math.floor(rand() * (W - w - 1));
        const y = Math.max(2, Math.min(H - h - 1, Math.round(f.f * H + (rand() - 0.5) * (t / 3))));
        let ok = true;
        for (let j = 0; j < h && ok; j++) for (let i = 0; i < w && ok; i++) ok = free(x + i, y + j);
        if (!ok) continue;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) fossilAt[idx(x + i, y + j)] = fossils.length;
        fossils.push({ ...f, species, x, y, w, h, left: w * h, found: false, latin: latinName(f.path, species), worth: 40 + w * h * 25 });
        break;
      }
    });

    let lastCoffee = -9;
    const place = (y, item) => {
      for (let t = 0; t < 14; t++) {
        const x = Math.floor(rand() * W), yy = Math.max(1, Math.min(H - 1, y + (t > 7 ? 1 : 0)));
        if (free(x, yy)) { itemAt[idx(x, yy)] = items.length; items.push({ ...item, x, y: yy }); return; }
      }
    };
    list.forEach((c, i) => {
      if (i === n - 1) return;
      const y = Math.floor(c.f * H);
      place(y, { type: c.a ? 'ai' : c.k, commit: i });
      if (c.n && y - lastCoffee >= 5) { place(y, { type: 'coffee', commit: i }); lastCoffee = y; }
    });
    itemAt[idx(goal.x, goal.y)] = items.length;
    items.push({ type: 'first', commit: n - 1, x: goal.x, y: goal.y });
    return { W, H, tile, layer, itemAt, fossilAt, items, fossils, caves, eras, eraOf, goal, idx };
  }

  const api = { buildWorld, latinName, sizeOf, AIR, ROCK, BEDROCK, rng };
  if (typeof module !== 'undefined') module.exports = api; else root.World = api;
})(typeof self !== 'undefined' ? self : this);
