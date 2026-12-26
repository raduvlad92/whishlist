# Shops

When an organiser pastes a link, the app can look at the shop's page and fill in the name and the price. It only does that for shops in `shared/shops.ts` that somebody has switched on. **At the moment, none is.** Links to all other shops work as well, and the organiser types what is missing.

## Switching a shop on

First decide whether we may. No shop below has given us permission, and none of the terms that we could read mention what we do. If in doubt, ask the shop.

1. Look at the shop's `robots.txt` and terms once more. Both can have changed since the date below.
2. See whether it answers our servers. The check below looks at one page and keeps nothing. On 26 December 2026, Hugendubel, IKEA and Tchibo answered with the right name and price. Zalando has not been asked from there. All other pages were read from a computer at home, and shops may treat servers differently.
3. Name every shop that should be on. This replaces the list before, and works at once, without a deployment.

```sh
npx convex run --prod jobs/lookups:check '{"link": "https://www.tchibo.de/products/…"}'
npx convex env set --prod SHOPS "tchibo ikea_de"
npx convex env remove --prod SHOPS               # none
```

Switch a shop off as soon as it shows wrong prices, or when it asks us to. What organisers have saved stays as it is.

If `/healthz` says `shops_failing`, at least five pages of one shop could not be read within a day, and no more than that could. The table `lookups` says which shop it is, and why by its `problem`:

| `problem` | What it means |
| --- | --- |
| `unclear` | The page has no data about exactly one product. If that is so for many pages, the shop has changed them, and `shared/productPage.ts` has to learn the new ones |
| `http_401`, `http_403`, `http_429` | The shop does not want us, or not that often. We leave it alone for an hour. If it happens again, switch the shop off. **Never try to get around it** |
| `not_asked` | Within the hour after such an answer |
| `http_404`, `http_410` | The product is gone |
| `elsewhere` | The link led to another website, or to a page that is not about a product |
| `no_answer`, `http_5…` | It took longer than eight seconds, or the shop had a problem. This was the third attempt |

## Shops that we can read

Checked on 26 December 2026, with 24 product pages each: new and reduced ones, with sizes, colours and packs, some of them sold out. The names and prices were compared with what the pages show to people. Not a single one was wrong. Where the price depends on a size, the app says so and leaves it open.

| Shop | Name | Price found | Left open | What its terms say about reading or reusing pages |
| --- | --- | --- | --- | --- |
| `hugendubel` | 24 | 24 | 0 | Nothing |
| `ikea_de` | 24 | 24 | 0 | Nothing. There are terms for buying, and none for the website |
| `tchibo` | 24 | 24 | 0 | Nothing |
| `zalando_de` | 24 | 20 | 4 | Nothing. They only forbid placing orders with a robot |
| `zalando_it` | 24 | 12 | 12 | As above |

`robots.txt` allows product pages at all of them. **Zalando limits how many pages one address may read:** after about 80 pages in ten minutes, it answered `429`.

At IKEA, some prices are lower for members of IKEA Family. The app takes the usual one.

## Shops that we leave alone

| Shop | Why |
| --- | --- |
| Amazon, eBay | Their rules forbid it. Their official interfaces are for partners who sell something |
| Altex, buecher.de, Cărturești, Dedeman, eMAG, Feltrinelli, Fnac, IBS, MediaWorld, Müller, Noriel, tausendkind, Thalia, Waterstones | They turned away even the request for `robots.txt` |
| IKEA Romania, Libris, Playmobil, Ravensburger | Their terms forbid using what is on their pages |
| Manufactum | Answers with an empty page after a few requests |
| Zalando Romania | Only six of the 24 pages were read before it answered `429` |
| Avocadostore, bol.com, Decathlon, dm, Elefant, Galaxus, IKEA Italy, LEGO, Otto, Smyths, Thomann | Allowed by `robots.txt`, but we could not read their terms, or not all of them, or did not try their pages |

## Adding a shop

Each country is a shop of its own.

1. `robots.txt` and the terms allow it, or somebody at the shop does.
2. At least 20 of its product pages: with variants, reduced, sold out and without a price. Collect them slowly, and stop at the first refusal. Keep them on your own machine. They belong to the shop, so they must never get into this repository.
3. An entry in `shared/shops.ts` with the addresses of its product pages.
4. At least 95% of the names and prices are right, and none is made up. If the shop needs a rule of its own, a test in `tests/unit/shops.test.ts` says why.
5. A line in the table above.
