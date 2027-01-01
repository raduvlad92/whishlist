<img src="assets/icon.svg" width="64" height="64" alt="">

# Wishlist

A private place to save gift ideas and coordinate who gets what across groups.

- [Product requirements](docs/PRD.md)
- [Implementation plan and progress](docs/implementation-plan.md)
- [How we read the pages of shops](docs/shops.md)
- [Deployment](docs/deployment.md), online at <https://wishlist.deletecookies.dev>

## Run it

Needs Node 22.18 or later. Everything runs on your machine, with no accounts.

```sh
npm install
npm run dev     # in one terminal
npm run seed    # in another: adds Leo's birthday and prints its three links
```

Open the class link in one browser and the family link in another, then reserve something.

Emails to guests are never really sent from your machine. Their links appear in the first terminal.
Shops are never really asked either. `scripts/shops.mjs` answers in their place. Ideas are not really
translated: `scripts/translator.mjs` only writes the language behind each text.

To organise lists, open the address that `npm run dev` prints. Signing in only asks for a name,
and every name is a separate account. This works on your machine only.

## Check it

```sh
npx playwright install   # once
npm run check
```

| Command | What it covers |
| --- | --- |
| `npm test` | Domain logic and access rules |
| `npm run test:race` | 50 guests competing for one gift, against a real Convex backend |
| `npm run test:restore` | Making a backup and restoring it, against the same kind of backend |
| `npm run test:e2e` | Whole journeys on phone and desktop browsers, against the built Worker |

`test:race`, `test:restore` and `test:e2e` start their own backend, so stop `npm run dev` first.
