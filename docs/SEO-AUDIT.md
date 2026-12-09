# CRYPY SEO audit (task 9, 2026-12-09)

White-hat only: no keyword stuffing, no hidden text, no doorway pages, no fake ratings or invented numbers.

## How it was measured

- **Crawl:** the production build (`next start`) was crawled. That covered every sitemap URL (126 English pages), the same pages in Spanish and Chinese as a language sample, sample address, transaction and token pages, and 404 probes: 390 pages in all.
  - For each page the crawl recorded: the title, the description, h1 headings and heading order, the canonical URL, hreflang links, the robots tag, Open Graph and Twitter tags, structured data (JSON-LD types, checked by parsing), main-text word count, image alt text and internal links.
  - Address, transaction and token pages send their metadata in the page `<head>` only to crawlers (Next.js streaming), so they were re-checked with a Googlebot user agent.
- **Speed:** 10 key pages were measured on a mobile profile (Moto G4, 4x CPU slowdown, 1.6 Mbit/s, 150 ms latency). Each figure is the median of 3 loads, measured by the browser itself (LCP, CLS, total blocking time).
  - **Lighthouse is not installed in this project**, so these scores come from Chromium's own measurements, not Lighthouse. Installing Lighthouse means downloading a new dev dependency, so I'm asking before doing it.

## Summary

The basics were already in good shape:

- every tool has its own search title (at most 60 characters), a description of 120–160 characters, FAQ structured data, WebApplication structured data (free, no ratings), breadcrumbs, a canonical URL and an Open Graph image;
- the 404s are real 404s for crawlers;
- speed is good: LCP is about 1.0–1.3 s and CLS is 0 on every key page.

The gaps that matter:

1. **6 of the 7 languages are not indexed at all.** es, pt-BR, ru, tr, vi and zh-CN are marked `beta` in `src/i18n/locales.ts`, so every page in those languages is `noindex`, is missing from the sitemap and hreflang, and isn't auto-detected. This is by far the biggest traffic lever: 6× the indexable pages in markets where competition is lower. **It needs the owner's yes** (it changes the language flags). The code from this task handles it automatically once the flag changes.
2. **Sitemap:**
   - it is one flat file;
   - most entries have no lastmod;
   - nothing splits it by type, so Search Console can't show which group is under-indexed.
3. **Address, transaction and token pages** point their canonical URL at the homepage (`/en`) and say `nofollow`. That is a mixed signal. They should canonicalise to themselves with `noindex, follow`.
4. **Thin pages:**
   - the 50 "Add X to MetaMask" network pages have under 300 words each, and those pages answer real, high-volume searches;
   - the hex, Base58/Base64 and JSON/CSV tools are thin as well.
5. **Pages without structured data:** the legal pages, Pro, Hardware wallets and the Token Creator guide have no breadcrumbs.
6. **Legal pages:**
   - titles are 20–23 characters;
   - descriptions are 89–113 characters.
7. **h1 headings use the short tool name** ("Approval Checker", "Balance Scanner") instead of the phrase people search for ("Token Approval Checker", "Wallet Balance Checker").
8. **No "Popular tools" links in the footer.** The tool pages link to each other only through "Related tools".
9. **Learn has 12 guides, all on safety.** There are none on the high-volume "how to" searches the tools answer: adding a network, checking a transaction, seeing a token's holders.

Fine as is:

- titles are unique;
- there are no images without alt text and no heading-order skips;
- `/tools/` redirects (308) to `/tools`;
- query strings canonicalise to the clean URL;
- Organization and WebSite (SearchAction) structured data is on the homepage.

## Indexing policy (decided)

| Page type                                                                                                                          | Rule                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home, tools hub, every live tool, Add Network network pages, gas pages, Learn hub and guides, Pro, Hardware wallets, Status, legal | indexed, in the sitemap                                                                                                                                                                                                                                                          |
| Tools open only on test networks                                                                                                   | `noindex, follow` until live on a main network (already in place)                                                                                                                                                                                                                |
| `/address/…`, `/tx/…`                                                                                                              | `noindex, follow`, canonical to themselves, blocked in robots.txt (infinite, thin, and each visit calls providers)                                                                                                                                                               |
| `/token/<chain>/<address>` (live scan)                                                                                             | `noindex, follow`                                                                                                                                                                                                                                                                |
| `/tokens/<chain>/<slug>` (token check pages)                                                                                       | indexed **only** for tokens on CRYPY's curated list of popular tokens (`config/seo-pages.ts`), and only once their first daily check is saved, with that check's date as lastmod. Real content (a dated, full check) plus proven search demand. Every other token stays noindex. |
| Search, account, admin                                                                                                             | `noindex`, blocked in robots.txt                                                                                                                                                                                                                                                 |

## Primary keywords

| Page                | Primary keyword (h1)                    | Secondary phrases                                                   |
| ------------------- | --------------------------------------- | ------------------------------------------------------------------- |
| token-security      | token security scanner                  | honeypot checker BSC, rug pull checker, token tax checker           |
| approval-checker    | token approval checker                  | revoke token approvals, revoke.cash alternative, unlimited approval |
| balance-scanner     | wallet balance checker                  | check wallet balance by address, BSC wallet balance                 |
| address-analyzer    | wallet address analyzer                 | wallet transfer history                                             |
| portfolio           | crypto portfolio tracker                | multi-wallet tracker, track wallets without connecting              |
| tx-checker          | transaction hash checker                | check transaction status, BSC tx hash lookup                        |
| gas-tracker         | gas tracker                             | ETH gas price now, BSC gas fee                                      |
| watchlist           | wallet watchlist and alerts             | wallet Telegram alerts                                              |
| add-network         | add network to MetaMask                 | add BNB Chain to MetaMask, add Base to MetaMask, chain ID list      |
| add-network/<chain> | add <chain> to MetaMask                 | <chain> RPC URL, <chain> chain ID                                   |
| contract-reader     | smart contract reader                   | read contract BSC, read verified contract                           |
| token-creator       | BEP-20 token creator                    | create token without code, ERC-20 token generator                   |
| token-lock          | token and liquidity lock                | lock liquidity PancakeSwap, LP lock                                 |
| add-liquidity       | add liquidity on PancakeSwap            | remove liquidity Uniswap v2                                         |
| holder-snapshot     | token holder snapshot                   | airdrop snapshot, token holders list                                |
| site-checker        | crypto website safety check             | phishing site checker                                               |
| signature-decoder   | signature safety checker                | is it safe to sign, permit signature                                |
| tx-preview          | transaction preview                     | simulate transaction before signing                                 |
| unit-converter      | wei to gwei converter                   | gwei to ETH                                                         |
| timestamp-block     | block number by date                    | timestamp to block                                                  |
| learn guides        | one per guide, in each guide's seoTitle | —                                                                   |

## Speed: 10 key pages, mobile, before

| Page                              | FCP ms | LCP ms | CLS | TBT ms | Transfer KB |
| --------------------------------- | ------ | ------ | --- | ------ | ----------- |
| `/en`                             | 1292   | 1292   | 0   | 476    | 409         |
| `/en/tools`                       | 1080   | 1080   | 0   | 374    | 360         |
| `/en/tools/token-security`        | 1048   | 1048   | 0   | 371    | 398         |
| `/en/tools/approval-checker`      | 1028   | 1028   | 0   | 326    | 353         |
| `/en/tools/gas-tracker`           | 1088   | 1088   | 0   | 358    | 449         |
| `/en/tools/add-network`           | 1148   | 1148   | 0   | 438    | 507         |
| `/en/tools/add-network/bnb-chain` | 1128   | 1128   | 0   | 428    | 393         |
| `/en/tools/token-creator`         | 1040   | 1040   | 0   | 368    | 352         |
| `/en/learn`                       | 1016   | 1016   | 0   | 318    | 351         |
| `/en/tools/holder-snapshot`       | 960    | 960    | 0   | 282    | 376         |

No LCP or CLS problem was found: the largest paint is the first paint (server-rendered text), and nothing shifts. Total blocking time (300–480 ms with the 4x CPU slowdown) comes from React hydration of the shared shell; it is within the existing JavaScript budgets, and no change was made for it in this task.

## Update: all 7 languages indexed

The owner said yes on 2026-12-09. es, pt-BR, ru, tr, vi and zh-CN are now complete. They are indexed, listed in the sitemap index and hreflang, and auto-detected from the browser; a language the visitor picked still wins.

## Speed after the changes

Same 10 pages, same mobile profile, median of 3 loads. LCP and TBT are in ms; transfer is in KB.

| Page                              | LCP         | CLS   | TBT       | Transfer  |
| --------------------------------- | ----------- | ----- | --------- | --------- |
| `/en`                             | 1292 → 1260 | 0 → 0 | 476 → 461 | 409 → 411 |
| `/en/tools`                       | 1080 → 996  | 0 → 0 | 374 → 287 | 360 → 361 |
| `/en/tools/token-security`        | 1048 → 956  | 0 → 0 | 371 → 305 | 398 → 399 |
| `/en/tools/approval-checker`      | 1028 → 992  | 0 → 0 | 326 → 282 | 353 → 354 |
| `/en/tools/gas-tracker`           | 1088 → 1048 | 0 → 0 | 358 → 348 | 449 → 451 |
| `/en/tools/add-network`           | 1148 → 1152 | 0 → 0 | 438 → 443 | 507 → 509 |
| `/en/tools/add-network/bnb-chain` | 1128 → 1148 | 0 → 0 | 428 → 400 | 393 → 396 |
| `/en/tools/token-creator`         | 1040 → 964  | 0 → 0 | 368 → 278 | 352 → 353 |
| `/en/learn`                       | 1016 → 1072 | 0 → 0 | 318 → 383 | 351 → 352 |
| `/en/tools/holder-snapshot`       | 960 → 1092  | 0 → 0 | 282 → 360 | 376 → 377 |

There was no real change: the differences, up to about 130 ms either way, are within run-to-run noise on this machine. Each page grew by 1–3 KB because of the footer links and the new text. LCP and CLS had no problem to fix.

## What changed (task 9)

- The sitemap is now an index of one file per page type and language, with real dates only.
- Result pages have their own canonical URL and use `noindex, follow`.
- Breadcrumb structured data is on every indexed page.
- Search titles and descriptions were added to the legal pages.
- Tool headings use the searched phrase.
- The 50 network pages gained real per-network content and an FAQ.
- The Hex, Base58/Base64 and JSON/CSV tools gained an "about" section.
- The footer has "Popular tools" and the homepage has "Tools by category".
- 3 new guides were added in 7 languages.
- An SEO test now fails on a missing title, description, h1, canonical, hreflang or breadcrumb, a duplicate title, or a wrong sitemap.

## Next 7 Learn topics

1. Revoke approvals on BNB Chain
2. Spot a fake (copycat) token contract
3. Spot crypto phishing sites
4. What a permit signature is
5. Track several wallets without connecting
6. BNB Chain vs Ethereum fees
7. Plan an airdrop from a holder snapshot

## Per page (English, before)

Columns: title length, description length, h1 count, canonical, hreflang links, robots, structured data, words of main text (navigation and footer excluded).

| Page                                     | Title | Desc | h1  | Canonical | hreflang | Robots            | JSON-LD                                 | Words |
| ---------------------------------------- | ----- | ---- | --- | --------- | -------- | ----------------- | --------------------------------------- | ----- |
| `/en`                                    | 54    | 156  | 1   | yes       | 2        | index             | FAQPage, Organization, WebSite          | 1242  |
| `/en/account`                            | 22    | 156  | 1   | yes       | 2        | noindex, nofollow | —                                       | 16    |
| `/en/gas/arbitrum`                       | 50    | 132  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 572   |
| `/en/gas/avalanche`                      | 51    | 134  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 550   |
| `/en/gas/base`                           | 46    | 130  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 581   |
| `/en/gas/bnb-chain`                      | 51    | 135  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 580   |
| `/en/gas/ethereum`                       | 50    | 134  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 618   |
| `/en/gas/linea`                          | 47    | 129  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 547   |
| `/en/gas/optimism`                       | 50    | 134  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 581   |
| `/en/gas/polygon`                        | 49    | 131  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage                 | 571   |
| `/en/hardware-wallets`                   | 54    | 143  | 1   | yes       | 2        | index             | —                                       | 633   |
| `/en/learn`                              | 51    | 147  | 1   | yes       | 2        | index             | BreadcrumbList, CollectionPage          | 446   |
| `/en/learn/address-poisoning`            | 54    | 151  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 596   |
| `/en/learn/check-token-scam`             | 48    | 152  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 872   |
| `/en/learn/checksum-addresses`           | 60    | 132  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 527   |
| `/en/learn/create-a-token`               | 50    | 144  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 969   |
| `/en/learn/gas-fees`                     | 59    | 145  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 679   |
| `/en/learn/honeypot-token`               | 52    | 154  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 691   |
| `/en/learn/liquidity-lock`               | 51    | 155  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 697   |
| `/en/learn/read-a-transaction`           | 60    | 160  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 628   |
| `/en/learn/seed-phrase-safety`           | 60    | 148  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 701   |
| `/en/learn/token-approvals`              | 53    | 150  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 702   |
| `/en/learn/unlimited-approvals`          | 48    | 156  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 619   |
| `/en/learn/wei-gwei-ether`               | 51    | 148  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 463   |
| `/en/learn/why-transaction-failed`       | 60    | 153  | 1   | yes       | 2        | index             | Article, BreadcrumbList, FAQPage        | 754   |
| `/en/legal/privacy`                      | 22    | 89   | 1   | yes       | 2        | index             | —                                       | 757   |
| `/en/legal/risk`                         | 23    | 91   | 1   | yes       | 2        | index             | —                                       | 83    |
| `/en/legal/terms`                        | 20    | 113  | 1   | yes       | 2        | index             | —                                       | 250   |
| `/en/pro`                                | 60    | 141  | 1   | yes       | 2        | index             | —                                       | 805   |
| `/en/status`                             | 47    | 146  | 1   | yes       | 2        | index             | BreadcrumbList                          | 974   |
| `/en/token-creator/guide`                | 51    | 121  | 1   | yes       | 2        | index, follow     | —                                       | 771   |
| `/en/tokens`                             | 55    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 381   |
| `/en/tools`                              | 44    | 159  | 1   | yes       | 2        | index             | CollectionPage                          | 1676  |
| `/en/tools/abi-encoder`                  | 55    | 137  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 344   |
| `/en/tools/add-liquidity`                | 60    | 158  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 522   |
| `/en/tools/add-network`                  | 48    | 146  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 481   |
| `/en/tools/add-network/abstract`         | 48    | 138  | 1   | yes       | 2        | index             | BreadcrumbList                          | 208   |
| `/en/tools/add-network/arbitrum`         | 49    | 139  | 1   | yes       | 2        | index             | BreadcrumbList                          | 243   |
| `/en/tools/add-network/arbitrum-nova`    | 54    | 144  | 1   | yes       | 2        | index             | BreadcrumbList                          | 215   |
| `/en/tools/add-network/aurora`           | 52    | 142  | 1   | yes       | 2        | index             | BreadcrumbList                          | 210   |
| `/en/tools/add-network/avalanche`        | 50    | 141  | 1   | yes       | 2        | index             | BreadcrumbList                          | 231   |
| `/en/tools/add-network/base`             | 44    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 247   |
| `/en/tools/add-network/berachain`        | 50    | 141  | 1   | yes       | 2        | index             | BreadcrumbList                          | 220   |
| `/en/tools/add-network/blast`            | 46    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 228   |
| `/en/tools/add-network/bnb-chain`        | 47    | 137  | 1   | yes       | 2        | index             | BreadcrumbList                          | 257   |
| `/en/tools/add-network/bob`              | 44    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 210   |
| `/en/tools/add-network/boba-network`     | 51    | 141  | 1   | yes       | 2        | index             | BreadcrumbList                          | 223   |
| `/en/tools/add-network/celo`             | 45    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 212   |
| `/en/tools/add-network/core-blockchain`  | 55    | 146  | 1   | yes       | 2        | index             | BreadcrumbList                          | 223   |
| `/en/tools/add-network/cronos`           | 44    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 219   |
| `/en/tools/add-network/ethereum`         | 45    | 135  | 1   | yes       | 2        | index             | BreadcrumbList                          | 258   |
| `/en/tools/add-network/ethereum-classic` | 54    | 144  | 1   | yes       | 2        | index             | BreadcrumbList                          | 229   |
| `/en/tools/add-network/fantom-opera`     | 51    | 141  | 1   | yes       | 2        | index             | BreadcrumbList                          | 220   |
| `/en/tools/add-network/flare`            | 43    | 133  | 1   | yes       | 2        | index             | BreadcrumbList                          | 235   |
| `/en/tools/add-network/fraxtal`          | 46    | 137  | 1   | yes       | 2        | index             | BreadcrumbList                          | 210   |
| `/en/tools/add-network/gnosis`           | 45    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 236   |
| `/en/tools/add-network/ink`              | 44    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 211   |
| `/en/tools/add-network/kaia`             | 44    | 135  | 1   | yes       | 2        | index             | BreadcrumbList                          | 206   |
| `/en/tools/add-network/kava`             | 44    | 135  | 1   | yes       | 2        | index             | BreadcrumbList                          | 226   |
| `/en/tools/add-network/linea`            | 46    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 232   |
| `/en/tools/add-network/lisk`             | 44    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 206   |
| `/en/tools/add-network/manta-pacific`    | 52    | 142  | 1   | yes       | 2        | index             | BreadcrumbList                          | 215   |
| `/en/tools/add-network/mantle`           | 46    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 212   |
| `/en/tools/add-network/merlin`           | 46    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 210   |
| `/en/tools/add-network/metis-andromeda`  | 55    | 147  | 1   | yes       | 2        | index             | BreadcrumbList                          | 219   |
| `/en/tools/add-network/mode`             | 45    | 135  | 1   | yes       | 2        | index             | BreadcrumbList                          | 210   |
| `/en/tools/add-network/monad`            | 44    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 208   |
| `/en/tools/add-network/moonbeam`         | 48    | 139  | 1   | yes       | 2        | index             | BreadcrumbList                          | 226   |
| `/en/tools/add-network/no-chain`         | 42    | 156  | 0   | yes       | 2        | noindex           | —                                       | 0     |
| `/en/tools/add-network/opbnb`            | 44    | 134  | 1   | yes       | 2        | index             | BreadcrumbList                          | 229   |
| `/en/tools/add-network/optimism`         | 46    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 239   |
| `/en/tools/add-network/polygon`          | 46    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 243   |
| `/en/tools/add-network/polygon-zkevm`    | 53    | 143  | 1   | yes       | 2        | index             | BreadcrumbList                          | 215   |
| `/en/tools/add-network/rootstock`        | 47    | 138  | 1   | yes       | 2        | index             | BreadcrumbList                          | 212   |
| `/en/tools/add-network/scroll`           | 48    | 138  | 1   | yes       | 2        | index             | BreadcrumbList                          | 223   |
| `/en/tools/add-network/sei-network`      | 51    | 141  | 1   | yes       | 2        | index             | BreadcrumbList                          | 212   |
| `/en/tools/add-network/soneium`          | 47    | 137  | 1   | yes       | 2        | index             | BreadcrumbList                          | 208   |
| `/en/tools/add-network/sonic`            | 44    | 132  | 1   | yes       | 2        | index             | BreadcrumbList                          | 220   |
| `/en/tools/add-network/taiko`            | 47    | 137  | 1   | yes       | 2        | index             | BreadcrumbList                          | 210   |
| `/en/tools/add-network/telos-evm`        | 47    | 138  | 1   | yes       | 2        | index             | BreadcrumbList                          | 215   |
| `/en/tools/add-network/unichain`         | 47    | 137  | 1   | yes       | 2        | index             | BreadcrumbList                          | 220   |
| `/en/tools/add-network/world-chain`      | 50    | 140  | 1   | yes       | 2        | index             | BreadcrumbList                          | 221   |
| `/en/tools/add-network/x-layer`          | 46    | 136  | 1   | yes       | 2        | index             | BreadcrumbList                          | 224   |
| `/en/tools/add-network/xdc-network`      | 49    | 139  | 1   | yes       | 2        | index             | BreadcrumbList                          | 236   |
| `/en/tools/add-network/zetachain`        | 49    | 140  | 1   | yes       | 2        | index             | BreadcrumbList                          | 222   |
| `/en/tools/add-network/zksync`           | 45    | 135  | 1   | yes       | 2        | index             | BreadcrumbList                          | 211   |
| `/en/tools/add-network/zora`             | 47    | 137  | 1   | yes       | 2        | index             | BreadcrumbList                          | 207   |
| `/en/tools/address-analyzer`             | 49    | 146  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 360   |
| `/en/tools/address-book`                 | 52    | 153  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 365   |
| `/en/tools/address-formatter`            | 50    | 136  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 392   |
| `/en/tools/address-predictor`            | 55    | 150  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 403   |
| `/en/tools/approval-checker`             | 55    | 149  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 436   |
| `/en/tools/apy-calculator`               | 51    | 145  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 441   |
| `/en/tools/balance-scanner`              | 50    | 153  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 384   |
| `/en/tools/batch-balance`                | 60    | 154  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 721   |
| `/en/tools/bitcoin-fee`                  | 49    | 149  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 360   |
| `/en/tools/bytecode-compare`             | 46    | 150  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 467   |
| `/en/tools/calldata-gas`                 | 48    | 154  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 407   |
| `/en/tools/contract-reader`              | 57    | 156  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 401   |
| `/en/tools/encoding-converter`           | 56    | 125  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 291   |
| `/en/tools/file-hash`                    | 54    | 138  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 338   |
| `/en/tools/gas-tracker`                  | 49    | 151  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 1159  |
| `/en/tools/hex-converter`                | 47    | 142  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 264   |
| `/en/tools/holder-snapshot`              | 56    | 153  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 531   |
| `/en/tools/impermanent-loss`             | 49    | 146  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 463   |
| `/en/tools/json-csv`                     | 46    | 119  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 292   |
| `/en/tools/keccak-hash`                  | 56    | 132  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 329   |
| `/en/tools/loan-to-value`                | 49    | 158  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 458   |
| `/en/tools/nft-uri-decoder`              | 40    | 156  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 424   |
| `/en/tools/pool-lookup`                  | 53    | 148  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 412   |
| `/en/tools/portfolio`                    | 53    | 146  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 520   |
| `/en/tools/profit-calculator`            | 47    | 157  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 487   |
| `/en/tools/raw-tx-decoder`               | 55    | 149  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 306   |
| `/en/tools/signature-decoder`            | 53    | 158  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 525   |
| `/en/tools/signature-verifier`           | 52    | 146  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 364   |
| `/en/tools/site-checker`                 | 58    | 148  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 404   |
| `/en/tools/slippage-calculator`          | 52    | 142  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 472   |
| `/en/tools/timestamp-block`              | 50    | 152  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 368   |
| `/en/tools/token-creator`                | 53    | 153  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 532   |
| `/en/tools/token-lock`                   | 52    | 151  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 549   |
| `/en/tools/token-security`               | 57    | 151  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 449   |
| `/en/tools/token-valuation`              | 46    | 145  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 464   |
| `/en/tools/tx-checker`                   | 50    | 136  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 591   |
| `/en/tools/tx-decoder`                   | 49    | 148  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 433   |
| `/en/tools/tx-preview`                   | 53    | 150  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 515   |
| `/en/tools/unit-converter`               | 44    | 140  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 408   |
| `/en/tools/vesting-calculator`           | 57    | 152  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 502   |
| `/en/tools/watchlist`                    | 42    | 147  | 1   | yes       | 2        | index             | BreadcrumbList, FAQPage, WebApplication | 611   |
| `/en/tools?x=1`                          | 44    | 159  | 1   | yes       | 2        | index             | CollectionPage                          | 1676  |
