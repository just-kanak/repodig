# repodig

**Your git history is a mine. Dig it.**

![Digging down through a repo's commits and unearthing a dinosaur skeleton that used to be onboard.py](docs/dig.gif)

repodig turns any git repo into a small mining game. The newest commits are at the surface, the first commit is at the very bottom, and every file you ever deleted is a fossil waiting in the rock.

**[Play it now in your browser](https://just-kanak.github.io/repodig/)** with the history of Express, or [with nanobot](https://just-kanak.github.io/repodig/nanobot.html), which has AI-signed commits glowing in the rock.

## Dig your own repo

```sh
cd your-project
npx github:just-kanak/repodig
```

Or dig someone else's:

```sh
npx github:just-kanak/repodig expressjs/express
```

You need Node 18 or newer, and git. There is nothing to configure and there are no dependencies.

## What's down there

| In the rock | In your repo |
| --- | --- |
| Coloured layers | Periods of time: days, months or years, depending on the repo's age |
| Gold nuggets | Commits |
| Glowing crystals | Commits signed by Claude, Codex, Copilot, Cursor, Gemini, Devin, Aider and others, each in its own colour |
| Red bugs | Commits that fixed something |
| Grey boulders | Reverts. They take longer to break |
| Coffee | Commits made between midnight and 5am. Recharges your lamp |
| Caverns | Long stretches when nobody committed |
| Fossils | Deleted files. The kind depends on the file type, and over 1,200 lines you get a dinosaur |
| Fossilised droppings | Deleted lockfiles |
| The chest at the bottom | The first commit |

Dig up a fossil and you learn its name, how long it lived, and the commit that killed it. When you're done, save a picture of your dig to share.

## Controls

| Key | Does |
| --- | --- |
| Left, down, right (or A, S, D) | Move and dig |
| Up (or W, Space) | Fly |
| H | Return to camp to bank your loot, recharge and buy upgrades |
| J | See your finds |
| M | Sound on or off |

On a phone, hold anywhere on the screen and the miner digs that way.

Watch the lamp. If it dies, you get hauled up and lose half of what you were carrying.

## Options

```
repodig [folder | owner/repo | https://...]

  -o, --out <file>       where to save the game (default: a temp file)
  --max-commits <n>      how far back to read (default 20000)
  --no-open              don't open the browser
```

The game is one HTML file that works offline, so you can host it anywhere.

## Privacy

Everything runs on your machine and nothing is uploaded. The game file does contain commit messages, dates and file names from the repo, so think before sharing one made from private code. Author names and emails are left out.

## How AI commits are spotted

Only by signature: the commit author, a `Co-authored-by` line, or the "Generated with" line some tools add. If an agent didn't sign its work, repodig can't tell, so treat the count as a minimum.

## Contributing

`npm test` runs the tests. The code is plain JavaScript with no build step:

- `src/history.js` reads git
- `src/world.js` turns history into rock
- `src/art.js` draws the sprites
- `src/game.js` is the game

New fossil species are very welcome. They live in `speciesOf` in `src/history.js` and `fossil` in `src/art.js`.

## Licence

MIT. The [Jersey 10](https://github.com/scfried/soft-type-jersey) font is under the [SIL Open Font License](src/font-LICENSE.txt). The demos are built from the public histories of [Express](https://github.com/expressjs/express) and [nanobot](https://github.com/HKUDS/nanobot), which have no connection to this project.
