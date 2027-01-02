# The website survey

Does Night Reader work on the 10,000 most visited websites? This folder answers it, starting
with the US. `sites-us.txt` lists 9,607 addresses, most visited first (Chrome UX Report,
November 2026, ordered with the Tranco list; adult and betting sites and nytimes.com left out).
imgsrc.ru, where strangers keep photo albums, is left out since 2 January 2027 (marked `adult` in `results.jsonl`, its pages removed there).

## How a site is judged
`run.mjs` opens the site's first page twice, as designed and with Night Reader, and goes down both from top to
bottom, one window after another (at most 12). `measure.py` compares the two pictures of each window. A site fails when:
- a picture is shown as a negative (drawings that are SVG files, and black lettering on nothing, are turned on purpose and don't count);
- words that could be read can't be seen any more, even if it is one word;
- the page stays light (photos and embedded ads keep their own look, but a window that is
  mostly bright pictures fails too);
- the ground that the page's words are read on is only dimmed to a light grey (a white picture behind the page, shown at
  three quarters of its brightness). Counted since the third version of the judge, later on 2 January 2027: of ten passing
  pages of batch 1 looked at by eye, two were like that (montebellousd.instructure.com, unemployment.cmt.ohio.gov);
- a dark part turned light;
- text became harder to read, or went missing.

If the judge itself fails on a window, the page counts as not tested. (Until 2 January 2027 it counted as a pass.) Before every round
it is tried on seven made-up cases (`measure.py --selftest`), and nothing is tested if it misses one.

A fail has to show up in two separate tries: the same picture, the same words, or the same kind of fault in the same place.

A drawing in one or two plain colours on a ground of one colour (a row of blue dots, a green grid) may go dark with the page, as an SVG file does: it is
no negative. Counted that way since batch 2 (2 January 2027), where 4 of the first 15 failing pages were such drawings on fluency.amplify.com, fine to look at.
Batch 1 was judged anew from its kept pictures with that rule, first try and after fixing, and no page came out differently; batch 2's first try was done again.

**Only a test of the whole first page and up to three pages behind it counts as a pass** (`pages` in results.jsonl); every one of them has to pass. Until 2 January 2027 only the first window was looked
at, and the first two faults of this list weren't looked for at all. Ravi found both on www.apple.com, which had "passed" more than twenty
times: its AirPods and its card, two windows down, were negatives, and the words of a tab had vanished on /mac. Those older passes
are kept in results.jsonl but are no passes: `tracker.py` lists them as "first screen only", and `--mode new` tests them again.
In the first 92 sites tested that way the two pages were lined up by all the words on them, those of a menu fixed to the window too, so one page
could stand at its top while the other had gone down. Six sites passed once that was put right, on the same build, and are not counted as
fixed: messages.google.com, apps.apple.com, www.linkedin.com, www.pinterest.com, www.dropbox.com and shopify.com.

Not covered still: pages behind a sign-in, what opens on a click, and other window sizes than 1366 by 900. And two kinds of picture are not compared one
by one, only by how light or dark their window comes out: those inside web components, and photos that a style sheet sets behind a block.

Sites that ask for proof of being human, refuse, or
show nothing are "could not test". So is a site that ends on Chrome's own "This page isn't
working" (until 31 December 2026 that was judged as if it were the site: login.ny.gov). Nobody signs in, so pages behind a sign-in are not covered.

Words nobody can see don't count: cut off by a closed menu, lying under something solid, or behind
a popup's dimming. If the same words could be seen on the page as designed, they do count, because
then Night Reader hid them. (Until 31 December 2026 some of these were counted. Ten sites passed
for that correction alone, on the same build, and are not counted as fixed: wordunscrambler.me,
dashboard.mailerlite.com, rivian.com, mtb.com, my.equifax.com, signin.my.equifax.com, ufc.com,
tasteofhome.com, tastingtable.com, arcteryx.com. Since 1 January 2027 the same goes for dimming
that `<body>` draws itself: www.splashlearn.com and play.splashlearn.com passed for that alone, also
on the same build, and are not counted as fixed. And since later that day such words count only if fewer
copies of them can be seen with Night Reader than without: a button that rolls to a second copy of its words
has that copy hidden all along. Fourteen sites passed for
that alone, on the same build, and are not counted as fixed: buschgardens.com, www.raymourflanigan.com, pacer.psc.uscourts.gov,
www.onet.pl, www.cms.gov, www.penguinrandomhouse.com, business.officedepot.com, www.fox10phoenix.com,
www.physicsclassroom.com, flingpals.com, bangtender.com, meltingme.com, spicywives.com and www.onepay.com. Of these, only
www.onepay.com had a real fault that was fixed the same day: the words of its menu had vanished.)

**The pass rate** is the sites proven to work, on their whole first page, out of every site checked that way or that could not be tested. A site that could not be
tested is not a pass. The share of only the sites that could be tested is given beside it and
always named as such.

## Files
- `results.jsonl`: every test, one line each. It only grows; the last line for a site counts.
- `run.mjs`: the test. `new` means never tested with its inner pages. `--mode new | fails | recheck | retry`, `--minutes N`, `--limit N`, `--workers N`, `--only host,host`
- `report.py`: lists the fails and puts their pictures side by side in `/tmp/night-reader-survey/report`
- `tracker.py`: prints the totals and writes `page/data.json` for the tracker page

## Set up
    ln -s /opt/npm-tools/node_modules tools/node_modules   # if that folder exists
    cd tools && npm install && npx playwright install chromium   # otherwise
    pip install --break-system-packages pillow numpy        # if they are missing

## A round
1. `node tools/survey/run.mjs --mode new --minutes 40` in the background. Use one worker per
   processor and run nothing heavy beside it: an overloaded machine gives false fails.
2. `python3 tools/survey/report.py`, then look at every picture. (Read the list of names first: an adult or dating
   site that isn't in the script's UNSEEN yet goes in there before its picture is opened.) Real faults: something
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

## Known, still open
Found by the first tests of whole pages (2 January 2027), not fixed yet:
- messages.google.com and business.google.com: films on a nearly white ground stay glaring further down the page. They come from another
  site, and the browser doesn't let the page, or Night Reader, look at their pictures. (White films from the page's own site are dimmed.)
- play.google.com shows its games in another order at every visit, so it may fail for that. The "Install" button on a pink event card, dark letters
  on a see-through grey, goes from 6.2:1 to 3.3:1. (The dark words on those cards turn light since 2 January 2027.)
- zoom.us: its opening section, a gradient from black to white drawn by ::before, came out as a negative in the survey on 2 January 2027 (www.zoom.com/it too), but was right when
  the page was opened by itself. It opens in two ways, by lot. Cause not found. Its menu, dark on dark after scrolling, is fixed.
- tv.youtube.com, a page that begins black: its white sections further down stay white, as a page that looks dark is left alone. Taking such a page for a light one
  was tried on 2 January 2027 and taken out again: on /learn/nflsundayticket/ the dark layer over the opening photo turned into a white haze.
- kdp.amazon.com and its inner pages: dark words on white banners that seem to be pictures turn light with the page while the banner stays white, so they can't be seen ("Make more money and
  reach more readers"). On its first page every word can be read; the teal links lose some contrast.
- www.microsoft.com/en-us/store/b/sale: the word "New" on a white label over a product's picture can't be seen on one of its cards.
- business.google.com/es-all/business-profile/: words on a white card, on a yellow block that goes dark, turn light while the card stays white.
- workspace.google.com/integrations/ (also linked from meet.google.com): the two pictures called negatives are a false alarm, blue and green logos on nothing that keep their
  colours on charcoal. Beside them the dark letters of a logo with a coloured emblem (AODOCS) can't be seen: with four tenths of it dark it is no black logo, and only wide banners are
  asked for that.
- workspace.google.com/ai/business-transformation/ begins black and has white sections further down, which stay white (see tv.youtube.com).
- www.android.com/auto/ opens with a photo of a bright sky over nearly the whole window. It is dimmed, and still too bright for the test.

Found in batch 1 (2 January 2027, 119 pages of 41 sites drawn by lot), not fixed:
- Light pictures under the page's words are only taken down by a quarter, so a third or more of the window stays light grey: the product tiles of
  www.apple.com's first page, the opening picture of word.cloud.microsoft/create/en/document-editor/, the scanned sheet on www.gradescope.com, the
  banners of tires.costco.com. Each holds a thing or a photo as well as its white, so turned with the page that would come out as a negative.
  (A picture that is white and nothing else goes dark since 2 January 2027: montebellousd.instructure.com, unemployment.cmt.ohio.gov.)
- Windows filled by small light pictures stay bright: product photos on white (oldnavy.gap.com, www.shop.starbucks.com) and previews of
  documents (word.cloud.microsoft).
- www.threads.com and its inner pages: grey words behind the dimming of its sign-in popup are at 1.6:1 as designed and come out at 1.4:1
  ("© 2027", "Consumer Health Privacy Policy"). Nothing on the popup itself is hard to read.
- submit.jotform.com/ai/chatbot-for-wordpress/: its headline, beside a photo that a ::before draws from a third of the way across, can be read
  since 2 January 2027, but the ends of the lines that reach onto the photo are faint (as on west.ultrahhc.com, below).
- www.hudl.com: white sections further down a page that begins dark stay white (as on tv.youtube.com, above).
- www.archives.gov: its foot, on a ground that runs from pale blue down to navy, stays dark since 2 January 2027; the round icons there, white
  as designed, turn with the page and are faint on charcoal.
- mtsac.instructure.com (passes): the photo behind its sign-in card is gone. The test doesn't look for a photo that is missing.
- False alarms seen in batch 1, 3 of 22 failing pages: a site that sends the two browsers different pages (www.youtube.com/channel_memberships
  sent one to a sign-in, store.playstation.com showed one an error notice; music.amazon.com has two designs and hands them out by lot) and a
  header that comes and goes on scrolling (www.shop.starbucks.com/pages/blog).

Found in batch 2 (2 January 2027, 120 pages of 44 sites), not fixed:
- od.bkc.psu.edu: a washed-out photo of pencils behind its whole sign-in page is only dimmed, and the page stays light grey. Its middle is white,
  but the pencils along its foot are a photo, and would come out as a negative.
- tires.costco.com/Bridgestone_tires, photo.walgreens.com/store/mugs-and-drinkware, athleta.gap.com/browse/sale/all-sale and a product page
  of www.aloyoga.com: banners and product photos on white, as in batch 1.
- bit.ly: the picture of its own app, light as designed, is taken for a drawing on white and goes dark with the page. Every word in it can be read.
- athleta.gap.com (passes): its sign-up popup stays light. The page behind the popup's dimming counts as dark already, so the test doesn't ask.
- www.alaskaair.com (passes) showed a check for being human ("Enter the characters seen in the image") and was judged as a page: such a check
  isn't recognised by its words yet.
- False alarms, 3 of 11 failing pages: the dotted decorations of garlandisd.net, in one pale colour, go dark with the page as they are meant to;
  a card lying over them keeps the test from seeing that they are drawings.

Found in batch 3 (2 January 2027, 115 pages of 41 sites), not fixed:
- Words that lose contrast without anything going wrong around them: small ones on a dark panel that is kept (byu.instructure.com's sign-in, floridalottery.com's
  green foot: every colour loses a little to the softer white), dark ones over a bright photo that is dimmed (store.taylorswift.com's menu, as before), and grey
  ones on a see-through light card over a photo, which goes mid-grey (app.typingagent.com's sign-in, as on www.theweathernetwork.com).
- Light pictures under the page's words, only dimmed: the opening section of easyhomescreen.com, a quotation's card on www.clever.com (2 pages), the empty
  wish list of store.taylorswift.com. Product photos on white: www.tomsguide.com.
- slack.com: a picture of its own app is taken for a drawing on white and goes dark with the page, as on bit.ly.
- southingtonschools.instructure.com (passes): the district's name at the foot of its sign-in, dark lettering in a large picture, can't be seen on the dark
  page. (A smaller one, three and a half times as wide as tall, turns light since 2 January 2027: ogdensd.instructure.com.)
- False alarm, 1 of 15 failing pages: tenor.com's moving pictures come in another order at every visit.

Found in batch 4 (2 January 2027, 123 pages of 48 sites), not fixed:
- apps.microsoft.com: the heading "Creativity apps" can't be seen, and in the bar at its top the name "Microsoft" beside the coloured squares is dark on dark.
- wayground.com/solutions/wayground-official-library and www.thepioneerwoman.com's newsletter page: light pictures under the page's words, only dimmed.
- canvas.duke.edu (passes): the name "Duke" at the head of the page, white lettering in a picture on dark blue, can't be seen.
- marketplace.secondlife.com: words harder to read on its list of goods. Its pictures were not looked at, as goods for adults are among them.
- False alarms, 8 of 13 failing pages, more than in any batch before: on www.airtable.com (4 pages) a cookie notice fixed to the foot of the window hides
  the words behind it in one of the two pictures, as the pages were a few lines apart; www.zoho.com's pages (3) grow as they are scrolled, so the two
  pictures show different parts; yandex.com/images shows other pictures at every visit. The test should leave out words under a layer fixed to the window
  and be sure that both pictures show the same part; not done yet.

Found by the scheduled task in the 88 most visited sites it tested with their inner pages (2 January 2027, 09:25 to 11:00 UTC), not fixed:
- www.nbcnews.com/philadelphia: its opening photo loses the navy tint over it, and the white words on it can't be read. The tint is the see-through colour of the
  section (rgba(16,32,57,.67)), and the photo lies behind it with z-index -1. Kept with a filter, the section becomes a layer of its own, and the photo is painted in front
  of that colour. So the section can't have the filter when it holds a picture like that: its colour has to give way like a popup's dimming (`scrim`).
- www.nbcnews.com, on every page with a film near its top: the navy menu that sticks to the top turns light blue once the page is scrolled, while its white words stay white. Cause not found yet.
- www.playstation.com: dark words on a light photo, over a white glow that fades out (round, not straight): the glow goes dark and the words stay dark.
  `paleAt` knows straight gradients only.
- www.cbsnews.com/live/: the covers of its other channels come out lighter than designed. Likely, not proven: the page darkens them with a filter of its own, which Night Reader's replaces.
- duckduckgo.com/updates: a picture of its own app, taken for a drawing on white, goes dark with the page, as on bit.ly.
- support.microsoft.com (a help page on PowerPoint): large white pictures of screens, as in batch 1.
- www.snapchat.com/local/...: a map made of picture tiles stays light (see bustime.mta.info below).
- www.dailymotion.com/video/...: a picture written into the page itself is called a negative; nothing on the page looks wrong.
- discord.com/blog: the white name at the top left comes out black. It is four drawings laid over each other.
- photos3.walmart.com (passes): the white magnifying glass on its round search button can't be seen, in a search field that goes dark in the blue head of the page.
- False alarms: archive.org (the light pictures on its cards are inside web components, which the test doesn't know as pictures, so it takes them for the page), a drawing on
  www.linkedin.com/products/... (an SVG file whose address doesn't say so), www.eventbrite.com (its words take turns fading out).
- gemini.google.com and login.yahoo.com passed on a second test without a fix made for them, so they may fail again: the first shows other pictures, the second another
  advertisement at every visit. www.tumblr.com was tested on blogs of single people first, and failed on them (a dark part turned light); such pages are left out
  now, and on its own pages it passes.

Found in batch 5 (2 January 2027, 119 pages of 40 sites), none of it looked into or fixed yet:
- us.store.bambulab.com: the name of a product on its card can't be seen ("P3C Combo"). www.fox.com/privacy-policy/: words of a paragraph can't be seen.
- wfadvisors.wellsfargo.com (research reports): a row of light cards stays light. guard.io: words harder to read on its cards.
- edd.ca.gov: a dark blue picture behind white figures comes out lighter; on one of its inner pages a table embedded from another site stays light.
- www.fox.com and identity.hudl.com: white panels on a page that is dark by design stay white (see tv.youtube.com above).
- www.usa.gov (2 pages) and www.ynet.co.il/plus: words on a see-through card over a photo, and over a bright picture that is dimmed, lose contrast.
- False alarms, 4 of 15 failing pages: cursor.com and guard.io/faq (the two pictures show different parts of the page), www.coursera.org/degrees (two designs),
  aws.amazon.com/data/context/ (the names of firms in coloured lettering turn light with the page, as they are meant to).

Found by the scheduled task in 72 more sites, the most visited ones not tested with their inner pages yet (2 January 2027, 12:25 to 13:20 UTC), not fixed:
- www.hulu.com: in about half of the visits of a survey round its wall of posters lies over the headline, the prices and the buttons, and they can't be seen at all. Cause proven: when the layer that
  holds the posters is looked at, its picture hasn't come yet, so it is an empty layer, and it is raised in front of what comes after it (`keepPlacedAbove`). **The fix is ready in `ready.patch`**,
  not in the build yet: see `HANDOFF.md`. With it the headline was in front in 8 loads of 8. The site still fails then, for words that are harder to read on its second and third window (not looked into).
- www.usps.com/250/: black words on a blue picture that is fixed to the window and dimmed. They stay dark there since 2 January 2027 (before, they turned light and those on its pale left edge couldn't be
  read), and still lose contrast all over.
- gemini.google.com/image: the word "Gemini" at the top left, black on a white column, can't be seen: the block around it is kept as designed while the column goes dark. So with the build before as well. (It passed on the last test, and may fail again.)
- www.ixl.com/social-studies: its heading and the two lines under it, on a pale sky, can hardly be read. The sky is a picture one can partly see through, over a pale green layer: the layer goes
  dark, the picture is only dimmed, and what comes out is a mid green on which neither dark nor light words stand out. The picture would have to go dark with its layer, or the layer stay.
- Light pictures under the page's words, only dimmed (as in batch 1): www.att.com and its offers, www.xbox.com/en-us/xbox-on-mobile, ring.com (2 pages), kinnser.net's sign-in, secure.therapservices.net.
  Light pictures that fill the window: huggingface.co/enterprise (pictures of its own app), www.google.com.hk/services/ (a film).
- www.costco.com/optical.html: a banner drawn as one picture, with its words in it, goes dark with the page, and so the glasses on it are a negative. Its words can be read.
- www.deviantart.com, a page that is dark by design and left as it is: the white drawings of a lesson on drawing.
- www.airbnb.com: counted as harder to read on its second window; nothing seen there by eye.
- False alarms: words behind a cookie notice fixed to the window, in one of the two pictures only, as the pages were some lines apart (www.ikea.com, 3 pages, www.att.com, 2 pages); pages that show something
  else at every visit (www.primevideo.com, www.polybuzz.ai, www.zearn.org's sign-in); the two pictures show different parts (www.homedepot.com/rebate-center/); logos on nothing, and soft white clouds on a
  blue page, that keep their colours on charcoal (www.typing.com, 3 pages, www.starfall.com, 2 pages).

Found on 1 and 2 January 2027 with their cause, not fixed yet (each needs a check of its own first):
- www.purplewave.com: brown words on tan (5.2:1 as designed) come out at 4.4:1, as all colours lose a little contrast to the softer white.
  Every word can be read.
- my.nremt.org: its photo keeps the blue that lies over it since 2 January 2027; the orange words on it come out at 3.9:1 (4.5 as designed).
- www.comed.com and secure.comed.com: the words behind a popup's dimming, on a purple that gives way to charcoal, go from about 5:1 to
  4.2:1. Nothing on the popup itself is hard to read.
- www.gsnutsandmags.com: dark words on the bright green of the page itself lose some contrast; it passes one time and fails the next.
- us.peppermayo.com: a photo with small white words in it; nothing in its pictures is unreadable because of Night Reader.
- tandyleather.com (passes): its cookie notice is an embedded page and stays light.
- kleki.com: the dark words on its "Size" and "Opacity" sliders stay dark where the light part of the slider, in a grey
  frame that is kept, has gone dark.

The rest:
- Pages inside the page. The whole of www.musixmatch.com, half of admin.servicefusion.com's sign-in and most of
  public.govdelivery.com's are a light page embedded in another (an iframe). Night Reader shows embedded pages
  as they are and doesn't run inside them. To darken those it would have to run in every frame, advertisements
  and films included, which costs time on every page. Not decided.
- www.karafun.com opens with another photo at every visit. It failed once for that and passed on the last test of 1 January 2027, so it
  may fail again. (Its covers, which lost their colours, are fixed.)
- www.physicsclassroom.com (passes): the teal and brown words of its menu are just above 4.5:1 on white and come out just below it
  on charcoal. Every word can be read.
- www.chat-avenue.com: its buttons are coloured pictures with white words in them, cut from one drawing (SVG), which turns
  with the page: the white turns dark, and the red words the page lays over a black one are hard to read on light grey.
- pokeheroes.com: the dark strip its boxes begin with is part of a picture repeated along their top, which goes dark with
  the page, so the strip turns light and its white words dark. Every word can be read.
- manageonline.alldata.com passes since 1 January 2027; its left quarter is charcoal instead of blue, as it holds bars fixed to the window.
- www.ncdot.gov (passed on the last test of 1 January 2027 without another fix, as did www.douyu.com and
  student.nevadaschoolclimate.org, so they may fail again): its orange menu bar is taken down for its white words since 1 January 2027, but it is a picture with a lighter
  end, where they stay just under 4.5:1, much as designed.
- www.mountainproject.com: the pale bar at its foot goes dark since 1 January 2027. It shows another photo at every visit, with the
  photo's name in white over it, so it may fail still; nothing in its pictures is unreadable because of Night Reader.
- www.geappliances.com and www.prideofdetroit.com passed on 1 January 2027 without a fix made for them (a popup or an advertisement
  that had opened in only one of the two pictures), so they may fail again. The form in www.geappliances.com's popup is an
  embedded page and stays light.
- www.cincinnati.com failed on 1 January 2027 because of the advertisement at its top, an embedded page that stays light and shows
  something else at every visit. The next time it came up empty, so it counts as "could not test".
- us.elegoo.com: its black popup (Klaviyo's, which very many shops use) comes out half white in most visits. Its parts arrive with class
  names whose rules are written a moment later, which nothing announces, so they have no colour yet when they are looked at. Two things
  were tried on 1 January 2027 and did not help, so they aren't in the build: watching the page's <style> elements for added text, and
  looking at whatever arrived in a fixed layer again after 0.9 seconds. (It passed on the last test of
  1 January 2027 without a fix made for it, so it may fail again.)
- www.fox10phoenix.com (passed on the last test of 1 January 2027, but may fail again) shows live television and advertisements; nothing in its pictures is unreadable because of Night Reader.
- www.douyu.com shows another film at every visit, with words over its pictures that come and go. Its headlines are fixed.
- store.creality.com's slides fade into each other; caught halfway, the words of both lie over each other, as they do by design.
- www.cms.gov (passes): the magnifying glass in its round search button, top right, is dark on dark blue. It lies over
  the button from elsewhere in the form, and which element draws it hasn't been found yet.
- www.theweathernetwork.com: the words on its see-through cards turn light with them since 1 January 2027, but the
  smallest grey ones lose contrast, as the photo shines through.
- storynavigation.com, www.when2meet.com, designfiles.co and www.banfield.com passed on 2 January 2027 without a fix made for them,
  so they may fail again: the first two show advertisements, which stay light, and designfiles.co shows another opening at every visit.
- mk.marykayintouch.com and order.marykayintouch.com: coloured or grey words on a light picture that is dimmed, or on a
  see-through card over one, lose a little contrast.
- www.ispot.tv passes since 1 January 2027, but a dark card in the drawing beside its opening words still turns light.
- gumroad.com, hao.360.com and rog.asus.com passed on 1 January 2027 without a fix made for them, so they may fail
  again: gumroad.com had come without its style sheets, and on hao.360.com the words over the picture at the top had
  turned light in one visit.
- business.officedepot.com (passes): bright red comes out as a duller, darker red (see rog.asus.com below); everything on it can be read.
- dreamina.capcut.com (passed on 1 January 2027) shows another design at every visit; in one of them its menu is faint, over a film.
- rewardsnation.net is made of white JPEG slices, which keep their own look. flingpals.com, bangtender.com,
  meltingme.com and spicywives.com (they pass) share one design; they are dating sites, so their pictures were not
  looked at.
- rog.asus.com: red words on black come out at 3.5:1 (designed at 4.5 to 5.2). Turning a colour and turning
  it back takes the strength out of pure red; the words on its red buttons are fine.
- student.nevadaschoolclimate.org: the logo and the words of the header lie under the photo pulled up behind
  them. They aren't placed, and giving them a layer could move what is in them, so that isn't done.
- www.onet.pl fails one time and passes the next: the page behind its cookie notice changes.
- west.ultrahhc.com: a line of words that begins beside a photo and ends on it goes light as a whole, so
  its end is hard to read on the light photo.
- m.adam4adamsfw.com: not looked at (an adult site).
- www.nectarsleep.com: Ravi saw dark words on dark buttons ("Choose your material"). It has not happened
  here in many visits. Words left dark after what was under them changed are put right since
  1 January 2027 (content.js, mend), which may be the cause, but that isn't proven.
- mychart.atlantichealth.org: three white cards, each holding a drawing on white, stay white while
  their words turn light. The drawings come from another site through a redirect, which isn't followed, for safety, so
  nothing says that they are white. (From the page's own site they are read since 2 January 2027.) (The other MyChart sign-ins that failed pass since 1 January 2027.)
- www.therapyportal.com: a teal page with a white cookie notice is left as it is.
- www.publix.org and www.raymourflanigan.com show another slide at
  every visit, and www.sperry.com and www.spyder.com a popup that dims the page: nothing in their pictures is unreadable because of Night Reader.
- www.exponenthr.com: blue-green words on a gold button come out at about 3.7:1, kept or turned.
- job.myjobhelper.com: behind its cookie notice, a light section further down stays light, and the
  words of its two cards were missing from the picture. (On 1 January 2027 it didn't answer in time.)
- www.awaytravel.com: its cookie box goes dark now, but the words behind the dimming of that box
  (a modal dialog's ::backdrop) are still counted by the test.
- buschgardens.com (passes): dark words on a lime and a yellow button turn light on olive and brown, and
  their thin letters lose contrast.
- White or dark words lose a little contrast on things that aren't a plain colour: a wooden bar
  drawn as a picture (solitairebliss.com), a dimmed bright picture (td.com, store.taylorswift.com),
  a darkened photo (www.cjis.gov), grey words on a pale tint (aryion.com). Plain colours and gradients were fixed on 31 December 2026.
- meetup.com: dark words on a small coloured label that is a picture turn light with the page.
  Words over pictures under 150 by 100 pixels aren't handled.
- modrinth.com (passed on the last test of 1 January 2027, but may fail again): cards that keep sliding along the foot of a bright picture get a mix of light and
  dark words.
- stripe.com: on a busy computer, a section that starts dark and turns white while the page loads
  can stay bright for several seconds.
- krillion.io: a dark page with a light sky at the top.
- www.mtb.com and other heavy pages: on a busy computer, parts of the page stay unhandled for
  several seconds after it opens.
- link.me shows another picture at every visit, so it passes one time and fails the next.
- audacy.com: a dark page, left as it is; the light part is logos on white, which are pictures.
- bustime.mta.info and tripcheck.com: a map made of picture tiles stays light.
- dasher.doordash.com, musiclab.chromeexperiments.com: light pictures fill most of the first screen,
  and pictures keep their own look. (One that takes up nearly half the window is dimmed, whatever
  the size of its file; a JPEG over 200 KB in a smaller place isn't read, so it isn't.)
- Gmail with a photo theme is covered by a check (`mail-theme`), not yet confirmed in a real inbox.
