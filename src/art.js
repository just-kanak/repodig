// All the pixel art, drawn in code.
(function (root) {
  'use strict';
  const T = 16;
  // Colours from printed geological survey maps, where every period gets its own ink.
  const STRATA = ['#d8a73c', '#4f9189', '#c76b80', '#6f7fb8', '#93a957', '#c98452', '#8d6fa8', '#5b9bb5', '#b9b06a', '#a9575f'];
  const AGENT = { Claude: '#ff9a62', Codex: '#7df0c8', Copilot: '#c59bff', Cursor: '#f4f6ff', Gemini: '#7db4ff', Devin: '#66e0e8', Aider: '#b8f07a', 'Another agent': '#ff9ad5' };
  const BONE = '#f6ecd2', BONE_DARK = '#b59f7c';

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  function shade(hex, k) { // k < 0 darkens toward indigo, k > 0 lightens
    const to = k < 0 ? [38, 24, 66] : [255, 246, 214], a = Math.abs(k);
    return '#' + rgb(hex).map((v, i) => Math.round(v + (to[i] - v) * a).toString(16).padStart(2, '0')).join('');
  }

  // Each stratum has a fill pattern too, the way maps mark sandstone, shale or limestone.
  function rockTile(era, variant, rand) {
    const c = canvas(T, T), g = c.getContext('2d'), base = STRATA[era % STRATA.length];
    g.fillStyle = base; g.fillRect(0, 0, T, T);
    const dark = shade(base, -0.2), light = shade(base, 0.22), px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const style = era % 5;
    if (style === 0) for (let i = 0; i < 9; i++) px(rand() * T | 0, rand() * T | 0, 1 + (rand() * 2 | 0), 1, i % 3 ? dark : light);
    if (style === 1) for (let y = 2; y < T; y += 4) { const o = rand() * 8 | 0; px(o, y, 5 + rand() * 4 | 0, 1, dark); px((o + 10) % 14, y + 1, 3, 1, light); }
    if (style === 2) { px(0, 7, T, 1, dark); px(0, 15, T, 1, dark); px(variant * 3 + 2, 0, 1, 7, dark); px((variant * 3 + 10) % T, 8, 1, 7, dark); px(variant * 3 + 3, 1, 4, 1, light); }
    if (style === 3) for (let i = 0; i < 4; i++) { const x = rand() * 12 | 0, y = rand() * 12 | 0; px(x, y, 4, 3, dark); px(x, y, 3, 2, light); }
    if (style === 4) for (let i = 0; i < 5; i++) { const x = rand() * 14 | 0, y = rand() * 14 | 0; px(x, y, 1, 1, dark); px(x + 1, y + 1, 1, 1, dark); px(x + 2, y, 1, 1, light); }
    return c;
  }

  function sprite(rows, colors) {
    const c = canvas(Math.max(...rows.map((r) => r.length)), rows.length), g = c.getContext('2d');
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (colors[ch]) { g.fillStyle = colors[ch]; g.fillRect(x, y, 1, 1); } }));
    return c;
  }

  const GEM = ['......aa......', '.....abba.....', '....abbbca....', '...abbwbcca...', '..abbwbbccca..', '..abbbbbccca..', '...abbbbcca...', '....abbbca....', '.....abca.....', '......aa......'];
  const NUGGET = ['....aaaa....', '..aabwbbaa..', '.abwwbbbbca.', '.abwbbbbbca.', 'abbbbbabbcca', 'abbabbbbbcca', '.abbbbbbcca.', '..aabccccaa.', '....aaaaa...'];
  function gem(color) { return sprite(GEM, { a: shade(color, -0.6), b: color, c: shade(color, -0.28), w: '#ffffff' }); }
  function nugget(color) { return sprite(NUGGET, { a: shade(color, -0.6), b: color, c: shade(color, -0.25), w: shade(color, 0.7) }); }

  const ITEMS = () => ({
    plain: nugget('#ffd34d'),
    revert: nugget('#8d93ad'),
    fix: sprite(['..k....k..', '...k..k...', '..krkkrk..', '.krrkkrrk.', 'kkrrrrrrkk', '.krwkkrrk.', 'kkrrkkrrkk', '.krrkkrrk.', 'k.krkkrk.k', '...kkkk...'], { k: '#2a1a3c', r: '#e8453c', w: '#ffd6c9' }),
    coffee: sprite(['..s..s....', '...s..s...', '..s..s....', 'kkkkkkkk..', 'kccccccckk', 'kwwwwwwk.k', 'kwwwwwwk.k', 'kwwwwwwkk.', '.kwwwwk...', '..kkkk....'], { s: '#fff4dd', k: '#2a1a3c', c: '#6b3d26', w: '#f3f0ff' }),
    first: sprite(['..kkkkkkkkkk..', '.kyyyyyyyyyyk.', 'kyooooooooooyk', 'kyooooooooooyk', 'kkkkkkyykkkkkk', 'kbbbbkyykbbbbk', 'kbddbbkkbbddbk', 'kbddbbbbbbddbk', 'kbbbbbbbbbbbbk', 'kkkkkkkkkkkkkk'], { k: '#2a1a3c', y: '#ffe27a', o: '#f0a83a', b: '#c4703d', d: '#8f4a2e' }),
  });

  const MINER = {
    stand: ['....yyyy....', '...yyyyyyl..', '..yyyyyyyyy.', '...ssssks...', '...ssssks...', '....ssss....', '..ttbbbbt...', '..ttbbbbts..', '..ttbbbbts..', '...bbbbbb...', '...bb..bb...', '...bb..bb...', '...kkk.kkk..'],
    walk: ['....yyyy....', '...yyyyyyl..', '..yyyyyyyyy.', '...ssssks...', '...ssssks...', '....ssss....', '..ttbbbbt...', '..ttbbbbts..', '..ttbbbbts..', '...bbbbbb...', '..bb...bb...', '.kbb....bk..', '.kk.....kk..'],
  };
  const miner = (f) => sprite(MINER[f], { y: '#ffcf3f', l: '#fffbe0', s: '#e0a57f', k: '#2a1a3c', t: '#e8564f', b: '#3f5fa8' });

  // Fossils: thin pixel plotting, then an automatic shadow so bone reads on any rock.
  function fossil(species, w, h, rand) {
    const W = w * T, H = h * T, c = canvas(W, H), g = c.getContext('2d');
    const dot = (x, y, r = 0) => { g.fillRect(Math.round(x - r), Math.round(y - r), 1 + r * 2, 1 + r * 2); };
    const line = (x0, y0, x1, y1, r = 0) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r); };
    const curve = (p, r = 0) => { const n = W * 2; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; dot(u * u * p[0] + 2 * u * t * p[2] + t * t * p[4], u * u * p[1] + 2 * u * t * p[3] + t * t * p[5], r); } };
    const cx = W / 2, cy = H / 2, m = Math.min(W, H), big = m > 20 ? 1 : 0;
    g.fillStyle = species === 'coprolite' ? '#9a6a45' : BONE;
    if (species === 'ammonite') {
      const turns = m > 20 ? 3 : 2.1, R = m / 2 - 2;
      for (let a = 0; a < turns * Math.PI * 2; a += 0.04) { const r = R * a / (turns * Math.PI * 2); dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r, m > 20 && a > 9 ? 1 : 0); }
      if (m > 20) for (let a = 0; a < Math.PI * 2; a += 0.35) line(cx + Math.cos(a) * R * 0.72, cy + Math.sin(a) * R * 0.72, cx + Math.cos(a + 0.12) * R, cy + Math.sin(a + 0.12) * R);
    } else if (species === 'fish') {
      const a = 2, b = W - 3;
      line(a + m * 0.2, cy, b - m * 0.3, cy, big);
      line(a, cy - m * 0.28, a + m * 0.2, cy); line(a, cy + m * 0.28, a + m * 0.2, cy); line(a, cy - m * 0.28, a, cy + m * 0.28);
      for (let x = a + m * 0.32; x < b - m * 0.36; x += 3) { const k = Math.sin((x - a) / (b - a) * Math.PI) * m * 0.34; line(x, cy - k, x + 1, cy + k); }
      line(b - m * 0.32, cy - m * 0.3, b, cy); line(b - m * 0.32, cy + m * 0.3, b, cy); line(b - m * 0.32, cy - m * 0.3, b - m * 0.32, cy + m * 0.3); dot(b - m * 0.18, cy - m * 0.05, big);
    } else if (species === 'snake') {
      for (let x = 2; x < W - 5; x += 0.5) { const y = cy + Math.sin(x / m * 7) * m * 0.26; dot(x, y, big); if (Math.round(x * 2) % 6 === 0) line(x, y - 2 - big, x, y + 2 + big); }
      const hy = cy + Math.sin((W - 5) / m * 7) * m * 0.26; g.fillRect(W - 6 - big, Math.round(hy) - 2, 5, 4); g.clearRect(W - 4, Math.round(hy) - 1, 1, 1);
    } else if (species === 'fern') {
      curve([cx - m * 0.2, H - 2, cx - m * 0.1, cy, cx + m * 0.2, 2], big);
      for (let i = 1; i < (m > 20 ? 9 : 5); i++) { const t = i / (m > 20 ? 9 : 5), y = H - 2 - t * (H - 4), x = cx - m * 0.2 + t * m * 0.38, L = m * 0.36 * (1 - t * 0.75); line(x, y, x - L, y - L * 0.45); line(x, y, x + L, y - L * 0.2); }
    } else if (species === 'trilobite') {
      const ry = H / 2 - 1.5, rx = Math.min(W / 2 - 1.5, ry * 0.8);
      for (let y = -ry; y <= ry; y++) { const half = rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)); if (y < -ry * 0.4 || Math.round(y + ry) % 2 === 0) line(cx - half, cy + y, cx + half, cy + y); }
      line(cx - rx * 0.3, cy - ry * 0.35, cx - rx * 0.2, cy + ry * 0.8); line(cx + rx * 0.3, cy - ry * 0.35, cx + rx * 0.2, cy + ry * 0.8);
      g.clearRect(Math.round(cx - rx * 0.55), Math.round(cy - ry * 0.65), 1 + big, 1 + big); g.clearRect(Math.round(cx + rx * 0.45), Math.round(cy - ry * 0.65), 1 + big, 1 + big);
    } else if (species === 'shell') {
      const by = H - 3; for (let a = -1.15; a <= 1.16; a += 0.23) line(cx, by, cx + Math.sin(a) * m * 0.44, by - Math.cos(a) * m * 0.76);
      for (let a = -1.2; a <= 1.2; a += 0.03) { dot(cx + Math.sin(a) * m * 0.45, by - Math.cos(a) * m * 0.78); if (big) dot(cx + Math.sin(a) * m * 0.28, by - Math.cos(a) * m * 0.48); } line(cx - 3, by, cx + 3, by, big);
    } else if (species === 'coprolite') {
      const k = m / 16; [[4.5, 12, 7], [3.6, 9, 5], [2.4, 6, 3], [1, 3.5, 1]].forEach(([half, y, ww]) => { g.fillRect(Math.round(cx - ww * k), Math.round(y * k), Math.round(ww * 2 * k), Math.ceil(3 * k)); });
      g.fillStyle = '#c08a5c'; g.fillRect(cx - 4 * k, 9 * k, 3 * k, k); g.fillRect(cx - 6 * k, 12 * k, 4 * k, k);
    } else if (species === 'dino') {
      const hip = [W * 0.42, H * 0.42], neck = [W * 0.68, H * 0.42];
      curve([1, H * 0.62, W * 0.2, H * 0.36, hip[0], hip[1]], 1); line(...hip, ...neck, 1); curve([...neck, W * 0.76, H * 0.4, W * 0.78, H * 0.2], 1);
      for (let i = 0; i < 7; i++) { const x = hip[0] + 3 + i * 2.7; curve([x, hip[1], x + 3, hip[1] + 7, x, hip[1] + 6 + Math.sin(i / 6 * Math.PI) * 7]); }
      for (let i = 0; i < 9; i++) { const t = i / 9, x = 3 + t * hip[0] * 0.85; line(x, H * 0.6 - t * H * 0.2, x - 1, H * 0.6 - t * H * 0.2 - 3); }
      line(...hip, W * 0.48, H * 0.66, 1); line(W * 0.48, H * 0.66, W * 0.4, H * 0.82, 1); line(W * 0.4, H * 0.82, W * 0.43, H - 3); line(W * 0.43, H - 3, W * 0.5, H - 3, 1);
      line(hip[0] - 1, hip[1], W * 0.36, H * 0.68, 1); line(W * 0.36, H * 0.68, W * 0.3, H * 0.84, 1); line(W * 0.3, H * 0.84, W * 0.31, H - 3); line(W * 0.31, H - 3, W * 0.37, H - 3, 1);
      line(neck[0], neck[1] + 1, W * 0.73, H * 0.56); line(W * 0.73, H * 0.56, W * 0.77, H * 0.54);
      g.fillRect(W * 0.75, H * 0.08, W * 0.2, H * 0.14); g.fillRect(W * 0.78, H * 0.25, W * 0.15, H * 0.05); g.clearRect(W * 0.8, H * 0.11, 3, 3); for (let i = 0; i < 5; i++) dot(W * 0.82 + i * 2, H * 0.225);
    } else {
      line(W * 0.25, H * 0.7, W * 0.75, H * 0.3, 1); [[0.2, 0.62], [0.32, 0.8], [0.68, 0.2], [0.8, 0.38]].forEach(([x, y]) => dot(W * x, H * y, m > 20 ? 3 : 1));
    }
    const out = canvas(W, H), o = out.getContext('2d'), shadow = canvas(W, H), s = shadow.getContext('2d');
    s.drawImage(c, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = species === 'coprolite' ? '#4c2f2a' : BONE_DARK; s.fillRect(0, 0, W, H);
    o.drawImage(shadow, 0, 1); o.drawImage(shadow, 1, 0); o.drawImage(c, 0, 0);
    return out;
  }

  root.Art = { T, STRATA, AGENT, shade, canvas, rockTile, gem, ITEMS, miner, fossil };
})(self);
