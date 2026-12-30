# Pass/fail checks

One command that says whether a build of Night Reader still does what it must:

```bash
cd tools && npm install && npx playwright install chromium   # once
node tools/checks/run.mjs            # checks this repository
node tools/checks/run.mjs <folder>   # checks any other unpacked build
```

It prints one line per check and ends with a count. The exit status is 0 when every check
passes and 1 otherwise, so a release script can stop on a failure.

Every check uses pages and pictures made for the purpose (`fixtures/`, drawn by a script, not
taken from any website) and served from the same computer. The answers therefore do not
change from day to day the way a live website does.

| Group | What is checked |
|---|---|
| Addresses | 38 cases for which picture addresses the extension may fetch. Addresses on your own computer or network are refused for a public page. |
| Behaviour | A light page goes dark; a dark header, a black logo and a photo each come out right; "off for this site" and the toolbar switch work and are remembered; a page that is already dark is left alone; the remembered list stops at 500 sites; no script errors. |
| Pages | An open menu stays on top; a headline over a photo stays on top and keeps its colours; a pale backdrop picture goes dark; a dark band with a faint pattern stays dark; a white icon button inside a dark band is darkened; a title banner with dark lettering turns light and one with white lettering is left alone; a see-through header laid over a banner from elsewhere in the page keeps its colours, while one with its own background, or one over a pale backdrop, does not; an icon drawn through a mask, or cut from a wide strip of icons, is not taken for a dark block, and the title and menus beside it turn light; a carousel slide that appears later keeps its dark shading. |
| Safety | The extension's own picture request carries no cookie, no referrer and no origin; a plain photo is not downloaded twice; a public page cannot make it fetch from this computer; redirects are not followed; a picture that never ends is abandoned; a site visited in a private window is not written to storage. |
| Safari script | The generated Safari script starts in a plain browser and makes the same choices on the basic pages. (It is run in Chromium. Safari itself is not tested here.) |

## Adding a check

When a page is reported broken, first make a small page that shows the same fault, add it to
`PAGES` in `run.mjs` with a `check(...)` line, and confirm the check fails on the current
build. Then fix the extension. The check stays, so the fault cannot come back unnoticed.
The checks for the dark patterned band, the title banner, the later carousel slide and the
header laid over a banner were added this way in version 1.4.5: each fails on 1.4.4 and
passes on 1.4.5. The three checks for icons drawn the way Google Docs draws them were added
in 1.4.6, after its title and menus were found dark on dark.

These checks answer "does it still work". Whether a build is better or worse than the last
one on real websites is a different question, answered by the scripts in
[`tools/eval`](../eval/README.md). [docs/TESTING.md](../../docs/TESTING.md) describes how the
two are used together before a release.
