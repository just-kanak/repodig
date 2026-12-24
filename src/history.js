'use strict';
// Reads a repo's history with `git log` and boils it down to what the game needs.
const { spawn, execFileSync } = require('node:child_process');
const readline = require('node:readline');

const DAY = 86400;
const MAX_LAYERS = 1300; // commits kept in the game file; stats still count every commit read
const MAX_FOSSILS = 260; // more than fit, so the game can spread them out

// Only explicit signatures count: author identity, co-author trailers, and the
// "Generated with" lines tools add. Merely mentioning "claude" in a message does not,
// and neither does a person who happens to be called Claude or Jules.
const AGENTS = [
  ['Claude', /noreply@anthropic\.com|^claude(\[bot\]| code| (opus|sonnet|haiku|fable)\b[^<]*)?\s*(<|$)/i, /generated with \[?claude/i],
  ['Codex', /\bcodex\b|noreply@openai\.com/i, /generated with \[?codex/i],
  ['Copilot', /\bcopilot\b/i, null],
  ['Cursor', /\bcursor ?agent\b|cursoragent@cursor\.com|^cursor\b/i, /made with \[?cursor/i],
  ['Gemini', /^gemini\b|gemini-code-assist/i, /generated with \[?gemini/i],
  ['Devin', /devin-ai-integration|\bdevin ai\b/i, null],
  ['Aider', /\(aider\)|\baider\b/i, null],
  ['Another agent', /\b(opencode|amp ?code|google-labs-jules|windsurf|cline|roo ?code|factory-droid|qwen-coder|deepseek)\b/i, null],
];

function detectAgent(author, body) {
  const people = [author];
  for (const m of body.matchAll(/^\s*co-authored-by:\s*(.+)$/gim)) people.push(m[1]);
  for (const [name, who, marker] of AGENTS) {
    if (people.some((p) => who.test(p)) || (marker && marker.test(body))) return name;
  }
  return null;
}

function kindOf(subject) {
  if (/^revert\b/i.test(subject)) return 'revert';
  if (/^(\w+\([^)]*\)!?:\s*)?(hot|bug)?fix(e[sd])?\b/i.test(subject) || /\bbug\b/i.test(subject)) return 'fix';
  return 'plain';
}

const JUNK = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|cargo\.lock|poetry\.lock|uv\.lock|gemfile\.lock|composer\.lock|go\.sum)$|\.min\.(js|css)$|\.(map|snap|log)$|(^|\/)(node_modules|dist|vendor)\//i;

function speciesOf(path) {
  if (JUNK.test(path)) return 'coprolite';
  const ext = (path.match(/\.([^./]+)$/) || [, ''])[1].toLowerCase();
  if (/^(js|jsx|ts|tsx|mjs|cjs|mts|cts|coffee)$/.test(ext)) return 'ammonite';
  if (/^(css|scss|sass|less|styl|html?|vue|svelte|astro|ejs|jade|pug|hbs)$/.test(ext)) return 'fish';
  if (/^(py|pyi|ipynb|rb|lua|php)$/.test(ext)) return 'snake';
  if (/^(md|mdx|txt|rst|adoc)$/.test(ext)) return 'fern';
  if (/^(json|ya?ml|toml|ini|cfg|conf|xml|env)$/.test(ext) || /(^|\/)\.[^/]+$/.test(path)) return 'trilobite';
  if (/^(png|jpe?g|gif|svg|webp|ico|mp4|mp3|wav|woff2?|ttf)$/.test(ext)) return 'shell';
  return 'bone';
}

function unquote(p) {
  if (!p.startsWith('"')) return p;
  try { return JSON.parse(p); } catch { return p.slice(1, -1); }
}

const git = (repo, args) =>
  execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });

async function readHistory(repo, { name, maxCommits = 20000, onProgress } = {}) {
  try { git(repo, ['rev-parse', '--git-dir']); } catch {
    throw new Error(`No git repo at ${repo}. Run repodig inside a project, or pass a path or owner/repo.`);
  }
  try { git(repo, ['rev-parse', '--verify', 'HEAD']); } catch {
    throw new Error('This repo has no commits yet, so there is nothing to dig. Commit something first.');
  }
  const shallow = git(repo, ['rev-parse', '--is-shallow-repository']).trim() === 'true';
  const alive = new Set(git(repo, ['-c', 'core.quotePath=false', 'ls-tree', '-r', '--full-tree', '--name-only', 'HEAD'])
    .split('\n').filter(Boolean).map(unquote));

  const child = spawn('git', ['-C', repo, '-c', 'core.quotePath=false', '-c', 'diff.renameLimit=1000', 'log', 'HEAD',
    '--no-merges', `--max-count=${maxCommits + 1}`, '--raw', '--numstat', '-M', '--no-color', '--no-ext-diff',
    '--no-textconv', '--no-relative', '--no-show-signature', '--date=format:%H',
    '--format=%x01%h%x00%ct%x00%ad%x00%an <%ae>%x00%s%x00%b%x02'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const closed = new Promise((res, rej) => { child.on('error', rej); child.on('close', res); });

  const commits = [];
  let truncated = false, cur = null, header = null;
  const finishHeader = (text) => {
    const [hash, ts, hour, author, subject, body] = text.split('\0');
    if (commits.length >= maxCommits) { truncated = true; cur = null; return; }
    cur = { hash, ts: +ts, night: +hour < 5, agent: detectAgent(author, body), subject, add: 0, del: 0, changes: [], lost: {} };
    commits.push(cur);
    if (onProgress && commits.length % 500 === 0) onProgress(commits.length);
  };
  for await (const line of readline.createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    if (header === null && line[0] === '\x01') header = line.slice(1);
    else if (header !== null) header += '\n' + line;
    else if (cur && line[0] === ':') {
      const [meta, a, b] = line.split('\t');
      const status = meta.split(' ')[4][0];
      if (status === 'A' || status === 'D' || status === 'R') cur.changes.push([status, unquote(a), b && unquote(b)]);
    } else if (cur) {
      const m = line.match(/^(\d+|-)\t(\d+|-)\t(.*)$/);
      if (m) {
        cur.add += +m[1] || 0; cur.del += +m[2] || 0;
        cur.lost[unquote(m[3])] = m[2] === '-' ? 30 : +m[2];
      }
    }
    if (header !== null && header.endsWith('\x02')) { finishHeader(header.slice(0, -1)); header = null; }
  }
  const code = await closed;
  if (code !== 0) throw new Error(`git log failed: ${stderr.trim()}`);
  if (!commits.length) throw new Error('This repo only has merge commits, so there is nothing to dig.');

  // Newest first. A stable sort fixes rebased or imported commits that are out of order.
  commits.sort((a, b) => b.ts - a.ts);
  return summarize(commits, alive, { name, partial: truncated || shallow });
}

function summarize(commits, alive, { name, partial }) {
  const n = commits.length;
  const at = (i) => (i + 0.5) / n; // depth: 0 is today, 1 is the first commit

  // Walk back in time: meet each file's deletion, then follow renames to its birth.
  const tracked = new Map(), dead = [];
  commits.forEach((c, i) => {
    for (const [status, a, b] of c.changes) {
      if (status === 'D' && !alive.has(a) && !tracked.has(a)) {
        const f = { path: a, lines: c.lost[a] || 0, f: at(i), died: c.ts, born: null, last: c.subject.slice(0, 140) };
        tracked.set(a, f); dead.push(f);
      } else if (status === 'R' && tracked.has(b)) {
        const f = tracked.get(b);
        tracked.delete(b); tracked.set(a, f);
      } else if (status === 'A' && tracked.has(a) && tracked.get(a).born === null) {
        tracked.get(a).born = c.ts;
      }
    }
  });
  let junk = 0;
  const fossils = dead.filter((f) => f.lines > 0).sort((a, b) => b.lines - a.lines)
    .map((f) => ({ ...f, species: speciesOf(f.path) }))
    .filter((f) => f.species !== 'coprolite' || junk++ < 8)
    .slice(0, MAX_FOSSILS);

  const agents = {};
  let ai = 0, night = 0;
  for (const c of commits) {
    if (c.agent) { ai++; agents[c.agent] = (agents[c.agent] || 0) + 1; }
    if (c.night) night++;
  }
  const first = commits[n - 1], last = commits[0];
  const span = last.ts - first.ts;
  const gaps = [];
  for (let i = 0; i < n - 1; i++) {
    const days = Math.floor((commits[i].ts - commits[i + 1].ts) / DAY);
    if (days >= Math.max(3, span / DAY / 40)) gaps.push({ f: (i + 1) / n, days });
  }
  gaps.sort((a, b) => b.days - a.days);

  const step = Math.max(1, n / MAX_LAYERS), layers = [];
  for (let k = 0; k < n; k += step) layers.push(Math.floor(k));
  if (layers[layers.length - 1] !== n - 1) layers.push(n - 1);
  return {
    name, partial,
    stats: { commits: n, ai, night, agents, deleted: dead.length, deletedLines: dead.reduce((s, f) => s + f.lines, 0), first: first.ts, last: last.ts },
    commits: layers.map((i) => {
      const c = commits[i];
      return { f: at(i), ts: c.ts, hash: c.hash, s: c.subject.slice(0, 140), k: kindOf(c.subject), a: c.agent, n: c.night ? 1 : 0, add: c.add, del: c.del };
    }),
    fossils, gaps: gaps.slice(0, 7),
  };
}

module.exports = { readHistory, detectAgent, kindOf, speciesOf };
