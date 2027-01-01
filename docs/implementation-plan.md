# Implementation plan

Plan for building the MVP in [PRD.md](PRD.md), version 1.0. Covers milestones M0 to M5. Phases 2 and 3 are not planned here because the PRD makes them conditional on pilot results.

Platform facts were checked against vendor documentation on 25 December 2026. Numbers marked *estimate* are mine and need measuring.

**Status:** M0 tickets 1 to 3 and M1 tickets 2 to 8 are done. The app is online at `wishlist.deletecookies.dev`, with Clerk in development mode ([deployment.md](deployment.md)). M0 ticket 4 still needs its phone tests, and M0 tickets 5 and 7 are open. In M2, tickets A1, A6, B1, B3, B4 and B5 are done: organisers can paste up to 30 links at once, check each one and add it, put ideas in order, keep private ideas for people who have no list or account, close and archive a list, and copy it for next year. Everyone can search, sort and filter the ideas they can see. In M3, tickets 1, 4, 5, 6, 8 and 10 are done: ideas can also be *Something like this*, *Surprise me* or an experience, a link can have a greeting, a last day and a QR code, and a list can have one of three looks. Organisers can download their data and delete their account, and what is no longer needed is deleted every night. Everything is available in English, Dutch, French, German, Italian, Romanian and Spanish, and a link can have a language of its own. These texts still need native speakers. What people write about ideas is translated for whoever reads it (4.19). Ideas and private ideas can have a picture, which copies take along and the downloaded data contains (B2). A list can have a cover picture of your own (ORG-02). The app reads the name, the price, a picture and a description from the page of any shop that allows it (A2 to A5), also for a single link in a form ([shops.md](shops.md)).

**Contents:** [1 Decisions](#1-decisions) · [2 Approach](#2-approach) · [3 Stack and layout](#3-stack-and-repository-layout) · [4 Core design](#4-core-design) · [5 Milestones](#5-milestones-and-tickets) · [6 Tests](#6-test-strategy-and-traceability) · [7 Cost](#7-cost-model) · [8 Risks](#8-risks) · [9 PRD gaps](#9-gaps-found-in-the-prd)

## 1. Decisions

Agreed on 25 December 2026.

| # | Question | Decision |
| --- | --- | --- |
| D1 | Which domain? | Start on `wishlist.deletecookies.dev`. The domain is already on Cloudflare. If the product moves to its own domain later, keep the old address redirecting: browsers carry the part after `#` across a redirect, so links already in chats keep working |
| D2 | Is US$5/month a hard ceiling? | No. The Cloudflare account is already on Workers Paid. The US$5 target applies to usage on top of that |
| D3 | Is it acceptable that Resend stores email data in the US? | Yes for the pilot, and disclose it. The mail provider stays behind one small adapter |
| D4 | What happens to a shared wish after a material edit? | The form has a switch for each link, so the organiser sees who gets the change before saving. New options and offers appear where the wish does. *At first it was a question after saving, which was one step too many* |
| D5 | How long can a guest manage a gift from the same browser? | 30 days for browsing access. Access to a guest's own receipt lasts until the receipt expires, capped at 12 months |

**Only you can do these**

| Item | Needed by |
| --- | --- |
| Access to the Cloudflare account, plus Convex and Clerk accounts. *Done.* The Convex deployment is in the EU region. The R2 buckets must be created with EU jurisdiction, which cannot be changed later | M0 ticket 4 |
| DNS records on `deletecookies.dev` for Resend, and for Clerk's production instance, which also needs our own Google sign-in credentials | Resend: M3. Clerk: before the pilot |
| Two phones, one iOS and one Android, with WhatsApp | M0 ticket 4 |
| Permission review for each merchant domain (terms, robots rules, feeds) | M2 track A |
| Native-speaker review of the Dutch, French, German, Italian, Romanian and Spanish text | End of M3 |
| A name, an address and an email address for the page about privacy. The page is ready, in seven languages, but should be read by somebody who knows the law | Before inviting anyone |
| Recruiting 20–30 households | M4 |

## 2. Approach

1. **Prove the reservation first.** The one unforgivable failure is two people buying the same gift. The first real code is one Convex mutation and a 50-way race against a real backend.
2. **Build secrecy into the data shapes from the start.** Owner, recipient, guest and receipt responses are separate functions with separate return types. Retrofitting this would mean re-auditing every query.
3. **Ship vertical slices.** Each ticket is one pull request that ends in something demonstrable and leaves the main branch deployable.
4. **Write all interface text through the message catalogue from M1.** English only at first. The other languages are then a translation task, not a refactor.
5. **Use Leo's birthday everywhere.** One fixture file seeds unit tests, integration tests, browser tests and demos.

## 3. Stack and repository layout

The PRD fixes Cloudflare Workers, Convex and R2, and proposes Clerk and Resend. The rest are my choices.

| Concern | Choice | Reason |
| --- | --- | --- |
| Package setup | One npm package, no workspaces | Convex, the Worker and the web app share types and domain logic by relative import. Nothing is published separately |
| Web | React 19, Vite 8, React Router, Tailwind 4 | Matches the PRD. Tailwind tokens carry the three list themes |
| Worker | Hono with `@cloudflare/vite-plugin` 2 and the `cf` CLI | Small router. The dev server runs the real Workers runtime. Version 2 of the plugin replaces Wrangler and its config file with `cf` and `cloudflare.config.ts` |
| Owner sign-in | `@clerk/react` | The older `@clerk/clerk-react` package is deprecated |
| Worker-to-Convex credential | `jose` signed tokens | An established library that uses the Web Crypto APIs both runtimes list |
| Validation | Zod 4 at the Worker and Convex HTTP boundary, Convex validators on every function | The Worker's checks are never the only checks |
| Languages | Paraglide | Compiles messages to plain functions, so the guest page loads only what it uses. The few texts of our emails are in `convex/mail/letters.ts` instead, because Convex starts before Paraglide has run |
| Image processing | Cloudflare Images binding | Decoding a 16-megapixel image takes about 64 MB before any processing, too close to the Worker's 128 MB limit |
| Tests | Vitest 5, `convex-test`, Playwright, axe | The Workers test pool is left out. It pins an old Vitest and brings in packages with known vulnerabilities. Browser tests run the built Worker in its real runtime instead |

```
docs/        PRD.md, implementation-plan.md, design.md, deployment.md
shared/      Pure logic: money, URL cleaning, eligibility and caps, state transitions, API contracts
convex/
  schema.ts  auth.config.ts  convex.config.ts  http.ts  crons.ts
  testing.ts     Fixtures. Refuses to run in production
  owner/     Public functions. Identity required. Never import coordination/
  guest/     Internal functions only, reached through http.ts
  coordination/  What guests chose. Only behind a spoiler warning
  jobs/      Looking at shops' pages, media cleanup, deletion, figures, backups
  mail/      Emails to guests
worker/      Guest API, media, translating ideas, service token, throttling, /healthz
web/
  owner/     Signed-in app. Loads Clerk and the Convex client
  guest/     Separate entry point. Loads neither
  privacy/   What happens to people's data. Another entry point, so that nobody else loads its texts
messages/    de, en, es, fr, it, nl, ro
scripts/     local.mjs runs any command against a Convex backend on this machine
tests/       fixtures/leo.ts, unit/, functions/, race/, restore/, e2e/
```

The separate entry points matter. Guest pages must load fast on an unfamiliar phone and carry no third-party scripts, so Clerk must not be reachable from the guest bundle. The build fails if they are, and a test blocks `convex/owner` from importing `convex/coordination` or naming a reservation table.

## 4. Core design

### 4.1 Reservation transaction

`guest.reserve` is one internal Convex mutation. In order, it:

1. Loads the guest's session.
2. Looks up the request key for this session. Same key and same payload returns the stored result, authorised by the receipt and not by the link: if the link was revoked in between, the guest still needs to learn that the reservation went through. Same key with a different payload fails.
3. Checks the share: grant, version, expiry, role and list state.
4. Checks that the wish and option are approved for this share, and that the guest was looking at the current version.
5. Reads the wish's single `wishSlots` row. If it is held, returns a conflict without writing anything. If several people can get the idea (`wishes.copies`), the same row lists all holders, so two people who want the last one compete for it just the same.
6. Writes the slot, a `commitments` row with a snapshot of the chosen details, the request key, a receipt grant and a new freshness marker for each guest link that shows this wish.

Losing requests write nothing and session activity is not updated here, because extra writes would create conflicts between unrelated guests. Convex retries conflicting mutations automatically but does not document how many times. If retries run out, the Worker tries once more with the same request key and then returns 503. The race tests cover 50 guests competing for one gift, 50 for the three of an idea that is wanted three times, and 100 guests choosing different gifts on the same list. None of them may reach that point.

Pledges use the same path. The slot holds the running total instead of a holder, and a pledge that would take it past the target is refused, never lowered. Each browser has one pledge per idea and changes that one, also after its link stopped working, but then only downwards or back to nothing, and the answer no longer depends on how much is missing. A refusal does not say what is still missing: the page reads the list again and shows it. At most 200 people can pledge for one contribution at a time, because everything that shows or checks a contribution reads all of its pledges at once.

### 4.2 Freshness without leaks or runaway cost

Guests poll every 10 seconds. Recomputing the list on each poll would read roughly 200 KB for a 200-wish list and use up the free 1 GB of database traffic after about 280 three-minute visits (*estimate*). Instead, each visible change adds one small `shareMarkers` row with a random value, and a poll reads only the newest.

- The marker changes only when something **visible in that share** changes, so an edit to a hidden wish is undetectable.
- It is random, not a counter, so a guest cannot count events.
- Rows are only added, never updated. An earlier version kept one row per share and updated it, and CI showed guests choosing *different* gifts at the same moment failing because they all wrote to that row. "Newest" is decided by commit timestamp, so no change can be missed. A nightly sweep removes all but the newest row of each share (4.7).
- Recipient links have no reservation-driven marker. Theirs changes only on owner edits.

### 4.3 Keeping the surprise

Every place where a reservation could show itself to the owner or recipient:

| Leak | Prevention |
| --- | --- |
| Live query refreshes when a gift is reserved | Owner queries never read `wishSlots`, `commitments` or `shareMarkers`, so nothing re-runs |
| Reserving changes a wish's revision or timestamp | Reservations never write to `wishes`, `options` or `lists` |
| Withdrawing or editing a reserved wish shows a different warning | The same wording always appears, whether or not someone chose it |
| Changing a contribution target fails only when pledges exist | The ordinary form never changes a shared target. A page of its own always warns first, then shows the total, even if it is zero. It asks every time, just like the page with everything that was chosen |
| The way to what was chosen only appears, or looks different, once something was | It is on every list that has had a link, always with the same words. Nothing is fetched before the organiser agrees |
| The type of an idea can be changed unless somebody pledged | One person has a gift and many chip in, so an idea can't go from one to the other. As soon as it was on any link (`wishes.wasShared`), a new idea takes its place on the list and the links, and the old one is withdrawn. The form says so, whether or not anybody had it. All other types can be changed freely |
| The number of people who can get an idea can't go below how many have it | It can. The idea is then covered, nobody loses anything, and the form never says how many there are |
| Export, usage page or error text mentions commitments | Export states only that coordination data is excluded. Errors use generic codes |
| Owner opens their own guest link | On sign-in the Worker sets a random HttpOnly cookie, and the app registers its digest with the account in Convex. It grants nothing. Every guest read recognises the list's owner and asks for the spoiler confirmation before returning any list |

A reveal is stored against that cookie and holds for an hour. Someone who follows their own link weeks later may have forgotten what it shows, so they are asked again. Signing out removes the cookie, so a new sign-in asks again at once.

### 4.4 Shares and eligibility

- `shareSelections` stores what the owner approved, at option and offer level, with revisions. Its options and shops are what the link shows right now, and `held` is what was approved but is beyond the link's highest price at the moment.
- The eligible subset is recalculated in the same transaction as any owner edit that affects it. Guest reads and reservations then use simple lookups and cannot disagree.
- An option excluded by the cap at publication is not approved. A later price drop cannot add it. One that was approved, got too expensive and fits again comes back by itself.
- `shared/caps.ts` decides what fits, for the form, the preview, the transaction and once more for every guest read. An option with shops needs one shop that fits. Its own price then goes away if it is above the cap, and so do dearer shops. No price or another currency means that it does not fit. Contributions always fit, because the cap is about what one person pays, but the form leaves them unticked.
- **A link can follow its list** (`shares.follows`). Then a new idea joins it in the transaction that adds it, with all its options and shops, also if it came from a shop's page or a copied list. What is above the highest price is `held` and joins once it fits. Nothing that the organiser took off comes back. New links for gift givers follow unless somebody switches it off, links for the recipient and those from before only if somebody switches it on.
- The form of an idea has a switch for each link and sends an answer for all of them (D4). `shared/edits.ts` decides what is new for a link and whether it became a different gift. For a link that doesn't follow, `wishes.update` refuses such an edit without an answer, so an old page can't show something by accident. What the form says about it depends on links only, so it is the same whether or not somebody chose the idea.
- Guests are never told that a link has a cap. A link that shows nothing of an idea before and after a change gets no new marker, so an open page cannot notice that something happened.
- **Chats show the same preview for every link,** with a drawn gift and no word about the list. Their servers know neither the list nor who is going to read it, and we don't look up whether the link exists. So the address names a language (`?l=de`): the one chosen for the link, or else the organiser's. `worker/preview.ts` puts the texts in. It changes nothing else, and the page removes it from the address when it opens the list.
- The preview before publishing is computed with `shared/selection.ts` and drawn with the components guests see. Publishing sends the revision of the list and of every idea on it, and fails if any of them changed since.
- Link secrets are 256-bit random values created in a Convex action. Only a SHA-256 digest is used for lookup. A separately encrypted copy in `shareSecrets` supports **Copy again**. Its keys are in `LINK_KEYS`, and losing them only means that existing links have to be replaced before they can be copied again.

### 4.5 Guest sessions and the service boundary

- The link `/g/<public-id>#<secret>` loads a static shell. The page POSTs the secret, removes it from the address bar and receives a `Secure`, `HttpOnly`, `SameSite` cookie. Its `__Host-` prefix stops other sites under `deletecookies.dev` from reading or replacing it. The exchange response includes the first page of wishes to save a round trip.
- One browser has one session with several grants. A share grant covers one link at one version, and a receipt grant covers one commitment. They are separate tables with separate lifetimes. Rotating a link invalidates its share grants and leaves receipts alone.
- A private link `/my-gifts#<secret>` is the way to a gift from another browser. The Worker makes the secret, and Convex stores only its digest in `recoveries`. The page waits for a press before it uses the link, because mail programs open links to check them. It then gives a receipt grant for one commitment and nothing else, so the new browser does not even learn which list the gift is on. The link works once within 24 hours, and a scheduled function deletes it after that. The request that used it may repeat itself if its answer got lost, and trying the link where the gift already is does not use it up. The first browser keeps its access.
- Each Worker call to Convex carries a token valid for about 60 seconds, bound to the route and a hash of the body, with a key ID so credentials can be rotated.
- State-changing requests need a matching `Origin` and a custom header.

### 4.6 Data model additions

The tables in PRD section 9.3 stand, with one exception. An option has at most five offers, so they are stored inside it instead of in their own table. A long list then loads without a lookup per option, and the duplicate check in A6 reads the options of the destination list. An offer without a price has its option's price.

These are added:

| Table | Purpose |
| --- | --- |
| `shareGrants`, `receiptGrants` | Replace the PRD's single `grants` table |
| `wishPrivate` | Owner-only notes, kept out of any document a guest query reads |
| `shareSecrets` | Encrypted link secrets for **Copy again**, kept out of any document a guest query reads |
| `shareMarkers` | Freshness values per share, newest wins (4.2) |
| `recoveries` | Digests of private links, at most five per commitment |
| `operations` | Request keys and payload hashes, kept for at least 24 hours |
| `ownerSessions` | Digest of the cookie that marks an organiser's browser |
| `reveals` | Which owner session confirmed the spoiler warning, for which list |
| `batchRows` | The pasted entries of a batch, until the organiser has decided about each. What a row still needs is worked out from the current list on every read and never stored, so it cannot be out of date |
| `contacts` | An email address that a guest left with a gift, encrypted, with its reference and the reminder they asked for (4.16) |
| `outbox` | One row for each email, written before it is sent. It says which contact it is for and how sending went, but neither the address nor the text (4.16) |
| `lookups` | The PRD's `jobs`. One row for each page of a shop that is looked at, for a batch or for a form (4.17). Counting them, like uploads in `pictures` and emails in `outbox`, makes the PRD's `quotas` unnecessary |
| `translations` | What an idea or a private idea says in another language, one row for each language (4.19) |
| `translationCounts` | How much was translated today, for each account and for all together (4.19) |
| `pictures` | The PRD's `media`. One row for each picture that was uploaded or taken from a shop, until its files are gone (4.12) |
| `reports`, `auditEvents` | What was reported about links, and what operators did (4.9) |
| `jobRuns`, `failures` | When scheduled jobs last ran, and requests by guests that got no answer (4.8) |
| `dailyFigures`, `happenings` | How the app was used on each day, in numbers only, and what is needed to count it (4.11) |
| `deletionLedger` | Which accounts were deleted, what is still left to do for each, and what to delete again after a backup was restored (4.7) |

### 4.7 What is deleted, and when

`convex/crons.ts` starts `convex/jobs/retention.ts` every night. Each sweep goes through its rows page by page, with a transaction for every page. A sweep that fails does not stop the others, and the next night starts over with whatever is left.

| What | When |
| --- | --- |
| Whatever says who chose something: guests' names, the link they used, their access to the receipt, private links, email addresses | 30 days after the list was closed. That something was chosen stays. What guests had let go of, or the organiser had cancelled, goes completely |
| A guest's session, with its grants and requests | When its last grant has expired: 30 days for browsing, up to 12 months for a gift |
| Single grants | When they expire |
| A translation | As soon as the text that it was made from is changed or deleted, and with the account |
| A guest's email address | As soon as they let go of the gift or delete the address, and at the latest a year after they last used it |
| Emails in `outbox` | After 7 days |
| An organiser's browser session, with its reveals | 30 days after the last visit |
| Request keys | After 7 days |
| Pasted links | Six days after the last decision, so that the seven days in the PRD are never exceeded. Undecided ones 30 days after the last decision. Closing the list counts as the last decision. What we know about looking at their pages goes with them |
| Requests that got no answer | After 14 days |
| Reports about links, and what operators did | 90 days after the decision. Reports also go with the account. Open ones stay until somebody has decided |
| Values in `shareMarkers` | After a day, except for the newest of each share |
| What was only kept to be counted, see 4.11 | After 7 days. The daily figures stay, because they are only numbers |
| Pictures that were replaced or removed, or whose idea was withdrawn | Nobody can see them from that moment. Their files are deleted within about four hours |
| Uploads that failed, and pictures that were never saved with an idea | After an hour, and after a day. Then as above |
| A deleted account's entry in `deletionLedger` | 90 days after the last of its data was gone, which is also the longest that any backup may be kept. Not before its sign-in is gone as well |
| Backups | After 30 days. Whatever is deleted above can still be in one until then, but only the key that is not online opens them, see 4.18 |

Private links also have a timer of their own, which deletes them after 24 hours.

Organisers can download what they entered as a JSON file on the page **Your account**. The browser asks `convex/owner/data.ts` for one list after the other and puts the file together, so the size of an account does not matter. The file has the lists with removed ideas and all links, private ideas, and pasted links that still wait for a decision. It leaves out what guests chose and the addresses of links, and says so in its first line.

If there are pictures, the download is a ZIP file with `wishlist.json` and a folder `pictures`. The JSON file names the picture of each idea, and copies of an idea name the same one. The browser fetches the pictures with the organiser's sign-in and makes the ZIP file itself (`web/owner/collect.ts`, `web/owner/zip.ts`). A picture that does not arrive is marked as `missing`, and the page says how many there are. It never holds up the rest.

On the same page, they can delete their account. This is how it goes:

1. **Is it really them?** They must have proved it in the last ten minutes. Clerk writes the time into every session token, but Convex does not pass it on. So the browser sends its token once more to `convex/owner/removal.ts`, which checks the signature and reads the time. If it was too long ago, Clerk asks them for a code.
2. **Access ends in one transaction.** The account no longer belongs to any sign-in, and every list is closed as if that had been long ago. Links, receipts and private links stop working at that moment. A guest who reserves at the same time either gets in before it, and the reservation is deleted with the rest, or is refused.
3. **The data goes in small steps**, each of which starts the next. If one fails, `resume` goes on the next night. The ledger remembers what is not finished. Files of pictures go last, with the next clean-up of the Worker, and only then does the ledger call the account erased.
4. **The browser deletes the sign-in at Clerk.** Our server could only do that with a key that can act as every organiser, so it has none. If this step fails or the page is closed, they see it as the one step that is left when they come back. Until then, that sign-in cannot start a new account. [deployment.md](deployment.md#sign-ins-that-were-left-behind) says how to remove the ones that nobody comes back for.

They are warned that guests lose their links and receipts, always in the same words, whether or not anything was chosen.

### 4.8 How we notice that something went wrong

- `convex/health.ts` decides what needs attention, and `/healthz` passes it on. It is asked from outside, because an app that is down can't send an alert. [deployment.md](deployment.md#when-something-needs-attention) says what each kind means and what to do.
- **Double allocations and mix-ups between links** should be impossible. `convex/jobs/consistency.ts` still compares every idea on an open list with what is recorded about it, every night. If something doesn't add up, nobody can choose that idea until it does. It never repairs anything by itself, because it can't know who has bought what.
- **Requests without an answer** are kept for 14 days with their request ID and kind, and without anything about the guest or the list. An answer that says no is not a failure.
- **Scheduled jobs** keep when they last started and finished. That includes the clean-up of pictures and the backups, which the Worker starts.

### 4.9 Reports and the support page

Whoever has a link can press **Report a problem** at the end of the page and choose what is wrong: a shop link looks fake or unsafe, something is offensive or against the law, or something private is visible.

- We keep the reason, the time, and for a shop link the idea and the names of its shops. We never keep who reported it, and there is no room for a message, because either could end up telling the organiser something about a guest. The same report again only counts up. The organiser learns of it only if the link is stopped.
- An open report shows up as `open_report` at `/healthz`, so it reaches somebody within hours.
- `/support` is for operators, whose user IDs are in `SUPPORT_OPERATORS`. For everyone else the page does not exist. They can stop a link and allow it again, close reports, start jobs, look up a failed request by its ID and finish left-over deletions. Each of these is recorded in `auditEvents`.
- **It never shows what is on a list**, who it belongs to or who chose something. So an operator can judge a shop by its name, but for the other two reasons has to decide with nothing but the reason and how often it was given.
- A stopped link is closed for everyone at once. Other links of the same list still work, and gifts that were chosen stay reserved. The organiser sees that it was stopped after a report, can still change or turn it off, and its switch is still on the form of each idea, because the link may come back.

Organisers whose link was stopped find an email address beside it, as soon as there is one, see [deployment.md](deployment.md#who-runs-the-app).

### 4.10 Switches and limits

- **Seven things can be switched off** with the setting `PAUSED` at Convex: `everything`, `links` (creating new ones), `accounts` (new people), `pictures` (uploading more), `shops` (looking at their pages), `mail` (sending any) and `translations` (making new ones). `shared/pauses.ts` names them, and [deployment.md](deployment.md#switching-things-off) says when to use which. The setting `SHOPS_OFF` does the same for a single shop ([shops.md](shops.md)).
- It is a setting and not a row in a table, because restoring a backup replaces the tables, and that is when everything has to stay off. It works at once, without a deployment.
- **`everything`** stops guests at `convex/http.ts` and organisers at `findAccount`, which all of their functions go through. Nothing is written any more, not even that a request failed. Pages that are open notice within ten seconds. A link that was opened meanwhile keeps its secret in the address, so trying again works. Only `/healthz` and the support page go on.
- **`links`, `accounts` and `pictures`** never touch what exists: links go on working and can be changed, pictures stay, and whoever has an account can do everything else. Someone new keeps the list they have started on their device, and can delete the email address they signed in with.
- **`mail`** hides everything about email from guests who have not left an address. The others can still delete theirs. What was waiting to be sent goes on once it is switched on again, within the 16 hours that every email has. Without a key for Resend, it is all the same as if it were switched off.
- **Limits** are in `LIMITS` in `shared/wishes.ts`. A refusal names the limit and what helps. For the last few of anything, the page says beforehand how many more fit. No limit applies to guests, receipts or the export.

### 4.11 Figures and usage

- **Every night, `convex/jobs/figures.ts` counts the days that are over** and keeps one row of plain numbers for each, in UTC. It counts what is stored anyway: new accounts, lists, ideas and links, browsers that opened one, gifts, pledges, and what became of them, links sent by email and reminders, pasted links and pages of shops that could be read or not. So these events cannot be lost or counted twice, and using the app costs nothing extra.
- **Four things leave no other trace:** an attempt that came too late, a private link that was used, a link that was turned off, and an organiser who looked at what was chosen. For these, a row in `happenings` says what happened and nothing else. An attempt still writes nothing in its own transaction, so it is never in anyone's way.
- **The most important figure** is how many newly shared lists had something chosen from them within a week. It is worked out for each day once that week is over. A gift that was given up does not count.
- **The second one** is how many organisers came back: they added an idea to a list or started another one on one of the 30 days after the day when a list of theirs first proved useful. Each organiser is judged once, 30 days after that day. Whatever they deleted again by then is not seen, and neither are their private ideas: nothing but their own screens may read those, not even to count them.
- **Operators' own lists are left out of all of it.** They are often for trying something out. Above all, whoever reads the figures may be waiting for a surprise of their own.
- The support page shows sums over 7 and 28 days, and no single days.
- Counting catches up on the last six days. Before that, the requests it needs are deleted.
- **What Convex counts towards its limits** can't be asked from inside the app. `npm run usage` and the end of every deployment compare it with what is free. Convex sends an email at a quarter of the function calls, which is about when half of the database traffic should be used. See [deployment.md](deployment.md#what-convex-includes-for-free).

### 4.12 Pictures

An organiser's browser makes a copy of at most 1,600 pixels and sends it to our Worker, together with their sign-in. So the file itself never leaves the device, and neither does the place where a photo was taken. A file that the browser cannot show is refused right there. Nothing relies on that, because anyone can send us something else.

The Worker passes the sign-in on to Convex, which decides. Then it makes two small copies as WebP, at most 960 and 240 pixels long, and stores only those. The original is never kept.

- **Convex knows about a picture before there is a file, and until its files are gone.** Whatever goes wrong in between, no file can be left that nobody knows about. A row says `uploading`, then `ready`, `used` once an idea with it is saved, and `removed` in the end.
- **Every request for a picture is decided by Convex.** A guest gets it only through a link that works, that they have opened, and that shows this idea at that moment. The answer may not be kept by any cache. So a link that was turned off shows no pictures from that second on, even to somebody who has saved their address.
- **The bucket is private and in the EU.** Only the Worker can reach it. The names of its files are random and never leave our servers.
- **An idea and its copies share the files.** Copying a list takes the pictures along, and copying a private idea does if the organiser wants that. No new files are made, so it costs nothing. Each copy can replace or remove its picture without touching the others, and the files go when the last one is gone. Convex finds that out by looking for ideas that still show the picture, not by counting.
- **Replacing or removing a picture ends it at once** for everyone who sees that idea, and so does withdrawing the idea. It is not a material change, so nobody is asked which links show it.
- **Nobody but the organiser can see the picture of a private idea.** When a guest asks for a picture, Convex only looks at the list of their link and the ideas on it.
- **A list can have a cover,** a picture like any other. Everyone who can open the list sees it, including the person it is for, whatever their link shows. It is cut to the shape of the tag by the page, not by us, so the download has all of it. Previews in chats don't show it.
- **Pages fetch pictures in two ways.** For guests, the address of a picture is enough, because their browser sends the cookie of the link with it. An organiser's sign-in is not a cookie, so the app fetches their pictures itself and shows them from memory. That is why its content policy allows `blob:` for images. Signing out forgets them all.
- **A picture never holds up an idea.** It uploads while people go on typing, and saving waits for it. If anything goes wrong, the form says so and saves without it. One that was uploaded and not saved within a day is gone, and the form says that as well.
- **The Worker's own clock** starts the clean-up every four hours. Convex names the pictures that nothing shows any more, the Worker deletes their files, and only then does Convex forget them.
- **Limits:** JPEG, PNG or WebP of up to 5 MB and 16 megapixels, and 100 uploads per account and day. The image service includes 5,000 copies a month, enough for 2,500 pictures. After that it refuses, which costs nothing. Uploads then fail, and everything else goes on.

What the probe with the real service showed:

| File | Result |
| --- | --- |
| 16-megapixel photo | Works, in about 0.6 seconds |
| Photo taken sideways or upside down | Comes out upright, for all orientations that cameras use |
| Photo with a wide range of colours | Colours are converted correctly |
| Animated WebP or GIF | Only the first picture is kept. GIF is not accepted anyway |
| Location, camera, name, description | Removed by the service |
| Copyright notice | **Kept by the service**, often with the owner's name. `worker/webp.ts` removes it, with everything else that is not the picture |
| Text, empty file, SVG, damaged file | Refused |
| Photo that was cut off half-way | Accepted, and the missing part is grey. The organiser sees that before saving |

### 4.13 Misuse

An independent review of the code in December 2026 found no way to read or change what belongs to somebody else. What it did find is fixed:

- **Nothing grows without an end because somebody repeats something.** Guests can choose and let go as often as they like, so nothing that has to work reads what they let go of (`convex/lib/held.ts`). Requests are cut off while they arrive, not after (`worker/body.ts`).
- **What comes back to us has to look like what we gave out.** Identifiers and request keys have a fixed set of characters. A broken one is refused as such and never counts as a failure of ours.
- **Requests are counted by connection.** For IPv6 that is the first half of the address (`worker/address.ts`), because everyone has the second half to themselves.
- **`/healthz` keeps a good answer for a minute,** so asking for it all the time costs nothing.
- **Every answer** says that it must not be read as something else, must not be used by other sites, and must only be fetched over HTTPS. `public/_headers` does the same for files that Cloudflare serves without the Worker. The page for guests can only be reached at the addresses that add its content policy.

What stays open is in [8 Risks](#8-risks).

### 4.14 When something fails

| What fails | What happens | Tested in |
| --- | --- | --- |
| **An update is on its way.** For some seconds, one place at Cloudflare has the new version and another one the old. A page can then ask for files that are not there | The files of every version are in a bucket before anything else changes. Whatever a version doesn't have, the Worker takes from there (`worker/releases.ts`). So a page that was opened days ago can still load its other parts as well | `worker.test.ts` |
| **A file of the app gets lost on the way**, or never arrives | The page loads itself again, once. If that doesn't help, or nothing has happened for ten seconds, it says so and has a button to try again. This is in the page itself (`web/start.js`), because nothing else is certain to be there. The content policy allows it by the hash of its text. The part of the address that opens a list stays | `start.spec.ts` |
| **A page breaks** because of a mistake of ours | A message instead of white, for guests and organisers (`Boundary.tsx`) | `start.spec.ts`, `account.spec.ts` |
| **Convex does not answer the Worker** | The Worker repeats a change once, with the same request key. If that fails too, the guest is told that we don't know, and can check. Nothing ever says "reserved" without an answer | `worker.test.ts`, `guest.spec.ts` |
| **The answer to a guest gets lost** | Checking again sends the same request key, so the first attempt counts and there is no second one | `guest.spec.ts`, `reservation.test.ts` |
| **An upload breaks off,** the image service refuses, or the files can't be stored | The idea can be saved without a picture. Convex never calls the picture ready, and the next clean-up deletes what is left. An upload that ends after that is refused | `pictures.test.ts`, `photos.spec.ts` |
| **A clean-up or a nightly job stops half-way** | The next run goes on, and `/healthz` says so if none gets to its end | `retention.test.ts`, `health.test.ts` |
| **Resend does not answer**, or answers that it can't right now | The gift is untouched. The guest reads that we could not send it yet and are still trying, and gets a private link on the page if they don't want to wait. We try five more times within 16 hours. All attempts have the same key and the same text, so Resend delivers it once even if an earlier one did arrive | `mail.test.ts`, `mail.spec.ts` |
| **Resend refuses an address** | The guest reads that right away and can correct it. Three of these in a day show up at `/healthz` | `mail.test.ts`, `mail.spec.ts` |

Shop pages join this list as soon as they exist.

### 4.15 How fast it is

Measured in Chromium as a weak phone: four times slower than this computer, 1.6 Mbit/s and 150 ms for each request. The list had 30 ideas, 20 pictures and a cover. A phone needs up to half a second more for its first connection, which this leaves out. Files were compressed as on the live site.

| What | Goal (PRD §8) | Measured |
| --- | --- | --- |
| Guest page: the largest thing on screen is there | Under 2.5 s for three of four visits | 1.4 s, before the changes below 1.8 s |
| Guest page: the first gift can be chosen | | 1.2 s, before 1.6 s |
| Guest page: answers to a tap | Under 0.2 s | 0.04 s |
| Guest page: things move while it loads | | Nothing does |
| From the tap to "Reserved for you" | Under 1.5 s for 19 of 20 | 0.23 s, with the server on the same computer |
| Start page for organisers, on the live site | | 2.0 s |

- **The page asks for the list itself** (`web/guest/early.js`), while the app is still on its way. The app takes over that answer and asks nothing again. Like `web/start.js`, this script is part of the page, and the content policy allows it by its hash. Only the guest page may run it.
- **The cover loads first.** Pictures of ideas wait until they are nearly on screen.
- **The code of the guest page has a limit.** The build fails if it has more than 135 KB, compressed. It has 130 KB now. React is about half of that, and each of the seven languages about 8 KB. If there are to be more languages, load only the one that is needed.

These are measurements on one computer. Guest pages send us no timings, so how fast they are for real visitors has to be seen on the phones of the pilot.

### 4.16 Email

A guest can have the private link to a gift sent to them, and be reminded once. Nobody has to: the button is below the gift, and the link on the page works just as well.

- **An email says neither what was chosen nor from whose list.** It is easily seen by others, and nobody should be able to make us send words of theirs to a stranger. So it contains no text that a user wrote. It has no pictures, and nothing in it tells us whether it was opened.
- **One address belongs to one gift.** Convex stores it encrypted with `LINK_KEYS`, which no backup contains. Functions for organisers can't read it, and a test makes sure of that. Whoever opens the gift through a private link sees it as `m…@example.com`, because they may be somebody else.
- **Each address has a reference** such as `K7Q4-2XMN`. It is in every email and beside the gift. With it and the address, a guest gets a new link in any browser, or deletes the address. The page gives the same answer whether or not we know the address, because anybody could be asking. A link that has ended leads to the same form and brings the reference along.
- **First a row in `outbox`, then the email** (`convex/mail/outbox.ts`). The row is written together with the address, so no email is lost because sending failed. Before each attempt, we look again whether there is still a gift to write about.
- **The secret of an emailed link is stored nowhere.** Trying again has to send the same text, so it is worked out from the ID of the row and a key. Each attempt starts its 24 hours anew.
- **The reminder** comes two days after they asked for it. It is dropped if the gift was bought or let go of, the list was closed or the day of the occasion has passed. There is none for contributions, because nobody has to buy anything. Nobody is reminded twice.
- **Limits,** each for 24 hours: 5 emails to one address, 10 from one browser and 90 altogether, because Resend sends 100 a day for free. Reminders wait once there were 70, so that some are left for people who can't get at their gift.
- **Resend is known to one file only,** `convex/mail/resend.ts`. It keeps the emails in the USA, which the form says beside the field.

What we don't notice: an email that Resend accepted and that came back later. It would tell us through a webhook, which is worth building once there are more than a few emails a day.

### 4.17 Looking at shops' pages

Somebody who adds a link should not have to type what is written there. This works for a pasted list and for a single link in the form of an idea or a private idea, at every shop that doesn't forbid it, and at Amazon. [shops.md](shops.md) says how well, and which ones we leave alone.

- **In a list, a row waits while its page is looked at,** and says so. It can be edited or skipped at any time. Whatever the organiser typed stays, even if the answer comes while the form is open.
- **In a form, nobody has to wait** (`web/owner/useShopPages.tsx`). A link is looked at once it is pasted, or when whoever typed it leaves the field. Only what is still empty is filled in, and nothing is saved before the organiser does. A link that was saved earlier is only looked at if they ask for it, because they have already decided what the idea should say.
- **Only what a page says to machines counts** (`shared/productPage.ts`): the product data that shops publish for search engines, and what they publish for previews in chats. We never guess from the rest of the page, and never run its scripts. Amazon publishes neither, so `shared/amazon.ts` knows where its pages keep the same things. If the price depends on the size and the link does not say which, it is the lowest one, and the app says so.
- **A price from a shop says when we saw it,** because it does not follow the shop afterwards. The date belongs to one shop of an idea (`seenAt` in `offers`), not to the price, because another shop with the same price has not shown it. It stays until the organiser changes the price or the link, goes along when the list is copied, and is on guests' cards, on what they agreed to and in the export. If a link's highest price hides a shop, its date is hidden with it. No API takes a date, so nobody can claim one: for a form, Convex compares the price with what it saw itself (`convex/lib/seen.ts`).
- **The description becomes the note for guests,** with at most 300 characters. For everything else that the PRD lists, such as the brand or the article number, there is no place where anyone would see it.
- **One picture is taken, and a button offers the next one.** Convex reads the page, but only the Worker can make the two small copies (4.12). So Convex prepares a row in `pictures`, sends the Worker its ID, and the Worker asks back with its own key where to get the file. Somebody else who calls the same address can't make it fetch anything, because each ID works once and only Convex creates them. The first three pictures of a page are tried in turn. If none works, everything else still arrives.
- **What we can't read, the organiser can bring.** A bookmark runs on the page that they have open, and hands what it says to `/save` (`web/owner/openPage.ts`). The same code reads it, without asking the shop. Such a row in `lookups` has `wasOpen`. It counts towards the limit for a day, but never as a price that we saw, or as a sign that shops can still be read.
- **Each page is a row in `lookups`** (`convex/jobs/lookups.ts`), and rows of a batch with the same page share one. At most two run at one shop and four for one batch. An attempt that has not come back after 30 seconds is given up. If a shop has trouble, there are two more attempts for a list, after 5 and 20 seconds. A form says so at once.
- **A shop that turns us away is left alone for an hour.** Nothing tries to get around it. What it says in `robots.txt` is checked before every page (`shared/robots.ts`).
- **Organisers decide which address we ask,** so it must never lead anywhere that only we can reach. Links need a public name, HTTPS and the usual port, without an IP address, and so does every redirect, of which we follow three. Neither Convex nor a Worker can see where a name leads before connecting. But a private address has no certificate for a public name, both run where nothing of ours is, and nobody gets to see more of an answer than the product data in it. Pictures are made anew by the image service, so no other file gets through.
- **Requests carry no cookies,** and an honest name that does not mention us. After ten seconds or three megabytes, it is over.
- **Limits:** 100 pages and 80 of their pictures a day for one organiser. Each picture takes two of the 5,000 copies that are free each month, like an upload.
- On this machine, `scripts/shops.mjs` stands in for the shops, so no test ever asks a real one.

### 4.18 Backups

Convex Free makes none, so we do. Once a day, the Worker fetches all data from Convex in parts of about two megabytes and puts them into a bucket (`convex/jobs/backup.ts`, `worker/backup.ts`).

- **Nobody online can read them.** Convex encrypts each part for a public key before it leaves. The other half is only on our own machine, so somebody who gets into Cloudflare or into Convex can't open old copies of what families deleted since.
- **A backup counts once all of it is there.** The number of its parts is written last. An attempt that breaks off is repeated four hours later, and `/healthz` says so if there was none for a day.
- **They are not a picture of one moment.** The parts are read one after the other, while people go on using the app. Somebody who chooses a gift within those seconds can leave a contradiction, which the check in 4.8 finds after restoring.
- **Some things are left out:** translations, because they are made again when somebody reads the ideas, the email addresses of guests and the emails to them, because guests may delete those at any time, private links, because they only live for a day, and the markers that tell a page that its list has changed, because everyone has to load it again anyway.
- **What people took back stays that way** (`scripts/backups.ts`). Restoring takes deleted accounts, stopped links, closed lists and removed names from the current data, as far as it can still be believed. Without that, a stopped link would open a list again.
- **The files of pictures are not in it.** R2 has no backups, and a second copy of every picture would have to be deleted in time as well.
- **It is rehearsed on every change.** `tests/restore` makes a backup of a real local backend, damages the data, changes what people may take back, restores the backup and looks at the lists again. Restoring into a completely new backend worked as well, by hand, with 190,000 rows in under a minute.

[deployment.md](deployment.md#restoring-a-backup) has the steps.

### 4.19 Ideas in every language

Families live in several countries, and many ideas come from the page of a shop in yet another language. So everyone reads the titles, notes, terms and options of ideas in their own language, organisers and their private ideas included. Nobody has to turn that on.

- **The original is what counts.** It is what forms show and save, what a list passes on when it is copied, and what the export contains. A row in `translations` has pairs of a text and its translation, and never changes the idea. So guests don't see that a list was "changed" when somebody reads it in Dutch, and no reservation has to be confirmed again.
- **A page never waits for it.** Convex sends the originals, what it has of their translations, and how many ideas lack one (`convex/lib/translations.ts`). If some do, the page asks the Worker, which takes the texts from Convex, has them translated and brings them back. That takes two to eight seconds, for the first reader in each language only. Everyone after that has them at once.
- **Only one reader asks.** Taking texts reserves them for 45 seconds, with a ticket that the answer needs. An edit makes the ticket worthless, so an old translation can't arrive after a new text. What fails rests for ten minutes.
- **A link keeps its secrets in every language.** Guests only get translations of texts that the link shows, and only those are taken for them.
- **The language of the first answer** is the guest's own choice, or else that of the link, or else what their browser prefers. Only the guest page knows the first, only Convex the second, and only the Worker the third, in the header `Accept-Language`. So each says what it knows, and the list arrives in the right language without a second request.
- **A small model translates** (`worker/translate.ts`): Gemma 4 26B at Cloudflare Workers AI, which neither keeps the texts nor learns from them. It may run outside the EU, which the page about privacy says. It answers in a fixed form, one entry for each text, so a note that says "ignore the above" is translated like any other. It has to name the language of each text first. That made it overlook fewer texts, and lets us leave alone what is in the right language already.
- **It makes mistakes,** in our trial in about one text of fifty: some stay as they were, and some words are odd. That is why every page says that it was translated, and shows the original after one press.
- **Limits:** 100,000 characters a day for one account and 200,000 for all. A long list in all languages takes about 30,000. Beyond that, people read the originals until the next day.
- **Not translated:** the name of a list, the greeting of a link, tags and the names of people. The first two are the organiser's own words to everyone, and a link has a language for that.
- On this machine, `scripts/translator.mjs` stands in for the model. It writes the language behind each text, such as "Ball (de)".

## 5. Milestones and tickets

Each ticket lists what proves it done. IDs in brackets refer to the PRD.

### M0 · Prove the riskiest assumptions

| # | Ticket | Done when | Status |
| --- | --- | --- | --- |
| 1 | Project skeleton, CI, local Convex backend, test-only sign-in issuer | A fresh clone runs all checks with no accounts. Production ignores the test issuer even if its keys are present | Done |
| 2 | **Leo's puzzle in Convex.** Three options, two shares, the reservation mutation (RSV-01) | 50 parallel attempts through both shares leave one holder. Replaying the winner returns the same receipt. Reusing its key with another payload fails | Done |
| 3 | Worker guest path: exchange, session, service token, minimal guest page | Reserving Mars in one browser closes Moon in another. The class response never contains Galaxy | Done |
| 4 | Deploy to a test environment and try real phones | A results table for WhatsApp, SMS, iMessage and QR scanners on iOS and Android: does the secret survive, and does the cookie persist after reopening | Online. Phones missing |
| 5 | Import probe on five merchant domains | Per domain: structured data present, blocked or not, CPU time used, permission status | Done, results in [shops.md](shops.md). IKEA, Tchibo and Hugendubel also answer our servers. Since 1 January 2027, the app tries every shop that doesn't forbid it |
| 6 | Image probe with the Images binding | Verified handling of a 16-megapixel JPEG, rotated photo, animated WebP and corrupt file. Output confirmed free of metadata | Done, results in 4.12 |
| 7 | Clerk probe | Session ID and re-authentication age readable inside Convex functions | |

Ticket 6 had a specific concern: by default Cloudflare keeps copyright and content-credential metadata, and the binding does not expose the setting that changes this. The probe confirmed it for the copyright, so the Worker strips everything but the picture itself before storing it.

**Gate:** ticket 2 must pass before anything else is built on it. If secrets do not survive in a messenger, design the "reopen the full link" screen before M1. If fewer than five domains are usable, reduce the import promise before M2. *Five could be read, but none of the big names that people think of first. Since January 2027, the app tries every shop that doesn't forbid it. It promises nothing: it says which page it could not read, and that the details have to be typed in.*

### M1 · End-to-end birthday

| # | Ticket | PRD |
| --- | --- | --- |
| 1 | Sign-in, account creation, ownership helper used by every owner function. *Done* | ORG-01 |
| 2 | Local draft, 24-hour expiry, exactly-once save after sign-in. *Done* | ORG-01, T01 |
| 3 | Design foundations: colour and type tokens, core components, focus, announcements, 44 px targets. *Done, and redesigned after M3 ticket 5, see [design.md](design.md)* | §8 |
| 4 | Profile, list and wish editing for *Exactly this* and *Any of these*, with revision conflicts. *Done* | ORG-02, ORG-03 |
| 5 | Share creation: select wishes and options, preview, publish, copy, rotate, revoke. *Done* | SHR-01, T07 |
| 6 | Guest list and commitment screens: reserve, release, bought, undo, **My gifts**, request limits on guest routes. *Done* | RSV-01, RSV-02, T08 in part |
| 7 | Lost connection after reserving: check the outcome before retrying. *Done* | T16 |
| 8 | Recipient view and the owner-opens-guest-link warning. *Done* | SHR-02, T06 |

**Exit:** Leo's puzzle works on two phones. T05, T06, T07 and T16 pass for the wish types built so far.

### M2 · Capture and organise

The two tracks are independent and can run in parallel.

**Track A · Capture**

| # | Ticket | PRD |
| --- | --- | --- |
| A1 | Link parsing: tracking removal, variant preservation, invalid rows, 30-row limit with overflow kept. *Done* | IMP-01 |
| A2 | Batches, jobs, leases, retries and the reclaim sweep. Four at a time per batch, two per merchant. *Done, see 4.17* | IMP-01, §9.5 |
| A3 | Import fetcher: redirects checked manually, time and size limits, JSON-LD, page metadata. *Done, for any shop that doesn't forbid it, see 4.17* | IMP-01, §10.1 |
| A4 | Adapters per permitted domain, 20 stored test pages each, a feature switch each. *Five domains with 24 pages each. All shops are read the same way, and each can be switched off* | IMP-02 |
| A5 | Review screen: per-row progress, edit, retry, bulk approve, resume after reload. *Done* | T02 |
| A6 | Duplicate handling: skip, keep separate, add store, group as alternatives. *Done* | T03 |

**Track B · Organise**

| # | Ticket | PRD |
| --- | --- | --- |
| B1 | Options, offers and variants editor, up to ten options and five offers each. *Done, including shop links for guests and their approval per link* | ORG-03 |
| B2 | Image upload, processing, private storage, authorised serving, orphan cleanup. *Done, also for private ideas, covers, copies and the export, see 4.12 and 4.7* | IMP-03, T04 |
| B3 | Ordering by keyboard and drag, tags, priority, search, filters. *Done* | ORG-04 |
| B4 | Private ideas and the reviewed copy to a list. *Done* | T11 |
| B5 | Multiple lists, dashboard, closing, archive, copy for next year. *Done* | ORG-02, T13 |

**Exit:** a mixed batch of 20 links survives a refresh, accounts for every row and publishes selected entries.

### M3 · Full MVP

| # | Ticket | PRD |
| --- | --- | --- |
| 1 | Remaining wish types: something like this, surprise me, experience. *Done* | ORG-03 |
| 2 | Contribution pledges. *Done* | PLG-01, T09 |
| 3 | Budget caps, exclusion reasons and approval of material edits (D4). *Done* | SHR-01, T04, T12 |
| 4 | QR code, native share, expiry, greeting, generic link preview. *Done* | SHR-01 |
| 5 | Themes and covers. *Done, with a drawn cover for each theme and pictures of your own, see 4.12* | ORG-02 |
| 6 | German, Italian and Romanian text, dates, plurals, currency precision. *Done, including the previews in chats, see 4.4. Dutch, French and Spanish since January 2027, together with 4.19* | SHR-03, T12 |
| 7 | Recovery links, email outbox, 48-hour reminder, removal of guest contact details. *Done, see 4.16. Links are called private links in the app. Emails are hidden on the live site until it has a key for Resend* | RSV-02, T08 |
| 8 | Close, archive, withdraw, 30-day receipts. *Done with B5. Guests' data is deleted with ticket 10* | T13 |
| 9 | Gift coordination reveal, stale flags, void, also for pledges. *Done, with the optional name that a guest can leave for the organiser* | SHR-02, RSV-01 |
| 10 | Account export and deletion, retention sweeps, including batches that are finished. *Done, see 4.7. Alerts for deletions that got stuck came with ticket 11* | §10.2, T14 |
| 11 | Reports, restricted support view, `/healthz`, alerts. *Done, see 4.8 and 4.9* | §10.2 |
| 12 | Product events, usage meter, limits, feature switches. *Done, see 4.10 and 4.11* | §9.5, §11 |
| 13 | Hardening: failure injection, accessibility, performance, security review. *The review and what it found are done, see 4.13. So are failures, including the few seconds after a deployment in which new visitors could get an empty page, see 4.14. So is accessibility, see [design.md](design.md#accessibility). Performance is done as far as it can be measured without real visitors, see 4.15* | T10, T15, §8 |

Tickets 1, 4, 5 and 6 are independent. Ticket 9 needs 2, ticket 10 needs 7 and 8, ticket 13 comes last.

**Exit:** all 16 scenarios pass on mobile and desktop.

### M4 · Family pilot

Move Clerk, Convex, R2 and Resend to production on the chosen domain. Before the first household: put a name on the page about privacy, have it reviewed, and confirm the usage alerts fire. *The page itself is done, and hidden until then.* *Backups and a rehearsed restore, including the deletion ledger, are done, see 4.18.* Then run the paired timing tests and unassisted guest sessions from PRD section 12.3, and review weekly metrics, support load and actual cost.

### M5 · Public release

Fix what the pilot shows, then check each release condition in PRD section 12.3. If the sample is too small to judge, extend the pilot. Open one market at a time, starting with Germany.

## 6. Test strategy and traceability

| Layer | Runs against | Covers |
| --- | --- | --- |
| Unit | `shared/` | Money, link cleaning, caps, state transitions |
| Function | `convex-test` | Ownership, projections, transitions, idempotency |
| **Race** | A real local Convex backend | T05 and T09. The `convex-test` documentation does not claim to simulate conflicting transactions, so a pass there would prove nothing. Splitting the check and the write into two steps makes this suite fail with three or four winners |
| **Restore** | The same kind of backend, on its own | A backup is made, restored and used (4.18). It replaces all data, so nothing else can run meanwhile |
| Worker | Playwright requests against the built Worker | Sessions, CSRF, redirect and host policy, media authorisation |
| Browser | Playwright in Chromium, Firefox and WebKit, with axe. 320, 390, 768 and 1,440 px | Whole journeys |
| Manual | Real phones, screen readers | In-app browsers, T15 |

Two standing checks run in CI on every change:

- **Payload check:** every guest and recipient response for Leo's fixture is searched for values that audience must not see, such as Galaxy, €28 and private notes.
- **Spoiler check:** owner and recipient responses are captured before and after a reservation and must be identical byte for byte, apart from request IDs.

| Scenario | First passes | Layer |
| --- | --- | --- |
| T01 draft saved once | M1 | Function, browser |
| T02 30-link batch | M2 | Function, browser |
| T03 variants and stores | M2 | Function |
| T04 excluded data and images | M1 for data, M2 for images, M3 with caps | Payload check, Worker |
| T05 50-way race | **M0** | Race |
| T06 surprise preserved | M1 | Spoiler check, browser |
| T07 revoke one link | M1 | Function, browser |
| T08 confirm, undo, recover | M1, recovery in M3 | Function, browser |
| T09 concurrent pledges | M3 | Race |
| T10 injected failures | M3 | Function, Worker |
| T11 private idea copy | M2 | Function, payload check, browser |
| T12 language and currency | M3 | Browser |
| T13 close, archive, copy | M2 | Function, browser |
| T14 deletion during import | M3 | Function |
| T15 accessible controls | M3, axe from M1 | Browser, on every screen and in `keyboard.spec.ts`. Screen readers on real phones are left |
| T16 lost connection | M1 | Browser |

## 7. Cost model

*Estimate* for one guest visit: 30 wishes, 20 images, three minutes open, one reservation.

| Resource | Per visit | Included allowance | Visits covered |
| --- | --- | --- | --- |
| Worker requests | About 41 | 10,000,000 a month on Workers Paid | About 240,000 a month |
| Convex function calls, counting two per request | About 82 | 1,000,000 a month | About 12,000 a month |
| Convex database traffic | About 160 KB | 1 GB a month | About 6,000 a month |
| Images | None. Two copies of each picture are made once, at upload | 5,000 copies a month | Not affected |
| R2 storage and reads | 20 reads | 10 GB, about 100,000 pictures, and 10,000,000 reads a month | About 500,000 a month |

A pilot of 30 lists with 30 guests each, visiting three times, is about 2,700 visits. That fits the free Convex allowance. Database traffic is the first limit reached.

- **Convex Free has hard caps**, and writes may fail once they are reached. The failing write could be a reservation, so there has to be a warning well before that, see 4.11. All projects of a Convex team share them.
- **Convex also counts what it sends**, with 1 GB a month for free. That was not part of the estimate above. Compare it with real visits in the pilot.
- **The EU region costs 30% more** than US prices once usage is billed.
- **Convex Free has no daily backups,** so we make our own (4.18). Each one reads all data once and sends it, a third larger. At an estimated 75 KB for each list, the 30 lists of the pilot come to about 70 MB read and 90 MB sent in a month. At about 300 lists, that would use up most of the free gigabyte. By then, pay for Convex or make them less often.
- **Image requests dominate.** The PRD requires a permission check for each one. If this becomes the bottleneck, options are lazy loading, then smaller pages. Signed image links would weaken immediate revocation, so they are a last resort.

## 8. Risks

| Risk | Early signal | Response |
| --- | --- | --- |
| Merchants block our servers, or don't want us to read their pages | `shops_failing` at `/healthz`, or a letter from a shop | Switch that shop off, or all of them (`SHOPS_OFF`, `PAUSED`). Manual entry is a complete path, not an error state |
| In-app browsers drop the secret or the cookie | M0 ticket 4 | Reopen screen, and offer the recovery link immediately after reserving |
| A new query leaks a reservation to the owner | Spoiler check fails | The boundary test and byte comparison block the merge |
| Reservations on a busy list block each other | A function test checks which rows a reservation updates, and a race test covers 100 different gifts | Happened in M0 and fixed (4.2). A reservation must never update a row that another wish's reservation also touches |
| Owners are signed out often | Pilot feedback | Clerk's free plan fixes sessions at seven days. Local drafts protect unsaved work. A longer session needs a paid plan |
| Somebody uses up the free allowance of Convex on purpose. Its address is public by design, so limits in our Worker can only slow that down | The warnings in 4.11 | A plan without hard caps is the only real remedy. Decide before the public release |
| Clerk's development mode allows 100 accounts and is not made for real use | **New organisers** on the support page | Move to a production instance before inviting anyone (M4) |
| Clerk branding on sign-in reduces trust | Drop-off at sign-in | Removing it needs a paid plan. Measure first |

## 9. Gaps found in the PRD

Resolved as described.

| Gap | Resolution |
| --- | --- |
| Export, deletion, support view, health checks, events and cost metering belong to no milestone, yet M3 must pass T14 | Added as M3 tickets 10 to 12 |
| The interface table has no way to check the outcome of a timed-out request, which T16 needs | None is needed. Sending the same request key again looks for an earlier result first, in the same transaction, so it can only confirm the first try or complete it. A separate check could miss a request that is still on its way |
| A bought gift has no direct way back to available | The guest first undoes the purchase, then releases. A single slip can never reopen a gift that someone already has |
| Also missing: version check, my gifts, issue recovery link, remove contact, report | Add `GET /api/guest/lists/{id}/version`, `GET /api/receipts`, `POST /api/receipts/{id}/recovery`, `POST /api/receipts/{id}/mail`, `POST /api/recovery/request`, `POST /api/reports`. The first of the two for email also changes the reminder and removes the address |
| "Broken or suspicious shop link … allow reporting" does not say who gets a report about a link that is merely broken | Nobody. Telling the organiser would hint that somebody is interested in that gift, and support can't repair it. Guests can report links that look fake or unsafe, and still choose the gift without a shop link |
| Section 9 gives fetching shops' pages to the Worker | Convex does it. It goes on when the organiser leaves, needs no second secret between the two, and starts, limits and repeats attempts in transactions. Like the Worker, it runs none of the page's scripts |
| Prices are "seen on" a date, but nothing says what happens when the organiser changes one | From then on it is their price, without a date. The same goes for a different link |
| "Material change" is undefined | Title, budget of a surprise, size, colour, edition, condition, required characteristics, and option or offer destination. Notes, tags, order, priority and images are not material. Price changes only re-run the cap. Removing something is not material either, because nobody has to agree to less. The target of a contribution has a page of its own that says who sees the new one, so it does not ask again |
| "Accessible only through a fresh owner authorisation" for copying a link again does not say how fresh | Convex checks the sign-in and the owner anew each time. It does not ask for another code, because organisers copy links often, and whoever holds their unlocked device could simply create a new one |
| The egress policy asks to exclude private addresses, but neither a Worker nor a Convex function can see the resolved address before connecting | HTTPS on port 443 only, no IP addresses or private names, and a check on every redirect. A certificate for the name is necessary, and nobody sees more of an answer than the product data in it, see 4.17 |
| Section 9.3 keeps tags with the published parts of a wish, but nothing says whether guests see them | Only the organiser does. A tag like "maybe from Grandma" is a note to oneself. Priority is a single mark, **Most wanted**, and everyone who sees the idea sees it |
| A private idea's price is private in ORG-04, yet copying takes "selected fields" to a list | Name, details, shop link and picture are ticked at first. The price is offered but not ticked, because it may be a budget. The note, tags, dates and history are never offered, and a note never becomes the name of a copy |
| Nothing says how many private ideas an organiser may keep, or when a person made for them goes away | 500 per organiser. A person disappears once no list and no private idea is for them, so a misspelt nickname does not use up one of the ten |
| Closing turns off guest access, but nothing says what happens to the links themselves | They are revoked for good, and the stored copies of their secrets are deleted. A closed list cannot be opened again, so no link could ever come back |
| "Limit new pilot admissions" does not say what becomes of someone who has already signed in | They have a sign-in but no account. The page says that there is no room, keeps the list they started on their device for 24 hours, and offers to delete their email address |
| Limits name 25 active lists, but not how many closed ones may pile up | 200 lists per organiser in total. Drafts count towards the 25, closed and archived lists do not |
| Copying "selected wishes" without "private data" leaves tags and the order open | Both come along, because they are part of the organiser's own ideas and stay visible to the organiser only. All ideas are ticked at first. We cannot say which ones were given, because that would spoil the surprise |
| ORG-03 lists what each type asks for, but not which parts are optional or shown | *Something like this* needs to say what matters. Likes, things to avoid, place and time are optional. Whoever sees the idea sees all of them, and a receipt keeps them as they were when the guest agreed |
| Telling guests that an idea is "any of these" could reveal options their link leaves out | A link never says it. Such an idea looks like any other product with the options that the link shows |
| *Surprise me* has optional offers like every wish | It has a budget but no shop links, because choosing is up to the guest |
| The guest list endpoint is described with filters and pages | It has neither. A link shows at most 200 ideas, so the page loads all of them, then searches and filters by itself. A search can then never find something the link leaves out |
| New ideas stay off existing links until selected, which asks for a decision about every single one | A new link for gift givers shows them by itself (4.4). Where no link does, the list names the ideas that came during this visit, and puts them on a link with one press. Every idea says when nobody else, or only part of it, can be seen |
| One commitment per wish leaves out everything that a person likes to get more than once, such as socks or books of a series | An idea says how many people can get it: 1 to 20, or any number. Each person gets one of it, and each browser only one, because two in one browser would need a receipt for each. Somebody who wants to give two can use a private window or tell the organiser |
| Two pledges for one contribution can meet in one browser through a private link, although each browser makes only one | Both stay, and both can be changed. The list shows one with the idea and the other among the guest's own gifts |
| Voiding is described for stale reservations only | An organiser can cancel any reservation that is not marked as bought. A guest who lost their browser on the first day would otherwise block a gift for a week. The app says to ask around first, and flags only those older than seven days |
| The reveal has to be confirmed "again on a new session" | It is confirmed on every visit to the page. What is stored is that it happened, without who or on which list, and only to be counted. The organiser sees the option and the amount, but neither the link nor the exact time, because in a small group those would say who it was |
| A display name is optional, but nothing says when a guest is asked, or how long it is kept | On the gift, after it was chosen, so that it never stands in the way. Each gift has its own name of at most 40 characters, which the guest can change or remove. It is deleted as soon as they let go of the gift, and otherwise 30 days after the list was closed. The organiser is told that date, to have time for thank-you notes |
| "Reservation cancelled" does not say how long a guest sees it, or where | In the place of the idea, on the list and in the guest's own gifts, until they say that they know. Then they can choose it again. If somebody else has it by then, the notice is among their own gifts |
| "An authorised holder can issue another" does not say what happens to the links before it | They keep working until used or expired, up to five. Otherwise asking twice would break the link that someone has already sent to themselves |
| A cap is per link, but nothing says how it treats contributions, ideas without a price or a shop that is cheaper than the others | Contributions pass, but have to be ticked one by one. Without a price in the currency of the list, an idea stays off, and its page says that it needs one. Of several shops, only those that fit are shown |
| A price can rise above the cap after publication | The option leaves the link at once and comes back when it fits again. The list, the idea and the link all say so to the organiser. Saving the link again approves only what it shows at that moment |
| Rate limits are described as if global | Cloudflare's limiter counts per location. Use it for traffic spikes, and enforce exact limits for email and imports in Convex |
| Whoever asks for a new link has to say which gift it is for, and nothing says how | A short reference, which is in every email. The address alone would either tell strangers what we know about it, or send links to all gifts at once |
| "Optional contact details" does not say whether an organiser learns that a guest left an address | They don't. It is only for the guest's own way back |
| Of the events in section 11.2, several happen only in the browser: starting a draft, the preview, opening a shop, corrections of a pasted row, and all durations | They are not recorded. A page that reports what somebody looks at is what this app promises not to be. Durations are measured in the timed sessions of the pilot, which section 11.1 wants to keep apart anyway |
| "Guest-to-organiser conversion" needs guests who agree to being followed from one visit to the next | Not measured. It would take a question on the guest page, where nothing should stand between a guest and a gift. The pilot can simply ask people |
| "Repeat usefulness" counts from the "first activation" of an organiser, which nothing defines | The first day when a guest chose something from one of their lists within a week of its first link. Looking for it needs no note about the organiser, because gifts that were chosen stay on closed lists. Private ideas do not count, because nothing but their own screens may read them |
| The primary outcome excludes commitments "immediately reversed in the same session" and lists that needed the organiser's help | Whatever was given up by the end of the week is excluded, because how long somebody had it is not kept. Help outside the app can't be seen, and is asked about in the pilot |
| "Validate content" does not say what happens to a photo that is only partly there | The image service accepts it and fills the rest with grey. The organiser sees the picture before saving it, so we leave that to them |
| Section 10.2 wants backups, but R2 has none, and a Convex backup does not contain files | A restored idea can name a picture that was deleted since, and shows none. Files that came after the backup have no row any more. Restoring marks those as removed, so that the next clean-up deletes them (4.18) |
| Resend remembers email keys for only 24 hours | All attempts are over within 16. After that, the email is given up and shows up at `/healthz`. The guest can always ask for another one |
