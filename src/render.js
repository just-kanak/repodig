'use strict';
const fs = require('node:fs'), path = require('node:path');
const read = (f, enc = 'utf8') => fs.readFileSync(path.join(__dirname, f), enc);

// One self-contained HTML file. Commit messages are untrusted text, so nothing in
// the JSON may close the script tag.
function render(data) {
  const parts = {
    TITLE: `Dig ${data.name}`.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`),
    FONT: read('font.woff2', 'base64'),
    DATA: JSON.stringify(data).replace(/</g, '\\u003c'),
    WORLD: read('world.js'), ART: read('art.js'), GAME: read('game.js'),
  };
  return read('template.html').replace(/\{\{(\w+)\}\}/g, (_, k) => parts[k]);
}
module.exports = { render };
