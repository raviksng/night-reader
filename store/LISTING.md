# Chrome Web Store submission (Night Reader)

Everything the Chrome Web Store developer dashboard asks for, ready to paste. One listing
covers both Chrome and Brave: Brave installs from the Chrome Web Store.

## Before you start (you do these)
1. Choose the Google account that will own the listing. The store's own rules make this a
   one-time choice ([Register your developer account](https://developer.chrome.com/docs/webstore/register)):
   - The account's email address can never be changed afterwards.
   - Google suggests an account used only for publishing, separate from your personal one.
   - Review results and policy notices are sent to that account's address, so it has to be an
     inbox you read.
2. Turn on [2-Step Verification](https://myaccount.google.com/security/signinoptions/two-step-verification/enroll-welcome)
   for that account. The store [requires it](https://developer.chrome.com/docs/webstore/program-policies/two-step-verification)
   before an extension can be published or updated.
3. Register at https://chrome.google.com/webstore/devconsole while signed in to that account:
   accept the developer agreement and pay US$5 once.
4. On the dashboard's **Account** page ([Set up your developer account](https://developer.chrome.com/docs/webstore/set-up-account)):
   - Set a **publisher name**. It is shown as "Offered by" on the listing.
   - Click **Add email**, enter the contact address, then **Verify email** and open the link the
     store sends. **That contact address appears publicly on the listing**, and the store won't
     publish until it is verified.
   - When it asks whether you are a trader (EU rules), answer **non-trader**: Night Reader is
     free, with no ads or sales.
   - A new publisher account can have two published extensions. Night Reader uses one of the two.
5. Make sure the privacy policy on the `main` branch is the current one before you submit: the
   listing links to it, and reviewers read it against what the extension does.
6. Build the upload file: `node tools/build.mjs` → `dist/night-reader-webstore.zip`.
   The GitHub release also has it attached.

## Package
Upload `dist/night-reader-webstore.zip` (manifest.json sits at the zip's root, as the store requires).

## Store listing tab
**Description** (paste as is):

> Night Reader turns any webpage dark: a warm charcoal background with soft off-white text. White pages stop glaring at you at night, and you don't need each site to offer its own dark theme.
>
> What makes it different
> • Photos, video and maps stay the right way round instead of turning into negatives. Only the page around them goes dark.
> • Sites that already have a dark design (YouTube, Netflix, GitHub in dark mode and so on) are spotted and left alone.
> • Dark headers and footers stay dark, and white headlines over photos stay white, to keep text from ending up dark-on-dark.
> • Black logos on transparent backgrounds are kept visible.
> • Works inside popups, dialogs and web components too.
>
> How to use it
> • Click the moon in the toolbar to turn dark mode on or off everywhere (orange moon = on).
> • Or press Option+Shift+D (Alt+Shift+D on Windows).
> • Right-click the moon → "Turn off / on for this site" to skip a site you'd rather see as designed.
>
> Private by design
> No accounts, no tracking, no analytics, no data collected. Settings stay on your device. Open source: https://github.com/raviksng/night-reader
>
> The same code also runs in Safari on iPhone, iPad and Mac. Instructions are on the GitHub page.

- **Category:** Accessibility. If the dashboard doesn't list it, choose the closest match (e.g. Tools).
- **Language:** English
- **Store icon:** `icons/on-128.png`
- **Screenshots (1280×800):** `store/slide-before-after.png`, `store/slide-controls.png`
- **Small promo tile (440×280):** `store/tile-small.png`
- Not uploaded: `store/slide-photo.png` and `store/tile-marquee.png` (optional). Both still say photos keep their real colours, which the colour chart in docs/EVALUATION.md contradicts. Reword them before adding them to the listing.
- **Homepage URL:** https://github.com/raviksng/night-reader
- **Support URL:** https://github.com/raviksng/night-reader/issues

## Privacy practices tab
**Single purpose:**
> Night Reader makes webpages dark so they're comfortable to read: it recolours pages to a charcoal background with off-white text while keeping photos and video the right way round.

**Permission justifications:**
- **storage:** Remembers on the device whether dark mode is on, which sites the user turned it off for, and which sites are already dark (so they don't flash). Nothing is synced or sent anywhere.
- **contextMenus:** Adds "Turn off / on for this site" to the toolbar button's right-click menu.
- **Host permission (all sites):** The extension has to run on every page the user visits to make it dark. To keep logos and text over pictures readable, it also re-downloads some images the page already shows (logo-sized images, background pictures other than JPEGs, and large pictures with text laid over them or reaching across most of the window), without cookies, to check their pixels. Those downloads are limited to 4 MB and 8 seconds each, follow no redirects, and are never made to addresses on the user's own computer or private network on behalf of a public page. No page content or personal data is read for any other purpose, stored or sent anywhere.

**Are you using remote code?** No, I am not using remote code. All JavaScript is in the package.

**Data usage:** tick none of the data types, then tick all three certifications. (Night Reader sends
nothing off the device. The two site lists it keeps on the device are described in the privacy policy,
which is where the store's user-data rules ask for locally stored data to be explained.)
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://github.com/raviksng/night-reader/blob/main/PRIVACY.md

## Distribution tab
Free, Public, all regions.

## Test instructions tab
Leave empty: there is no sign-in and nothing to set up. Optional note for the reviewer:
> No account needed. Install, open any light-coloured website and it turns dark. Click the toolbar moon to switch it off and on.

## After you submit
A new publisher and an extension that runs on all sites both get a closer review. Google says
most reviews finish within a few days and some take a few weeks; if it has been pending more
than three weeks, contact developer support from the dashboard. The dashboard emails only
rejections by default: turn on the "published" notification on the Account page.
Once it's approved, add the store link to the top of README.md.

## Updating later
Bump `version` in manifest.json, run `node tools/build.mjs`, then upload the new
`dist/night-reader-webstore.zip` under Package → Upload new package.
