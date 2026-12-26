# Deployment

The app is at <https://wishlist.deletecookies.dev>.

```sh
npm run deploy
```

[scripts/deploy.mjs](../scripts/deploy.mjs) builds the newest commit of `master`, stores its files, updates Convex, then the Worker, and finishes by asking the live app two questions: is this version online, and do the Worker and the backend trust each other. It stops at the first failure.

It uses the sign-ins of two command-line tools. Check them with `npx convex login status` and `npx wrangler@latest whoami`.

## What runs where

| Part | Where |
| --- | --- |
| Pages, guest API and cookies | Cloudflare Worker `wishlist`, on the custom domain above |
| Data and functions | Convex project `wishlist`, production deployment `terrific-guanaco-333` in the EU (Ireland). The region cannot be changed later |
| Files of pictures | Cloudflare R2 bucket `wishlist-pictures`, private and with EU jurisdiction. That cannot be changed later. Only the Worker can reach it |
| Files of the app, also of earlier versions | Cloudflare R2 bucket `wishlist-releases`, private and with EU jurisdiction. A rule of the bucket deletes each file 90 days after a deployment last stored it. The Worker only looks there for files that the current version does not have, see [the plan](implementation-plan.md#414-when-something-fails) |
| Copies of uploaded pictures | Cloudflare Images, through the Worker. No plan is needed for up to 5,000 copies a month, which is 2,500 pictures. After that, uploads fail until the next month, and nothing is charged |
| Organisers' sign-in | Clerk application `Wishlist`, with an email code or Google and no passwords |

## Clerk still runs in development mode

Its form says "Development mode", it allows at most 100 accounts, and Clerk advises against it for real use. Before the pilot, Clerk needs a production instance. That takes DNS records on `deletecookies.dev` and our own Google sign-in credentials. Accounts do not move over by themselves, so lists saved before the change would lose their owner.

After the change, update `CLERK_KEY` in the deploy script and `CLERK_JWT_ISSUER_DOMAIN` at Convex together, then deploy.

These settings differ from a new Clerk application. A production instance needs them again:

- `session.claims` is `{"aud": "convex"}`. Convex refuses tokens without it.
- `auth_password.enabled` and `auth_password.required` are `false`.

This one is on by default and has to stay on: organisers may delete their own sign-in (`delete_self`). Deleting an account ends with it.

## Settings and secrets

Nobody needs a copy of the secrets. They exist only where they are used.

| Name | Where | What it does |
| --- | --- | --- |
| `APP_ENV` | Convex | `production` refuses the test sign-in and the test data functions |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | The Clerk application whose sign-ins count |
| `SUPPORT_OPERATORS` | Convex | JSON array of the Clerk user IDs that may open `/support`. Not set means nobody |
| `PAUSED` | Convex | What is switched off, see [below](#switching-things-off). Not set means nothing |
| `SERVICE_KEYS` | Convex | JSON object of key ID to secret. Proves that a request comes from the Worker |
| `LINK_KEYS` | Convex | JSON array of `{id, secret}`. Encrypts the copy of each link that organisers can fetch again |
| `CONVEX_URL`, `CONVEX_SITE_URL` | Worker | Addresses of the Convex deployment |
| `SERVICE_KEY_ID`, `SERVICE_KEY_SECRET` | Worker | The entry of `SERVICE_KEYS` that the Worker signs with |

**Do not lose `LINK_KEYS`.** Links keep working without it, but organisers could no longer copy their existing ones.

**To replace the service key:** add a second entry to `SERVICE_KEYS`, give the Worker the new ID and secret, then remove the old entry. Guests notice nothing.

## When something needs attention

<https://wishlist.deletecookies.dev/healthz> says whether the app works and what somebody has to look into. Anyone may see it, so it names only the kind of problem. Every three hours, [a GitHub workflow](../.github/workflows/watch.yml) asks for it. If the app does not answer, or if there is something to look into, the workflow fails, and GitHub sends an email to whoever changed its schedule last. GitHub stops such workflows after 60 days without a change to the repository, and says so by email. One click turns it on again.

| `attention` | What happened | What to do |
| --- | --- | --- |
| `paused` | Everything is switched off | Switch it on again once the work is done, see [Switching things off](#switching-things-off) |
| `allocation` | We contradict ourselves about who has an idea. Nobody can choose it for now, and whoever has it keeps it | Find it in the table `wishSlots` by its `fault`, and compare it with `commitments`. Correct the wrong one by hand, after asking the organiser if two people have it. Never empty all of them. Then check again, as below. This is always a bug, so find out how it came about |
| `exposure` | An idea is on a link of another list. It can't be chosen for now | Revoke that link first (`shares`, `state`). Then as above |
| `open_report` | A guest reported a link, and nobody has decided about it yet | See [Reports](#reports) |
| `guest_errors` | At least five requests by guests got no answer within an hour | The table `failures` says which kind and when. The reason is in the logs of Convex and of the Worker |
| `overdue_jobs` | A scheduled job did not finish within a day, or guests are still known more than 32 days after a list was closed | The table `jobRuns` says which. The reason is in the Convex logs, and for `pictures` in those of the Worker. To start it again, see below |
| `deletion_stuck` | An account was deleted two days ago and still has data | The reason is in the Convex logs, under `jobs/deletion:erase`. To go on, run `jobs/deletion:resume`. If only rows in `pictures` are left, the clean-up below does not work |
| `sign_in_left` | An account was deleted two weeks ago, and its email address is still at Clerk | See the next section |

The support page shows the same, together with the last run of each job, and can start a job again. From a terminal: `npx convex run --prod jobs/retention:start`, `jobs/deletion:resume`, `jobs/consistency:start` or `jobs/figures:start`. All of them are safe to repeat. `consistency` also opens an idea again once it is in order.

The job `pictures` deletes files that nothing shows any more. The Worker starts it every four hours, at 37 minutes past, and nobody can start it by hand. If it fails, the next run goes on with whatever is left.

## What Convex includes for free

The free plan of Convex has hard limits. Once one is reached, saving may fail, and that could be somebody's reservation. All projects of the same Convex team share what is included.

```sh
npm run usage     # what this app has used this month. Every deployment ends with it, too
```

Convex sends an email to everyone in the team when this app reaches one of these. They only warn and never stop anything:

| | Included in a month | Warning |
| --- | --- | --- |
| Function calls | 1,000,000 | 250,000 in a month, or 50,000 in a day |
| GB read and written | 1 | 1 in a month |
| GB sent | 1 | 1 in a month |

Convex only takes whole numbers, so it can't warn at half a gigabyte. Function calls have to give the early sign instead. By the estimate in the [plan](implementation-plan.md#7-cost-model), the gigabyte that is read and written lasts for about 500,000 calls, so 250,000 of them are half of it.

When the warning about function calls comes, look at `npm run usage`:

1. **Less than half of everything is used:** move the warning up, such as to 500,000. `npx convex deployment usage-limits set --deployment terrific-guanaco-333 --metric functionCalls --window month --type warning --limit 500000`
2. **More than half of something:** find out what uses so much, on the usage page of the Convex dashboard. Look again every few days.
3. **More than 80%:** let nobody new in, and no new links: `PAUSED` with `links accounts`, see below. Whoever is already there can go on. Then decide whether to pay for Convex.

Never set a limit of the type `disable`. It would stop the whole app, with every reservation in it.

## Switching things off

```sh
npx convex env set --prod PAUSED "links accounts"   # replaces what was switched off before
npx convex env remove --prod PAUSED                  # everything works again
```

It works at once and needs no deployment. The support page shows what is switched off. A word that is not in this table has no effect.

| Word | What stops | When |
| --- | --- | --- |
| `everything` | The whole app, for guests and organisers. They see that we are working on it | While restoring a backup, or when going on would do harm |
| `links` | Creating links. Those that exist go on working | When links are being misused, or before reaching a limit of Convex |
| `pictures` | Uploading pictures. Those that exist stay | When people upload what they should not, or when the bucket or the image service has a problem |
| `accounts` | Joining with a new account. Everyone else goes on | When there are as many people as we can look after, or as the budget allows |

To try it on this machine, set it before starting the app: `PAUSED=links npm run dev`.

## Reports

<https://wishlist.deletecookies.dev/support> lists the links that guests reported. Only operators can open it. To make somebody an operator, they sign in to the app once, and then:

```sh
npx convex env set --prod SUPPORT_OPERATORS '["user_…"]'
```

The ID is on their page in the Clerk dashboard. The list replaces the one before, so name everyone who should stay. What happens on their own lists is not counted from then on, so that the figures on that page can't spoil a surprise. Days before that are not corrected, so do this before they share a list.

For each reported link, decide between **Stop this link** and **Nothing is wrong**. What is on the list is not shown, on purpose. For a shop link, look up the names of the shops without opening them. For anything offensive or private, stop the link if in doubt: that can be undone, other links of the list still work, and no gift is lost. **Stopped links** also takes the address of a link that somebody told you about.

## Sign-ins that were left behind

When organisers delete their account, their own browser deletes the sign-in at Clerk at the end. If that failed and they never came back, their email address is still at Clerk. The table `deletionLedger` shows these: `receipt` is not null, and `requestedAt` was a while ago. PRD section 10.2 allows 30 days.

1. The part of `tokenIdentifier` after `|` is the user at Clerk. Delete that user in the Clerk dashboard.
2. Say that it is done, with **I removed the sign-in** on the support page or `npx convex run --prod owner/removal:signInDeleted '{"receipt": "…"}'`.

## Restoring a backup

There are no scheduled backups yet. They come before the pilot, and this has to be rehearsed then. A backup brings back accounts that were deleted since, so they have to be deleted again before anyone can use the app:

1. Keep organisers and guests out: `npx convex env set --prod PAUSED everything`. The support page still works.
2. Save the current data with `npx convex export --prod`. Its `deletionLedger` knows every deletion up to now. The one in the backup does not.
3. Restore the backup.
4. Replace its `deletionLedger` with the one from step 2.
5. Run `npx convex run --prod jobs/deletion:reapply`. It answers how many accounts it is deleting again.
6. Links that were stopped after the backup was made work again. The `auditEvents` from step 2 name them. Stop them on the support page.
7. Pictures are not part of the backup. Ideas can name some that were deleted since, and then show none. Files that were added since stay in the bucket without anything that names them. A script that finds and deletes those is still missing.
8. Let everyone in again: `npx convex env remove --prod PAUSED`.

Never keep a backup for more than 90 days. The ledger forgets a deletion after that.
