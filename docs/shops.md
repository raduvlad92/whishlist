# Shops

When an organiser adds a link, the app looks at the shop's page and fills in what is missing: the name, the price, a picture and a short description. This works for any shop whose pages describe the product for search engines, which most do, and that lets us read them. For the others, there is [a button for the browser](#shops-that-only-show-their-pages-to-people). It happens while they fill in the form for an idea, and for every link in a pasted list. Links to all other shops work as well, and the organiser types what is missing.

## What we ask for, and how

- **One page for one link,** at the moment when somebody adds it. We never search a shop, follow links on its pages or come back later to see whether a price has changed.
- **The shop's `robots.txt` comes first,** every time (`shared/robots.ts`). What it forbids to all visitors or to `LinkPreview`, we don't read. The picture is fetched from wherever the page says, often from another server, and without asking there first. A shop that refuses to show even that file is not asked for anything else.
- **With an honest name,** `LinkPreview/1.0`, and without cookies. The shop doesn't learn who added the link, or which app this is.
- **A shop that turns us away is left alone for an hour.** Never try to get around it, for example by pretending to be a browser.
- **Some shops are never asked,** because their terms forbid it. See [below](#shops-that-we-leave-alone). [Amazon](#amazon) is the one exception.

**Pictures and descriptions belong to the shop or the maker.** The organiser sees both before they save, can change or remove them, and only the people with a link see them. The app keeps two small copies of one picture, and up to 300 characters of the description. Nobody has given us permission for that. If a shop objects, switch it off as below. Before the public release, somebody who knows the law should look at this again.

## Switching a shop off

```sh
npx convex env set --deployment terrific-guanaco-333 SHOPS_OFF "toys.example other-shop.example"   # replaces the list before
npx convex env remove --deployment terrific-guanaco-333 SHOPS_OFF                                  # all shops again
```

**Always name the deployment.** On a machine that is set up for development, `--prod` means the backend on that machine. It answers as if everything had worked, and the app online goes on as before.

Name the shop as it appears in its links, without `www.`. That includes everything in front of it, such as `m.toys.example`. It works at once, without a deployment. Switch a shop off as soon as it shows wrong prices, or when it asks us to. What organisers have saved stays as it is.

To switch off all shops at once, use the word `shops` in `PAUSED`, see [deployment.md](deployment.md#switching-things-off).

## When a page can't be read

This looks at one page and keeps nothing:

```sh
npx convex run --deployment terrific-guanaco-333 jobs/lookups:check '{"link": "https://www.tchibo.de/products/…"}'
```

If `/healthz` says `shops_failing`, at least five pages could not be read within a day, and not a single one could, at any shop. So the fault is probably ours. That some shops refuse is normal. The table `lookups` says which shop it is, and why by its `problem`:

| `problem` | What it means |
| --- | --- |
| `unclear` | The page has no data about exactly one product. Some shops only add it with a script, and we never run those. If that is so for a shop that worked before, it has changed its pages, and `shared/productPage.ts` has to learn the new ones |
| `not_allowed` | The shop's `robots.txt` forbids this page |
| `http_401`, `http_403`, `http_429` | The shop does not want us, or not that often |
| `not_asked` | Within the hour after such an answer |
| `http_404`, `http_410` | The product is gone |
| `elsewhere` | The link led to a shop that we leave alone, to the first page of a shop, or through more than three redirects |
| `no_answer`, `http_5…` | It took longer than ten seconds, or the shop had a problem. For a pasted list, this was the third attempt |

If only the picture is missing, look for `picture_not_fetched` in the logs of Convex. The Worker fetches pictures, and Convex reaches it at `APP_URL`. While that is not set, there are no pictures from shops. Its log says `picture_failed` if the image service had a problem.

## How well it works

Checked on 26 December 2026, with 24 product pages each: new and reduced ones, with sizes, colours and packs, some of them sold out. The names and prices were compared with what the pages show to people. Not a single one was wrong.

| Shop | Name | One price | Price depends on the size |
| --- | --- | --- | --- |
| Hugendubel | 24 | 24 | 0 |
| IKEA Germany | 24 | 24 | 0 |
| Tchibo | 24 | 24 | 0 |
| Zalando Germany | 24 | 20 | 4 |
| Zalando Italy | 24 | 12 | 12 |

Where the price depends on a size and the link doesn't say which, the app fills in the lowest one and says that others cost more. At IKEA, some prices are lower for members of IKEA Family. The app takes the usual one. **Zalando limits how many pages one address may read:** after about 80 pages in ten minutes, it answered `429`.

On 1 January 2027, a page of a shop made with Shopify was read as well, with its name, its lowest price, its description and seven pictures. Many smaller shops are made with it. All others are untested.

These shops turned away even the request for `robots.txt` from a computer at home, so they will probably turn us away as well: Altex, buecher.de, Cărturești, Dedeman, eMAG, Feltrinelli, Fnac, IBS, MediaWorld, Müller, Noriel, tausendkind, Thalia and Waterstones. otto.de allows pages of products in its `robots.txt`, but answers `400` with a test for browsers.

## Shops that only show their pages to people

We don't get around a shop that turns us away. But an organiser who has the page open can bring what it says. **Your account** has a button for the bookmarks bar of their browser. Pressed on the page of a product, it opens the app and asks for a list. Then the form opens with the name, the price, the description and a picture. If the list has an idea with this link already, that one opens, and only what it is lacking gets filled in.

- **The button reads what is there already,** and asks the shop for nothing. It takes the same parts for machines that we would read ourselves, and only when somebody presses it.
- **Our server still fetches the picture** from wherever the page says, with our honest name and as for any shop. For otto.de that is `i.otto.de`, which sent us one on 1 January 2027.
- **What it takes goes behind the `#` of an address,** so it is in no log. Any website could open such an address, so nothing is done with it before somebody has chosen a list.
- **No price that could belong to another size.** Once somebody picks a size, otto.de changes what is visible and the address, and leaves the parts for machines as they were. So the button also says which address the page was loaded with. If that is another one and the data does not name the new one, the form has no price and says why. After reloading the page there, it has.
- **The price has no date.** We did not see it ourselves, and anyone could claim it.
- **Shops that we leave alone or switched off stay that way.** The button only brings their link.
- **A bookmark is never updated.** Whatever `shopButton` in `web/owner/openPage.ts` sends, old ones will keep sending, so the app has to understand it for good.
- **It is made for computers.** On a phone, somebody has to copy it and edit a bookmark by hand.

Tried on 1 January 2027 with four products at otto.de: two jackets, an audio figure and a camera. All names were right, and so were the prices of the three pages that were as they had been loaded. On both jackets, after picking another size, the price was left out. That is very few.

**otto.de's terms are strict.** The ones from 9 July 2025 are for private use only, and ask for permission before its texts and pictures are copied. We found nothing in them about programs that read its pages. We keep a small copy of one picture and up to 300 characters of a description, as from any other shop. That belongs to the same question for somebody who knows the law, before the public release.

## Amazon

Amazon's terms forbid collecting what is on its pages. On 1 January 2027, the owner of the app decided to read them anyway, one page for each link that somebody adds, as long as only people they know use the app. **Decide again before the public release.** To stop it at once:

```sh
npx convex env set --deployment terrific-guanaco-333 SHOPS_OFF "amazon.de amazon.it amazon.com amazon.co.uk"
```

Everything else is as it is for any shop: its `robots.txt` comes first, the name is honest, and if it turns us away, we leave it alone for an hour. On that day, its `robots.txt` allowed pages of products.

- **Only pages of products,** at the shortest address there is, so Amazon does not hear what somebody searched for. Short links such as `amzn.eu/d/…` lead there as well.
- **Its pages have no product data for machines.** `shared/amazon.ts` reads the few places where its own forms and scripts keep it. If Amazon changes those, `problem` is `unclear`.
- **A price only counts if it is the same in the basket and on the page,** and in the currency that the site usually has. We ask from Ireland, and amazon.co.uk shows some visitors from abroad an amount in euros.

Checked on 1 January 2027 with 15 pages, 11 of them from amazon.de: toys, clothes, books, an e-book, nappies and things for the home, some of them sold out. Every name was right, and every page had at least one picture. All eight prices were the ones on the page, and where there was none to buy or it was converted, the app found none. Six of the pages were also asked for from Ireland, and had the same prices there. That is fewer pages than for the shops above.

## Shops that we leave alone

`LEFT_ALONE` in `shared/shops.ts` names them. Links to them work, and the form says that the organiser has to type the rest.

| Shop | Why |
| --- | --- |
| eBay | Its rules forbid it. Its official interface is for partners who sell something |
| IKEA Romania, Libris, Playmobil, Ravensburger | Their terms forbid using what is on their pages |

## When a shop needs a rule of its own

Most don't. Apart from Amazon, a few have one in `shared/shops.ts`, because their `robots.txt` only allows addresses without certain parameters, or because they leave the brand out of the name.

If one is necessary, collect about 20 of its product pages: with variants, reduced, sold out and without a price. Do it slowly, and stop at the first refusal. Keep them on your own machine. They belong to the shop, so they must never get into this repository. A test in `tests/unit/shops.test.ts` says why there is a rule.
