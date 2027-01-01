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
tasteofhome.com, tastingtable.com, arcteryx.com. Since 1 January 2027 the same goes for dimming
that `<body>` draws itself: www.splashlearn.com and play.splashlearn.com passed for that alone, also
on the same build, and are not counted as fixed.)

**The pass rate** is the sites proven to work out of every site checked. A site that could not be
tested is not a pass. The share of only the sites that could be tested is given beside it and
always named as such.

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
6. Speed. Put the last release beside it (`git worktree add /tmp/released $(git describe --tags --abbrev=0 origin/main)`)
   and run `node tools/eval/speed.mjs /tmp/released .` with nothing else running. It must not say
   TOO SLOW. What costs most: asking for a size or a style right after each change to the page, and
   anything asked of every element. Ask it later, once, and only of the few it can matter to.
7. `node tools/build.mjs`, commit, push to `next`.

## When every site has been tested
Run `--mode recheck` until every pass is from the current build. Only then is the pass rate a
claim about one version.

## Ready, but not in the build yet
`ready.patch`, beside this file, holds eight fixes and their twelve checks, made on 1 January 2027
on top of c079385. They were left out because that commit had changed the same code minutes before,
and because with them the build took 1.38 to 1.39 times as long as 1.4.6 in the speed test
(without them 1.34; the mark is 1.35). All 196 checks pass with it. Not done
yet: `--mode fails` and `--mode recheck`.
To take them in: `git apply --3way tools/survey/ready.patch`, find the missing few per cent of speed,
go through steps 5 to 7 above, and delete the patch and this section with the same commit.
The number of checks in README.md and docs/TESTING.md becomes 196.

What they fix, each seen working on the site itself unless it says otherwise:
- white menus and light cards on a dimmed photo were dimmed with it (app.gifthealth.com)
- a dark SVG panel between a quarter and half of the window wide turned light (www.raymourflanigan.com)
- words on a white button went missing while a popup had the page switched off (www.spyder.com)
- a dark section with its edge cut by a mask turned light (ezdriveohio.com)
- a page cut into a light and a dark part was light in one of them (app.time2track.com, app.jobtread.com)
- words with a small icon of their own, beside a photo, stayed dark on dark (www.wendyswantstoknow.com)
- a photo behind a whole page that can't be kept, because its block holds something fixed to the window,
  showed as a negative; it is cleared to charcoal (Adobe's sign-in at experience.adobe.com,
  www.ezpassnj.com; seen on a test page only)
- a header's logo went under the photo pulled up behind it (student.nevadaschoolclimate.org; seen on a
  test page only)

## Known, still open
- Failed in the last round of 1 January 2027, not looked into yet: creators.spotify.com (the menu on its
  black page goes missing), www.klaviyo.com (a light picture of a screen stays light),
  dreamina.capcut.com (its menu was faint). rewardsnation.net is made of white JPEG slices, which keep
  their own look. flingpals.com, bangtender.com, meltingme.com and spicywives.com share one
  design; they are dating sites, so their pictures were not looked at, and their colours show no fault.
- www.ezpassnj.com: the photo behind the page shows as a negative. Its block holds a header fixed to the
  window, which would scroll away if the block were kept as designed.
- west.ultrahhc.com: a line of words that begins beside a photo and ends on it goes light as a whole, so
  its end is hard to read on the light photo.
- www.disturbia.us shows its cookie notice, which dims the page, on one visit and not on the next.
- m.adam4adamsfw.com: not looked at (an adult site).
- www.nectarsleep.com: Ravi saw dark words on dark buttons ("Choose your material"). It has not happened
  here in many visits. Words left dark after what was under them changed are put right since
  1 January 2027 (content.js, mend), which may be the cause, but that isn't proven.
- mychart.atlantichealth.org: three white cards, each holding a drawing on white, stay white while
  their words turn light. The drawings come through a redirect, which isn't followed, for safety, so
  nothing says that they are white. (The other MyChart sign-ins that failed pass since 1 January 2027.)
- www.raymourflanigan.com: a dark panel that is an SVG file turns light. Since 1 January 2027 an SVG
  file with large dark areas is kept like a photo, but only one that reaches across half the window
  is read, and this one is narrower.
- www.redwingshoes.com passes, but two white logos at the left of its black bar can't be seen.
- www.therapyportal.com: a teal page with a white cookie notice is left as it is.
- emgr.efsllc.com: the grey and red bars at its top turn light. Not looked into yet.
- www.prideofdetroit.com and www.publix.org show another advertisement or slide at every visit, and
  www.sperry.com a popup that dims the page: nothing in their pictures is unreadable because of Night Reader.
- app.jobtread.com: a page background in two colours, light and dark, cut at a slant: the light half
  stays light.
- www.exponenthr.com: blue-green words on a gold button come out at about 3.7:1, kept or turned.
- job.myjobhelper.com: behind its cookie notice, a light section further down stays light, and the
  words of its two cards were missing from the picture. (On 1 January 2027 it didn't answer in time.)
- www.awaytravel.com: its cookie box goes dark now, but the words behind the dimming of that box
  (a modal dialog's ::backdrop) are still counted by the test.
- buschgardens.com: dark words on a lime and a yellow button turn light on olive and brown, and
  their thin letters lose contrast.
- admin.servicefusion.com: half of its sign-in is a light page embedded from another site.
- White or dark words lose a little contrast on things that aren't a plain colour: a wooden bar
  drawn as a picture (solitairebliss.com), a dimmed bright picture (td.com, store.taylorswift.com),
  a darkened photo (www.cjis.gov), grey words on a pale tint (aryion.com). Plain colours and gradients were fixed on 31 December 2026.
- meetup.com: dark words on a small coloured label that is a picture turn light with the page.
  Words over pictures under 150 by 100 pixels aren't handled.
- modrinth.com (passed on the last test of 1 January 2027, but may fail again): cards that keep sliding along the foot of a bright picture get a mix of light and
  dark words.
- auth.edmentum.com: a footer that starts on a pattern and ends below it: the words below go dark.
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
- dasher.doordash.com, musiclab.chromeexperiments.com: light pictures fill most of the first screen,
  and pictures keep their own look. (One that takes up nearly half the window is dimmed, whatever
  the size of its file; a JPEG over 200 KB in a smaller place isn't read, so it isn't.)
- Gmail with a photo theme is covered by a check (`mail-theme`), not yet confirmed in a real inbox.
