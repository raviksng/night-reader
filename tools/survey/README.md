# The website survey

Does Night Reader work on the 10,000 most visited websites? This folder answers it, starting
with the US. `sites-us.txt` lists 9,607 addresses, most visited first (Chrome UX Report,
November 2026, ordered with the Tranco list; adult and betting sites and nytimes.com left out).

## How a site is judged
`run.mjs` opens the first screen twice, as designed and with Night Reader, and `measure.py`
compares the two pictures. A site fails when:
- the page stays light (photos and embedded ads keep their own look, but a screen that is
  mostly bright pictures fails too);
- a dark part turned light;
- text became harder to read, or went missing.

A fail has to show up in two separate tries. Sites that ask for proof of being human, refuse, or
show nothing are "could not test". So is a site that ends on Chrome's own "This page isn't
working" (until 31 December 2026 that was judged as if it were the site: login.ny.gov). Nobody signs in, so pages behind a sign-in are not covered.

Words nobody can see don't count: cut off by a closed menu, lying under something solid, or behind
a popup's dimming. If the same words could be seen on the page as designed, they do count, because
then Night Reader hid them. (Until 31 December 2026 some of these were counted. Ten sites passed
for that correction alone, on the same build, and are not counted as fixed: wordunscrambler.me,
dashboard.mailerlite.com, rivian.com, mtb.com, my.equifax.com, signin.my.equifax.com, ufc.com,
tasteofhome.com, tastingtable.com, arcteryx.com.)

## Files
- `results.jsonl`: every test, one line each. It only grows; the last line for a site counts.
- `run.mjs`: the test. `--mode new | fails | recheck | retry`, `--minutes N`, `--limit N`, `--workers N`, `--only host,host`
- `report.py`: lists the fails and puts their pictures side by side in `/tmp/night-reader-survey/report`
- `tracker.py`: prints the totals and writes `page/data.json` for the tracker page

## Set up
    ln -s /opt/npm-tools/node_modules tools/node_modules   # if that folder exists
    cd tools && npm install && npx playwright install chromium   # otherwise
    pip install --break-system-packages pillow numpy        # if they are missing

## A round
1. `node tools/survey/run.mjs --mode new --minutes 40` in the background. Use one worker per
   processor and run nothing heavy beside it: an overloaded machine gives false fails.
2. `python3 tools/survey/report.py`, then look at every picture. Real faults: something
   unreadable, missing, moved, a photo shown as a negative, or glaring white. Not real: another
   banner, ad or popup in the two pictures.
3. Look for the cause that many sites share, and fix that in `content.js` or `night.css`
   (both hold the same rules for shadow roots: change them together). No rules for one site.
4. Add a small page with the same fault to `tools/checks/run.mjs`. It should fail before the fix.
5. `node tools/checks/run.mjs` must pass in full. Then `--mode fails`, and
   `--mode recheck --limit 40` to see that sites that worked still do.
6. `node tools/build.mjs`, commit, push to `next`.

## When every site has been tested
Run `--mode recheck` until every pass is from the current build. Only then is the pass rate a
claim about one version.

## Known, still open
- stellar.mlsmatrix.com: a page on two dark colours with a white card in the middle: the card goes
  dark, but the dark background turns light. Probably shared by other sign-ins. Look at this first.
- job.myjobhelper.com: behind its cookie notice, a light section further down stays light, and the
  words of its two cards were missing from the picture.
- modo.us and olivegarden.com failed only because they showed another page, or no cookie notice, in
  one of the two pictures. Test them again.
- White or dark words lose a little contrast on things that aren't a plain colour: a wooden bar
  drawn as a picture (solitairebliss.com), a dimmed bright picture (td.com), grey words on a pale
  tint (www.publix.org, aryion.com). Plain colours and gradients were fixed on 31 December 2026.
- meetup.com: dark words on a small coloured label that is a picture turn light with the page.
  Words over pictures under 150 by 100 pixels aren't handled.
- modrinth.com: cards that keep sliding along the foot of a bright picture get a mix of light and
  dark words.
- auth.edmentum.com: a footer that starts on a pattern and ends below it: the words below go dark.
- wearewayne.instructure.com: a sign-in on a large bright picture stays bright, and the words in
  its empty fields can't be read. (Other ClassLink sign-ins were fixed by reading large photos.)
- stripe.com: on a busy computer, a section that starts dark and turns white while the page loads
  can stay bright for several seconds.
- krillion.io: a dark page with a light sky at the top.
- www.mtb.com and other heavy pages: on a busy computer, parts of the page stay unhandled for
  several seconds after it opens.
- link.me shows another picture at every visit, so it passes one time and fails the next.
- Dark pages with a large white card or cookie notice (login.fiu.edu, audacy.com) are left as they
  are, white part included.
- stardewvalleywiki.com: a dark picture reached through a redirect can't be read (redirects are not
  followed, for safety), so it shows as a negative.
- y2mate.gs passes, but the white half of its logo, an SVG file on a dark band, can't be seen.
- bustime.mta.info: a map made of picture tiles stays light.
- dasher.doordash.com, store.taylorswift.com, musiclab.chromeexperiments.com, www.crocs.com,
  forms.cloud.microsoft: light pictures fill most of the first screen, and pictures keep their own
  look. (A JPEG over 200 KB isn't read, so it isn't dimmed either.)
- myui.uiowa.edu: not looked into yet.
- Gmail with a photo theme is covered by a check (`mail-theme`), not yet confirmed in a real inbox.
