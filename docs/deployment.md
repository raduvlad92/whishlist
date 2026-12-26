# Deployment

The app is at <https://wishlist.deletecookies.dev>.

```sh
npm run deploy
```

[scripts/deploy.mjs](../scripts/deploy.mjs) builds the newest commit of `master`, updates Convex, then the Worker, and finishes by asking the live app two questions: is this version online, and do the Worker and the backend trust each other. It stops at the first failure.

It uses the sign-ins of two command-line tools. Check them with `npx convex login status` and `npx wrangler@latest whoami`.

## What runs where

| Part | Where |
| --- | --- |
| Pages, guest API and cookies | Cloudflare Worker `wishlist`, on the custom domain above |
| Data and functions | Convex project `wishlist`, production deployment `terrific-guanaco-333` in the EU (Ireland). The region cannot be changed later |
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
| `SERVICE_KEYS` | Convex | JSON object of key ID to secret. Proves that a request comes from the Worker |
| `LINK_KEYS` | Convex | JSON array of `{id, secret}`. Encrypts the copy of each link that organisers can fetch again |
| `CONVEX_URL`, `CONVEX_SITE_URL` | Worker | Addresses of the Convex deployment |
| `SERVICE_KEY_ID`, `SERVICE_KEY_SECRET` | Worker | The entry of `SERVICE_KEYS` that the Worker signs with |

**Do not lose `LINK_KEYS`.** Links keep working without it, but organisers could no longer copy their existing ones.

**To replace the service key:** add a second entry to `SERVICE_KEYS`, give the Worker the new ID and secret, then remove the old entry. Guests notice nothing.

## Sign-ins that were left behind

When organisers delete their account, their own browser deletes the sign-in at Clerk at the end. If that failed and they never came back, their email address is still at Clerk. The table `deletionLedger` shows these: `receipt` is not null, and `requestedAt` was a while ago. PRD section 10.2 allows 30 days.

1. The part of `tokenIdentifier` after `|` is the user at Clerk. Delete that user in the Clerk dashboard.
2. Say that it is done: `npx convex run --prod owner/removal:signInDeleted '{"receipt": "…"}'`

If `erasedAt` is still null after a night, the data itself is not gone yet. The reason is in the Convex logs, under `jobs/deletion:erase`.

## Restoring a backup

There are no scheduled backups yet. They come before the pilot, and this has to be rehearsed then. A backup brings back accounts that were deleted since, so they have to be deleted again before anyone can use the app:

1. Save the current data with `npx convex export --prod`. Its `deletionLedger` knows every deletion up to now. The one in the backup does not.
2. Keep organisers and guests out until the last step is done. There is no switch for that yet, see M3 ticket 12.
3. Restore the backup.
4. Replace its `deletionLedger` with the one from step 1.
5. Run `npx convex run --prod jobs/deletion:reapply`. It answers how many accounts it is deleting again.

Never keep a backup for more than 90 days. The ledger forgets a deletion after that.
