'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { readHistory, detectAgent, kindOf, speciesOf } = require('../src/history');
const { buildWorld, AIR, ROCK } = require('../src/world');
const { render } = require('../src/render');

const DAY = 86400, T0 = 1700000000;
function makeRepo(t, steps) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repodig-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com' };
  const run = (args, e) => execFileSync('git', ['-C', dir, ...args], { env: { ...env, ...e }, stdio: 'pipe' });
  run(['init', '-q', '-b', 'main']);
  steps.forEach(([day, message, change, tz = '+0000'], i) => {
    if (change) change(dir);
    run(['add', '-A']);
    const when = `${T0 + day * DAY + i} ${tz}`;
    run(['commit', '-q', '--allow-empty', '-m', message], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
  });
  return dir;
}
const write = (name, lines, tag = 'line') => (d) => { fs.mkdirSync(path.dirname(path.join(d, name)), { recursive: true }); fs.writeFileSync(path.join(d, name), Array.from({ length: lines }, (_, i) => `${tag} ${i}\n`).join('')); };
const remove = (name) => (d) => fs.rmSync(path.join(d, name));

test('finds deleted files, follows renames, and skips files that came back', async (t) => {
  const repo = makeRepo(t, [
    [0, 'start', write('old name.js', 80)],
    [1, 'add phoenix', write('phoenix.py', 10)],
    [2, 'rename', (d) => { fs.mkdirSync(path.join(d, 'src')); fs.renameSync(path.join(d, 'old name.js'), path.join(d, 'src/naïve.js')); }],
    [3, 'drop phoenix', remove('phoenix.py')],
    [40, 'remove the old thing', remove('src/naïve.js')],
    [41, 'phoenix returns', write('phoenix.py', 10)],
  ]);
  const data = await readHistory(repo, { name: 'x' });
  assert.equal(data.stats.commits, 6);
  assert.equal(data.stats.deleted, 1);
  const [f] = data.fossils;
  assert.equal(f.path, 'src/naïve.js');
  assert.equal(f.lines, 80);
  assert.equal(f.last, 'remove the old thing');
  assert.equal(Math.round((f.died - f.born) / DAY), 40, 'age counts from before the rename');
  assert.equal(data.gaps[0].days, 37);
});

test('reads multi-line messages and author-local night commits', async (t) => {
  const repo = makeRepo(t, [
    [0, 'one\n\nbody\n\n:100644 100644 fake\tline\n12\t3\tfake.js', write('a.txt', 3)],
    // T0 is 22:13 UTC, so 03:13 at +0500
    [1, 'two\n\nCo-Authored-By: Claude <noreply@anthropic.com>', write('b.txt', 3), '+0500'],
  ]);
  const { stats, commits } = await readHistory(repo, { name: 'x' });
  assert.deepEqual([stats.commits, stats.ai, stats.night], [2, 1, 1]);
  assert.equal(commits[0].a, 'Claude');
  assert.equal(commits[1].add, 3, 'diff-like text in a message is not counted');
});

test('maxCommits marks the history as partial', async (t) => {
  const repo = makeRepo(t, [[0, 'a'], [1, 'b'], [2, 'c']]);
  assert.equal((await readHistory(repo, { name: 'x', maxCommits: 2 })).partial, true);
  assert.equal((await readHistory(repo, { name: 'x', maxCommits: 3 })).partial, false);
});

test('explains empty repos and non-repos', async (t) => {
  await assert.rejects(readHistory(makeRepo(t, []), {}), /no commits yet/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repodig-none-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  await assert.rejects(readHistory(dir, {}), /No git repo/);
});

test('only signatures count as AI', () => {
  assert.equal(detectAgent('Ann <a@x.io>', 'Add claude and codex support'), null);
  assert.equal(detectAgent('Ann <a@x.io>', 'Co-authored-by: Cursor <cursoragent@cursor.com>'), 'Cursor');
  assert.equal(detectAgent('Copilot <198982749+Copilot@users.noreply.github.com>', ''), 'Copilot');
  assert.equal(detectAgent('Ann (aider) <a@x.io>', ''), 'Aider');
  assert.equal(detectAgent('Ann <a@x.io>', '🤖 Generated with [Claude Code](https://claude.com/claude-code)'), 'Claude');
  assert.equal(detectAgent('Jean-Claude Dupont <jc@x.io>', ''), null);
  assert.equal(detectAgent('Claude Monet <monet@x.io>', ''), null);
  assert.equal(detectAgent('Jules Verne <jules@x.io>', ''), null);
  assert.equal(detectAgent('claude[bot] <1+claude[bot]@users.noreply.github.com>', ''), 'Claude');
});

test('sorts commits and files into kinds', () => {
  assert.deepEqual(['fix(ui): x', 'Fixed login', 'Revert "x"', 'prefix the names', 'hotfix: y'].map(kindOf), ['fix', 'fix', 'revert', 'plain', 'fix']);
  assert.deepEqual(['a/b.ts', 'x.css', 'x.py', 'README.md', '.eslintrc', 'package-lock.json', 'logo.png', 'main.rs'].map(speciesOf),
    ['ammonite', 'fish', 'snake', 'fern', 'trilobite', 'coprolite', 'shell', 'bone']);
});

test('builds the same valid mine every time, even from one commit', async (t) => {
  for (const steps of [[[0, 'only', write('a.js', 2)]], Array.from({ length: 60 }, (_, i) => [i, 'c' + i, i % 2 ? remove('f.js') : write('f.js', 100)])]) {
    const data = await readHistory(makeRepo(t, steps), { name: 'same' });
    const a = buildWorld(data), b = buildWorld(data);
    assert.deepEqual(a.tile, b.tile); assert.deepEqual(a.items, b.items);
    assert.equal(a.items.filter((i) => i.type === 'first').length, 1);
    assert.equal(a.tile[a.idx(a.goal.x, a.goal.y)], ROCK);
    for (const i of a.items) assert.notEqual(a.tile[a.idx(i.x, i.y)], AIR, 'nothing floats in a cavern');
    for (const f of a.fossils) assert.ok(f.x >= 0 && f.x + f.w <= a.W && f.y + f.h <= a.H);
  }
});

test('commit messages cannot break out of the page', async (t) => {
  const nasty = '</script><script>alert(1)</script> $& {{GAME}} \u2028 end';
  const data = await readHistory(makeRepo(t, [[0, nasty, write('a.js', 2)]]), { name: '<b>"x"' });
  const html = render(data);
  assert.ok(!html.includes('alert(1)</script>'));
  assert.ok(!html.includes('<title>Dig <b>'));
  const json = html.match(/<script id="data"[^>]*>([\s\S]*?)<\/script>/)[1];
  assert.equal(JSON.parse(json).commits[0].s, nasty);
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
});
