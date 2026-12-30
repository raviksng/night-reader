# How Night Reader compares

Night Reader 1.4.5 measured against the two things most people would use instead: **Dark
Reader**, the most installed dark-mode extension, and **Chrome's built-in dark mode**. The same
run also measured it against its own previous version, 1.4.4.
Run on 29 December 2026.

This was run by Night Reader's author. That is a reason to check it, so the scripts, the site
lists and every per-site number are in this repository ([tools/eval](../tools/eval),
[the data](evaluation-data/2026-12-29)), and the places where Night Reader loses are listed as
plainly as the places where it wins. The earlier run, on version 1.4.4, is kept in
[evaluation-data/2026-12-28](evaluation-data/2026-12-28).

Version 1.4.6 (30 December 2026) changes one thing, how icons drawn the way Google Docs draws
them are treated. Its comparison with 1.4.5 is [further down](#version-146-against-version-145);
the other figures on this page are from the 1.4.5 run.

## The short version

Night Reader makes as many sites dark as the other two and keeps text at least as readable,
for about a third of the processor work and less than half of the memory that Dark Reader
adds, in a package 24 times smaller. It loses on two things by design: the colours inside
photos are softened, and content a page embeds from another site in a frame stays light.
The two sites where version 1.4.4 turned a dark section light are fixed in 1.4.5. Chrome's
built-in mode costs almost nothing and keeps photos exact, but it left three sites light in
whole or in part and is a single browser-wide experimental setting.

| What was measured | Night Reader 1.4.5 | Dark Reader 4.9.138 | Chrome built-in | Best |
|---|---|---|---|---|
| Light sites that ended dark (34 sites) | 29 | 28 | 29 | Night Reader, Chrome |
| Sites where the page, or its opening section, stayed light | 1 (apple.com) | 2 (MDN, apple.com) | 3 (weather.gov, apple.com, microsoft.com) | Night Reader |
| Sites where a dark section was turned light | 0 | 0 | 0 | Level |
| Text with good contrast (4.5 to 1 or better), average site | 90.2% | 88.0% | 87.5% | Night Reader |
| Same, middle site | 92.9% | 95.0% | 94.9% | Dark Reader |
| Text with poor contrast (under 3 to 1), average site | 3.9% | 6.3% | 7.9% | Night Reader |
| Sites where text became clearly harder to read than the site's own design (39 sites) | 1 | 5 | 4 | Night Reader |
| Colour change in real photos, middle photo | 2.9% | 0.1% | 0.0% | Chrome, Dark Reader |
| Colour chart shown as a photo, average error (0 is exact) | 17.2 | 0.0 | 0.0 | Chrome, Dark Reader |
| Content in a frame from another site | stays light | dark | dark | Chrome, Dark Reader |
| Work added to the page, middle page | 0.39 s | 1.10 s | 0.11 s | Chrome |
| Work added, all 12 recorded pages together | 5.2 s | 17.6 s | 1.8 s | Chrome |
| Page's load event delayed by, middle page | 0.12 s | 0.73 s | 0.04 s | Chrome |
| Memory added to the browser with one page open, middle page | 74 MB | 162 MB | 5 MB | Chrome |
| Memory added to the browser with only an empty tab open | 19 MB | 54 MB | 8 MB | Chrome |
| Pages with a light flash while loading (pages that end dark) | 1 of 11 | 3 of 10 | 0 of 11 | Chrome |
| Download size | 36 KB | 859 KB | part of the browser | Chrome |
| Permissions beyond "all websites" | storage, context menu | storage, alarms, font settings, scripting | none | Chrome |
| How you switch it | toolbar button, keyboard shortcut, per-site switch | toolbar button, keyboard shortcuts, per-site switch | one browser-wide experimental setting | Night Reader, Dark Reader |

"Middle" is the median: half the sites or pages did better, half did worse.

## Version 1.4.5 against version 1.4.4

Every release is compared with the one before it, in the same run, so that a fix for one page
cannot quietly make something else worse. [TESTING.md](TESTING.md) describes the procedure.
The released build (1.4.4) was run twice, to show how much each number moves when nothing has
changed. A change counts only if it is more than twice that movement and more than a small
floor set for the measure.

| Measure | Better is | 1.4.4 | 1.4.4, second run | 1.4.5 | Verdict |
|---|---|---|---|---|---|
| Live sites: light sites that ended dark (of 34) | higher | 29 | 29 | 29 | same |
| Live sites: sites flagged for a dark section turned light | lower | 3 | 4 | 2 | same |
| Live sites: text with 4.5 to 1 contrast or better, average site | higher | 0.908 | 0.906 | 0.902 | same |
| Live sites: same, middle site | higher | 0.931 | 0.931 | 0.929 | same |
| Live sites: text under 3 to 1 contrast, average site | lower | 0.039 | 0.041 | 0.039 | same |
| Live sites: sites where text got worse by 10 points or more | lower | 1 | 1 | 1 | same |
| Live sites: photo colour change, middle photo | lower | 2.6% | 2.9% | 2.9% | same |
| Live sites: photos changed by more than 15% | lower | 6 | 7 | 6 | same |
| Fixed tests: colour error on the colour chart (0 is exact) | lower | 17.2 | 17.2 | 17.2 | same |
| Fixed tests: brightness of an embedded frame (0 is black) | lower | 0.84 | 0.84 | 0.84 | same |
| Processor: seconds added per page, middle page | lower | 0.35 | 0.44 | 0.39 | same |
| Processor: seconds added per page, average | lower | 0.41 | 0.39 | 0.43 | same |
| Processor: script seconds added per page, average | lower | 0.32 | 0.32 | 0.34 | same |
| Processor: delay of the load event, middle page, ms | lower | 148 | 181 | 124 | same |
| Memory: MB added to the whole browser, middle page | lower | +71 | +67 | +74 | same |
| Memory: MB added to the page's JavaScript, middle page | lower | +0.7 | +0.7 | +0.7 | same |
| White flash: recorded pages that ended dark | higher | 11 | 11 | 11 | same |
| White flash: pages light for 0.05 s or more on the way to dark | lower | 1 | 1 | 1 | same |

No measure is worse. None is better by enough to count either: the totals over 40 sites move
little when two sites are fixed. The difference shows site by site, which the scorecard also
lists:

| Site | What changed from 1.4.4 to 1.4.5 | Seen in the screenshots |
|---|---|---|
| kubernetes.io | Share of the screen lighter than the plain page: 22% to 1% | The dark band across the top stays dark with white text. In 1.4.4 it turned pale grey. |
| cdc.gov | Share of the screen lighter than the plain page: 45% to 0% | The dark blue shading over the banner, its white headline, the white menu over it and the logo are shown as designed on every slide. In 1.4.4 the banner turned pale on slides that came up after the page was first looked at. |
| cdc.gov | Text boxes at 4.5 to 1 or better: 100% to 77% | A cost of the fix above. Three menu labels over the banner now measure 3.9, 4.1 and 4.3 to 1, just under the mark. As designed they are over it. In 1.4.4 they scored higher only because the banner behind them had wrongly been turned pale. The cause is point 3 under "Where Night Reader loses". |
| weather.gov | No change in the numbers | The title in the header picture, black lettering beside two coloured emblems, now shows white. In 1.4.4 it showed as an outline. The two emblems are shown with their light and dark reversed. |
| wired.com, arstechnica.com | Share of the screen lighter moved by 6 points each | A different advert on each load. Nothing else differs. |

Two more things were found on the 12 recorded pages by comparing every choice the two builds
make ([the list](evaluation-data/2026-12-29/decisions.txt)): on ESPN the button inside the
search box is now dark like the box, where 1.4.4 showed a white square once the search was
opened; and one change on Wikipedia has no visible effect.

**The first attempt at 1.4.5 failed this comparison.** It kept the cdc.gov banner dark but
left the menu over it dark too, so the menu was dark on dark blue. Readable text on that site
fell to 69%, the average over all sites fell from 0.909 to 0.898, and the scorecard marked
it worse. Under 1.4.4 the same fault was there too, but only while a slide whose banner it
kept dark was showing. The cause was a site header with no background of its own, laid over the
banner from elsewhere in the page, which Night Reader did not look for. That is fixed in the
build measured here, and a check for it was added to the
[pass/fail checks](../tools/checks/README.md), which now number 40.

## Version 1.4.6 against version 1.4.5

Run on 30 December 2026, the same way: 1.4.5 twice, 1.4.6, Dark Reader and Chrome's built-in
mode in one run ([the data](evaluation-data/2026-12-30)).

**What 1.4.6 fixes.** In the Google Docs editor the document's title, the star, folder and
cloud icons beside it, and the File / Edit / View menus were dark on a dark page, and two
toolbar boxes stayed light. Google Docs draws many icons as a colour shown through a cut-out
(a mask), inside a box 9,996 pixels wide that is seen through an 18-pixel window. Night
Reader took those boxes for large dark blocks and kept everything lying over them "as
designed", which is dark text on what is now a dark page. From 1.4.6 a box that is only
painted through a mask, or that is seen through a small window, is treated as an icon. The
fault was read from a signed-in Google Docs page in Brave, then reproduced in the test
browser by adding one such icon next to the title of a public document. Three checks for it
were added to the [pass/fail checks](../tools/checks/README.md), which now number 43.

| Measure | Better is | 1.4.5 | 1.4.5, second run | 1.4.6 | Verdict |
|---|---|---|---|---|---|
| Live sites: light sites that ended dark (of 35) | higher | 27 | 30 | 29 | same |
| Live sites: sites flagged for a dark section turned light | lower | 4 | 3 | 4 | same |
| Live sites: text with 4.5 to 1 contrast or better, average site | higher | 0.880 | 0.888 | 0.887 | same |
| Live sites: same, middle site | higher | 0.930 | 0.930 | 0.930 | same |
| Live sites: text under 3 to 1 contrast, average site | lower | 0.047 | 0.040 | 0.040 | same |
| Live sites: sites where text got worse by 10 points or more | lower | 2 | 1 | 1 | same |
| Live sites: photo colour change, middle photo | lower | 3.4% | 3.4% | 3.4% | same |
| Live sites: photos changed by more than 15% | lower | 11 | 11 | 11 | same |
| Fixed tests: colour error on the colour chart (0 is exact) | lower | 17.2 | 17.2 | 17.2 | same |
| Fixed tests: brightness of an embedded frame (0 is black) | lower | 0.84 | 0.84 | 0.84 | same |
| Processor: seconds added per page, middle page | lower | 0.37 | 0.44 | 0.41 | same |
| Processor: seconds added per page, average | lower | 0.32 | 0.33 | 0.34 | same |
| Processor: script seconds added per page, average | lower | 0.33 | 0.33 | 0.31 | same |
| Processor: delay of the load event, middle page, ms | lower | 233 | 109 | 122 | same |
| Memory: MB added to the whole browser, middle page | lower | +74 | +68 | +75 | same |
| Memory: MB added to the page's JavaScript, middle page | lower | +0.8 | +0.7 | +0.8 | same |
| White flash: recorded pages that ended dark | higher | 11 | 11 | 11 | same |
| White flash: pages light for 0.05 s or more on the way to dark | lower | 1 | 1 | 1 | same |

No measure is worse, and none is better. The Google Docs editor is not among the 49 test
sites, which is why the earlier runs did not find the fault and why the fix does not show
in these totals. On the 12 recorded pages the two versions make the same choice for every
element. The three sites the
scorecard listed were looked at, and each is the page changing between loads: a promotion on
National Geographic that some loads show, a different frame of the opening video on Bonobos,
and no advert on one load of NPR.

**Google's own pages.** Nineteen of them were loaded signed out, in Chrome's engine with
1.4.5 and 1.4.6 and in Safari's engine (WebKit 26.6, on Linux) with the Safari script, and
every first screen was looked at.

| Pages | Chrome's engine, 1.4.6 | Safari's engine, Safari script 1.4.6 |
|---|---|---|
| Docs, Sheets, Slides (public files) | Title, menus and outline readable. Under 1.4.5 the title and menus of Sheets and Slides were dark on dark, and the outline in Docs. | Readable |
| Slides | Photos placed on a slide show as negatives, in 1.4.5 and 1.4.6 alike | The same |
| News, Translate, Play, Meet, the sign-in page, YouTube home | Dark and readable, photos the right way round | The same |
| Google home | Dark and readable | Dark and readable, with two blemishes: the small "G" at the top left shows as a coloured square, and the microphone and camera icons in the search box sit on white squares |
| Maps | The map is inverted with the page and shows dark | The map stays light |
| Flights | Dark and readable (1.4.5 load; the 1.4.6 load was turned away) | Dark and readable |
| Search, Finance, Scholar | Not tested: Google asked the test browser to prove it was human, which was not attempted | Not tested, same reason |
| YouTube, a video page | Right under 1.4.5, video the right way round. The 1.4.6 load was not tested: YouTube asked it to sign in to show it was not a bot | Not tested, same reason |
| Gmail, Calendar, Drive | Not tested: signed out they are only a sign-in or sales page | Not tested |

The Safari script is the same code run without a background process. It was run in the
WebKit engine on Linux, not in Safari on a Mac or an iPhone.

**A fault this run found, in every version so far.** nature.com now shows a cookie notice in
a pop-up dialog, dark blue with white text. Night Reader turns it pale blue with black text,
42% of the screen. Dark Reader and Chrome leave it dark. It is point 8 below.

## Where Night Reader loses

1. **Photo colours.** Night Reader darkens a page by passing all of it through one colour
   filter, then puts photos through the opposite filter so they aren't shown as negatives. The
   round trip isn't exact. On the colour chart below, a photo's white comes out at about 90%
   brightness, its black at about 11%, pure red as brick red and pure blue as dark navy.
   Everyday colours fare much better: sky blue, skin tones and foliage stay close. In 46 real
   photos the middle colour change was 2.9%. Dark Reader and Chrome don't touch photos at all.
   This is a limit of the design, not a bug that a patch removes.
2. **Embedded frames.** A comment box, payment form or code demo that a page embeds from
   another site is shown as that site designed it, so a light one stays light. Dark Reader and
   Chrome darken it. On MDN this is the white demo box in the middle of a dark page.
3. **White text on strong colours loses some contrast.** The same round trip applies to any
   block Night Reader keeps as designed, such as a coloured banner with white text. The white
   comes out slightly grey and a strong colour slightly paler, so the two are closer together.
   On TechCrunch's green this puts 26 points fewer text boxes over the 4.5 to 1 mark than the
   site as designed. On cdc.gov three menu labels over the blue banner measure 3.9 to 4.3 to
   1. The text is still read easily, but it is under the mark.
4. **A light flash on a dark page.** On National Geographic the screen was mostly light for
   0.25 seconds while the page loaded, before it settled dark (0.40 and 0.32 seconds under
   1.4.4 in the same run).
5. **Processor work and memory against Chrome.** Chrome recolours pages inside its own
   drawing code and adds close to nothing. Night Reader has to look at the page's elements
   with a script, which cost 0.39 seconds on the middle page, and it runs a small background
   process of its own, which is most of the memory it adds (74 MB on the middle page).
6. **apple.com.** The opening section, a product photo on a pale panel, stays light. It stays
   light under Dark Reader and Chrome too.
7. **One choice that depends on timing.** The small credit line over the map on Wikipedia's
   Seattle page is kept as designed on some loads and inverted with the page on others,
   depending on whether the map picture has arrived when the page is looked at. Over six
   loads each, 1.4.4 kept it twice and 1.4.5 four times.
8. **A dark pop-up dialog can turn light.** Found on 30 December on nature.com's cookie
   notice. Browsers draw such dialogs outside the page, so the page's colour filter never
   reaches them. Night Reader gives them a filter of their own, but when it then decides to
   keep a dark one as designed it applies the "undo" on top of nothing, which inverts it.
   Not fixed in 1.4.6.
9. **Photos on a Google Slides slide show as negatives**, and so will any picture a page
   draws itself instead of placing it as an ordinary image (Google Docs draws its pages this
   way too). Found on 30 December; in every version so far.

## Results in detail

### Does the page end up dark?

49 sites were loaded; 40 loaded in all six set-ups (the other 9 turned the test browser
away, two of them with a "prove you are human" check, which was not attempted). Of the 40,
34 are light by design and 6 are dark already.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Light sites that ended dark | 29 of 34 | 28 of 34 | 29 of 34 |
| Did not reach the mark | apple.com, developer.mozilla.org, aws.amazon.com, weather.gov, slack.com | apple.com, developer.mozilla.org, aws.amazon.com, weather.gov, notion.com, slack.com | apple.com, aws.amazon.com, weather.gov, microsoft.com, slack.com |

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
Spotify, TechCrunch, Booking.com). Netflix and Spotify came through untouched under Night
Reader and Dark Reader (Chrome changed 1.5% of Spotify). On the other four, each set-up
changed between 9% and 29% of the first screen. The per-site numbers are in the data; this
test doesn't judge whether those changes were right.

### Did anything dark turn light?

Dark mode should make almost nothing lighter except text. So for every site, the share of
the first screen that came out clearly lighter than on the plain page was measured, and every
site over 10% was looked at.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Sites over 10% | techcrunch.com (18%), wired.com (13%) | techcrunch.com (18%) | nationalgeographic.com (21%), techcrunch.com (18%) |
| Of those, a dark section really was turned light | none | none | none |

All of these are a different advert or promotion on that load. TechCrunch showed a dark
advert on the plain load and a blue one on every other load; Wired showed a different advert
each time; National Geographic showed a promotion on some loads and not on others. Under
1.4.4, in this same run, cdc.gov (45%) and kubernetes.io (22%) were over the mark and really
had a dark section turned light.

### Can you read the text?

For every piece of text on the first screen, the contrast between its lightest and darkest
pixels was measured. 4.5 to 1 is the accessibility mark for body text (WCAG AA).

| | No dark mode | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|---|
| Text at 4.5 to 1 or better, average site | 90.2% | 90.2% | 88.0% | 87.5% |
| Same, middle site | 94.9% | 92.9% | 95.0% | 94.9% |
| Text under 3 to 1, average site | 5.4% | 3.9% | 6.3% | 7.9% |
| Sites 10 or more points worse than the site as designed | | techcrunch.com (-26) | seattle.craigslist.org (-84), notion.com (-20), stripe.com (-18), apple.com (-16), theguardian.com (-12) | weather.gov (-85), arstechnica.com (-43), theguardian.com (-12), stripe.com (-12) |
| Sites 10 or more points better | | kubernetes.io (+23), stackoverflow.com (+11) | kubernetes.io (+28), stackoverflow.com (+16), cdc.gov (+15), react.dev (+14), news.ycombinator.com (+13) | kubernetes.io (+30), cdc.gov (+15), stackoverflow.com (+15), react.dev (+14) |

Night Reader has the best average and the fewest bad sites; Dark Reader and Chrome have a
better middle site and more sites they improve. The pattern: Night Reader's worst case is
mild, the other two each have a site where most text became unreadable. On cdc.gov Night
Reader is 8 points under the site as designed, where the other two are 15 over; that is
point 3 under "Where Night Reader loses".

### Do photos keep their colours?

**Real photos.** Every photo found at the same place and size in the plain run and the dark
run was compared pixel by pixel.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Photos compared | 46 | 46 | 45 |
| Colour change, middle photo | 2.9% | 0.1% | 0.0% |
| Photos changed by more than 5% | 12 | 6 | 6 |
| Photos changed by more than 15% | 6 | 5 | 4 |

Four or five photos change a lot in every set-up, including the two that leave photos
untouched, for reasons that aren't about photo colour: the site showed a different picture
on the next load, or the picture is partly see-through and shows the darkened page behind it
(bonobos.com, khanacademy.org, notion.com, microsoft.com). One of Night Reader's six is its
own doing: the pale backdrop picture on microsoft.com, which it darkens on purpose.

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

### What does it cost in processor time?

Twelve recorded pages, replayed byte for byte to each set-up three times. The figure is the
extra work on the page's main thread, the one that also handles scrolling, typing and clicks.

| Page | Elements | Plain page | Night Reader adds | Dark Reader adds | Chrome adds |
|---|---|---|---|---|---|
| Wikipedia, Seattle | 14,989 | 0.54 s | +0.71 | +0.68 | +0.04 |
| BBC News | 1,557 | 2.05 s | +0.76 | +0.56 | +0.31 |
| The Guardian | 5,121 | 0.88 s | +0.43 | +1.75 | +0.09 |
| ESPN | 4,298 | 1.98 s | +0.97 | +0.94 | +0.46 |
| GitHub, a repository | 2,734 | 0.99 s | +0.26 | +3.65 | +0.13 |
| MDN | 5,402 | 0.85 s | +0.36 | +0.08 | -0.06 |
| Stripe | 3,116 | 6.34 s | -0.13 | +3.00 | -0.01 |
| Stratechery | 2,300 | 0.94 s | +0.30 | +0.83 | +0.06 |
| National Geographic | 5,204 | 3.32 s | +0.65 | +1.26 | +0.17 |
| Bonobos | 3,273 | 3.79 s | +0.54 | +2.41 | +0.23 |
| AWS, Bedrock | 2,388 | 9.21 s | +0.13 | +2.12 | +0.46 |
| Apple | 1,947 | 0.69 s | +0.18 | +0.32 | -0.06 |
| **Middle page** | | | **+0.39** | **+1.10** | **+0.11** |
| **All 12 together** | | | **+5.2** | **+17.6** | **+1.8** |

The plain page itself varied by about 0.23 seconds from one run to the next, so a
difference smaller than that on a single page means nothing (the negative figures are that
variation). The totals are far enough apart to stand. Dark Reader's figure was lower than
Night Reader's on four pages: on Wikipedia, BBC News and ESPN by less than that variation,
and on MDN, which is also the page it left light.

Night Reader's and Chrome's figures are higher than in the 28 December run (0.30 and 0.01
seconds on the middle page then) and Dark Reader's is about the same (1.12 then). The same
1.4.4 build that measured 0.30 on 28 December measured 0.35 and 0.44 in this run, so the
difference between the two days is the run, not the version. This run had six browsers open
at once and that one four. The order of the set-ups is the same on both days.

Where the time goes, averaged over the pages: Night Reader's is almost all its own script
(0.34 of 0.43 seconds). Dark Reader's is mostly the browser working out styles again (0.64
of 1.47 seconds), plus 0.36 seconds of script.

Work an extension does in its own background process isn't in these figures. Night Reader
does some there: it downloads some of a page's images a second time to look at their pixels
([PRIVACY.md](../PRIVACY.md) says which, and under what limits).

### What does it cost in memory?

Measured on the same loads as the processor figures. "Whole browser" is everything the
browser holds with the one page open, every process it started, the extension's own
background process included.

| Page | Plain, whole browser | Night Reader adds | Dark Reader adds | Chrome adds |
|---|---|---|---|---|
| Wikipedia, Seattle | 296 MB | +78 | +112 | +5 |
| BBC News | 395 MB | +49 | +68 | -5 |
| The Guardian | 301 MB | +71 | +244 | +3 |
| ESPN | 471 MB | +127 | +158 | +92 |
| GitHub, a repository | 312 MB | +65 | +571 | +5 |
| MDN | 320 MB | +78 | +84 | +5 |
| Stripe | 482 MB | +76 | +321 | +0 |
| Stratechery | 364 MB | +56 | +142 | +2 |
| National Geographic | 506 MB | +66 | +166 | +4 |
| Bonobos | 434 MB | +97 | +179 | +8 |
| AWS, Bedrock | 531 MB | +43 | +239 | +9 |
| Apple | 300 MB | +78 | +131 | +8 |
| **Middle page** | **380 MB** | **+74** | **+162** | **+5** |

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Added to the page's JavaScript memory, middle page | +0.7 MB | +5.8 MB | 0.0 MB |
| Same, the page where it was most | +3.0 MB | +27.1 MB | +2.8 MB |
| Added to the browser with only an empty tab open (plain: 157 MB) | +19 MB | +54 MB | +8 MB |

Where Night Reader's memory goes was measured separately on two of the pages, one browser
at a time. On The Guardian it added 52 MB: 38 MB was its own background process, 16 MB was
the browser's drawing process, and the page's own process was 3 MB smaller. On Apple it
added 56 MB: 39 MB its background process, 8 MB the drawing process, 9 MB the page's own
process. Dark Reader added 259 MB on The Guardian, 200 MB of it in the page's own process,
and 80 MB on Apple.

So most of Night Reader's memory is its background process. Chrome's documentation says it
[stops an extension's background process after 30 seconds without
activity](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle#:~:text=After%2030%20seconds%20of%20inactivity)
and starts it again when needed. This test could not observe that, because the test tools
keep such processes awake, so the figures above are for the time it is running.

### White flash

The same recorded pages, each opened from an all-black page while the screen was filmed. A
frame counts as light when at least half of it is bright.

| | Night Reader | Dark Reader | Chrome built-in |
|---|---|---|---|
| Pages that ended dark | 11 of 12 | 10 of 12 | 11 of 12 |
| Of those, light for 0.05 s or more on the way | 1 (National Geographic, 0.25 s) | 3 (Wikipedia 0.25 s, BBC News 0.25 s, ESPN 0.22 s) | 0 |

Night Reader's one case is point 4 under "Where Night Reader loses". The page that did not
end dark is apple.com for all three, and MDN as well for Dark Reader.

## How each number was produced

All of it runs from [tools/eval](../tools/eval), on one machine (Linux, two processor cores, no
graphics card), in Chrome for Testing 159.0.8154.112 driven by Playwright. Each set-up gets
its own browser with an empty profile. For the live sites and for the processor and memory
figures, all six browsers are open for the whole run:

| Set-up | What it is |
|---|---|
| No dark mode | Plain browser. Every other set-up is compared with this one. |
| Night Reader | Version 1.4.5, this repository, as it installs. |
| Night Reader 1.4.4, twice | The version before, as two separate set-ups, for the comparison between versions. |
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

**Memory.** On the same replayed loads, after the processor figure is taken: the memory of
every process the browser started (the proportional resident size, which shares out memory
that several processes use between them), and the page's JavaScript memory after a forced
clean-up. The middle of the three repeats is used, minus the same for the plain page.

**White flash.** The same recorded pages, each opened from an all-black page while the screen is
filmed. The number is how long the screen showed a mostly light picture before the page settled.

**Version against version.** [scorecard.py](../tools/eval/scorecard.py) reads all of the above
for the two 1.4.4 set-ups and the 1.4.5 one. [decisions.mjs](../tools/eval/decisions.mjs)
replays the recorded pages to both versions and lists every element they treat differently.

Two things were changed in the scripts for this run. They now stop each site's background
worker when its page is closed: the test tools otherwise keep those alive, and in a first
attempt at this run they piled up until the machine ran out of memory at the last site. That
attempt's numbers are not used here.

## What this does not tell you

- **One machine, one run.** Timings and memory will differ on a laptop. The order of the
  set-ups is what carries over, and only where the gap is larger than the run-to-run variation
  given above.
- **First screen only.** Nothing below the first screen was scored, and no menus were opened
  or forms filled in.
- **Signed-out pages only.** Mail, documents, banking and anything else behind a sign-in
  wasn't tested.
- **Scrolling smoothness isn't measured.** The test machine has no graphics card, so its
  numbers would say nothing about a real screen. A page-wide colour filter, which is how
  Night Reader works, is extra work for the graphics card on every frame.
- **Memory on a machine with a graphics card isn't measured** either. The drawing process's
  share could be larger or smaller there.
- **Chrome on Linux only.** Not Safari, Firefox, Brave, Windows or macOS.
- **Dark Reader at its defaults.** It has other modes and many settings that would change
  both its results and its cost.
- **The sites were picked by Night Reader's author**, and Night Reader was tuned on some of
  them: the fixes in 1.4.5 came from misses found on kubernetes.io, cdc.gov and weather.gov
  in the previous run of this same test, and three earlier fixes from apple.com, weather.gov
  and microsoft.com. A fresh set of sites would be a harder test.
- **Sites change on every load.** Each set-up saw a slightly different page (other adverts,
  other lead stories), so a single site's numbers carry some noise.

## Run it yourself

[tools/eval/README.md](../tools/eval/README.md) has the commands. The recordings and
screenshots a run produces are full copies of other people's pages, so they are not in this
repository; the numbers taken from them are, in
[evaluation-data/2026-12-29](evaluation-data/2026-12-29).
