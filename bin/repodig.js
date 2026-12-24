#!/usr/bin/env node
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { readHistory } = require('../src/history');
const { render } = require('../src/render');

const HELP = `repodig: turn a git repo into a mining game

  repodig                  dig the repo you are in
  repodig ../my-app        dig another folder
  repodig owner/repo       dig a GitHub repo (clones it to a temp folder first)

Options
  -o, --out <file>         where to save the game (default: a temp file)
  --max-commits <n>        how far back to read (default 20000)
  --no-open                don't open the browser
  -h, --help               show this help

Everything runs on your machine. The game file contains commit messages and
file names, so think before you share one made from a private repo.`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' }, 'max-commits': { type: 'string', default: '20000' },
      'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(HELP);
  const maxCommits = Number(values['max-commits']);
  if (!Number.isInteger(maxCommits) || maxCommits < 1) throw new Error('--max-commits needs a whole number above 0.');

  const target = positionals[0] || '.';
  let repo = path.resolve(target), name, temp;
  if (!fs.existsSync(repo)) {
    const url = /^[\w.-]+\/[\w.-]+$/.test(target) ? `https://github.com/${target}.git` : /^(https:\/\/|git@)/.test(target) ? target : null;
    if (!url) throw new Error(`Can't find ${target}. Pass a folder, owner/repo, or an https:// address.`);
    name = url.replace(/\/+$/, '').replace(/\.git$/, '').split(/[/:]/).pop();
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'repodig-'));
    repo = path.join(temp, 'repo.git');
    console.log(`Cloning ${url}`);
    const r = spawnSync('git', ['clone', '--bare', '--single-branch', '--', url, repo], { stdio: 'inherit' });
    if (r.status !== 0) { fs.rmSync(temp, { recursive: true, force: true }); throw new Error('The clone failed. Check the name and your access to it.'); }
  }
  try {
    if (!name) {
      const top = spawnSync('git', ['-C', repo, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
      name = path.basename((top.stdout || '').trim() || repo).replace(/\.git$/, '');
    }
    const data = await readHistory(repo, { name, maxCommits, onProgress: (n) => process.stderr.isTTY && process.stderr.write(`\rRead ${n} commits`) });
    if (process.stderr.isTTY) process.stderr.write('\r\x1b[K');
    const s = data.stats;
    console.log(`${name}: ${s.commits} commits, ${s.ai} signed by AI, ${s.deleted} deleted files buried.`);
    if (data.partial) console.log('Only part of the history was available, so the bottom is the oldest commit read.');
    const out = values.out ? path.resolve(values.out) : path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'repodig-')), `${name}.html`);
    fs.writeFileSync(out, render(data));
    console.log(`Your mine is ready: ${out}`);
    if (!values['no-open']) open(out);
  } finally {
    if (temp) fs.rmSync(temp, { recursive: true, force: true });
  }
}

function open(file) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [file]]
    : process.platform === 'win32' ? ['explorer.exe', [file]] : ['xdg-open', [file]];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log('Open that file in your browser to play.'));
  child.unref();
}

main().catch((e) => { console.error(`repodig: ${e.message}`); process.exitCode = 1; });
