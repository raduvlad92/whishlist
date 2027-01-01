# Wishlist platform | Product requirements document

**Version 1.0 · 25 December 2026 · Proposed build specification**

| Decision | Specification |
| --- | --- |
| Product | A private place to save ideas year-round and coordinate gifts across groups |
| First customer | The person organising a birthday for a child or family member |
| First distribution channel | A link in an existing WhatsApp group, text message or invitation |
| Launch surface | Mobile-first web app with a full desktop experience |
| Required infrastructure | Cloudflare Workers, Convex and Cloudflare R2 |
| Initial languages | English, Dutch, French, German, Italian, Romanian and Spanish |
| Business model at launch | Free for organisers and guests. Purchases happen at the retailer |
| Product name | Working title only. No brand or domain decision is required to start |

**Start here** — [Release scope](#2-scope-and-release-boundaries) · [Birthday example](#3-reference-scenario-and-core-concepts) · [User journeys](#4-experience-and-navigation) · [MVP requirements](#5-mvp-requirements-for-organisers) · [Sharing](#6-audience-sharing-privacy-and-languages) · [Reservations](#7-reservations-recovery-and-contributions)

**Build and verify** — [Experience quality](#8-experience-quality-and-failure-handling) · [Architecture and data](#9-engineering-specification) · [Privacy](#10-privacy-security-and-operations) · [Metrics](#11-measurement-and-validation) · [Delivery and tests](#12-delivery-plan-and-release-tests) · [Phase 2](#13-phase-2) · [Phase 3](#14-phase-3) · [References](#15-decisions-to-validate-and-references)

The stack is fixed by the brief. The market sequence, supporting services, limits and performance thresholds below are proposed defaults for the pilot. The pilot will test these assumptions.

## 1. The product bet

A parent has a few product links, an idea for a day out and a note that their child loves rockets. The class wants affordable ideas. Grandparents want something special. The parent should be able to prepare the ideas once, send each group a suitable link and stop answering “Has anyone bought that yet?”

The same person should find the product useful in March when there is no party. They can save something they might buy for themselves or collect private ideas for someone who has never heard of the service.

**The promise** — Turn scattered ideas into a list people can act on. Let each guest choose confidently, preserve the surprise and keep the organiser out of routine coordination.

### 1.1 What would make this 10× better?

Test one primary claim. Starting with the same 20 product links, how long does it take to produce a correct, shareable list? Measure from the first interaction to a link that an independent guest can actually open. Include account setup, review and corrections. Compare with WishList.com and the participant’s normal method, with task order randomised. Report success rates separately from completion times. Never turn a failed attempt into a fictional time saving.

A tenfold improvement means the median paired baseline-to-product time ratio is at least 10 among participants who finish both tasks, with no fall in completion or correctness. Until measured, this remains a hypothesis. A separate audience-sharing test checks whether the parent can distribute different suggestions without maintaining duplicate lists.

### 1.2 Users and success

| Person | Job to be done | Evidence that it worked |
| --- | --- | --- |
| Organiser | Collect ideas once, decide who sees what and reuse the list | Shares a correct list and gets a reservation without intervening |
| Occasional guest | Choose a suitable gift in an unfamiliar mobile browser | Reserves, knows what to do next and can change their mind without signing up |
| Recipient | Express preferences without losing the surprise | Sees their wishes without purchase status, counts or buyer details |
| Private shopper | Remember ideas for themselves or someone else | Returns later to find, edit or mark a saved idea as bought |
| Support operator | Resolve abuse or blocked access | Can suspend a link or investigate an error without browsing private lists |

## 2. Scope and release boundaries

All MVP rows below are launch scope. Build in the order in section 12. An internal pilot can start before every launch criterion passes.

| Capability | MVP | Phase 2 | Phase 3 |
| --- | --- | --- | --- |
| Capture | Manual entry, one URL, 1–30 pasted URLs, image upload | Screenshots, barcode scanning, authorised list imports, browser extension and mobile sharing | Personalised suggestions and assisted maintenance |
| Lists | Multiple profiles, occasions, private ideas, search, tags, ordering and covers | Collaborative editing, native apps and recurring reminders | Creator storefronts and business workspaces |
| Wishes | Exact, any one, flexible, surprise, experience and contribution pledge | Verified offers and optional pooled payments | Personal recommendations and complementary gifts |
| Sharing | Separate revocable links, budget caps, option selection, QR codes, guest reservations | Gift exchanges, optional collaborative planning and richer invitations | Public creator pages and privacy-preserving delivery pilot |
| Shopping | Original merchant link, manually supplied alternatives, price snapshot and explicit purchase confirmation | Price history, alerts, product matching, country-specific offers and delivery data | Recommendations from consented preferences and purchase history |
| Revenue | Free. Measure the path to a retailer | Test disclosed affiliate links and optional premium features | Creator and business plans, partner fulfilment |

**Outside the MVP** — No checkout, collection of funds, card data, home addresses, public profile directory, child logins, social feed, background price monitoring, automatic purchase detection, in-app AI or native-app requirement. Sharing to WhatsApp uses the browser share sheet or a copied link. The app does not read private chats.

## 3. Reference scenario and core concepts

### 3.1 Leo’s birthday

The organiser creates a managed profile called Leo and one birthday list. They save the following wishes. All prices are illustrative.

| Wish | Class link | Family link | Recipient view |
| --- | --- | --- | --- |
| One space puzzle | Moon €12 or Mars €15 | Moon €12, Mars €15 or Galaxy €28 | All three options, no status |
| A book about rockets | Any book, up to €15. Used is welcome | Excluded by organiser | The idea and preferences |
| A trip to the planetarium | Excluded | A day out together | The experience |
| A telescope fund | Excluded | €120 target, pledges permitted | The wish without progress |

A class parent reserves Mars. Another class parent and Grandma both see “Someone has the puzzle covered.” Neither sees who chose it or which version. Leo sees exactly what he saw before. A release restores the original eligible options in each group. Grandma never learns about the class-only book through the family link.

**Acceptance fixture** — The four rows above must be reproducible with one list, two active guest links, one recipient view and no guest accounts. Use this same fixture for design review, integration tests and pilot interviews.

### 3.2 Vocabulary and ownership

| Term | Product meaning |
| --- | --- |
| Account | A signed-in adult who owns profiles, lists and private ideas |
| Profile | A recipient managed by one account, including the owner themselves. A nickname is enough |
| List | An occasion or ongoing set of wishes associated with one profile |
| Wish | One desired outcome. A normal wish can be covered once, even if it has several alternatives, unless the organiser wants several of it |
| Option | An acceptable choice for a wish. A blue size M jumper and a red size M jumper may be separate options |
| Offer | A retailer’s listing for an option. Two retailers selling the same jumper do not create two wishes |
| Audience link | A revocable permission to see a selected part of one list. Anyone with the link can forward it |
| Reservation | One guest’s commitment to take care of a normal wish. It is not proof of purchase |
| Pledge | An unpaid commitment towards a contribution target, expressed in the target currency |
| Private idea | An owner-only note or product saved for a person. It is never included by sharing a list |

A single wish belongs to one list in the MVP. All audience links reference that wish. Copying it to a new occasion creates a fresh, independent wish. The interface must explain that copies do not share reservations.

## 4. Experience and navigation

### 4.1 Key journeys

**From a family chat to a shared list**

1. The organiser opens the homepage, enters a list title and pastes links or types a wish. A local draft appears immediately.
2. They authenticate to save online. The draft returns intact. Product extraction starts and individual cards appear as results arrive.
3. They correct details, group equivalent products or alternatives and add personal notes. Unfinished items stay private.
4. They choose **Share**. Who it is for, all wishes and everything else are already decided, so one press creates the link. Each of these can be changed there, and a second link can expose a different subset.
5. They share using their preferred messaging app. The confirmation explains that anyone with the link can open it.

**From a guest link to a purchase**

1. The guest sees the occasion, a short message and eligible ideas. They can change the language and narrow the list by budget.
2. They select **I’ll get this** or a specific alternative. Wait for server confirmation before showing the wish as theirs.
3. The confirmation reads “Reserved for you. You still need to buy it.” The guest can visit a named retailer, buy elsewhere or arrange an experience.
4. On return, they choose **I bought it**, **I arranged it** or **Release**. They can save a private management link or request email recovery.

**From a passing thought to a future gift**

1. The owner chooses **Private ideas**, creates a person by nickname and adds a URL or note. The other person receives nothing.
2. The owner later finds it by search or tag, adds a size or budget, and marks it bought or dismisses it.
3. To put the idea on a list, the owner explicitly copies selected fields into a new draft and reviews the guest-facing text. Private notes and purchase history stay behind.

### 4.2 Screen contract

| Surface | Primary action | Required states |
| --- | --- | --- |
| Homepage | Create a list or paste links | Blank, restored local draft, offline, sign-in return |
| My lists | Resume the relevant occasion | First use, active, archived, search without matches |
| List editor | Add, organise or share wishes | Draft, importing, needs review, published, offline, conflicting edit |
| Wish editor | Save the intended outcome | Type-specific fields, variant warning, duplicate suggestion, invalid amount |
| Import review | Approve ready items | Per-row progress, edit, retry failed rows, discard, partial success |
| Share and preview | Generate the right link | Eligible items, exclusions with reasons, empty audience, copy, rotate, revoke |
| Guest list | Choose a gift | Available, covered, mine, empty budget range, all covered, revoked, stale |
| My commitment | Confirm, release or change a pledge | Reserved, bought, recovery, disconnected, withdrawn, closed |
| Private ideas | Save or find an idea | Person with no account, bought history, copy review |
| Settings | Control account and data | Preferences, email, export, delete, sign out |

On a phone, use a single column, a visible action on each available wish and a short confirmation panel. On desktop, allow a grid or compact list. Keep the primary action visible without hover. A guest should never have to close a sign-up modal to see the list.

If everything is covered, say so plainly and show any organiser message. Do not invent extra gifts or reveal hidden items. A subtle invitation to create a list belongs after a successful reservation, never in front of it.

## 5. MVP requirements for organisers

Requirement IDs are stable references for tickets and acceptance tests. “Must” applies to the MVP unless a later phase is named.

### ORG-01 · Account and drafts

- Start without registration. Store an unsaved draft in the current browser for up to 24 hours, clearly labelled “Only on this device”. Provide **Discard**. If local storage is unavailable, warn before navigating away.
- Require an adult account to sync, fetch product metadata, upload media or publish. Offer email verification and Google sign-in. Restore the exact draft after sign-in or cancellation. Never silently attach a previous user’s draft on a shared device.
- Give the draft a stable creation key. Repeated callbacks or retries must create one remote list. Clear the browser copy only after confirmed save or explicit discard.

**Pass when** a visitor can create a named local draft, refresh, sign in and see the same data exactly once. An unrelated account cannot retrieve it from the server.

### ORG-02 · Profiles, lists and lifecycle

A profile requires only a display name. Allow an optional avatar and preference note. Managed profiles have no independent login. Never ask for a child’s legal name, school, address or full date of birth. Use occasion dates where needed.

A list requires a profile and title. Optional fields include occasion, date, time zone, greeting, cover, theme, default language and currency. Offer three accessible visual themes, a neutral fallback cover and optional user-supplied artwork. Users can maintain several active lists per profile.

| State | Behaviour |
| --- | --- |
| Draft | Owner only. No active shared view |
| Active | At least one link has been issued. Each link grants only its configured view. Revoking the last link leaves an unshared active list |
| Closed | All guest browsing and new commitments stop. Existing guests get a limited receipt view. Organiser can review outcomes |
| Archived | Closed and removed from the main dashboard. Readable by owner, with the same receipt deadline |
| Deleted | Access ends immediately. Background deletion follows section 10 |

An occasion date does not silently close a list. Prompt the owner to close it. Reuse an occasion by copying selected wishes, excluding all reservations, share links and private data. A closed list stays closed. An ongoing list can remain active indefinitely.

**Pass when** archiving an active list requires confirmation of closure, old links stop working, and a copied list starts as a private draft.

### ORG-03 · Wish types and validation

Every wish requires a title of 1–120 characters. Permit a note up to 1,000 characters, a priority, tags, image, optional preferred price or budget and relevant size, edition, colour or condition. Store notes as plain text. A URL is optional.

| Type | Owner input | Guest commitment | Completion rule |
| --- | --- | --- | --- |
| Exactly this | One specified item and optional offers | Reserve that item | One active reservation or purchase covers it |
| Any of these | Two to ten acceptable options | Pick one eligible option | All alternatives become covered together |
| Something like this | Example and required characteristics | Accept the stated constraints | One commitment covers the request |
| Surprise me | Theme, likes and optional exclusions | Choose their own gift | One commitment covers the theme |
| Experience | Description, optional location and scheduling note | Offer to arrange it | Mark arranged instead of bought |
| Contribution | Purpose, positive target and currency | Pledge an amount | Sum of active pledges reaches target |

Support up to five offers per option in the pilot. Preserve the chosen variant separately from general product text. A second store for the same product is an offer. A genuinely different acceptable product is another option. The owner chooses which relationship applies. No automated merge can change it. After first publication the wish type is locked. To change it, withdraw the old wish and create a new one.

**Pass when** a book without a URL, a three-option puzzle and one product from two shops can all be shared and reserved correctly. An invalid target or empty option cannot be published.

### ORG-04 · Organising and retrieving

- Search by title, merchant, note or tag in the current authorised collection. Support priority, custom order, newest first and price within one currency. Unknown prices appear last. Allow filtering by tag, status where permitted and price.
- Support keyboard-accessible move up/down and optional drag-and-drop. Preserve order when a link hides some items. Do not send original indices or counts that reveal exclusions.
- Allow a private idea to belong to a person with no account. Add personal notes, an optional date, price and bought/dismissed state. Never include these in guest search, exports for guests, invitation previews or public metadata.

**Pass when** searching for a private term from a guest link returns no results, moving a wish survives reload, and changing a private note never changes a published copy.

### IMP-01 · Capture and bulk review

Accept one link, line-separated links or a pasted block containing up to 30 links. Show invalid rows and retain excess input for the next batch. Never silently truncate. A manual wish is always one action away.

1. Parse and validate each URL. Remove known tracking parameters while preserving selectors such as colour and size. Show the final merchant domain.
2. Identify identical URLs within the batch and likely duplicates in the destination list. Offer **Skip**, **Keep separate**, **Add store** or **Group as alternatives** when applicable. Never collapse variants automatically.
3. Save a durable batch and one job per eligible unique URL. Process independently, with a starting concurrency of four per batch and two per merchant across active jobs. Bound total execution using leased slots in Convex.
4. Prefer permitted merchant data or structured product metadata. Fall back to page metadata and finally manual entry. Do not execute arbitrary merchant scripts or bypass access restrictions.
5. Extract title, original URL, image where permitted, price, currency, merchant, brand, model, product identifiers, selected variant and explicit availability when present. Record provenance and observation time. Keep unknown fields empty.
6. Present **Ready**, **Needs review**, **Duplicate** or **Couldn’t fetch** for each row. Let users edit, discard, retry or approve ready rows in bulk. No item becomes guest-visible solely because extraction succeeded.

| Failure | Behaviour |
| --- | --- |
| Unsupported store, blocked fetch or login required | Keep the validated link and domain, offer manual fields, never request shop credentials |
| Price range, conflicting currencies or unclear variant | Show the ambiguity and require review before using the amount for a cap |
| Timeout or temporary merchant error | At most two bounded retries with backoff. Preserve manual edits if a late result arrives |
| Broken or unsuitable image | Show a neutral placeholder and offer upload. Do not fail the whole wish |
| Owner leaves halfway through | Resume persisted results on return. Do not rerun completed jobs |
| Too many requests | Show the limit, next retry time and manual entry. Keep the draft |

**Pass when** a mixed batch of 20 valid, duplicate, unsupported and malformed entries accounts for all 20 inputs. Retrying twice cannot add a second copy, lose edits or publish a row.

### IMP-02 · Store coverage and accuracy

Support saving valid public product links from any store as manual entries. **Automatic extraction has a named supported-store list.** Start by testing candidate domains for LEGO, Smyths, Thalia, IKEA, MediaMarkt, eMAG, Altex and Italian retailers selected from pilot usage. Treat each country domain as its own integration. Evaluate Amazon through permitted sources, with a link-only fallback. These are candidates, not promises of access or partnerships.

A domain enters supported status after a permission review and a test set of at least 20 representative product pages covering variants, sales, missing prices and out-of-stock cases. Maintain at least 100 checks across five qualifying domains for the first public release. Flag regressions by domain. Unsupported traffic remains visible in overall coverage reporting.

**Pass when** at least 95% of the supported test set has the correct title, destination, displayed price and currency when present, no invented price when absent, and no silently incorrect variant. Report image coverage separately. Disable a faulty parser before displaying systematically wrong prices.

### IMP-03 · Images and price provenance

Upload a cover or product image from the device. Accept JPEG, PNG and WebP up to 5 MB and 16 megapixels. Validate content, normalise orientation, strip metadata and create a bounded thumbnail. Reject unsupported, malformed or oversized input. Apply the same controls to any permitted imported image. Store only processed images in private R2. If safe processing is unavailable, keep the wish and use a placeholder.

Mark amounts as **Entered by organiser** or **Seen on [date]**. Label unknown prices honestly. Prices do not update automatically in the MVP. A merchant visit is the final check for availability, delivery and total price.

## 6. Audience sharing, privacy and languages

### SHR-01 · Create the right view

Each list supports multiple independently revocable links. The organiser gives each one a private label, selects the guest or recipient role, can leave out wishes and options, and may add a custom greeting, budget cap, language or expiry. The label “Class parents” never appears to guests unless included deliberately in the greeting.

- Start with everything selected, for gift givers and a ready name, so that sharing needs no decision. Say in a few words what the link shows before it is created.
- A new link for gift givers shows later wishes by itself, and the organiser can switch that off for the link or for one wish. A recipient link does not. New options and offers appear wherever their wish does. Whatever an organiser left out never comes back by itself.
- Intersect the approved selection with the current budget rule. For exact products, include only eligible offers at or below the cap. A wish stays visible if any permitted option qualifies. If one alternative remains, offer it directly without hinting at others.
- For open-ended wishes, use the owner’s stated upper budget. For a strict cap, exclude unpriced, ambiguous and other-currency entries. Exclude contributions by default from capped links. Explain exclusions to the organiser privately.
- A cap reflects recorded item prices. Do not imply that shipping or later price changes are covered. An increase above the cap removes that offer. A decrease cannot add an option that was never approved.
- Offer the preview beside the decisions. Do not require it. Prevent publishing an empty selection. If later changes empty a view, show “No ideas available right now” with no hidden counts.
- Generate a copyable link, native share action and a locally generated QR code. Use generic link previews with no personal details. Provide **Copy again**, **Rotate**, **Revoke** and clear expiry information.
- Rotating invalidates the old link and sessions under its version. Revocation does not release an existing gift or grant guests broader access through receipts.

**Pass when** the €15 link never returns a €28 option, including in the API, thumbnails, search, page metadata, error bodies or counts. Changing client-side filters cannot override link permissions.

### SHR-02 · Who sees what

| Information or action | Organiser | Recipient view | Other guest | Guest who committed |
| --- | --- | --- | --- | --- |
| Edit list and sharing rules | Yes | No | No | No |
| See published wish details | All | Selected | Selected | Selected, plus own receipt |
| See coverage | Hidden by default | Never | Covered or available | Own state |
| See contribution progress | Hidden by default | Never | Aggregate only | Aggregate and own amount |
| See chosen option or buyer | Only after explicit reveal, optional display name and chosen option only | Never | Never | Own details only |
| Confirm or release a commitment | Void a stale one after reveal | No | No | Own only |
| See owner’s private ideas and notes | Yes | No | No | No |

A recipient link is read-only. An owner editing a surprise list must not see badges, sorting changes, counts, notifications or disabled controls based on reservations. Preview uses simulated states unless the owner explicitly opens **Reveal gift coordination** and confirms a spoiler warning. Record the reveal without including gift details in analytics. Require the same warning before reviewing closed-list outcomes or entering a live guest view from a recognised owner session. Require confirmation again on a new session.

Separate links prevent accidental spoilers. Anyone deliberately opening a forwarded guest link can see that view. Describe this limit at sharing time. The role switch in the initial concept is an organiser preview control only.

### SHR-03 · International behaviour

Localise navigation, validation, guest confirmations, recovery email, dates and number formatting in English, Dutch, French, German, Italian, Romanian and Spanish. Resolve language using explicit choice, link default, browser preference, then English. Translate the titles, notes, terms and options of ideas automatically into the language of whoever reads them, say so, and let them see the original. The name of a list and the greeting of a link stay as written. *Since January 2027. Before, personal notes were never translated.*

Use ISO currency codes and integer minor units with currency-specific precision. Support at minimum EUR, RON, GBP and USD. Default to EUR for Germany and Italy and RON for Romania. Localised formatting must not change the stored value. A guest may change the display language without changing the amount or merchant country. No live conversion in the MVP. Use the organiser’s IANA time zone for event dates and link expiry.

**Pass when** a Romanian guest can reserve a euro-denominated item from a German list in Romanian, and the same amount, variant and status remain visible in the Italian view.

## 7. Reservations, recovery and contributions

### RSV-01 · One commitment per wish

An organiser can say that a wish may be covered several times, by up to 20 people or by as many as want to. Each guest covers one, and each browser only one. Other guests see how many are still wanted. The recipient does not, and nothing tells the organiser before the reveal. Everything below then applies to each of these commitments, and the wish is covered once the last one is taken.

A guest needs neither an account nor an email address. A guest signing up later does not gain access to any other browser’s commitments. A short display name is optional. When an available item has a store link, offer **I’ll get this** prominently and allow **View shop** for research. If leaving without reserving, ask once whether to reserve first, with a clear way to continue browsing. A shop click never creates a purchase record.

| Current state | Action | Result for the guest | Result for other guests |
| --- | --- | --- | --- |
| Available | Reserve eligible option | Reserved for you | Covered across all links |
| Reserved | Confirm bought or arranged | Bought or arranged | Covered |
| Reserved | Release | Released | Available if still published |
| Bought or arranged | Undo confirmation | Reserved for you | Still covered |
| Reserved | Organiser voids after explicit review | Reservation cancelled | Available if still published |
| Any | List closes | Receipt becomes read-only | Guest list unavailable |

Reserve and release take effect only on server acknowledgement. A failed request must not tell someone to buy. When a request times out, retain the original request key and check its outcome before retrying. Never queue an offline reservation as if it were confirmed.

**Concurrency rule** — One Convex mutation rechecks the active link and version, visibility, item revision, list state, option and reservation slot. It reads and changes the same canonical slot for every competing choice. Two simultaneous attempts produce one success and one “Someone just reserved this” response. A repeated request from the winner returns the same result. A conflicting reuse of the same request key fails.

**Stale commitments** — No automatic release after an arbitrary timeout. Someone may already have bought the gift offline. Offer a single optional reminder after 48 hours if the guest requested it, supplied an email, still holds the unconfirmed reservation and the occasion has not passed. After seven days, flag an unconfirmed commitment only in the organiser’s revealed coordination view. The organiser may void it after checking with the group and acknowledging the duplicate risk. Never void a confirmed purchase automatically.

**Edits and withdrawals** — Store a snapshot of the chosen details at commitment time. Editing a shared wish never silently changes that commitment or opens another slot. For a material change, the form says what holders are going to see, and it prompts them to review on return. A withdrawn wish disappears from all guest lists. The holder sees “This idea was withdrawn. Check with the organiser before buying.” Allow release while the list is active. Preserve a minimal receipt for an already bought item.

**Pass when** 50 simultaneous attempts against the same puzzle through different links and options leave exactly one active holder, or exactly three if three are wanted. A retry after a lost response returns that holder’s receipt. A stale browser cannot reserve an option removed moments earlier.

### RSV-02 · Manage without an account

- Bind the commitment to a private browser session. Show **Manage my gifts** on that device. A guest can save a private recovery link after success and optionally send it to their own email.
- Explain that clearing browser data or switching out of an in-app browser can lose access. Offer **Copy recovery link** and email before the guest leaves. Never make either mandatory.
- A recovery link exchanges a single-use token for permission over one commitment only. Require an explicit action to complete exchange so mail scanners do not consume it. Expire the token after 24 hours and show that deadline beside the copy action. An authorised holder can issue another.
- A guest who supplied an email can request a fresh recovery message using that address and a non-secret receipt reference. Provide the same acknowledgement whether a match exists or not. Rate-limit sends. Possession of a list link, nickname or reference is never sufficient to assume ownership.
- If all access is lost and no email was provided, explain how to contact the organiser outside the app. The organiser may follow the stale-reservation process. Support cannot transfer ownership based on a claimed identity.
- If the audience link is revoked, the holder retains only the minimal receipt and management rights, never ongoing list access. Keep the receipt’s selected title, recorded variant, state and reference. Remove images, live offers, profile details and all unrelated content. Closure makes the receipt read-only for 30 days. Account deletion ends all access.

**Pass when** a guest can reserve in an in-app browser, recover on another device and release the item without registering. The used token fails on replay and cannot reveal other gifts.

### PLG-01 · Non-payment contributions

The organiser sets a target and currency. Show **Pledge** and the explanation “No money moves here. Arrange payment directly with the organiser.” Show a remaining amount and progress to guests with access. Hide identities, individual contributions and payment details. The organiser can see individual amounts and optional display names only in the revealed view. An organiser may void a pledge after the guest requests withdrawal outside the app and the organiser confirms the change. Show the correction to the original holder.

Validate a positive integer amount in the target’s minor units. A target edit always requires an explicit review of pledge totals before changing it, even when there are no pledges. Warn about spoilers before showing any balance. An atomic mutation updates the guest’s pledge and aggregate. Reject amounts above the remaining balance without silently lowering them. Permit a holder to reduce or withdraw an unpaid pledge before closure. One pledge per guest session per wish, editable through the same receipt mechanism. If the total reaches the target, show **Fully pledged**, never **Paid**. The target currency cannot change after publication. A target reduction cannot silently invalidate existing commitments.

**Pass when** two €40 requests compete for €50 remaining, one succeeds, the other sees €10 remaining, and no transaction, payment fee or cash balance is created.

## 8. Experience quality and failure handling

| Area | Release requirement |
| --- | --- |
| Mobile | Verify at 320, 390 and 768 px, including iOS Safari, Android Chrome and at least one WhatsApp in-app browser per platform. No clipped primary action or forced app install |
| Desktop | Verify at 1,440 px with current Chrome, Safari and Firefox. Support keyboard-only editing and guest flows |
| Accessibility | Target WCAG 2.2 AA. Use visible focus, meaningful labels, readable contrast, 44 px primary touch targets, text equivalents for status and announced success or error messages |
| Performance | Target p75 largest contentful paint under 2.5 seconds and interaction latency under 200 ms on guest pages. Target p95 reservation response under 1.5 seconds in launch markets, excluding offline attempts |
| Freshness | Refresh guest availability on focus and after a write. While visible, refresh a compact version check at most every 10 seconds. Stop polling when hidden. The write transaction remains authoritative |
| Offline or outage | Keep unsaved owner edits locally with a warning. Disable guest writes until reconnected and revalidated. If availability is uncertain, display “Check availability again” |
| Broken or suspicious shop link | Display the merchant host before navigation, allow reporting and keep a manual option. No automatic redirect on page load |
| Transactional email | Send only requested recovery messages and opted-in reminders, in the chosen language. Email failure must never roll back a reservation |
| Privacy | Generic social preview, no address fields, no recipient data in page URLs, no third-party tracking on guest pages |

## 9. Engineering specification

### 9.1 Responsibilities

```mermaid
flowchart TD
    O[Signed-in organiser] -->|List edits| C[Convex owner functions]
    O -->|Private media| W[Cloudflare Worker]
    G[Guest browser] -->|Link and receipt requests| W
    W -->|Authenticated request| H[Convex HTTP action]
    H --> I[Internal queries and mutations]
    I --> D[(Convex records)]
    C --> D
    W -->|Authorised objects| R[(Private R2 bucket)]
    D -->|Scheduled jobs| J[Convex actions]
    J -->|Import job| W
    J -->|Requested mail| E[Email provider]
```

The diagram shows the main request paths. The Worker also serves the static application to both browsers. Only the Convex transaction can confirm a reservation.

| Component | Owns | Boundary |
| --- | --- | --- |
| Cloudflare Workers with static assets | Vite, React and TypeScript application, public pages, same-origin guest API, authorisation gateway for media, import fetches, throttling and health endpoint | No independent copy of current availability |
| Convex | Canonical records, ownership, permissions, reservations, pledge totals, reactive owner queries, job state, scheduling and deletion workflow | Every business invariant is enforced here, even when the Worker has already validated a request |
| Cloudflare R2 | Private processed product images, covers and thumbnails under opaque keys | No public bucket, permanent public object link or list data in filenames |
| Clerk, proposed | Adult organiser login with email or Google and a verified identity for Convex | Guest flows do not depend on Clerk |
| Resend, proposed | Requested recovery mail and optional reminders | Send only after a committed transaction. No advertising or tracking pixels |

Use an EU Convex deployment and an R2 bucket with EU jurisdiction, subject to plan and budget verification before provisioning. Set the R2 jurisdiction in the Worker binding too. A location hint alone does not provide equivalent placement control. Select the Convex region before launch because a later move requires migration to a new deployment. Review identity, email, logs and edge processing separately before making any data-residency statement.

### 9.2 Request paths

**Owner reads and writes** — The signed-in app calls typed Convex queries and mutations with the Clerk identity. Derive the owner from the validated identity on every call. Reject missing identity and cross-account references. Use separate response shapes for ordinary editing and explicitly revealed coordination. Use the Worker for tasks requiring R2 or controlled external access. Forward the authenticated owner context and have Convex authorise the specific resource.

**Guest reads and writes** — A link such as `/g/<public-id>#<secret>` opens a generic shell. Exchange the fragment through a same-origin POST, remove it from browser history and establish a secure, HttpOnly, SameSite session. The public ID alone is useless. Verify fragment preservation in target messengers and QR scanners. If a client strips it, explain how to reopen the complete link. Never accept a weaker ID-only fallback.

The Worker calls a protected Convex HTTP action with a short-lived authenticated service request. Validate the service credential, request freshness, route and payload before invoking internal functions. Each query or mutation rechecks the guest grant, link version, expiry and scope. No generic public Convex method may accept a client-supplied owner ID or return full owner documents. Use established authentication libraries and separate rotatable credentials per environment.

**Media** — The Worker requests authorisation for the exact media ID and audience, then reads the object through its private R2 binding. Unauthorised, removed and revoked objects return a neutral unavailable response. Use private, no-store responses for sensitive data. Cache only public application assets on the shared CDN. A cached thumbnail must never bypass a revocation.

**External work** — The mutation creating a job also schedules it. A Convex action obtains a lease and invokes an authenticated Worker endpoint using a job reference. The Worker resolves the approved task, performs the bounded fetch or upload and returns a structured result. A final mutation applies it only if job version, owner and item still match. No external I/O runs inside the reservation transaction.

### 9.3 Minimum data model

Each row names a logical record. Split tables as needed to keep reads bounded and sensitive fields isolated. Record timestamps and revisions where concurrent updates are possible. Use indexed lookups and cursor pagination, with 30 visible wishes per page by default.

| Records | Key data | Required indexed access or invariant |
| --- | --- | --- |
| `accounts`, `profiles` | Identity subject, locale, time zone, nickname, owner, preferences | By identity and owner. No child credential |
| `lists` | Owner, profile, title, occasion, date, theme, currency, state, revision | Owner and state, profile and date |
| `wishes` | List, kind, title, public note, order, priority, tags, publication revision | List and order. Separate owner-only notes |
| `options`, `offers` | Wish, variant, required attributes, URL, host, price, currency, provenance, observed time | Wish to options, option to offers, owner-scoped duplicate lookup |
| `privateIdeas` | Owner, person, private notes, tags, status, optional source details | Owner and person, owner-scoped search only |
| `shares`, `shareSelections` | List, role, version, expiry, budget, token digest, approved item and option revisions | Public ID, list, share and eligible selection. Keep raw tokens out of query responses |
| `guestSessions`, `grants` | Session digest, share ID and version or receipt ID, expiry | Session and scope. Rotation invalidates share grants only |
| `wishSlots` | Wish ID, current holder reference or pledge aggregate, revision | One canonical row created with each wish. All conflicting writes touch it |
| `commitments` | Slot, guest reference, selected option snapshot or amount, state, revision, request key | Slot and state, guest and status, actor and operation key |
| `recovery`, `contacts` | Receipt, one-time token digest, expiry, used time, protected optional email and reminder choice | Digest and expiry, receipt reference. Never in guest list projections |
| `batches`, `jobs`, `outbox` | Input position, owner, state, lease, next attempt, deduplication key, safe error class | Batch and row, state and due time, unique logical operation |
| `media` | Owner, parent object, opaque R2 key, verified type, bytes, processing state | Parent, owner, state and age for cleanup |
| `auditEvents`, `reports` | Action category, actor class, resource reference, time, resolution | Resource and time, unresolved reports. Exclude note contents and raw links |

Indexes support lookup. Enforce uniqueness through transactional reads and writes, not by assuming an index rejects duplicate values. Keep shared availability separate from ordinary owner query dependencies to prevent spoilers through live updates.

### 9.4 Interface contracts

These are logical interface names. Implement owner operations as typed Convex functions and guest operations as same-origin Worker routes. Return allowlisted fields only.

| Operation | Input | Success and failure behaviour |
| --- | --- | --- |
| `lists.saveDraft` | Draft key, profile, fields, expected revision | Returns list ID and revision. Stale edit prompts reload or merge |
| `imports.start` / `imports.review` | Destination, rows, batch key, review choices | Returns resumable progress and committed item IDs per row |
| `shares.preview` / `shares.publish` | Role, selected revisions, budget, expiry | Owner sees excluded reasons. Publication fails if the preview is stale |
| `shares.rotate` / `shares.revoke` | Owned share and version | Invalidates prior grant immediately. Other links remain valid |
| `POST /api/guest/exchange` | Public ID and secret | Session grant or generic unavailable message |
| `GET /api/guest/lists/{id}` | Session, page cursor and permitted filters | Sanitised view and opaque version, scoped to this audience |
| `POST /api/guest/reservations` | Share, wish, selected option, revision, request key | Receipt or conflict. Never disclose the winner |
| `POST /api/guest/pledges` | Wish, amount, currency, request key | Receipt and aggregate or conflict with updated remaining amount |
| `POST /api/receipts/{id}/change` | Holder grant, valid transition, expected revision, request key | Updated state or conflict. A share grant alone is insufficient |
| `POST /api/recovery/request` / `exchange` | Receipt and email, or one-time token | Neutral acknowledgement or single-receipt grant |
| `POST /api/media` / `GET /api/media/{id}` | Authenticated upload or scoped read | Media ID or authorised bytes. Never return credentials or storage keys |

Use 400 for malformed input, 401 for a missing owner session, 404 for undiscoverable or inaccessible resources, 409 for conflicting state, 429 with retry guidance for limits, and 503 for temporary unavailability. Include a safe correlation ID. Recheck permissions before returning an idempotent result. Store write keys per actor, operation and payload for at least 24 hours. Persistent slot state still prevents duplicate commitments after keys expire.

### 9.5 Jobs, media integrity and cost limits

- Persist queued, leased, succeeded, failed and cancelled states. A scheduled sweep reclaims expired leases. External actions need explicit retries. Check job completion before running them again.
- Use stable operation keys for email and object creation. Retry transient email errors within a bounded window. Do not retry a message of uncertain delivery beyond the provider’s deduplication window without reconciliation.
- Reserve a pending media row first. Upload to a versioned opaque key, verify processing and attach in a mutation. If that fails, delete the orphan on a sweep within 24 hours. On removal, revoke reads first and retry physical deletion until confirmed.
- Initial pilot limits per organiser are 10 profiles, 25 active lists, 200 wishes per list, 10 active audience links per list and 100 extraction attempts per day. Make these configurable and warn before reaching a limit. Never block existing receipts or data export because an import quota is exhausted.
- Target at most **US$5/month in incremental pilot infrastructure spend** using available free allowances. This is a budget target, not a quote. Meter Worker requests and CPU, Convex calls and bandwidth, R2 operations and bytes, and email deliveries. Estimate spend weekly and per 1,000 active lists. Alert at 50% and 80% of the budget. At the limit, pause optional extraction, new media and extra reminders before impairing existing reservations. Limit new pilot admissions if core traffic would exceed budget.
- Separate local, test and production data, credentials and buckets. Deploy backward-compatible schema changes first. Provide feature switches for each importer, uploads, mail and new link creation. A rollback must preserve access to existing commitments.

## 10. Privacy, security and operations

### 10.1 Required controls

| Risk | Required mitigation | Verification |
| --- | --- | --- |
| Forwarded or guessed links | Generate high-entropy secrets with a standard secure generator. Keep a digest for validation. For owner re-copy, keep a separate authenticated encrypted copy accessible only through a fresh owner authorisation. Rotate and revoke independently | A public ID or expired link grants nothing, including after a prior successful visit |
| Accidental spoilers | Separate owner, recipient, guest and receipt responses. No hidden status fields in HTML, accessibility labels, counts, order, version markers, push messages or recipient emails | Compare the recipient response and rendered page before and after a claim |
| Untrusted imports | Server-side fetches only for approved HTTPS merchant hosts and image hosts. Enforce an egress policy excluding private, reserved, local and metadata destinations. Check every redirect manually, including host and port. Reject credentials, unsafe schemes and unapproved destinations | Run policy tests on controlled fixtures. Unknown hosts remain link-only if safe to show |
| Unbounded merchant work | Per-attempt timeout of 8 seconds, maximum 3 validated redirects, 2 MB decompressed HTML, 5 MB images, no cookies or user credentials. Respect merchant permissions and rate limits | A slow page cannot stall the entire batch. Never store raw HTML |
| Abusive or misleading links | Show the destination host, prohibit executable URL schemes and embedded HTML, use safe outbound navigation with no referrer and no opener. Provide a report action | A report can suspend one link without affecting unrelated lists |
| Session abuse and spam | Same-origin checks, CSRF protection for cookie-authenticated changes, layered request limits, separate email throttles and challenge only anomalous traffic | Legitimate guests on shared Wi-Fi can reserve different gifts. Repeated abusive attempts are throttled |
| Image leakage | No public R2 domain. Verify resource membership before each read, remove metadata and reject active formats. Never proxy arbitrary URLs through the media route | Direct storage access and a different audience’s media ID both fail |
| Sensitive logs | Exclude request bodies, secrets, raw URLs, names, email, wish text and images from analytics and traces. Use restricted operational logs and scrub error reports | Sample production-like logs during every access-path test |

### 10.2 Data lifecycle and pilot operations

- Provide account export in readable JSON with a media manifest and authenticated media download. Include the owner’s own content, not guests’ contact details or unrevealed buyer information. Offer guests a way to remove saved contact details separately from releasing a gift.
- Default session lifetime is 30 days, renewable on authorised activity. Purge expired recovery tokens promptly. Delete guest contacts and identifiable receipts 30 days after closure, and remove contact data earlier on a verified request. Reconfirm the need for stored contacts on ongoing lists after 12 months without activity.
- Delete raw import inputs within seven days after review or abandonment. Retain only approved source links, structured metadata and non-sensitive operational counts. Keep application logs for 14 days and redacted security audit events for 90 days as pilot defaults.
- Require fresh authentication and explicit confirmation for account deletion. Disable access immediately, revoke all links and grants, cancel jobs and remove active records and R2 files within 30 days. Track failures, include identity-provider cleanup and document backup retention before onboarding real users. A restore must reapply deletion records before serving traffic.
- Before a public launch, review privacy notices in all seven languages, processor terms, data transfers, retention, optional analytics, child-related content and merchant reuse permissions for the intended markets. These are product requirements, not a legal compliance certification.
- Provide a restricted support view for report triage, suspension, job retry and correlation-ID lookup. Audit privileged actions. Never allow routine support access to guest tokens, private notes or unrestricted impersonation.
- Expose `/healthz` without secrets. Alert on any confirmed double allocation, cross-audience exposure, rising reservation errors, overdue jobs or deletion failures. On a consistency incident, disable affected writes, retain the last confirmed state and reconcile before reopening. Never clear all reservations as a recovery shortcut.

## 11. Measurement and validation

### 11.1 Measurement dictionary

**Primary outcome** — The percentage of newly shared lists that receive at least one valid guest commitment within seven days without the organiser having to intervene. Exclude owner previews, test accounts, internal traffic and commitments immediately reversed in the same session. Track reported off-platform help separately during the pilot.

| Metric | Proposed objective | Measurement |
| --- | --- | --- |
| First draft | Median under 15 seconds | First meaningful input to a named locally saved list. Report sign-in and first share separately |
| Single capture | Median under 3 seconds of user effort | Active time to paste and submit one link. Separately report end-to-end wait and correction time |
| Bulk capture | Median under 60 seconds | Submission of 20 supported URLs to 20 reviewable results. Also report total time to an accurate shared list |
| Supported import accuracy | At least 95% | Section 5 test set. Also report unsupported share, field corrections, image success and timeouts |
| Guest reservation | Median under 10 seconds | Opening a guest link to confirmed reservation for a predetermined item, including page load |
| Guest independence | At least 90% | Observed first-time guests who reserve without help. Include low-confidence smartphone users |
| Activated lists | At least 60% | Primary outcome among lists with a complete seven-day observation window |
| Guest-to-organiser conversion | Aim for 10% within 30 days | Consenting guest sessions that later create a saved list, divided by eligible consenting guest sessions. Report the measurable share |
| Repeat usefulness | Aim for 25% within 30 days | Organisers with an activated list who add another idea or create another list on a later day within 30 days of first activation |
| Trust | Zero system double allocations, unintended disclosures or mandatory guest registrations | Invariant monitoring, access tests and resolved support cases. Count user-reported offline duplicates separately |

Targets are hypotheses. Report denominators, medians, p95 where useful and failure rates. Separate timed usability sessions from production events. Do not equate an outbound click, pledge or self-reported purchase with revenue.

### 11.2 Events

| Funnel | Events | Allowed properties |
| --- | --- | --- |
| Create | `draft_started`, `draft_saved`, `account_linked`, `list_saved` | Language, anonymous test cohort, duration bucket |
| Capture | `import_started`, `row_resolved`, `row_corrected`, `wish_approved` | Batch size, supported merchant code, outcome, corrected field category |
| Share | `preview_opened`, `share_created`, `share_opened`, `share_revoked` | Role, count bucket, budget filter present, channel when known |
| Coordinate | `reserve_attempted`, `reserve_confirmed`, `reserve_conflict`, `commitment_released`, `pledge_changed` | Wish kind, result, latency bucket, server request reference |
| Follow through | `retailer_opened`, `purchase_marked`, `receipt_recovered`, `list_closed`, `idea_saved` | Action category and result only |

Derive authoritative commitment events from committed state. Deduplicate by operation key. Use restricted pseudonymous joins where justified and aggregate early. Keep product analytics separate from link secrets. No recording of guest screens or keystrokes.

## 12. Delivery plan and release tests

### 12.1 Build sequence

| Milestone | Work | Exit condition |
| --- | --- | --- |
| M0 · Prove the riskiest assumptions | Test five merchant domains, fragment links in messaging apps, R2 image processing, private grants and a concurrent Convex reservation | Evidence of feasible imports and one winner across two links. Record unsupported cases before promising coverage |
| M1 · End-to-end birthday | Sign-in, one profile, manual wishes, two audience links, a guest reservation, release and private receipt | Run Leo’s puzzle example on two phones. No email, payment or importer dependency |
| M2 · Capture and organise | Bulk jobs, review, variants, images, search, private ideas and reusable lists | Complete a mixed 20-link batch after a refresh, then publish selected entries |
| M3 · Full MVP | Six wish types, cap rules, QR, themes, localisation, recovery, reminders and lifecycle | All acceptance scenarios below pass on mobile and desktop |
| M4 · Family pilot | Invite 20–30 consenting households with upcoming occasions, observe first use and review after the event | Record metrics, top failure reasons, support burden and actual infrastructure cost |
| M5 · Public release | Address pilot findings, confirm launch markets, check budgets and restore procedures, publish localised help | Release conditions below met. Increase traffic gradually by market |

**First engineering ticket** — Create Leo’s one-wish fixture with two independently revocable links and three options in Convex. Serve the guest view through a Worker. Reserve Mars on one phone and verify the alternative options close on the other. Test simultaneous requests before investing in catalogue integrations.

### 12.2 Acceptance matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| T01 | Cancel sign-in, retry it and replay the callback | ORG-01 creates one saved list with the original content |
| T02 | Upload 30 URLs, include duplicates and failures, reload during processing | IMP-01 retains every row and never duplicates an approved item |
| T03 | Two products differ by size, two URLs sell the same size | ORG-03 preserves variants and allows explicit offer grouping |
| T04 | Compare the class and family payloads, then attempt direct access to an excluded image | SHR-01 excludes unauthorised data at every layer |
| T05 | Race 50 requests across links, replay the winner and retry with a different payload | RSV-01 records one holder, returns a stable receipt and rejects conflicting reuse |
| T06 | Compare owner and recipient screens before and after a reservation | SHR-02 preserves the surprise, including status indicators and ordering |
| T07 | Revoke one audience while another remains open | Old browsing grant fails immediately. Other audience still sees the existing commitment |
| T08 | Confirm bought, undo, release and recover from another browser | Only the holder can transition the commitment. Recovery is scoped and single-use |
| T09 | Make concurrent pledges, then reduce one | PLG-01 never exceeds the target. Remaining amount updates with no cash movement |
| T10 | Simulate a merchant timeout, failed email, broken upload and late worker callback | Manual work remains available. No lost claim, stale overwrite or persistent orphan |
| T11 | Copy a private idea with sensitive notes into a family list | Only reviewed guest fields appear. The private source is unchanged |
| T12 | Change language, filter by budget and open a mixed-currency set | Text changes correctly. Amounts and variants remain intact. Cap rules exclude unsupported currencies |
| T13 | Remove an item, close the list, archive it and copy it for next year | Existing receipt rules hold. No past guest, token or commitment is copied |
| T14 | Delete the owner during an import, then retry a failed cleanup | No restored access or resurrected media. Deletion completes within the policy window |
| T15 | Use screen reader, keyboard and small-screen touch controls through all primary actions | No inaccessible action, ambiguous confirmation or focus loss |
| T16 | Interrupt connectivity just after reserve, then return to the page | The outcome is checked before resubmission. Never show an unconfirmed success |

### 12.3 Pilot decision

Run paired tasks with organisers and unassisted sessions with guests, including relatives who rarely install apps. Use a standard mixed-store dataset, plus each household’s real preferences with permission. Ask after the event how many clarification messages, duplicate gifts, wrong variants and abandoned reservations occurred. Record which ideas people saved again after the event.

**Release conditions** — All 16 acceptance scenarios pass. No unresolved access leak, double allocation, data loss or materially wrong variant. Supported-store accuracy reaches 95%, at least 90% of observed guests reserve independently, and at least 60% of mature pilot lists activate. Verify a restore, revoke a production-like test link, validate actual cost against the pilot budget and finish the privacy review. If the sample is too small, continue the pilot and publish the denominators internally. Do not use the 10× claim in marketing without the paired evidence.

## 13. Phase 2

**Goal — Turn occasional use into a shopping habit.**

Start after the MVP pilot demonstrates independent guest use and reliable capture. Each workstream is independently releasable. Order them by user evidence. Expand data coverage before adding automatic recommendations.

| ID | Requirement and user value | Dependencies and definition of done |
| --- | --- | --- |
| P2-01 | **Price monitoring.** Owners follow a product, set a threshold and choose delivery channel or digest. Show history, source, freshness, availability and last successful check | Approved offer feeds or adapters, deduplicated schedule and spend controls. Notify once per real threshold crossing. Never trigger on currency, size or seller mismatches. Mark stale data and stop after opt-out |
| P2-02 | **Compare retailers.** Group identical products, show item price, delivery cost, estimated arrival and country eligibility. Highlight the lowest verified delivered total for the selected destination | Match GTIN or manufacturer part number plus variant. Uncertain matches require confirmation. Unknown shipping excludes an offer from “cheapest delivered”. Rank the same with commissions disabled |
| P2-03 | **Faster capture.** Add a browser extension, mobile share targets, screenshot recognition, barcode scan and supported migration tools | Start with the highest-volume platform and a user-provided export. Show a review step, report unresolved items and preserve variants. No third-party passwords or background photo-library access. Delete source screenshots after processing |
| P2-04 | **Native iOS and Android clients.** Optimise frequent saving and opted-in reminders, retaining the web guest flow | Reuse the same domain rules and APIs. An OS share saves a draft without retyping the URL. Deep links work without installation. A failed offline sync never duplicates an item |
| P2-05 | **Household collaboration and occasions.** Invite a co-organiser for a managed profile, add annual prompts, reusable invitation layouts and optional Secret Santa | Explicit per-profile permissions. Revocation takes effect immediately. Private ideas remain personal. Exchanges respect exclusions, reject impossible draws and expose only a participant’s own match |
| P2-06 | **Real group gifts.** Allow an eligible organiser to opt into provider-managed contributions, with fees, refunds, deadlines and settlement status visible upfront | Select a supported payment provider and market, complete legal and operational review, then test in a sandbox. Keep unpaid pledges separate. Verified provider events drive payment states. Reconcile duplicate, delayed, failed, refunded and disputed events before launch |
| P2-07 | **Monetisation tests.** Try disclosed affiliate offers and a paid plan for advanced history, alerts or customisation | Keep list creation, sharing, guest reservations and recovery free. Test €2.99/month or €24.99/year as hypotheses. Track net realised revenue, refunds, conversion and trust. Never sell access to private wishes |

**Second-phase decisions** — Prioritise price monitoring if users revisit saved items to check stores. Prioritise capture tools if mobile copy-and-paste dominates abandonment. Prioritise collaboration if households pass around owner credentials. Defer money handling until enough real pledge activity justifies payment operations.

**Exit measures** — Compare 30-day repeat saving with the MVP cohort, measure false price alerts and manually audit at least 200 matched offers before automatic comparison. Target at least 99% exact variant precision on that audit. Monitor alert opt-outs, cost per watched offer, capture completion and guest success. Roll back any experiment that exposes private data or materially harms the basic guest flow.

## 14. Phase 3

**Goal — Expand into adjacent use cases.**

These are conditional product investments. Validate each on a limited cohort before committing to a broad rollout.

| ID | Capability and intended customer | Minimum acceptable pilot | Expansion gate |
| --- | --- | --- | --- |
| P3-01 | **Personal gift assistant** for people shopping for loved ones | Use only explicitly selected preferences, past gifts and budget. Explain each suggestion, label uncertainty and allow correction, deletion and opt-out | Better shortlist acceptance than simple rule-based suggestions, with no transfer of private information between accounts |
| P3-02 | **Private delivery** for people receiving gifts without disclosing their home address | Integrate one authorised merchant or fulfilment partner in one market. Support recipient consent, address changes, failed deliveries and returns | End-to-end tests confirm buyer receipts, tracking, emails and return documents do not expose the recipient’s address |
| P3-03 | **Creator pages** for adults who share a public wishlist with an audience | Separate opt-in public profile, custom URL, disclosure tools, abuse reporting, moderation and aggregate analytics. Never publish family lists automatically | Verified demand for paid creator tools, acceptable report resolution times and a working suspension and appeals process |
| P3-04 | **Business gifting** for team organisers | Isolated workspaces, administrator and participant roles, budget controls, invitation expiry, employee choice and a basic export | A design partner completes a real campaign. Cross-workspace access tests and cost reconciliation pass |
| P3-05 | **Retailer integrations** for merchants with authorised feeds | Validate inventory feed quality, reconcile variants and offer aggregate performance reporting. Keep promoted results visually separate | Demonstrated improvement in offer accuracy or availability without exposing individual interests or biasing organic rankings |

If AI is introduced in phase 2 or 3, route it through a project-specific, capped OpenRouter key. Keep model selection configurable. Minimise submitted data, exclude personal notes by default, show a non-AI fallback and measure cost per accepted result. No purchase, publication or financial commitment is made by a model.

## 15. Decisions to validate and references

### 15.1 Before committing to wider rollout

| Question | Default for the first build | Evidence that would change it |
| --- | --- | --- |
| Where to acquire the first users? | Family birthdays, initially in Germany with Italian, Romanian and English support | Another cohort shows substantially better activation or referral rates |
| Will organisers tolerate sign-in? | Let anyone draft locally. Ask for authentication at first cloud save | A large drop at this step warrants testing passwordless continuation or temporary saved drafts |
| How much automation is worth building? | Support a small measured set of merchants well, with manual fallbacks everywhere else | Import failures cluster around a high-volume merchant with an approved integration path |
| Can account-free recovery work? | Browser session, short-lived private recovery link and optional email | Frequent lost access warrants a redesigned receipt flow before acquiring more users |
| How will the platform earn money? | Prove shopping intent first. Keep core coordination free | Verified affiliate attribution or willingness to pay covers real acquisition, support and infrastructure costs |
| What stays hard to copy? | Accurate product and variant data, trusted coordination and useful gift history that users can export | Pilot feedback shows which of those advantages genuinely changes retention |

### 15.2 Product evidence

The following sources informed the hypotheses. Competitor documentation describes advertised behaviour. Community posts provide examples of frustration and do not establish market size or prevalence.

- [WishList.com FAQ](https://www.wishlist.com/faq/) and [creation flow](https://www.wishlist.com/joinwishlist) — baseline for capture, reservations, profiles and contribution behaviour.
- [GoWish reservation guide](https://support.gowish.com/en/articles/9297570-how-do-i-reserve-a-wish-on-a-wishlist) and [shopping guide](https://support.gowish.com/en/articles/11330850-how-do-i-buy-a-wish-from-a-wishlist) — guest friction, retailer choice and purchase boundaries.
- [Giftster](https://www.giftster.com/), [Wunschbiber](https://www.wunschbiber.de/wunschliste-kindergeburtstag/), [WishOwl](https://apps.apple.com/dk/app/wishlists-gifts-wishowl/id6762327187) and [Wishlist.de](https://wishlist.de/en) — family lists, guest access, linked wishes and group gifting.
- [Family birthday discussion](https://www.reddit.com/r/Eltern/comments/1rwzk2t/) and [wishlist comparison by shoppers](https://www.reddit.com/r/Gifts/comments/1xwiuf4/) — budget sensitivity, usability, product extraction and price freshness.

### 15.3 Engineering references

- [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/), [request and redirect behaviour](https://developers.cloudflare.com/workers/runtime-apis/request/) and [HTMLRewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/) — hosting and bounded import design.
- [R2 Worker bindings](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/) and [R2 data location and jurisdictions](https://developers.cloudflare.com/r2/reference/data-location/) — private object access and bucket configuration.
- [Convex atomicity](https://docs.convex.dev/database/advanced/occ), [HTTP actions](https://docs.convex.dev/functions/http-actions), [internal functions](https://docs.convex.dev/functions/internal-functions) and [scheduling](https://docs.convex.dev/scheduling/scheduled-functions) — transactions, service boundary and job reliability.
- [Convex regions](https://docs.convex.dev/production/regions), [Clerk integration](https://docs.convex.dev/auth/clerk) and [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys) — deployment selection, owner identity and email deduplication.
- [OWASP server-side request guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), [file upload controls](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [recovery token guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) — implementation and accessibility review.
