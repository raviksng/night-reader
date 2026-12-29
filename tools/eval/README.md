# Evaluation scripts

These scripts produced the numbers in [docs/EVALUATION.md](../../docs/EVALUATION.md). They
compare Night Reader with any other way of making pages dark: another extension, or Chrome's
own "Auto Dark Mode for Web Contents". Nothing here ships in the extension.

## Set up

```bash
cd tools
npm install                      # Playwright
npx playwright install chromium  # the test browser
pip install pillow numpy         # for the scoring scripts
```

To compare with Dark Reader, build it from its public source:

```bash
git clone https://github.com/darkreader/darkreader ../darkreader
cd ../darkreader && npm ci --ignore-scripts && node tasks/cli.js build --release --chrome-mv3
# the unpacked extension is now in ../darkreader/build/release/chrome-mv3
```

Every script takes the set-ups to compare as `name=how` pairs. `how` is `none` (plain
Chromium), `forcedark` (Chrome's built-in dark mode) or the path of an unpacked extension.
Call the plain one `plain`; the scoring scripts compare everything else with it. The names
`nr`, `dr` and `chrome` are printed as Night Reader, Dark Reader and Chrome built-in.

The examples below are run from the repository's top folder, with Dark Reader built next to it:

```bash
SETUPS="plain=none nr=. dr=../darkreader/build/release/chrome-mv3 chrome=forcedark"
```

## 1. Side by side on live sites: how dark, how readable, how true the photos

```bash
node tools/eval/side-by-side.mjs out/side tools/eval/sites.txt $SETUPS
python3 tools/eval/score.py out/side tools/eval/excluded.txt
```

Loads each site in `sites.txt` once per set-up, back to back, and keeps a screenshot of the
first screen plus the position of every piece of text and every photo. `score.py` prints the
summary and writes `out/side/scores.json`. Sites that turn the test browser away are left out
automatically; `excluded.txt` lists the ones that had to be left out by hand, with the reason.

## 2. Fixed tests: photo colours and embedded frames

```bash
node tools/eval/fixed-tests.mjs $SETUPS
```

Uses a page made for the test, so the result doesn't depend on any website: a colour chart
shown as a photo, and a white page embedded in a frame from another address.

## 3. Processor cost, memory and white flash, on recorded pages

Live pages change from one load to the next (adverts, rotating stories), which drowns out
differences of a tenth of a second. So the pages in `pages.txt` are recorded once and then
replayed byte for byte to every set-up.

```bash
node tools/eval/record.mjs out/recordings tools/eval/pages.txt
node tools/eval/replay.mjs out/cpu out/recordings 3 tools/eval/pages.txt $SETUPS
python3 tools/eval/cpu.py out/cpu
node tools/eval/flash.mjs out/flash out/recordings tools/eval/pages.txt $SETUPS
```

`replay.mjs` also measures memory on the same loads (on Linux, where it can read each
process's size): the whole browser with the one page open, the extension's own process
included, and the page's JavaScript memory after a forced clean-up. `cpu.py` prints both.

The recordings are full copies of other people's pages. Keep them on your machine and don't
publish them; the same goes for the screenshots from step 1.

## 4. Before a release: is the new build worse anywhere?

First, what does the new build do differently? This replays the recorded pages to the
released build and the new one, twice each, and lists every element they treat differently:

```bash
node tools/eval/decisions.mjs out/recordings tools/eval/pages.txt <folder of the released build> .
```

Look at each line it prints. Then the numbers:

Run steps 1 to 3 with the released build and the new build as two set-ups in the same run,
and the released build a second time, so you can see how much the numbers move when nothing
has changed:

```bash
SETUPS="plain=none old=<folder of the released build> old2=<the same folder> nr=. dr=../darkreader/build/release/chrome-mv3 chrome=forcedark"
FIXED_JSON=out/fixed.json node tools/eval/fixed-tests.mjs $SETUPS
python3 tools/eval/scorecard.py --old old --again old2 --new nr \
    --side out/side --fixed out/fixed.json --cpu out/cpu --flash out/flash --md out/scorecard.md
```

`scorecard.py` lists every measure with the old value, the second old value and the new
value, and gives a verdict: better, the same or worse. A change counts only if it is more
than twice the difference between the two old runs and more than a small floor set for that
measure. It also lists the sites whose own result moved, so you can look at those
screenshots. It exits with status 1 if any measure is worse.
[docs/TESTING.md](../../docs/TESTING.md) has the rule that goes with it.

## Reading the results fairly

- One machine, one run, headless Chromium on Linux. Timings will differ on yours; the order of
  the set-ups is what carries over.
- Sites serve different adverts and stories on every load, so a single site's numbers move a
  little between set-ups for reasons that have nothing to do with dark mode. Trust the totals
  over any one row.
- The "ended dark" mark counts bright pixels, and photos are bright. A page with a large light
  photo can miss the mark with nothing wrong on it. Look at the screenshots before calling a
  miss.
- Other extensions are tested as installed, with their default settings.
