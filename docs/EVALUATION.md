# How Night Reader compares

Night Reader 1.4.4 measured against the two things most people would use instead: **Dark
Reader**, the most installed dark-mode extension, and **Chrome's built-in dark mode**.
Run on 28 December 2026.

This was run by Night Reader's author, with Claude doing the work. That is a reason to check
it, so the scripts, the site lists and every per-site number are in this repository
([tools/eval](../tools/eval), [the data](evaluation-data/2026-12-28)), and the places where
Night Reader loses are listed as plainly as the places where it wins.

## The short version

Night Reader makes as many sites dark as the other two and keeps text at least as readable,
for about a quarter of the processor work Dark Reader adds, in a package 25 times smaller.
It loses on three things: the colours inside photos are softened, content a page embeds
from another site in a frame stays light, and on two of the 40 sites it turned a dark
section light. Chrome's built-in mode costs almost nothing and keeps photos exact, but it
left three sites light in whole or in part and is a single browser-wide experimental setting.

| What was measured | Night Reader 1.4.4 | Dark Reader 4.9.138 | Chrome built-in | Best |
|---|---|---|---|---|
| Light sites that ended dark (34 sites) | 29 | 29 | 29 | Level |
| Sites where the page, or its opening section, stayed light | 1 (apple.com) | 2 (MDN, apple.com) | 3 (weather.gov, apple.com, microsoft.com) | Night Reader |
| Sites where a dark section was turned light | 2 (cdc.gov, kubernetes.io) | 0 | 0 | Dark Reader, Chrome |
| Text with good contrast (4.5 to 1 or better), average site | 90.9% | 88.0% | 87.5% | Night Reader |
| Same, middle site | 94.8% | 95.7% | 96.0% | Chrome |
| Text with poor contrast (under 3 to 1), average site | 4.0% | 6.1% | 8.0% | Night Reader |
| Sites where text became clearly harder to read than the site's own design (39 sites) | 2 | 5 | 4 | Night Reader |
| Colour change in real photos, middle photo | 2.9% | 0.1% | 0.0% | Chrome, Dark Reader |
| Colour chart shown as a photo, average error (0 is exact) | 17.2 | 0.0 | 0.0 | Chrome, Dark Reader |
| Content in a frame from another site | stays light | dark | dark | Chrome, Dark Reader |
| Work added to the page, middle page | 0.30 s | 1.12 s | 0.01 s | Chrome |
| Work added, all 12 recorded pages together | 4.2 s | 16.0 s | 0.3 s | Chrome |
| Page's load event delayed by, middle page | 0.12 s | 0.86 s | 0 s | Chrome |
| Pages with a light flash while loading (pages that end dark) | 1 of 11 | 3 of 10 | 0 of 11 | Chrome |
| Download size | 34 KB | 859 KB | part of the browser | Chrome |
| Permissions beyond "all websites" | storage, context menu | storage, alarms, font settings, scripting | none | Chrome |
| How you switch it | toolbar button, keyboard shortcut, per-site switch | toolbar button, keyboard shortcuts, per-site switch | one browser-wide experimental setting | Night Reader, Dark Reader |

"Middle" is the median: half the sites or pages did better, half did worse.

## Where Night Reader loses

1. **Photo colours.** Night Reader darkens a page by passing all of it through one colour
   filter, then puts photos through the opposite filter so they aren't shown as negatives. The
   round trip isn't exact. On the colour chart below, a photo's white comes out at about 90%
   brightness, its black at about 11%, pure red as brick red and pure blue as dark navy.
   Everyday colours fare much better: sky blue, skin tones and foliage stay close. In 49 real
   photos the middle colour change was 2.9%. Dark Reader and Chrome don't touch photos at all.
   This is a limit of the design, not a bug that a patch removes.
2. **Embedded frames.** A comment box, payment form or code demo that a page embeds from
   another site is shown as that site designed it, so a light one stays light. Dark Reader and
   Chrome darken it. On MDN this is the white demo box in the middle of a dark page.
3. **Dark sections turned light on two sites.** These are bugs. On kubernetes.io the dark
   band across the top turned pale grey with dark text: the band has a dark background colour
   with a see-through texture picture over it, and Night Reader judged it by the picture and
   lost the colour. On cdc.gov the dark blue shading across the opening banner turned pale and
   its white headline dark. The text stays readable on both, but it is the opposite of what
   dark mode is for. Dark Reader and Chrome kept both as designed.
4. **A light flash on a dark page.** On National Geographic the screen was mostly light for
   up to 0.2 seconds while the page loaded, on each of four visits, before it settled dark.
5. **Processor work against Chrome.** Chrome recolours pages inside its own drawing code and
   adds close to nothing. Night Reader has to look at the page's elements with a script, which
   cost 0.3 seconds on the middle page.
6. **Two more misses seen in this run.** On weather.gov the page goes dark, but the title in
   its header (black lettering in a picture, next to two coloured logos) shows as an outline.
   On apple.com the opening section, a product photo on a pale panel, stays light; it stays
   light under Dark Reader and Chrome too.
7. **White text on TechCrunch's green.** Night Reader softens contrast across the page for
   the charcoal look, and that pushes white-on-green text there just under the 4.5 to 1 mark
   (26 points fewer text boxes over the mark than the site as designed).

## Results in detail

### Does the page end up dark?

49 sites were loaded; 40 loaded in all four set-ups (the other 9 turned the test browser
away, two of them with a "prove you are human" check, which was not attempted). Of the 40,
34 are light by design and 6 are dark already.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Light sites that ended dark | 29 of 34 | 29 of 34 | 29 of 34 |
| Did not reach the mark | apple.com, developer.mozilla.org, aws.amazon.com, weather.gov, slack.com | apple.com, developer.mozilla.org, weather.gov, notion.com, slack.com | apple.com, aws.amazon.com, weather.gov, microsoft.com, slack.com |

The mark counts bright pixels, and a large light photo is bright too, so each of these was
looked at:

- **slack.com, aws.amazon.com, notion.com**: the page is dark in all three set-ups. What is
  left is a product picture. Not a miss for anyone.
- **weather.gov**: dark under Night Reader and Dark Reader apart from the light weather map,
  which is a picture. Chrome left the whole page light and turned the menu text pale, so 85
  points fewer text boxes were readable than on the site as designed.
- **developer.mozilla.org**: Dark Reader left the page light. Night Reader darkened it except
  the embedded demo frame. Chrome darkened all of it.
- **microsoft.com**: Chrome left the opening section light with white text on it. Night
  Reader and Dark Reader darkened it.
- **apple.com**: the opening section stays light in all three. Chrome left the rest of the
  page light as well; Dark Reader turned the headline pale grey on a pale panel.

Six sites have a dark first screen to begin with (National Geographic, NASA, Netflix,
Spotify, TechCrunch, Booking.com). Netflix came through untouched in all three set-ups, and
Spotify in Night Reader and Dark Reader (Chrome changed 1.5% of it). On the other four, each
set-up changed between 6% and 30% of the first screen. The per-site numbers are in the data;
this test doesn't judge whether those changes were right.

### Did anything dark turn light?

Dark mode should make almost nothing lighter except text. So for every site, the share of
the first screen that came out clearly lighter than on the plain page was measured, and every
site over 10% was looked at.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Sites over 10% | cdc.gov (45%), kubernetes.io (22%), nationalgeographic.com (11%) | arstechnica.com (11%) | nationalgeographic.com (12%) |
| Of those, a dark section really was turned light | cdc.gov, kubernetes.io | none | none |

National Geographic and Ars Technica showed a different advert on that load; nothing was
turned light there. The two Night Reader cases are described under "Where Night Reader
loses", point 3.

### Can you read the text?

For every piece of text on the first screen, the contrast between its lightest and darkest
pixels was measured. 4.5 to 1 is the accessibility mark for body text (WCAG AA).

| | No dark mode | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|---|
| Text at 4.5 to 1 or better, average site | 89.7% | 90.9% | 88.0% | 87.5% |
| Same, middle site | 93.0% | 94.8% | 95.7% | 96.0% |
| Text under 3 to 1, average site | 6.0% | 4.0% | 6.1% | 8.0% |
| Sites 10 or more points worse than the site as designed | | techcrunch.com (-26), nasa.gov (-10) | seattle.craigslist.org (-84), notion.com (-20), stripe.com (-18), apple.com (-16), theguardian.com (-12) | weather.gov (-85), arstechnica.com (-42), theguardian.com (-12), stripe.com (-12) |
| Sites 10 or more points better | | kubernetes.io (+23), cdc.gov (+15), stackoverflow.com (+10) | kubernetes.io (+28), cdc.gov (+15), stackoverflow.com (+14), react.dev (+14), espn.com (+12), news.ycombinator.com (+11) | kubernetes.io (+30), cdc.gov (+15), react.dev (+14), stackoverflow.com (+13) |

Night Reader has the best average and the fewest bad sites; Dark Reader and Chrome have a
slightly better middle site and more sites they improve. The pattern: Night Reader's worst
case is mild, the other two each have a site where most text became unreadable.

### Do photos keep their colours?

**Real photos.** Every photo found at the same place and size in the plain run and the dark
run was compared pixel by pixel.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Photos compared | 49 | 50 | 47 |
| Colour change, middle photo | 2.9% | 0.1% | 0.0% |
| Photos changed by more than 5% | 15 | 7 | 6 |
| Photos changed by more than 15% | 7 | 5 | 4 |

Four or five photos change a lot in every set-up, including the two that leave photos
untouched, for reasons that aren't about photo colour: the site showed a different picture
on the next load, or the picture is partly see-through and shows the darkened page behind it
(bonobos.com, khanacademy.org, notion.com, microsoft.com). Two of Night Reader's seven are
its own doing: the banner on cdc.gov described above, and the pale backdrop picture on
microsoft.com, which it darkens on purpose.

**Colour chart.** A picture made of flat colour patches, shown as a photo on a plain page.
The table gives the colour on screen as red, green, blue (0 to 255).

| Patch | In the photo | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|---|
| White | 255, 255, 255 | 233, 231, 226 | 255, 255, 255 | 255, 255, 255 |
| Black | 0, 0, 0 | 29, 29, 28 | 0, 0, 0 | 0, 0, 0 |
| Mid grey | 128, 128, 128 | 131, 130, 127 | 128, 128, 128 | 128, 128, 128 |
| Red | 255, 0, 0 | 153, 78, 76 | 255, 0, 0 | 255, 0, 0 |
| Green | 0, 200, 0 | 37, 163, 34 | 0, 200, 0 | 0, 200, 0 |
| Blue | 0, 0, 255 | 37, 36, 43 | 0, 0, 255 | 0, 0, 255 |
| Yellow | 255, 220, 0 | 230, 196, 170 | 255, 220, 0 | 255, 220, 0 |
| Sky blue | 135, 206, 235 | 157, 198, 221 | 135, 206, 235 | 135, 206, 235 |
| Skin tone | 224, 172, 105 | 222, 172, 130 | 224, 172, 105 | 224, 172, 105 |
| Leaf green | 86, 130, 60 | 91, 130, 64 | 86, 130, 60 | 86, 130, 60 |

Why: Night Reader's page filter inverts colours and then turns the hues back around. Turning
the hue of a fully saturated colour lands outside what a screen can show, and the browser
cuts it off. No filter applied to the photo beforehand can get that part back.

### Embedded frames

A white page from another address, embedded in a frame on the test page. Brightness on
screen, 0 to 1: Night Reader 0.84 (light), Dark Reader 0.17 (dark), Chrome 0.16 (dark).

### What does it cost?

Twelve recorded pages, replayed byte for byte to each set-up three times. The figure is the
extra work on the page's main thread, the one that also handles scrolling, typing and clicks.

| Page | Elements | Plain page | Night Reader adds | Dark Reader adds | Chrome adds |
|---|---|---|---|---|---|
| Wikipedia, Seattle | 14,989 | 0.47 s | +0.61 | +0.54 | +0.00 |
| BBC News | 1,557 | 1.90 s | +0.63 | +0.23 | -0.03 |
| The Guardian | 5,121 | 0.88 s | +0.32 | +1.27 | -0.05 |
| ESPN | 4,307 | 1.88 s | +0.63 | +0.98 | +0.12 |
| GitHub, a repository | 2,734 | 0.91 s | +0.25 | +3.59 | -0.06 |
| MDN | 5,402 | 0.77 s | +0.27 | +0.09 | -0.07 |
| Stripe | 3,116 | 6.32 s | -0.14 | +2.78 | +0.01 |
| Stratechery | 2,300 | 0.91 s | +0.29 | +0.75 | +0.02 |
| National Geographic | 5,204 | 3.05 s | +0.55 | +1.27 | +0.12 |
| Bonobos | 3,273 | 3.38 s | +0.62 | +1.70 | -0.07 |
| AWS, Bedrock | 2,388 | 8.66 s | +0.04 | +2.39 | +0.31 |
| Apple | 1,947 | 0.58 s | +0.17 | +0.40 | +0.01 |
| **Middle page** | | | **+0.30** | **+1.12** | **+0.01** |
| **All 12 together** | | | **+4.2** | **+16.0** | **+0.3** |

The plain page itself varied by about 0.18 seconds from one run to the next, so a
difference smaller than that on a single page means nothing (the negative figures are that
variation). The totals are far enough apart to stand. Dark Reader did less work than Night
Reader on three pages (Wikipedia, BBC News, MDN); MDN is also the page it left light.

Where the time goes, averaged over the pages: Night Reader's is almost all its own script
(0.27 of 0.35 seconds). Dark Reader's is mostly the browser working out styles again (0.56
of 1.33 seconds), plus 0.32 seconds of script.

Work an extension does in its own background process isn't in these figures. Night Reader
does some there: it downloads some of a page's images a second time to look at their pixels
([PRIVACY.md](../PRIVACY.md) says which, and under what limits).

### White flash

The same recorded pages, each opened from an all-black page while the screen was filmed. A
frame counts as light when at least half of it is bright.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Pages that ended dark | 11 of 12 | 10 of 12 | 11 of 12 |
| Of those, light for 0.05 s or more on the way | 1 (National Geographic, 0.22 s) | 3 (BBC News 0.32 s, Stripe 0.20 s, ESPN 0.08 s) | 0 |

Night Reader's one case is point 4 under "Where Night Reader loses".

## How each number was produced

All of it runs from [tools/eval](../tools/eval), on one machine (Linux, two processor cores, no
graphics card), in Chrome for Testing 159.0.8154.112 driven by Playwright. Each set-up gets
its own browser with an empty profile:

| Set-up | What it is |
|---|---|
| No dark mode | Plain browser. Every other set-up is compared with this one. |
| Night Reader | Version 1.4.4, this repository, as it installs. |
| Dark Reader | Version 4.9.138, built from [its public source](https://github.com/darkreader/darkreader) at commit `4284d6f` (26 December 2026), as it installs: default settings, which means its "Dynamic" mode. |
| Chrome built-in | Chrome's own "Auto Dark Mode for Web Contents", the experimental setting at `chrome://flags/#enable-force-dark`, switched on with `--enable-features=WebContentsForceDark`. |

**Side by side on live sites.** 49 well-known sites ([the list](../tools/eval/sites.txt)) are each
loaded once per set-up, one straight after the other, and left alone for 7 seconds after they
finish loading. The first screen is saved as a lossless screenshot, together with the position
of every piece of text and every photo on it. From that:

- *Ended dark*: less than 12% of the screen is brighter than 200 on a 0 to 255 scale.
- *Readable text*: for each piece of text, the contrast between its lightest and darkest
  pixels (the 3rd and 97th percentile, to ignore stray pixels).
- *Photo colour*: every photo found at the same place and size in the plain run and the dark
  run, compared pixel by pixel.

**Fixed tests.** A page made for the purpose, so the answer doesn't depend on any website: a
colour chart shown as a photo, and a white page embedded in a frame from another address.

**Processor cost.** Live pages change on every load, which drowns out differences of a tenth
of a second. So 12 pages ([the list](../tools/eval/pages.txt)) were recorded once and replayed
byte for byte to every set-up, three times each, taking the middle result. The number is the
work Chrome reports on the page's main thread, from the start of loading until 7 seconds after
it finishes, minus the same for the plain page.

**White flash.** The same recorded pages, each opened from an all-black page while the screen is
filmed. The number is how long the screen showed a mostly light picture before the page settled.

## What this does not tell you

- **One machine, one run.** Timings will differ on a laptop. The order of the set-ups is what
  carries over, and only where the gap is larger than the run-to-run variation given above.
- **First screen only.** Nothing below the first screen was scored, and no menus were opened
  or forms filled in.
- **Signed-out pages only.** Mail, documents, banking and anything else behind a sign-in
  wasn't tested.
- **Scrolling smoothness isn't measured.** The test machine has no graphics card, so its
  numbers would say nothing about a real screen. A page-wide colour filter, which is how
  Night Reader works, is extra work for the graphics card on every frame.
- **Chrome on Linux only.** Not Safari, Firefox, Brave, Windows or macOS.
- **Dark Reader at its defaults.** It has other modes and many settings that would change
  both its results and its cost.
- **The sites were picked by Night Reader's author**, and Night Reader was tuned on some of
  them: three of the fixes since 1.4.1 came from misses found on apple.com, weather.gov and
  microsoft.com in earlier runs of this same test. A fresh set of sites would
  be a harder test.
- **Sites change on every load.** Each set-up saw a slightly different page (other adverts,
  other lead stories), so a single site's numbers carry some noise.

## Run it yourself

[tools/eval/README.md](../tools/eval/README.md) has the commands. The recordings and
screenshots a run produces are full copies of other people's pages, so they are not in this
repository; the numbers taken from them are, in
[evaluation-data/2026-12-28](evaluation-data/2026-12-28).
