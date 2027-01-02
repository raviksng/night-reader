# How Night Reader is kept from getting worse

A change that fixes one page can break another, and a dark mode has many ways to be worse:
less readable, slower, heavier, wrong colours, a white flash. So no build is released on the
strength of "the page I was fixing looks right now". Every build goes through three layers,
and the last one compares it with the build people already have.

## The three layers

| Layer | Question it answers | How | Command |
|---|---|---|---|
| 1. Pass/fail checks | Does everything that worked still work? | 344 checks on pages made for the purpose, served from the same computer, so the answer never depends on a website. Covers behaviour, page layouts that were broken once, and safety. | `node tools/checks/run.mjs` |
| 2. Decision comparison | What exactly does the new build do differently? | The same 12 recorded pages are replayed to the old build and the new build, and every choice the extension makes for every element (keep as designed, invert, treat as a logo) is compared. Each build is run twice, so differences that also appear between two runs of the same build are set aside as noise. Every remaining difference is looked at by eye. | `node tools/eval/decisions.mjs` |
| 3. Scorecard | Is the new build better, the same or worse on each measure? | Old build, old build again, new build, Dark Reader and Chrome's built-in dark mode, all in one run: 49 live sites, the fixed colour and frame tests, processor time, memory and white flash. | `python3 tools/eval/scorecard.py` (see [tools/eval](../tools/eval/README.md)) |

Between releases, `node tools/eval/speed.mjs <released build> .` is a quick guard against getting
slower: it times both builds on one long page made for the purpose and fails above 1.35 times.

## What the scorecard measures

| Area | Measure | Better is |
|---|---|---|
| Live sites | Light sites that ended dark | higher |
| Live sites | Sites where a dark section turned light | lower |
| Live sites | Text with 4.5:1 contrast or better (mean and median site) | higher |
| Live sites | Text under 3:1 contrast | lower |
| Live sites | Sites where text got worse by 10 points or more against the site as designed | lower |
| Live sites | Photo colour change (median photo, and photos changed by more than 15%) | lower |
| Fixed tests | Colour error on a colour chart shown as a photo | lower |
| Fixed tests | Brightness of a page embedded from another site | lower |
| Processor | Main-thread seconds added per page (median and mean), script seconds, delay of the load event | lower |
| Memory | MB added to the whole browser, and to the page's JavaScript | lower |
| White flash | Recorded pages that ended dark | higher |
| White flash | Pages that were light for 50 ms or more on the way to dark | lower |

Contrast 4.5:1 is the WCAG AA mark for body text, the usual accessibility standard. The
main thread is the part of the browser that runs a page's scripts and layout; time spent
there is time the page cannot respond.

## The rule

1. All pass/fail checks pass on the new build.
2. Every decision the new build makes differently on the recorded pages has been looked at
   and is either wanted or has no visible effect.
3. The scorecard shows no measure as worse. A measure is worse only when it moved in the
   wrong direction by more than twice the difference between the two runs of the old build,
   and by more than the floor set for that measure. If a measure is worse, the build is not
   released until it is fixed, or the reason for accepting it is written in
   [EVALUATION.md](EVALUATION.md).
4. Every site the scorecard lists under "sites to look at" has been looked at.
5. The files in the package that is uploaded are byte for byte the files that were tested.

## When a page is reported broken

1. Make a small page that shows the same fault and add it to `tools/checks/run.mjs`.
2. Confirm the new check fails on the current build.
3. Fix the extension, then go through the three layers above.

The check stays in the suite, so the same fault cannot return unnoticed.

## What these tests do not cover

- Real Safari, Firefox and phones. The checks run in Chromium on Linux. The Safari script is
  only started in Chromium to catch errors.
- Pages behind a sign-in (mail, documents, banking). The test browser is never signed in to
  anything.
- Sites that turn the test browser away. They are listed in the evaluation, not hidden.
- Timings on your machine. One machine and one run give an order between the set-ups, not
  exact figures for another computer.
