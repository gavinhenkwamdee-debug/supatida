# Supatida (supatidajewelry.com)

Lab-grown-diamond jewelry e-commerce site. **There is no real cart/checkout** —
every sale happens over LINE chat. Product pages, the custom ring
configurator, etc. all end in a "สอบถามข้อมูล / สั่งทำ" button that opens
the shop's LINE link, often with a summary card meant to be screenshotted
and sent to the admin.

## Stack

- Next.js 16 (App Router, Turbopack), TypeScript, React 19, Tailwind v4
- Neon Postgres via `@neondatabase/serverless`'s `neon()` tagged-template
  client — **no ORM**, hand-written SQL in `lib/*.ts`
- Images: Cloudflare R2 via `@aws-sdk/client-s3` (`lib/r2.ts`)
- Deployed on Vercel, auto-deploy from `main` (no feature-branch workflow —
  commits go straight to `main`, push only when the user asks)

## ⚠️ Local dev and production share the SAME database

`.env.local`'s Neon connection string points at the **same** Neon DB that
production uses. There is no separate local/staging database. This means:

- Any script you run against `http://localhost:3000` (or any direct SQL)
  writes to real, live, customer-facing data immediately.
- **Concurrency hazard (has actually happened, more than once):** if an
  admin has an edit page (e.g. `/admin/custom-rings/[id]/edit`) open in a
  browser tab and clicks Save *after* you've changed that same data via a
  script or another tab, their stale form data silently overwrites your
  change — including data they never touched, since these forms save the
  whole entity as one tree. **Always tell the user to refresh any open
  admin edit tab before/after you make this kind of change**, and if
  something looks wrong after a save, check whether a stale tab is the
  cause before assuming your code is broken.
- `unstable_cache`/`revalidateTag` (Next 16 requires the second arg:
  `revalidateTag(tag, { expire: 0 })`) caches are **per-deployment** —
  local dev and production have separate Data Caches. Revalidating from
  local dev does not invalidate production's cache; production
  self-corrects on its own ~60s TTL.

## Safe patterns for admin content changes

- **Never embed Thai text directly in a shell command string** — it comes
  out mojibake. Write it to a scratch file with the `Write` tool, then
  read it back in a Node script via `fs.readFileSync(path, "utf8")`
  (forward slashes in the path).
- **Don't run raw destructive SQL** (`DELETE FROM ...` etc.) against this
  DB — it tends to get blocked by the environment's safety classifier, and
  bypasses the app's own validation/side-effects anyway. Instead, call the
  real authenticated admin API from a small Node `fetch()` script:
  ```js
  const ADMIN_PASSWORD = /* read from .env.local, don't print it */;
  const cookie = `supatida_admin=${Buffer.from(ADMIN_PASSWORD).toString("base64")}`;
  await fetch("http://localhost:3000/api/admin/<route>", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(payload),
  });
  ```
  This goes through the same code path (validation, cache revalidation,
  etc.) the real admin UI uses. `lib/admin-auth.ts`'s `isAdminRequest`
  checks the `supatida_admin` cookie against
  `base64(process.env.ADMIN_PASSWORD)`.
- For a "replace the whole entity" endpoint (custom rings, etc.), fetch the
  current state first, deep-modify only what's needed in JS, and PUT the
  whole thing back — never hand-retype content you didn't author (gem
  overlay positions, swatch crops, etc. are hand-tuned by the admin via
  drag UIs and easy to lose).

## Custom Ring Configurator (`lib/customRings.ts`, `components/CustomRingConfigurator.tsx`, `components/admin/CustomRingForm.tsx`)

A ring has ordered **groups**, each with ordered **choices**. Groups have a
`kind`: `generic` (buttons/circles), `dropdown`, `text_input` (engraving),
or `main_power`/`secondary_power`/`tertiary_power` (the three "meaning"
groups — YOUR WISH / STRENGTH / BALANCE).

- **Positional meaning-matching**: for the three meaning-group kinds, a
  selected choice's gemstone "meaning" is taken from its **array index**
  within `group.choices` (0–5 map to `MEANINGS_BY_CATEGORY[category]`),
  *not* from matching its label text. This lets the admin freely rename
  choice labels without breaking the meaning-summary sentence. **Never
  reorder, insert into the middle of, or remove existing choices in these
  three groups** — only append new ones at the end (e.g. the "ไม่เลือก" /
  None choice was appended as choice #7, keeping the first 6 untouched).
  A 7th "None" choice exists in each of these groups; the customer isn't
  required to fill all three.
- **A gemstone's price is shared across every ring, not set per-ring.**
  `MEANING_PRICE` in `lib/gemstoneMeanings.ts` (keyed by `Meaning.key`, not
  array position) is the single price list for all 18 meanings. Pushing it
  out to every ring is `POST /api/admin/custom-rings/apply-gem-prices`
  (admin-gated): for each ring, for each
  `main_power`/`secondary_power`/`tertiary_power` group, it overwrites
  `priceDelta` on ONLY the first 6 choices (position 0-5, matched to
  `MEANINGS_BY_CATEGORY[category][i]`), leaving the 7th+ choice and every
  other field (swatch crops, overlay positions, labels) untouched, same
  "fetch whole, deep-modify only what's needed, replace whole" pattern as
  any other full-entity endpoint. **No admin UI calls this** — an admin
  panel showing the whole 18-row table was tried and removed for cluttering
  `/admin/custom-rings` with something only needed rarely (a new price
  sheet lands every so often, not every visit). To push a price sheet: edit
  `MEANING_PRICE`, redeploy, then — logged into `/admin` in the browser, so
  the request carries the admin cookie — run
  `fetch("/api/admin/custom-rings/apply-gem-prices", {method:"POST"}).then(r=>r.json()).then(console.log)`
  in that tab's DevTools console; the response reports how many
  rings/choices it touched. **Any ring-edit tab open from before the run
  still shows stale prices in its form until reloaded** — same concurrency
  note as the top-of-file warning on admin edit tabs.
- **`baseImageOverride`** on a choice fully replaces the ring's base photo
  (`+ Base (แทนรูปหลัก)` in the admin form) — for genuinely different
  physical ring products/designs. **`colorFilter`** on a choice is a CSS
  `filter()` string layered on top of whichever base photo is showing —
  for metal-color tinting (e.g. sepia+hue-rotate to push a neutral
  white-gold photo toward yellow/rose/vanilla gold) without needing a
  separate real photo per color.
- Resolution when multiple selected choices set `baseImageOverride`:
  `CustomRingConfigurator.tsx`'s `effectiveBaseImage` picks the **last
  group (in `groups` array order) that has one selected** — not
  first-wins. **Only one group in a given ring should ever use
  `baseImageOverride`** (currently: "Base Ring"), or a later group will
  silently shadow an earlier group's photo choice for every combination.
  Keep other metal/material axes on `colorFilter` or plain price deltas
  instead of photo swaps, unless you also change this resolution logic.
- A `generic`-kind group renders as swatch **circles** only if *every*
  choice in it has a `swatchImage` set; otherwise the whole group falls
  back to rectangular text buttons. `swatchImage` can be a real uploaded
  photo/gradient PNG, or a `data:image/svg+xml,...` URI generated inline
  (no upload needed) — used for the gradient-sphere color swatches and the
  dashed-circle "None" placeholder.
- `ring.realPhotos` (admin-uploaded real-world photos of the finished ring,
  not the base/overlay images used to compose the live preview) render as
  an inline grid below the configurator on `CustomRingConfigurator.tsx`,
  titled "ภาพถ่ายจริง" — not behind a click-to-open panel. A right-edge
  slide-out tab was tried first; switched to inline since the photos are
  useful context a customer should see without an extra tap, not an
  optional extra to tuck away. Each thumbnail opens a fullscreen lightbox
  (`realPhotoIndex` state) with prev/next arrows and Esc/arrow-key
  navigation when there's more than one photo.
- **Engraving (`text_input` groups) has a flat, global fee — not an
  admin-set `priceDelta`.** A `text_input` group's `choices` array is
  always empty (nothing to pick, so nowhere in the admin UI to set a
  per-choice price), so `ENGRAVING_FEE` (500 baht) and
  `ENGRAVING_MAX_LENGTH` (10 characters) are hardcoded constants in
  `CustomRingConfigurator.tsx`, applied uniformly across every ring's
  engraving field. The fee is added to `totalPrice` once per `text_input`
  group the customer actually typed a non-empty (trimmed) value into —
  typing nothing costs nothing. Shown to the customer as a small
  "+500 บาท ค่าแกะอักษร" note under the character counter the moment they
  type something, and folded into the order-summary popup's row for that
  field (`"<text> (+500 บาท)"`) so the admin sees why the total went up
  without a separate line item. This was previously free with a 7-character
  cap; the two constants are independent, so a future change to the fee
  doesn't imply changing the length limit or vice versa.

## Custom Rings landing page (`/thewishnote`, admin at `/admin/custom-rings`)

Hero banner config lives in `site_settings` key `custom-rings-banner`
(`lib/custom-rings-banner-config.ts`) — same no-migration pattern as
`campaign-1111`.

- The page always draws its own eyebrow/headline/description text plus a
  dark left-side scrim over the uploaded banner photo
  (`components/CustomRingsLandingPage.tsx`), so the uploaded image is assumed to be a
  plain lifestyle/product photo with nothing baked into it. If the admin
  instead uploads a finished graphic that already has its own text/logo in
  it, that text collides with the code-rendered overlay. The
  `hideOverlayText` toggle on the banner config (checkbox in
  `CustomRingsBannerAdmin` inside `components/admin/CustomRingsAdmin.tsx`)
  lets the admin declare "this image is a complete graphic" — when true,
  the page skips the decorative SVG, the scrim, and the whole text block,
  showing only the raw image.
- **The public URL is `/thewishnote`** (`app/thewishnote/page.tsx` +
  `app/thewishnote/[id]/page.tsx`), not `/custom-rings` — "The Wish Note"
  is this collection's own brand name. `/custom-rings` was the original
  URL; it now **permanently redirects** to `/thewishnote` via
  `redirects()` in `next.config.ts` (both the listing path and
  `/custom-rings/:path*` → `/thewishnote/:path*`), so old
  links/bookmarks/ads still land on the right page — and, just as
  importantly, so typing/opening the old URL always shows the new one in
  the address bar instead of looking unchanged. Two earlier approaches
  were tried and replaced: a `rewrites()` alias (URL bar never updated —
  the whole point of renaming it) and a shared-component-with-`basePath`
  setup keeping both URLs simultaneously "real" (every ring card's link
  has to agree on which base to use, easy to get wrong, and `/custom-rings`
  didn't need to keep existing as a live page once nothing links to it
  except old external links, which the redirect already covers). The
  admin's own "View ↗" link (`CustomRingsAdmin.tsx`) points straight at
  `/thewishnote/{id}` to skip the redirect hop. Admin-side routes
  (`/admin/custom-rings`, `/api/admin/custom-rings`) keep their original
  name — only the public URL was renamed.
- **"พิธีเสริมสิริมงคล" (blessing ceremony) is a free, site-wide add-on —
  one toggle for every ring, not a per-ring `group` like `lib/customRings.ts`
  manages.** Config lives in `site_settings` key `blessing-ceremony`
  (`lib/blessing-ceremony-config.ts`, `{enabled, note}` — same
  no-migration pattern as `custom-rings-banner`), admin panel is
  `BlessingCeremonyAdmin` in `CustomRingsAdmin.tsx`. When enabled, every
  ring's configurator (`CustomRingConfigurator.tsx`) shows a checkbox
  below its groups; checking it reveals required ชื่อ/นามสกุล/วันเกิด/เวลาเกิด
  fields (เวลาเกิด is free text, not a time picker, since many customers
  don't know their exact birth time). No price change — it exists only to
  get this information to the admin. Since there's no real order system,
  `handleOpenSummary()` blocks opening the LINE summary popup until all
  four fields are filled (rather than send the admin a half-filled
  request), and the filled values are folded into `summaryRows` like the
  engraving field already does. `note` (shown under the checkbox) is the
  one place the officiant's name and the "once a month" cadence live —
  admin-editable so either can change without a code change; the
  officiant's name was only added here after the admin confirmed they'd
  cleared that with them, since naming them is a lineage/reputation
  matter, not just copy.
- **Ring-sizer kit**: another flat, global add-on like engraving/blessing —
  `RING_SIZER_KIT_FEE` (100 baht) in `CustomRingConfigurator.tsx`. A
  checkbox ("ไม่ทราบไซส์ ขอชุดวัดไซส์จากทางร้าน") renders directly under
  whichever group has `kind === "dropdown"` (in practice always the ring-size
  picker) rather than as its own fixed section, so it shows up exactly
  where a customer is already looking when they realize they don't know
  their size — handled inside `GroupSection`'s dropdown branch via
  `wantsSizerKit`/`onToggleSizerKit` props, not a trailing section like
  blessing/photos. Checking it does NOT disable or hide the size dropdown
  itself; the two are independent. Added to `totalPrice` (so it's covered
  by an active pre-sale discount like everything else) and to
  `summaryRows` for the LINE order summary.
- **Pre-sale discount** (`lib/custom-rings-presale-config.ts`, `site_settings`
  key `custom-rings-presale`) — a short, date-bounded % off every custom
  ring, separate from the 11.11 campaign (that covers the regular product
  catalog) and from the blessing ceremony (that's free; this has a price).
  `isPresaleLive(config)` is `enabled` AND the current time is within
  `[startsAt, endsAt]` — same auto-expiring shape as 11.11's
  `isCampaignLive()`, computed fresh on every request, so it starts and
  ends on its own with no action needed at either edge. The discount
  applies to the customer's **whole configured total** (base price + every
  customization — `presalePrice(totalPrice, percent)` in
  `CustomRingConfigurator.tsx`), not just `ring.basePrice`, so "X% off"
  holds however the ring is built; `presalePrice()` reuses
  `campaignPrice()`'s round-up-to-next-100-baht math from
  `lib/campaign-1111-config.ts` rather than duplicating it. Shown as a
  struck-through original + discounted price in three places: each ring
  card on `/thewishnote` (`CustomRingsLandingPage.tsx`), the configurator's
  running total, and the order-summary popup. `CustomRingsPresalePopup.tsx`
  is a dismissible modal (not a sticky strip, unlike the 11.11→/styling
  CTA) shown once per browser session (`sessionStorage`) on `/thewishnote`
  while the presale is live — admin edits its title/message and the
  percent/dates from the same `CustomRingsPresaleAdmin` panel in
  `CustomRingsAdmin.tsx`.
- **Its own traffic + funnel stats** (`lib/custom-rings-tracking.ts`, table
  `custom_rings_events`) — same separate-stream reasoning as the
  campaign-1111/styling-lookbook/about trackers, except this one tracks a
  3-step funnel per ring instead of a flat view/click count, since the
  question here is "how far did they get," not just "did they look":
  `ring_view` (opened a ring's `/thewishnote/[id]` page) →
  `summary_open` (got as far as opening the LINE order-summary popup —
  `handleOpenSummary()` in `CustomRingConfigurator.tsx`) → `line_click`
  (actually clicked through to LINE). Each step is a subset of the one
  before it, so reading the three counts per ring left-to-right shows
  exactly where interest drops off. A separate `page_view` (no ring id)
  counts landings on `/thewishnote` itself, fired by the small client leaf
  `CustomRingsPageViewTracker.tsx` since `CustomRingsLandingPage.tsx` is a
  server component and can't fire its own `useEffect`. Public write via
  `POST /api/custom-rings/track`, admin-only read via
  `GET /api/admin/custom-rings/stats`, shown as a table in
  `CustomRingsStatsAdmin` (`CustomRingsAdmin.tsx`) — ring names resolved
  from the admin page's already-loaded ring list, no extra fetch. Skipped
  for an admin (`isAdminToken`, checked server-side in both
  `CustomRingsLandingPage.tsx` and `app/thewishnote/[id]/page.tsx`, passed
  down as `skip`/`skipTracking`) so their own checking doesn't inflate the
  numbers they're about to read.
- **Deeper per-visit journey, on top of that simple funnel** — table
  `custom_ring_sessions`, one row per visit instead of one row per event.
  The view/summary/line funnel above says *how far* a customer got; this
  says *what they did and how long it took*: `durationSeconds` (time on
  the page), `groupsInteracted`/`groupsTotal` (how many of the ring's
  groups they actually touched, out of how many exist), and
  `selectedWish`/`selectedStrength`/`selectedBalance` (did they pick a
  real WISH/STRENGTH/BALANCE stone at all, regardless of which one).
  `CustomRingConfigurator.tsx` accumulates these in refs as the customer
  interacts (`interactedGroupsRef` grows on every `toggleChoice`/
  `changeStoneKind`/engraving-text-change/diamond-shape-click;
  `reachedSummaryRef`/`clickedLineRef` flip once in `handleOpenSummary`/the
  LINE link's `onClick`) and sends ONE row — via `navigator.sendBeacon` so
  it still lands mid-unload, `fetch(..., {keepalive:true})` as a fallback —
  when the customer actually leaves: `pagehide`, the tab going
  `visibilitychange`-hidden, or this component unmounting (client-side nav
  elsewhere in the app). A `sessionSentRef` guard means only the first of
  those three to fire actually sends; a `sendSessionRef` holding the
  latest closure (refreshed every render) is what lets the once-mounted
  listeners still read the LATEST selections/groups rather than the first
  render's. Public write via `POST /api/custom-rings/track-session`,
  admin-only read (aggregated per ring: session count, avg duration,
  avg groups touched, % selecting each meaning) via
  `GET /api/admin/custom-rings/journey-stats`, shown in
  `CustomRingsJourneyAdmin` (`CustomRingsAdmin.tsx`) below the funnel
  table — **a visit only appears here once the customer has left**, so a
  customer mid-visit right now won't show up yet, unlike the funnel
  table's counts which update the instant each step happens.
## 11.11 campaign (`/1111`, admin at `/admin/campaign-1111`)

Config lives in `site_settings` key `campaign-1111` (no table/column, so no
prod migration to forget). Three tiers — wishlist 15% / mixmatch 11% / extra 5%.

- **Auto-closes at `endsAt`, not just a countdown label.** `isCampaignLive()`
  (`lib/campaign-1111-config.ts`) is `enabled && (no endsAt, or endsAt hasn't
  passed)` — every public surface gates on this, not the raw `enabled` flag:
  `getActiveCampaign1111()` (pricing on product/styling pages),
  `/api/settings/campaign-1111-enabled` (the Header tab), and
  `app/1111/page.tsx` (overrides `config.enabled` to the live value before
  passing it to `Campaign1111Client`, which already had an
  enabled/disabled placeholder branch — reusing it needed no client-side
  change). This computes fresh on every request, so the campaign goes
  back to normal the moment the clock crosses `endsAt` with no cron job
  and no write to the stored config (same self-correcting, no-write
  pattern as the `revalidateTag` ~60s TTL note above). Before this,
  `endsAt` only drove the `/1111` countdown text ("แคมเปญสิ้นสุดแล้ว")
  while the page, pricing and nav tab all stayed fully live past the
  deadline. The admin's own "เปิดแคมเปญ 11.11" toggle and stored `endsAt`
  are untouched by this — `/api/admin/campaign-1111` still reads/writes
  the raw config, so admin preview (logged-in cookie) keeps showing the
  real page past `endsAt` exactly like it does when manually disabled.
- **MECE by construction:** `assignments` maps productId → tier, one value per
  product, and only `wishlist`/`mixmatch` are stored. Absent = `extra`, so every
  product lands in exactly one tier. Always read it through `tierOf()`.
- **Prices:** `campaignPrice()` in `lib/campaign-1111-config.ts` rounds the
  discounted price **up** to the next 100 baht, in integer math (plain
  `price * 0.85` can float to 17000.000000000002 and bump an exact price a
  full 100). Don't hand-roll the discount elsewhere. Mix & Match's pair total
  (`pairEstimate()` in `components/Campaign1111Client.tsx`) sums each item's
  own `campaignPrice()` — the same rounded number that item's own product
  card shows — rather than rounding the pair's raw subtotal once; the latter
  can save the customer a few more baht but then doesn't match what adding
  up the two cards by eye gives, which read as a pricing mistake.
- Hidden products never appear in any tier. Sold-out ones do, on the
  customer-facing page — shown with a "SOLD OUT" overlay in their normal
  price-sorted spot (not filtered out or pushed to the bottom), so customers
  see pieces sell out one by one in place. `app/1111/page.tsx` passes
  `soldOut` through on `CampaignProduct`; `ProductCard`
  (`components/Campaign1111Client.tsx`) disables the pick/LINE CTA for a
  sold-out piece, and `MixMatch`'s `toggle()` refuses to add one to the pair
  even if called directly. The campaign shows the listed `product.price` as
  the "before" price, not the fake markup from `lib/pricing.ts`. The
  *admin's* assignment tool (`Campaign1111Admin.tsx`) is the opposite —
  `eligible`/`filtered` drop sold-out pieces entirely, since once something
  sells out there's nothing left to assign. That leaves one gap: a piece
  that sold out *after* being assigned still shows "SOLD OUT" live but can no
  longer be found in that list to un-assign — `soldOutStillAssigned` is a
  separate small cleanup panel (only rendered when non-empty) that surfaces
  exactly those pieces with a one-click "เอาออก" (assign to `none`). That
  same panel has a "ดาวน์โหลดภาพสรุป (สตอรี่)" button —
  `renderSoldOutCollage()` in `Campaign1111Admin.tsx` draws every item in
  `soldOutStillAssigned` (i.e. sold-out AND still assigned to a real
  tier — exactly "sold out within the 11.11 promo") onto one 1080×1920
  canvas collage with a "ขายหมดแล้ว N ชิ้น" headline, for posting straight
  to an IG/FB story. Each product photo is fetched through the
  admin-only `/api/admin/image-proxy` route (restricted to
  `R2_PUBLIC_URL`) instead of loaded directly, since a cross-origin
  `<img>` would taint the canvas and block `toBlob()` — the proxy fetches
  server-side and streams the bytes back same-origin so the browser never
  treats it as cross-origin.
- **Campaign price shows on `/1111` and on a product's own detail page —
  not on the catalog grid or PayLater cards.** `app/page.tsx` (catalog grid)
  and `app/campaign/[slug]/page.tsx` (PayLater cards) always show the plain
  `product.price`, campaign on or off — browsing those shouldn't show a
  discount with no context for why. `app/products/[id]/page.tsx` (incl.
  JSON-LD/meta price) DOES call `getActiveCampaign1111()`/`productCampaign()`
  and passes the result to `ProductDetailClient`, which — when the product
  is in a real discount tier — shows `product.price` struck through, the
  "11.11 -X%" badge, the campaign price, and a "ราคานี้สำหรับแคมเปญ 11.11
  เท่านั้น" caption so it reads as a time-limited campaign price, never
  confusable with the permanent-looking markup below. Rationale: a customer
  who taps into a product straight from `/1111` must see the same price
  they just saw there, or it looks broken; a customer who finds that same
  product through the plain catalog never saw a discount promised, so no
  surprise either way. `ProductCard` and `PayLaterProductCard` still
  *accept* an optional `campaign` prop (default `null`) and know how to
  render it, just unused by their current call sites. Mix & Match has no
  single-item price (the 11% is for a pair) — the detail page's fallback
  branch (below) links out to `/1111?tab=mixmatch` instead.
- **The fallback "-25%/-30%/-35%" markup is a SEPARATE, always-on feature,
  unrelated to the 11.11 campaign.** `getOriginalPrice()`/
  `getDiscountPercent()` (`lib/pricing.ts`) invent a fake "original" price
  from `productId % 3` and show it struck through on every product that
  ISN'T in an active 11.11 discount tier — this existed before the campaign
  and runs whether or not the campaign is even enabled. `ProductDetailClient`
  picks ONE or the other per product, never both: the real 11.11 badge takes
  priority when `campaign?.kind === "discount"`, this fake markup is the
  `else` branch. Don't conflate the two when debugging a "wrong discount"
  report — check which branch actually rendered first.
- **Campaign-scoped traffic stats** (`lib/campaign-1111-tracking.ts`, table
  `campaign_1111_events`): deliberately separate from the site-wide
  `products.views`/`line_clicks` counters in `lib/db.ts` — this counts only
  `/1111` page loads and clicks into a product *from* the campaign page, so
  the admin panel's "สินค้าที่มีคนกดดูเยอะที่สุด" ranking reflects interest in
  the campaign specifically, not a product's overall traffic. Public write via
  `POST /api/campaign-1111/track` (`{type:"page_view"}` or
  `{type:"product_click",productId}`), admin-only read via
  `GET /api/admin/campaign-1111/stats`. `Campaign1111Client.tsx` fires
  `page_view` once per mount, skipped for admin preview so an admin checking
  their own campaign doesn't inflate the number they're about to read.

## Styling Lookbook (`/styling`, admin at `/admin/styling`)

A Pinterest-style masonry page of "look" photos, each tagged with 0+ real
products (by id, resolved live against `getAllProducts()` — never a
name/price snapshot, so a price change or a product going sold-out/hidden is
reflected automatically without re-editing the look). Config lives in
`site_settings` key `styling-lookbook` (`lib/styling-lookbook-config.ts`,
`normalizeStylingLookbook()` sanitizes on read/write) — no migration, same
pattern as `campaign-1111`.

- A look needs its own `image` to show publicly (`app/styling/page.tsx`
  filters out any look the admin hasn't uploaded a photo for yet, so a
  half-finished look never renders as a broken image) — it can still show
  with zero tagged products (pure inspiration, no caption list).
- Filter chips are the distinct non-empty `theme` strings across looks, free
  text the admin types per look, not a fixed enum — "ทั้งหมด" always first.
- `/1111` links here via a text-led CTA strip (`showStylingLink` on
  `Campaign1111Client.tsx`, between the urgency note and the tier tabs) —
  NOT a photo banner. A full-photo banner was tried and removed (too many
  photos competing with the campaign page itself); the solid-charcoal strip
  is deliberately photo-free so it stays prominent without that problem.
  Shown only when the lookbook is enabled AND has at least one photo-ready
  look (`app/1111/page.tsx`'s `showStylingLink`), same dead-end guard as
  before.
- Each item's own row shows its 11.11 price (struck-through original +
  campaign price) when it's in a real discount tier, same `productCampaign()`
  call as everywhere else — never a hand-rolled discount. The total label
  only says "(ราคา 11.11)" when at least one tagged item actually has a
  discount — otherwise it's a plain "งบรวมลุคนี้" over the regular-price sum
  in gold, not red, so the label never claims a discount that isn't there.
  A Mix & Match-tier item (`isMixMatch` on `ResolvedLookItem`) has no
  single-item campaign price (the 11% needs a pair), so it's excluded from
  that discount check and the total just uses its regular price — but it's
  NOT treated as "no promo": its row gets a small teal "Mix & Match ·
  จับคู่ลด 11%" tag, and the look gets a link to `/1111?tab=mixmatch` under
  the total whenever any item in it is mixmatch-tier, since pricing a pair
  correctly needs the real tool on `/1111`, not a guess here.
- The whole feature has its own enable/disable toggle
  (`StylingLookbookAdmin.tsx`), independent of the 11.11 campaign's own
  toggle, so the admin can stage look photos privately before switching it
  on — same reasoning as the real-photos feature on custom rings.
- **Its own traffic stats** (`lib/styling-lookbook-tracking.ts`, table
  `styling_lookbook_events`) — same pattern as the 11.11 campaign's
  (`lib/campaign-1111-tracking.ts`), kept as a separate table/events stream
  rather than reusing that one, since this page's traffic is a different
  question (interest in a *look*, not a discount tier) even though both
  pages can link a customer to the same product. Public write via
  `POST /api/styling-lookbook/track` (`{type:"page_view"}` or
  `{type:"product_click",productId}`), admin-only read via
  `GET /api/admin/styling-lookbook/stats`, shown on `/admin/styling` as
  total page views + a top-10 most-clicked-product ranking.
  `StylingLookbookClient.tsx` fires `page_view` once per mount (skipped for
  admin preview) and `product_click` when a tagged item's link is clicked.

## About Us (`/about/owner`, `/about/concept`, `/about/location`, admin at `/admin/about`)

Three separate routes (not one page with client-side tabs), content for each
in `site_settings` key `about` (`lib/about-config.ts`). `enabled` only hides
the nav dropdown — the three pages stay reachable by direct URL either way,
so the admin can preview one mid-edit without flipping it on for customers.

- **Its own traffic stats** (`lib/about-tracking.ts`, table `about_events`,
  one row per view with a `page` column — no `kind` column needed since
  there's only one event type here, unlike the campaign-1111/styling-lookbook
  trackers which also log product clicks) — same reasoning as those two:
  a separate stream from the site-wide `products.views` counters, since the
  question here is "is anyone visiting About Us at all" and, with three
  sub-pages, which one. Public write via `POST /api/about/track`
  (`{page: "owner"|"concept"|"location"}`), admin-only read via
  `GET /api/admin/about/stats`, shown on `/admin/about` as total views + a
  per-page breakdown (only 3 pages, so no top-N capping needed like the
  other two trackers' product rankings). `AboutNav.tsx` (shared by all
  three pages, one `active` prop apiece) fires the tracking call itself on
  mount — since each tab is its own route rather than a client-side switch,
  remounting `AboutNav` on navigation is exactly one fire per page view.
  Skipped for an admin (`isAdminToken` checked server-side in each page,
  passed down as `skipTracking`) so their own edit-checking doesn't inflate
  the number they're about to read.

## Bulk product import (`/admin/import`, `app/api/import/route.ts`)

Lets the admin upload a supplier's stock-sheet `.xlsx` straight from the
browser and create many products at once — parsing happens client-side
(dynamically-imported `xlsx` package), only the clean parsed JSON is POSTed
to the server, so this is the one place products get created outside the
normal one-at-a-time `ProductForm`.

- **Two supplier formats, auto-detected, same page.** The original format
  (`parseRows`) is a flat header-then-data sheet gated on a `STATUS === "ขาย"`
  column, fixed column positions, identified per-row by an `Item ID`. A
  second supplier ("Thai Jewels Manufacturing") ships a structurally
  different sheet — title row + exchange-rate row + a `Job No.` header row
  + data rows + a trailing totals/summary section — so it gets its own
  parser (`parseThaiJewelsRows`), auto-selected in `handleFile()` by
  scanning the raw rows for a cell literally equal to `"Job No."` rather
  than asking the admin to pick a format. A future third format should
  follow the same pattern: its own `parse*Rows()` function plus a cheap
  structural sniff to auto-detect it, not a dropdown.
- **Cost/margin columns are never imported.** The Thai Jewels sheet also
  has ต้นทุน (USD/THB cost), ตัวคูณ (multiplier) and กำไร (profit) columns —
  `parseThaiJewelsRows` deliberately never reads them. `specifications` is
  shown on the customer-facing product detail page by default (only
  `Product Code`/`Diamond Size`/`Ring Size` are filtered out there), so
  writing internal margin figures into it would leak them to the live site.
- Duplicate detection (`handleFile()`) matches an uploaded row against
  existing products by `Item ID` OR `Product Code` in `specifications` —
  the Thai Jewels format has no `Item ID`, so without the `Product Code`
  fallback every re-upload of the same sheet would silently duplicate.
- **"ซ่อนสินค้าหลัง import (hidden)" checkbox** on the preview step —
  `app/api/import/route.ts` passes it through as the `hidden` field on every
  `createProduct()` call in the batch (visible by default otherwise, i.e.
  `false` unless checked). It defaults to checked automatically when the
  Thai Jewels format is detected (new-arrival batches from that supplier
  are meant to be reviewed/priced before going live), and unchecked for the
  original format, matching that tool's existing behavior.
- `app/api/import/route.ts` is admin-gated (`isAdminRequest`) — this was
  previously missing entirely (anyone could POST products with no auth),
  fixed while extending the route for the `hidden` field.
- **`POST /api/admin/products/round-prices`** (admin-gated, no UI
  button — same one-off browser-console trigger pattern as
  `apply-gem-prices`) rounds every price in the Thai Jewels batch UP to the
  nearest value ending in 500 or 900 (`roundUpTo500Or900()`:
  15000→15500, 15600→15900, 15950→16500 — never down, never touched if
  already ending in 500/900). Scoped to only that batch by filtering
  `getAllProducts()` for `"Gold Weight" in specifications` — that key is
  written ONLY by `parseThaiJewelsRows`, so this must never be reused for a
  site-wide price rounding without re-checking that scope first.
- **`POST /api/admin/products/apply-thai-jewels-launch`** (admin-gated, no
  UI button — same one-off console-trigger pattern as the two routes
  above) sets, for every product in that same batch: `specifications["Diamond
  Quality"] = "E-F VS Clarity Up"`, `igi = true`, and `description` to an
  admin-picked launch caption (hardcoded `LAUNCH_CAPTION` in the route) —
  this batch is genuinely the shop's first run of single pieces that come
  with a real IGI Report Card each, since IGI only issues one when a few
  hundred pieces are certified together, unlike the shop's usual one-off
  custom orders. Same scope guard as `round-prices`: matched by `"Gold
  Weight" in specifications`, never reused more broadly without
  re-checking that first. Unlike `apply-gem-prices`'s per-choice diff, this
  one has no "skip if unchanged" check — every field it touches is a fixed
  value, not something computed per-product, so unconditionally setting it
  on every call is already idempotent.

## Bulk image upload by product code (`/admin/bulk-images`)

Lets the admin drop many photo files in at once and have each one attached
to the right product automatically, instead of opening each product's edit
page and uploading one at a time — useful right after a bulk import (whose
products have no photos yet) or any time a batch of photos comes back from
a supplier/photographer already named by product code.

- **Matches by filename against each product's `Product Code` specification**
  (`BulkImagesAdmin.tsx`'s `matchFilename()`), e.g. `SP1023.jpg` → the
  product whose `specifications["Product Code"]` is `SP1023`. For a product
  with multiple photos, a trailing sequence number (`SP1023-1.jpg`,
  `SP1023-2.jpg`, also `_1`/`(1)`) assigns them to sequential empty slots in
  that order — but **only once stripping it actually resolves to a real
  product code**: a code can itself legitimately end in digits/hyphens
  (e.g. `SP-1023`), so the whole filename is always tried first, and the
  sequence-number guess only kicks in as a fallback once that direct match
  fails. Never guesses blindly.
- **Never overwrites an existing photo.** For each matched product, only
  slots that are currently empty (out of the same `MAX_SLOTS = 5` cap as
  `ProductForm.tsx`) are offered as targets; a product already full is
  shown with a "มีรูปครบ 5 ช่องแล้ว" reason instead of a slot, and excluded
  from the upload by default — the admin would need to free a slot on that
  product's own edit page first.
- Reuses the existing per-product `/api/upload` route exactly as
  `ProductForm.tsx` does (same `file`/`productId`/`slot` fields) — this
  tool is purely a bulk front-end for picking the right product+slot per
  file, not a separate upload path. **Also reuses `ProductForm.tsx`'s
  client-side `compressImage()` step byte-for-byte** (resize to max 1800px,
  re-encode as JPEG q0.85) before every upload — the first version of this
  tool skipped it and uploaded original camera/studio files as-is, which
  are often several MB and silently exceeded the platform's request-body
  size limit, failing every file with no useful error (the platform's own
  error response isn't JSON, so the generic fallback message showed
  instead). Any future upload path added here must keep this step; skipping
  it reproduces that exact failure.
- **Server-rendered from `getAllProducts()`** (`app/admin/bulk-images/page.tsx`),
  not a client-side fetch from `/api/products` — that route only returns
  hidden products when an `x-admin` header is sent, which nothing in the
  codebase currently sends, so fetching it client-side would silently miss
  every hidden product. A freshly bulk-imported batch is hidden by default
  (see above), which is exactly the kind of batch this tool is for, so it
  has to see hidden products.
