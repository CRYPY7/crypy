# CRYPY — Progress

Last updated: 2026-12-11

## Milestones

| Milestone                                                | Status                                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| M0 Setup and design approval                             | ✅ Done                                                                                                             |
| M1 Foundation                                            | ✅ Done (2026-11-19)                                                                                                |
| M2 Multi-chain core, search routing, wallet connection   | ✅ Done (2026-11-20)                                                                                                |
| M2.5 Free utilities                                      | ✅ Done (2026-11-20)                                                                                                |
| M3 Address overview (Balance Scanner)                    | ✅ Built (2026-11-20); owner check with Alchemy pending                                                             |
| Desktop sidebar layout, chain icons, recently viewed     | ✅ Done (2026-11-20, design approved)                                                                               |
| M4 Transaction page                                      | ✅ Done (2026-11-20)                                                                                                |
| M4.1 Transaction Intelligence                            | ✅ Done (2026-11-20, design approved)                                                                               |
| M4.2 Transaction Intelligence V2, Part 1                 | ✅ Built (2026-11-20, design approved with owner's conditions)                                                      |
| M4.5 Batch Balance Scanner                               | ✅ Built (2026-11-20, design approved)                                                                              |
| M5 Token Security                                        | 🟡 Built, not complete: parts deferred (see roadmap "Deferred parts")                                               |
| M5.2 Token Security: finishing parts                     | 🟡 Built 2026-11-20; explorer source check needs owner decision; 3 lockers pending addresses                        |
| M5.1 Liquidity holders ("Who holds the liquidity")       | 🟡 Built 2026-11-20 (design approved, boards 21–23); parts deferred (see roadmap)                                   |
| M5.5 Token Market & Charts (own on-chain data)           | 🟡 Stage 1 built 2026-12-04 (Market tab from own on-chain reads); later stages after V1                             |
| M6 Approvals and safe revoke                             | 🟡 Built 2026-11-21 (design approved, boards 24–27); parts deferred (see roadmap)                                   |
| M7 Activity tab (Address Analyzer)                       | 🟡 Built 2026-11-21 (design approved, boards 28–30); Alchemy path needs the owner's live test                       |
| M7 Gas Tracker, Timestamp & Block Converter              | ✅ Built 2026-11-21 (designs approved, boards 31–33); owner live checks passed                                      |
| M7 Chain picker (address tools)                          | ✅ Built 2026-11-21 (design approved, boards 34–35)                                                                 |
| M7 Base, Arbitrum, Polygon                               | 🟡 Built 2026-11-21: every tool incl. Token Security; some lockers and pool designs deferred                        |
| M8 Part 1 Portfolio (Tool 7)                             | 🟡 Built 2026-11-21 (design approved, boards 36–38); sync and alerts added in Parts 2–3                             |
| Alchemy per-second pacing                                | ✅ Built 2026-11-22; owner PC check pending                                                                         |
| M8 Part 2 Wallet sign-in, database, Watchlist (Tool 8)   | 🟡 Built 2026-11-22 (boards 39–41)                                                                                  |
| M8 Part 3 Alerts and Telegram                            | 🟡 Built 2026-11-22; owner's real Telegram test passed; parts deferred (see roadmap)                                |
| M9 Part 1 Security review                                | ✅ Done 2026-11-22: 6 findings fixed, launch requirements written (ARCHITECTURE.md §10d)                            |
| M9 Part 2 Accessibility and speed                        | 🟡 Built 2026-11-22: 0 axe violations, CLS 0; data pages below 90 in simulation (see roadmap)                       |
| M9 Part 3 Online (friends preview)                       | ✅ Live 2026-11-22 on crypy.org (DigitalOcean + Cloudflare), abuse protection verified                              |
| M9 Part 4 Public site                                    | ✅ Built 2026-11-22: open to search engines; legal pages published                                                  |
| SEO Phase 1 Technical and on-page                        | ✅ Built 2026-11-22 (SEO_ROADMAP.md); Search Console setup by the owner pending                                     |
| SEO Phase 2 Learn hub (12 guides)                        | ✅ Built 2026-11-22 (design approved, boards 42–45)                                                                 |
| SEO Phase 3 Gas by chain, token checks                   | ✅ Built 2026-11-22 (design approved, boards 46–50); daily checks start on the server                               |
| M9 Part 5 Monitoring: health checks, status, admin       | ✅ Built 2026-11-23 (designs approved, boards 51–54); owner sets ADMIN_WALLETS on the server                        |
| Languages wave 1 (6 languages beside English)            | ✅ Built 2026-11-23: all text and 12 guides translated; the site stays on these 7 languages                         |
| Stabilization S0–S6 (owner decision 2026-11-24)          | 🟡 S0–S3 built; S4 built (first live worker update pending); S5–S6 ongoing beside new features                      |
| Wallet-safety batch 1 (checklist "make first" #1–#4)     | ✅ Built 2026-12-02: Signature Safety Checker, Website Safety Check, EIP-7702, drainer lists                        |
| Free-tools batch 2 (checklist "make first" #5–#9)        | ✅ Built 2026-12-02: labels, Add Network/Token, ENS, Contract Reader, Excel/JSON export                             |
| Batch Scanner: balances at a past date or block (Pro)    | ✅ Built 2026-12-04: archive reads; owner check with a Pro account after the update                                 |
| F-193 Scam-clone detector                                | ✅ Built 2026-12-05: code fingerprint vs. cited honeypot templates (heuristic)                                      |
| F-221 Token watchlist (local)                            | ✅ Built 2026-12-05: follow tokens in the browser; price, 24 h change, last-check badge                             |
| F-237 Shareable safety card                              | ✅ Built 2026-12-05: PNG cards for token checks and wallet approvals; X and Telegram share links                    |
| F-078 Gas cost for common actions                        | ✅ Built 2026-12-05: Gas Tracker table: v2 and v3 swaps apart, every cost in coin and USD                           |
| F-166 Safe multisig viewer                               | ✅ Built 2026-12-05: address page card: signers, threshold, version, nonce, modules, guard                          |
| F-065 Top holders                                        | ✅ Built 2026-12-05: Security tab top-20 from Holder Snapshot, labels, top-10 share                                 |
| F-069 Token deployer                                     | ✅ Built 2026-12-05: Security tab card: creator, block, factory, other contracts                                    |
| F-064 New-mint alert                                     | ✅ Built 2026-12-05: Security tab mints card; Watchlist "New tokens minted" alert                                   |
| F-063 Contract owner and upgrade history                 | ✅ Built 2026-12-04: Security tab card, changes traced on-chain from old-block state                                |
| F-099 Portfolio concentration warning                    | ✅ Built 2026-12-04: Portfolio note when one holding is half or more of the value                                   |
| F-115 Liquidity add/remove history                       | ✅ Built 2026-12-04: Market tab summary and large-removal warning (estimate)                                        |
| F-051 follow-ups: saved contacts, Overview card          | ✅ Built 2026-12-04: Watchlist contacts survive restarts; Overview card from saved activity                         |
| F-041 NFT approval discovery                             | ✅ Built 2026-12-04: single-item NFT approvals with revoke; live active case not yet seen                           |
| F-053 Transfer restrictions check                        | ✅ Built 2026-12-04: Token Security card, 7 kinds with labelled evidence                                            |
| F-049 Risky contracts check                              | ✅ Built 2026-12-04: Activity tab card from drainer/scam lists, heuristic                                           |
| Transaction explainer part 2 (F-034, F-033)              | ✅ Built 2026-12-04: /tx app names, batch calls, risky calls flagged                                                |
| F-051 Suspicious transfer warnings (address poisoning)   | ✅ Built 2026-12-04: Activity, Portfolio activity, /tx warning, Watchlist alert; owner check live                   |
| Fixes: disconnect signs out, Pay without wallet          | ✅ Built 2026-12-04; token discovery error being diagnosed (see below)                                              |
| Batch Scanner extras (gas, ENS, token discovery)         | ✅ Built 2026-12-04: after a scan; discovery needs Alchemy (server check by the owner)                              |
| Transaction Preview (simulate before signing)            | ✅ Built 2026-12-03: new tool `tx-preview`, 5 chains, free public nodes                                             |
| Paid features Part 1: limits, payments, CRYPY Pro (#10)  | 🟡 Built 2026-12-03: plan limits, crypto payments, /pro; owner's real payment test pending                          |
| S4: background worker as its own service                 | 🟡 Built 2026-12-03: crypy-worker service; first live update pending                                                |
| Paid features Part 4: hardware wallets page (#13)        | ✅ Built 2026-12-03: /hardware-wallets; owner adds affiliate links when approved                                    |
| Paid features Part 3: Bulk scan Pro (#12)                | 🟡 Built 2026-12-03: saved lists, weekly/daily re-scans, changes, alerts; owner's Pro test pending                  |
| Paid features Part 2: batch revoke (#11)                 | 🟡 Built 2026-12-03: one confirmation, $1 or free with Pro; owner's real wallet test pending                        |
| Token Creator and Token Lock (TC-1, BNB Chain, Ethereum) | 🟡 Built 2026-12-05/06 on branch `token-creator` (local): contracts tested, site ready; mainnet deploy by the owner |
| Token Creator and Token Lock TC-2 (Base, Arbitrum)       | 🟡 Prepared 2026-12-06 (local): hidden until deployed; fees await the owner; Polygon blocked by the fee cap         |
| Tron support step 1 (X-22), read-only                    | 🟡 Built 2026-12-08 on branch `tron-step1` (local, not pushed): address, tx, token, approvals, search               |
| Wallet Statement (Ethereum, BNB Chain)                   | ✅ Live 2026-12-10 (ceb213a): page, files, $2.99 single, 7 languages                                                |

## More generous limits for visitors and free accounts 2026-12-11 (owner approved publishing the same day)

Owner decision: give visitors and free accounts enough to enjoy every feature while the site grows, and tighten again when
traffic does. Pro's own limits are unchanged.

- **Numbers** (`src/lib/plans/plans.ts`, visitor / free account): deep checks 15 / 40 a day; all 8 networks for both; token findings, price and liquidity for both; activity 25 / 50 rows; statements 2 / 5 a day with 50 / 200
  rows; server scans 2 / 5 a day with 50 / 200 wallets; browser scans 100 / 200 wallets; portfolio 5 / 10 wallets; watchlist
  5 for free accounts; the other daily lookups two to three times as many.
- **Still only Pro:** exports, full history, full holder lists, 12-month statements, fast alerts.
- **Portfolio** takes several extra networks (buttons instead of one list); the server reads only as many as the plan allows.
- **Corrected:** the holder snapshot's free preview says the 50 largest holders, but the plan limit cut it to 20. It is 50 now.
- **Texts** in all 7 languages; `tests/unit/plan-claims.test.ts` now also checks the Pro page's free features and FAQ.
- **To tighten later:** change `LIMITS`, then the texts that test names.
- **All 8 networks for everyone** (owner, same day), daily limits unchanged: no text calls every network a Pro benefit
  any more, and the Pro table drops its Networks row. The code for plans with fewer networks stays for later.
- **Checks:** types, lint and build pass; 1,682 unit tests pass (182 skipped). Last full browser run: 750 passed, 45
  skipped, 1 failed (the token watchlist waited 60 seconds for a live price; it passed 6 of 6 times right after). In the
  run before, a Saving-to-account test waited behind the reads of all 8 networks (the test server allows a browser six
  connections; it waits longer now), and a Token Creator form step failed once; it passed 8 of 8 on its own.

## Bots no longer use up the day's free data 2026-12-10 (owner approved publishing the same day)

The owner's live statement failed. Site health gave the reason: `Daily budget used up for alchemy`. By 20:45 UTC other
pages had used all of the day's Alchemy, Ankr and NodeReal allowance, so the Alchemy backups built earlier that day
(977d2f4, Blockscout key 7af5a8c) had little left to give either. Of 1,208 result pages counted since the last restart,
27 came from browsers that had run CRYPY's scripts before and 1,175 did not (bots, plus some first visits).

- **Lookups start only in a browser that runs scripts.** `pageAccess` answers `unmarked` without the `crypy_js` cookie;
  `BrowserCheck` sets it and refreshes once, so people pass by themselves on their first page. Without JavaScript or
  cookies the page says what it needs (7 languages). The cookie is now named in the privacy policy. A bot that drives a
  full browser still passes. Limits per visitor hardly help: Cloudflare counted 99,360 addresses in 24 hours against about
  67,000 result requests, so each address opens about one page. Next step if use stays high: Cloudflare's free managed
  challenge on result pages only.
- **Kept for statements:** 10% of Alchemy's day and 5% of Ankr's.
- **Cloudflare's numbers (24 h to 21:13 UTC):** 68,740 page views but about 1,000 script files, 2,980 visits, 95% desktop.
  Around 17:00 UTC pages took 90 to 120 s while the server had 4% of its memory free. Recommended to the owner: one custom
  rule with a managed challenge on `/address/`, `/token/` and `/tx/` pages for requests without the `crypy_js` cookie
  (not `/api/`, not verified bots). The owner adds it in Cloudflare; not confirmed yet.
- **Fixed:** `/pt-br/…` and `/zh-cn/…` ended in a 404; a language is now accepted in any spelling (`proxy.ts`).
- **Statements try again** (3 times a page), then read token transfers from Ankr's index; the page says the real reason and
  has "Try again".
- **Checks:** types, lint and build passed; 1,669 unit tests passed (182 skipped). Full browser run: 745 passed, 45 skipped,
  4 failed. Two of them read a robots tag that the page refresh now repeats (both say noindex; tests corrected). The others
  are the known flaky `saved-results` one and one `top-holders` one. All five affected files then passed three times in a row.

## Plan card, Pro page and a more professional look 2026-12-10 (owner approved publishing the same day)

- **Wallet Statement:** the Create button sits under Period, and a plan card below the form says what the visitor has today,
  what a free wallet sign-in adds and what Pro adds. When the day is used up, the next steps take the button's place.
- **Pro page:** the Pro plan and the three one-time purchases have their own sections; the checkout has a switch between
  the two, so only one kind is listed, and the order summary names the type. New first question: Pro or one-time?
- **Fixed, wrong numbers in texts (7 languages):** Portfolio, Watchlist, Batch Balance Scanner and Holder Snapshot promised
  more than the real free limits; the Pro page said free alerts are checked every 60 minutes (they are checked every
  minute and sent at most once an hour). `tests/unit/plan-claims.test.ts` now compares these numbers with `LIMITS`.
- **Look:** "New" only on Wallet Statement, no "Live" badge on every card, footer in columns, CRYPY Pro in the header, buttons
  on the 404 page, gas cost table fits a laptop (networks are the rows), outlined buttons have an edge in the light theme.
- **Checks:** types, lint and build passed; 1,664 unit tests passed (180 skipped). Full browser run: 746 passed, 43 skipped,
  1 failed (`saved-results`, the known flaky one), which passed when run alone.

## Wallet Statement: times, better PDF, SEO, "New statement" 2026-12-10 (owner approved publishing the same day)

- **Date and time:** every movement shows both, to the second, in the reader's own time zone (page, PDF, Excel, CSV). The
  files name the offset; Excel and CSV keep a UTC column too. The period itself stays whole UTC days.
- **PDF:** full addresses, dollar values under amounts, totals by month, the check on page 1, main senders and receivers,
  a quiet header on later pages, and a QR code and link that fill in the same statement.
- **Fixed: network fees showed 0** on statements of a token (the code skipped the receipts for small wallets). Checked on the
  owner's wallet: 0.002110 BNB for 2026-11-10 to 2026-12-09. A fee nobody can read now says "unknown", never zero.
- **SEO, 7 languages:** heading, description, two questions and a background text with the words people search (MetaMask,
  Trust Wallet, USDT BEP-20); a new guide `crypto-wallet-statement`; links from four related tools.
- **Fixed: unknown addresses answered 500 on the server** (`/en/tools/nope`): behind nginx the app called itself over https.
  Reproduced and fixed locally with the server's own start command and headers; check it live after the update.
- **"New statement"** is above the result too, and keeps the wallet and coin. The Create button waits for the page's code.
- **Checks:** types, lint, build and 1,622 unit tests passed (180 skipped). Full browser run: 742 passed, 43 skipped, 3 failed
  (`seo` ran out of time, `tx` got "too many requests", `saved-results` is the known flaky one); all three passed when run
  alone, and the `seo` test now has more time.

## Wallet Statement step 2: the working page 2026-12-10 (owner approved publishing the same day)

Built to the design the owner approved. Details in ARCHITECTURE.md 12zze.

- Page `/tools/wallet-statement` with form, progress, cancel, result, filters, and a two-line list on phones; PDF, Excel,
  CSV and JSON; limits per plan; the $2.99 single statement; a pause switch for the owner; all 7 languages.
- Found while trying real wallets, and fixed: transactions that carried no coin were hidden as "zero transfers" together
  with their fee; long amounts ran into each other in the PDF; pressing cancel twice gave a day's use back twice.
- **Migration:** `0020_wallet_statements.sql` (new table and two columns, nothing removed).
- Different from the design: no "Swaps" filter (a Fees filter instead) and no "copycat name" mark in the token list.
- Checks: typecheck, lint, 1,607 unit tests and build passed. Browser tests: 742 passed, 1 failed in the
  full run (saved approvals on a chain that didn't answer; it also failed in step 1's full run) and passed on its own.
  The shared stylesheet is now 30 bytes under its 82 KB budget, so the next screen needs room made first
- **Not tested:** a real $2.99 payment, tokens that grow by themselves (e.g. stETH), contract wallets, many statements at
  once on the server. **Live since 2026-12-10 11:55 UTC:** a real USDC
  statement on crypy.org took 3 seconds and matched the blockchain.
- **Open, older than this feature:** on the server an unknown tool or guide address (`/en/tools/nope`,
  `/en/learn/nope`) answers 500 instead of 404; the same build on the PC answers 404. Cause not known yet.

## Wallet Statement step 1: the numbers, no page yet 2026-12-10 (branch `wallet-statement`, local, not pushed)

Owner approved building it (2026-12-10). Nothing is visible on the site: the calculation, the reader and their tests.

- `lib/statement/compute.ts`: opening + in − out − fees = closing, exact bigints, running balance, and a status: matches,
  difference, incomplete or unavailable. `server/chains/evm/statement.ts` reads the data (Ethereum and BNB Chain),
  `server/services/wallet-statement.ts` turns UTC days into blocks.
- Live test with the finished code (`wallet-statement-live.test.ts`; wallets picked from recent blocks; 7, 30 and 365
  days): 75 statements matched the blockchain's balance exactly (28 coin, 47 token; the largest has 8,016 rows, one
  wallet had 411 failed transactions). One reached the 10,000-row limit and matched up to its cut. One token couldn't be
  read: its contract refuses balance questions. 14 coin statements were refused as too large (mostly bots).
- Found on the way: Alchemy's index leaves out failed transactions, which still cost a fee (Ankr's free list has them;
  a search over past transaction counts finds the rest). WETH and WBNB make no transfer event when wrapped or unwrapped.
  Earlier differences in token statements came from fake tokens whose transfer events don't move a balance.
- Measured: about 400 Alchemy units a statement on average, at most 1,860 (about $0.001); 1 to 31 seconds.
- Checks: typecheck, lint, 1,587 unit tests and build passed. Browser tests: 728 passed, 3 failed in the full run
  (saved results, sitemap, top holders) and passed when run again on their own.
- **Not tested:** tokens that grow by themselves (e.g. stETH), contract wallets, networks other than these two, and
  several statements at once. **Next:** screen designs for the owner's approval, then the page.

## Site health page: warnings explained 2026-12-10 (branch `main`, local, not pushed)

From the owner's admin screenshot (about 06:35 UTC, server up for less than an hour):

- Database "having problems" = 2,330 ms, over the 1 s limit. The server's saved readings (owner, 06:47 UTC): the last 10
  not-ok ones were all "slow" (1.1–3.0 s), none failed, spread over 22 hours, so not only around updates. Likely the
  other checks of the round on one CPU; `runDue` measures it alone. **Open:** read them again a day after the update; if
  slow ones remain, look at the database itself.
- Approvals crashed for wallets holding a Permit2 permission with the largest end date (RangeError: Invalid time value,
  2 visits). Fixed: shown as "The permission never expires." (`lib/approvals/expiry.ts`).
- Token security (5.3%) and transaction (1.4%) errors: Next.js hides the message of errors thrown in cached functions, so
  the reason isn't known yet. The real, cleaned reason is now counted (`noteHiddenError`). **Open:** read it on the admin
  page a few hours after the update and fix the cause.
- Token chart "budget" ×3 was counted as an error, though the page explains it: now partial. Three tools had no name in
  the table; "Alchemy free plan" renamed (the plan is Pay As You Go).
- Not faults of the code: GoPlus's free pace (30 a minute) leaves its second opinion out of many token and approval
  reports. Token lists "common-only" and "recent" history come from Alchemy's limit: the Ankr backup covers them.

## Status page: six parts "having problems" 2026-12-10 (branch `main`, local, not pushed)

Owner's screenshot: Portfolio, Watchlist, Token Creator, Token and LP Lock, Telegram alerts and daily token checks at
once. They are exactly the parts that depend on the `database` check. A few minutes later the live page showed everything
working. The saved reading wasn't seen from the PC, so the cause is likely, not confirmed: one slow answer (over 1 s) near
an update, when all checks ran side by side on one CPU. The database check now runs alone after the others, and a slow
answer is measured once more; failures still count at once (`runDue` in `server/health/runner.ts`).

## Backups for what only Alchemy did 2026-12-10 (branch `main`, local, not pushed)

Owner's question: where Alchemy is used most, and how the site keeps working at its limit. Ordinary node reads already
moved to other providers; full token lists and wallet history (outside four chains) did not. Now:

- **Ankr's index (`ankr-index.ts`)** with the Ankr key already in the `*_RPC_URLS` lists, all eight EVM chains:
  - _Token lists:_ when Alchemy can't answer, Ankr names the wallet's tokens (one call for every chain) and the amounts
    are read from the chain; at most 1,000 tokens a chain, then marked as cut off. Before: well-known tokens only.
  - _Wallet history:_ after Etherscan and Blockscout; the only backup on BNB Chain, Base, Avalanche and Linea. No internal
    transfers (the page says so).
  - _Limits:_ 700 credits a call in Ankr's free 200M a month; stops at 70% of Ankr's day; at most 25 calls a minute per
    process (the plan allows about 30), of which history may use 18, so about 6 history pages a minute. Visitors only.
- **Large transfers, mints and shared-pool transactions** now read free nodes (recent blocks) once Alchemy's day is used;
  before, they failed because the check was only "is there a key".
- **Still Alchemy only:** realized profit and loss, portfolio history, approval history, a deployer's other contracts and
  Pro's full approval search.
- API cost: free. Free, limited level unchanged.
- Checked live on the PC: token lists of one wallet with both sources on Ethereum, BNB Chain, Base and Avalanche: no token
  of Alchemy's missing, no amount different; history pages on BNB Chain (two pages, no repeats), Base, Avalanche and Linea.

## Blockscout key as a backup explorer 2026-12-10 (branch `main`; live since 7af5a8c, Polygon correction local)

**Correction after the owner's real-key test (2026-12-10):** the free key answered 200 on Ethereum, Arbitrum and Optimism
but 402 on Polygon, so Polygon's only backup is Etherscan. In 7af5a8c a 402 also paused the key for every chain until the
next UTC day; now only the refused chain rests.

The owner created a free Blockscout key. `BLOCKSCOUT_API_KEY` was built on 2026-12-09 (e66f1e5, Ethereum only) but isn't
pushed yet, so the server's `.env.example` doesn't show it. Extended here (`explorer-history.ts`):

- **Chains.** Wallet activity's backup history now covers Ethereum, Arbitrum, Polygon and Optimism. Order: Etherscan
  (where its free plan has account lists: not Optimism), Blockscout with the key (not Polygon), then Blockscout's public explorer
  (Ethereum and Optimism only; the other two answer servers with a browser check). Not covered, checked in both providers'
  own lists: BNB Chain and Avalanche (Blockscout doesn't serve them, Etherscan paid only), Base (paid on both), Linea
  (not on Blockscout). Those show recent activity only past Alchemy's share, as before.
- **Limits.** Blockscout's plan (100,000 credits a day, 20 a call) is in `provider-plans.ts`: 90% is used at most (900
  pages), counted across processes and restarts, shown on the admin page with the usual budget alerts. At most 4 calls a
  second per process; a page that would wait over 6 s moves on. 402 rests that chain until the next UTC day, 401/403 for 30
  minutes, 429 for a minute or as named.
- **Internal transfers.** When Blockscout says some aren't processed yet, the Activity tab shows its "may be missing" note.
- **Etherscan pace** lowered from 4 to 3 calls a second (its free plan's current limit).
- API cost: free. Free, limited level unchanged. Checks: typecheck, lint, 1,560 unit tests, build, and the activity, portfolio
  activity, status/admin and foundation browser specs (52) passed; the other browser specs were not run. The real
  key was tested by the owner on the server with curl only, not through this code.

## Site health fixes 2026-12-09 (branch `main`, local, not pushed)

The admin Site health page showed: memory 9% free (5% once), the alerts checker, Telegram bot and token price refresh
failing once each, Ethereum wallet activity "having problems" (Alchemy daily budget used), Telegram alerts off, and one
failed payment. Three commits:

- **063c60c Server memory.** Expired answers in `memoCache` (GoPlus, Sourcify, Etherscan, holders, …) and readings kept
  in `freshOrSaved` are now swept out once a minute; before, they stayed until their key came back or the cache was
  full (up to 5,000 entries each). Every process (website instances, worker) reports its own memory each minute; the
  Memory check now says which process holds it and warns when a second website instance is still running. The worker
  service runs with a 384 MB JavaScript heap (`app-unit.sh`; Node's default on 2 GB is about 512 MB). Not measured on
  the server: the per-process numbers will show after deploy whether the 2 GB droplet is enough.
- **aeddc09 Alerts.** Cause of the three failures: an update handed the background work from the worker service to the
  idle website instance and back. That instance's job heartbeats were days old ("hasn't run recently") and its Telegram
  read overlapped the old worker's ("another server reads this bot's messages"). `update.sh` now leaves the work with a
  running worker service until its restart; a process that takes over restarts its heartbeats; a Telegram conflict counts
  only after 2 minutes (retry every 15 s until then). "Telegram alerts to you: Off" is not a fault: the admin wallet has
  no Telegram linked on the live site (owner step).
- **e66f1e5 Wallet activity.** Activity transfer lists (`alchemy_getAssetTransfers`, the largest Alchemy cost) may use at
  most 30% of the day's Alchemy units (`ALCHEMY_HISTORY_SHARE`, counted as `alchemy:history` in provider_usage, shown in
  the admin Alchemy line). Past it, or when Alchemy fails, Ethereum history comes from backup explorers
  (`explorer-history.ts`): Blockscout with a free key (new optional `BLOCKSCOUT_API_KEY`), Etherscan with
  `ETHERSCAN_API_KEY`, then keyless Blockscout (measured: about 10 calls per half hour, so it rests after a 429). Other
  networks still fall back to recent activity. Free, limited level unchanged; API cost: free (5 explorer calls a page).
  Not tested live: the keyed Blockscout URL (`api.blockscout.com/v2/api?chain_id=1`, from Blockscout's docs) and Etherscan
  (no key on the PC). Keyless Blockscout was tested live (first page of a large wallet, 49 transfers).
- **Failed payment (2026-12-03, pro-month, "failed (reverted)"):** the transaction was reverted on-chain, so no USDT
  moved, $0 was credited and no Pro was granted; the payer lost only the network gas. The same wallet paid successfully
  on 2026-12-06. Nothing to refund.

Owner steps: add free keys
`BLOCKSCOUT_API_KEY` (dev.blockscout.com) and/or `ETHERSCAN_API_KEY` to the server's `.env.local`, push, run `update.sh`; link Telegram on the
Watchlist page with the admin wallet. If the Memory check still shows under 15% free with the per-process numbers, resize
the droplet to 4 GB.

## BNB Chain launch: Token Creator, Token Lock and Liquidity Manager live 2026-12-08 (branch `next-features`, local, not pushed)

The owner deployed the four contracts on BNB Chain mainnet from a single-use deployer
(`0x908885EbcEa4F75a63f344e9215BC3BFCCe77959`, nonces 0–3), following `contracts/token-creator/MAINNET-LAUNCH.md`.

| Contract           | Address                                      | Block     | Transaction                                                          |
| ------------------ | -------------------------------------------- | --------- | -------------------------------------------------------------------- |
| TimelockController | `0x16224b53163832e2c0e200FaC78d6CbaC5CC39A2` | 138201342 | `0x20f28ab4fba4c0afd87c2023ca053fa0db6f592b54f45c3975a318adc1144464` |
| Standard factory   | `0x572E609937E70731c06cc4ede4156F8070E9D319` | 138201342 | `0xf5e90b87150edbd7329648e1f0e05da22940d13c8e84a698a9437470beafb6c6` |
| Tax factory        | `0xFFc8f5E02A4C274833aB2834E4156aDafbC45e70` | 138201343 | `0xa98ba4ed8437f9923d43613aec282e8d8f5093f343073772983e7b6f586beaca` |
| Lock               | `0x670d2DbA8232A461726D28dF2d392CEb619ebBfB` | 138201343 | `0x4a40aba9b3958dbe058961387ef2376993a4ac8b1bb7b45821952e50ac550ec2` |

**Section-5 checks (read on-chain, all match the plan):** all four receipts succeeded; the owner of the three
contracts is the timelock; guardian and treasury are the owner's wallet; the pass signer is unset; fees 0.1 / 0.15 /
0.05 BNB with maximums 0.2 / 0.3 / 0.1 BNB; daily limits 20 and 20; timelock delay 48 hours; the owner's wallet is
proposer, executor and canceller (not admin); the deployer holds no role. Sourcify: exact match for all four.

**Site change:** the `bsc` row of `tokenCreatorDeployments` (`src/config/token-creator.ts`) has the four addresses
and `fromBlock` 138201342. That makes Token Creator, Token Lock and Liquidity Manager live (BNB Chain first, Ethereum
"Coming soon", the test networks still open), publishes the "Create a token" Learn guide and makes the tool pages and
the Token Creator guide indexable. Unit and e2e tests updated to the live state.

**Follow-up (same day):** the Token Creator and Token Lock fee tables tag a network without its contract (Ethereum today) "Coming soon", and the structured-data offers list only networks where the contract is deployed (`tcContractDeployed` in `src/config/token-creator.ts`).

**Fixes from the owner's first mainnet tries (same day):**

- Not enough coins: Token Creator and Token Lock read the wallet's balance on the selected network (our public nodes)
  before testing, and say "needs at least X plus the network fee; it has Y". Nodes that answer "OutOfFunds"
  (publicnode on BNB Chain) are now understood as "not enough coins" instead of "refused without saying why".
- Pro discount: on a network where Pro passes are off (no pass signer on the contract yet, as on BNB Chain now), Pro
  users see a neutral "not available yet" line instead of the orange warning.
- The "test coins have no value" note shows only while a test network is picked.
- "Tested and reviewed" shows 196 contract tests (`CONTRACT_TESTS`, the one place the number lives).
- Phone wallets (WalletConnect): a network the wallet app didn't approve (Trust Wallet doesn't approve BNB Chain
  Testnet or Sepolia) gets "your wallet can't switch from here; switch in your wallet or use a wallet that supports
  test networks, such as MetaMask" at once; a wallet that never answers ends after 90 seconds.
- Step 3 of the Token Creator shows the wallet's network again, with a switch button when it is on another one.
- Checked: test calls, estimates and balances go through CRYPY's public nodes, never through the wallet.

**Scanner, template without an owner (same day):** a confirmed CRYPY template whose owner was never set or was given up now passes its owner-only settings ("Nobody can mint new tokens", taxes, limits, cooldown, trading) instead of the general "low": the code is the template byte for byte, so nobody can use them. The Token Creator preview follows the same rule; a unit test checks preview and scanner agree for every template and option combination.

**Result page and Liquidity Manager, owner's SUN token (same day):** the "Add liquidity" step now checks every pair the token can be added with on each exchange (coin, USDT, USDC; tax tokens: the coin only), so SUN/USDT on PancakeSwap v2 ticks it; that pair is picked and "Lock the liquidity" opens with its LP token. The lock picker pairs with the same stablecoin list on every network. A standard token's Next steps say trading is open right away. The Liquidity Manager shows the test-coin note only while a test network is chosen, on the Add, Remove and My pools tabs.

**Wallet answers that never arrive (same day):** after confirming an allowance in Trust Wallet, the Remove tab sometimes stayed on "Confirm the LP allowance in your wallet…" until a refresh: the wallet's answer never reached the page. Add, Remove and Lock now wait with `waitForWallet` (src/wallets/evm/wallet-wait.ts): besides the wallet's hash and receipt, the chain is read every 3 s and again when the tab comes back into view (the allowance for approvals; the LP or token balance for the add, remove and lock transactions), and whichever shows the result first ends the wait. Once the hash is known the button says "Allowance sent. Waiting for the network…". After 90 s with no answer the page explains and offers Check again and the transaction on the explorer, instead of spinning. A rejection still returns the button to normal.

**Sign-in that never ends (same day):** with Trust Wallet on a phone, "Sign in with your wallet" (Plan and usage) stayed on "Check your wallet…" forever: the signature's answer was lost on the way back. Sign-in (Plan and usage, Pro checkout, Watchlist, Portfolio sync, admin) now waits at most 60 s, or 10 s after the person comes back to the page from the wallet app with still no answer; it says "Didn't get an answer from your wallet" and the button works again. While waiting, a line says where to look and offers Cancel. A late answer is ignored (its one-time code is never used).

**Every other wallet step (same day):** the rest of the site now has the same protection against lost wallet answers. Network switches and "add token" give up after 90 s instead of spinning. Revoke ends as soon as the permission reads zero on the chain; batch revoke reads every permission when the wallet doesn't answer. Token owner steps (mark pool, open trading, give up ownership) and lock owner steps (withdraw, extend, move) end when the account's transaction count moves on. Token creation ends the same way and then points to My tokens (no second token). A Pro payment whose answer is lost asks for the transaction hash, so a paid order is never left uncredited. All of them stop after 90 s with a clear message.

**Verification labels, Sourcify and BscScan (same day):** every "Verified" now says where. "Verified on Sourcify" (linked to the token's Sourcify page) appears in My tokens, the result page, the compact list, the trust badge and the create page texts, in 7 languages. BscScan is shown separately, and CRYPY says "Verified on BscScan" only after Etherscan API V2's getsourcecode shows the source. A submission's "Pass" or "Already verified" is not enough. With explorer verification off, the result page says "Not checked by CRYPY" for BscScan and links its Code tab. When verification is switched on, the worker queues the tokens created while it was off (the 4 existing ones). A token is given up only after 24 hours and at least 12 attempts. The submission path is unchanged and now tested: chainid 56, both templates, constructor arguments rebuilt from the factory call. New: `node scripts/verify-explorer-contracts.mjs` verifies the 4 BNB Chain contracts on BscScan with `forge verify-contract` in one command. It reads the compiler, contract name and constructor arguments from Sourcify and skips contracts already verified. The dry run found all 4 on Sourcify; see MAINNET-LAUNCH.md, section 7a. To switch it on, set `ETHERSCAN_API_KEY` and `TOKEN_CREATOR_EXPLORER_VERIFY=on` in `.env.local`. Tests: `tests/unit/token-creator-explorer-verify.test.ts` (7).

**Overnight test sweep, 2026-12-08 (branch next-features, local only, not pushed):** I tested every feature end to end, starting with the Token Creator, Liquidity and Token Lock, using real transactions on a local copy of BNB Chain. The copy is an anvil fork of mainnet, so no real funds and no real chain were used. A test wallet is injected into the browser, and anvil signs for its own public development account, so no key was handled. New command: `pnpm test:e2e:fork`. It needs Foundry's `anvil`. Bugs found and fixed, one commit and one test each:

- `4ccfc60`: the first liquidity into a new pool always failed with "unreachable". The LP balance read now treats "no pool contract yet" as 0 LP tokens.
- `96558a5`: on the result page, "Lock the liquidity" never ticked after the LP tokens were locked. It now reads the lock contract's `totalLocked` for the pool.
- `6cd4eeb`: when the chosen network didn't answer, the approvals page showed "not checked" and, right under it, "No approvals found on ." with an empty network name. Now only "not checked" shows, with "Try again".
- `8bfc395`: no change needed, the owner's rule now has a test. Any token name is allowed, famous ones included. The form checks only what the contract checks.
- `c29fbd4`: the fork harness and its 10 tests:
  - the creator journey: create a tax token, mark the pool, add liquidity, open trading, lock half the LP for a year, remove part of the rest;
  - a standard token;
  - revoke an approval, read back as 0 on the chain;
  - sign in: one free signed message, never a transaction;
  - make a lock longer: the chain and the page show the new date.

Results: unit 1389 passed (178 skipped). Normal e2e on all pages with live data: 650 passed, 36 skipped, 0 failed. Fork e2e: 10 passed. Typecheck, lint and build are clean; CSS is 84,478 bytes (limit 84,480).

Noticed, not changed:

- anvil's public development account (`0xf39F…2266`) carries a real EIP-7702 delegation on BNB Chain mainnet. The approvals page rightly warns about it.
- On a fork, per-token balance reads are too slow, so balances show as unreadable there. The normal suite covers them on the live chains.
- After a lock is made longer, the page shows the new date within about a minute, as its message says.

**Contract Reader upgrade, Steps 1 and 2, 2026-12-08 (branch next-features, local only, not pushed; approved design):**

- `79d3fe3`: ABI from Sourcify first, then Etherscan V2 (one key, every chain; saved 1 day). Proxy types: EIP-1967, beacon, EIP-1822, old ZeppelinOS, EIP-1167 clones and diamonds (up to 30 facets), each linking to its implementation.
- `44ae0d1`: reads a day: visitors 10, signed-in 25, Pro unlimited. Loading a contract and the automatic no-input reads don't count. A "Your reads today" counter. A failed limit check still allows the read and logs it. Pro: 200 past-block reads a day and full event search. The admin view gets a "Contract Reader use" table: loads, reads, past reads and event searches per chain and day. It holds counts only, no personal data.
- `334f8f0`: APIs.
  - Reads at a past block or date: Pro only, on the archive node (Alchemy Pay As You Go). Clear errors for "not Pro", "no archive node" and "future block".
  - Contract facts: created and creator; the last upgrade.
  - Functions found in unverified bytecode. Names come from a bundled list and the free Sourcify signature database, and every name is checked against its selector.
  - Source files, shown as text only.
  - Decoded events. Free: the newest 50 from the last 5,000 blocks, filtered by event. Pro: any range, an address filter and CSV.
- `ecd0d77`: the page.
  - Header card: chips, separate Sourcify and explorer ticks, compiler, created, last upgrade, and links to the token scan, approvals and top holders.
  - Results: output names; token amounts plus the raw value; wallet and contract tags; nested tuples. "Use my wallet" and "Read all".
  - Share links hold the chain, address, function and inputs, never results; opening one reads again.
  - Write tab: view only ("CRYPY never sends a transaction from this page").
  - Source and Events tabs load lazily.
  - Unverified contracts: a warning card, the functions found in the bytecode, "read possible" on guesses, compare bytecode, and paste an ABI.
- `dd63f8f`: texts in the 7 languages. `a0c383e`: tests: unit tests for the read route's limits, selectors, events, the metric and share links; a new e2e spec, `contract-reader.spec.ts`.

Results:

- Unit: 1418 passed, 178 skipped.
- e2e (contract reader, wallet-safety-2, a11y, mobile-390, foundation): all passed. CSS is 84,478 bytes.
- Typecheck, lint and build are clean.
- Live tests through the local server:

| Contract                     | Result                                                                    |
| ---------------------------- | ------------------------------------------------------------------------- |
| USDT (BNB Chain)             | All parts work                                                            |
| USDC (Ethereum)              | ZeppelinOS proxy → FiatTokenV2_2, last upgrade Jan 2024                   |
| LINK on Arbitrum             | Beacon proxy → StandardArbERC20                                           |
| Aavegotchi (Polygon)         | Diamond; facetAddresses read                                              |
| Yearn V3 vault               | EIP-1167 clone → YearnV3Vault                                             |
| Unverified Ethereum contract | 11 of 11 functions named; a guessed `cache()` read returned the raw value |

Not tested live: a contract verified on BscScan only. This machine has no Etherscan key, so the explorer path shows "unknown" here; it is covered by unit tests and works with the server key.

**Contract Reader Step 3, write from your wallet, 2026-12-09 (branch next-features, local only, not pushed; approved design):**

- `2c05ff9`: the rules.
  - Risk chips: Normal, Gives access (approve, setApprovalForAll, permit), Can't be undone (ownership, upgrades, roles, diamondCut).
  - Amounts are typed in token units, and the raw value is shown. A comma is refused, so "0,01" can never send 100 times more.
  - Calldata comes only from the ABI encoder.
  - Custom errors are decoded from the ABI.
- `e45cfae`: the server.
  - Access check: Owner only, or Needs a role. It comes from the verified source plus owner()/hasRole and read-only test calls, and is cached for 5 minutes.
  - Test API:
    - eth_call, estimateGas and eth_simulateV1 balance changes; totalSupply for approvals;
    - red warnings: unverified, flagged, or created less than 24 h ago.
  - Tests are capped at 25 a day for Free, unlimited for Pro. The send itself is never limited, and there is no CRYPY fee.
  - New admin column for write tests.
  - Metered rotation only: no paid API.
- `92586d2`: wallet runner. It sends only the tested transaction: it rebuilds and compares the calldata and runs a last eth_call. It switches the network when needed. It waits 90 s, with "Check again". A rejection goes back to the review.
- `89b9211`: Write tab and review dialog, in 7 languages.
  - The review opens only after a passing test.
  - Risky calls need a tick: final calls, unlimited or whole-supply approvals, approval for all.
  - A test older than 30 s is re-run, and the transaction is sent only if nothing changed.
  - Shared links never fill in a write or open the dialog.
- `a852a1b`: tests.
  - Unit tests: risk, amounts, ticks, revert decoding, access gates, the calldata check, and the share-link rule.
  - Fork e2e, 7 of 7 pass: a tax-token transfer, limited and unlimited approve, a revert that blocks the send, a payable value, Owner only on USDT, renounceOwnership, and the wrong network then switch.
  - e2e: a shared link never fills a write, and an axe check of the Write tab.
- Security review of the diff: no breach of the required properties. Fixed:
  - comma decimals;
  - re-test must equal what was reviewed;
  - browser-clock freshness;
  - access-check cost (cache, fewer probes);
  - contract text through sanitizeTokenText;
  - grantRole and the whole-supply approvals.
    Left as is: "Max" on a payable value fills the whole balance, so the wallet reports too little for gas.

Results:

- Unit: 1432 passed, 178 skipped.
- e2e (contract reader, wallet-safety-2, foundation, a11y, mobile-390): 201 passed, 1 skipped.
- Fork: 7 passed.
- Typecheck, lint and build are clean. CSS is 84,478 bytes.

**Contract Reader layout polish, 2026-12-09 (branch next-features, local only, not pushed):** `fe21173`.

- The page uses the full content width. The toolbar is one row: find, a Latest / Past block switch, Read all, Share result.
- Results are a compact name | value table with types, copy buttons and shortened long values; the full value shows on hover.
- bytes32 constants are grouped under a collapsed "Constants (n)".
- Refused reads are a neutral note. `implementation()` shows the address from the proxy's storage instead.
- Functions with inputs are a numbered, collapsed list.
- "Max" on a payable value keeps gas × price × 1.5 back for the fee.
- Results: unit 1432 passed; e2e 203 passed; fork 7 passed. CSS is unchanged at 84,478 bytes.

**Plan and usage as a Pro dashboard (2026-12-09, branch next-features):** /account now opens with a full-width plan card (Pro: "Active until", days left with a bar drawn only from real Pro payments, "Doesn't renew automatically", Add more time, What Pro includes; free: Free plan, Upgrade to Pro and 3 benefits; expired Pro: when it ended and Renew Pro).

- "Today": a tile per daily-limited feature with a meter (used / limit, "No limit" or "Pro only") plus scan credits, and the reset time shown once. Every number comes from usage_counts through GET /api/v1/usage (`usedTodayMany`, one query); a counter that can't be read is left out, never shown as 0. Portfolio history and P&L have no daily counter, so they have no tile.
- Pro tools grid (8 links), Alerts and connections (Telegram, browser notifications, watched items, active alerts, from the existing stores), Your limits beside it.
- Recent activity with type icons, relative time (full date on hover) and Show more after 10 rows; Payments with right-aligned amounts, chain icons, quiet Transaction/Receipt buttons, Total paid and an invoice note.
- Tiles 4 / 2 columns, tables scroll in their box on phones. 7 languages. Tests: unit plan-today.test.ts; e2e account-dashboard.spec.ts (Pro, free, expired Pro, test data via page.route) and pro.spec.ts updated.

**Header search on every page and a new homepage (2026-12-09, branch next-features):**

- One search box in the header on every page (the homepage too), with Ctrl/⌘+K. As you type, a suggestions list opens: "Go to" for an address, name.eth or transaction hash; "Tools" matched by name, question, description and synonyms (`src/config/tool-keywords.ts`: revoke → Approval Checker, honeypot → Token Security Scanner, create token → Token Creator, lock → Token and LP Lock, gas, abi…); "Learn" guides; and recent searches (this browser only) when the box is empty. Combobox/listbox ARIA, arrow keys, Enter, Escape. Text that is not an address opens the best tool on Enter.
- Phones and tablets: a search button in the header opens the search sheet (the former All tools dialog, now with the same suggestions). The matcher and list load on first use; the tool list is shared with the dialog, so it isn't sent twice.
- Homepage, top to bottom: hero with the big search, example chips and networks; recently viewed; a 4-item trust strip; "What do you want to do?" (6 tasks, 3 × 2); "Launch a token safely" (Token Creator, Token and LP Lock, Liquidity Manager as steps 1–3, BNB Chain fees, "Contracts verified on Sourcify" only while the factory is live, "Independently audited" only when an audit report is configured); Popular tools (8, ordered by visitor_outcomes counts of the last 30 days once at least 200 requests are counted, else a fixed list; cached hourly); the gas line; All 44 tools with category chips, collapsed to 12 with Show all; Free and Pro; 3 guides and 4 common questions. JSON-LD: WebSite with SearchAction, Organization, and FAQPage.
- Not claimed: "Verified on BscScan" is not shown, because CRYPY has not confirmed the factory contracts on BscScan (only Sourcify exact matches are recorded).
- Tests: unit `search-palette.test.ts` (matcher, synonyms, groups, entity detection, popular ranking); e2e `search-home.spec.ts` (Ctrl+K, synonyms, arrow keys, recent searches, address "Go to", empty state, phone sheet, homepage sections, heading order, structured data). foundation, layout, address, wallet-safety-2 and a11y specs updated for the combobox. CSS 84,257 bytes.

**Website Safety Check: clearer results (2026-12-09, branch next-features):**

- Verdict at the top with one next step: red for a blocklist hit ("Check my approvals"); amber for a look-alike name, free hosting or a domain under 30 days old; neutral when no list knows the site ("Check a token or contract instead"); "Known real site" for MetaMask's list of real sites, never "safe".
- Look-alike explainer: this site and the real site side by side with the differing letters highlighted, the trick named (two letters swapped, one left out, added or changed), a link to the real site, and the xn-- explanation for letters from other alphabets (`src/lib/site-check/lookalike.ts`, unit-tested).
- "What was checked" table, one row per source with a status chip and the list copy date: MetaMask blocklist, MetaMask list of real sites, ScamSniffer (7-day lag as a footnote), CRYPY's name checks, and domain age. Shared `ResultVerdict` and `SourcesTable` components in `modules/tools/shared/result.tsx` for other checking tools.
- Domain age from RDAP (`server/security/domain-age.ts`): the registry is found through IANA's bootstrap file (rdap.org as fallback); 3-second limit, kept a day; only the registrable name is sent; skipped for free hosting, known sites, IPs and endings like co.uk. API cost: free, no key.
- Domain chip with copy, a share link (`?site=host` runs the check when opened), and "Report a scam site" links (MetaMask eth-phishing-detect, Google Safe Browsing, Chainabuse). Related tools cards on every tool page now clamp descriptions to 3 lines.
- Tests: unit `site-lookalike.test.ts`; e2e `site-check.spec.ts` (blocked, look-alike, unknown and known verdicts, share link, axe). 7 languages.

**Portfolio: faster history and P&L, P&L fixes, new layout (2026-12-09, branch next-features):**

- Speed: the day-to-block search now starts from one database query, searches missing days 6 at a time (each one starting from its neighbours' blocks), and a worker job fills in the last 366 days every 10 minutes (free block-header reads). Daily prices: newest day first, then 4 days at a time. Each wallet's closing balances per past day are saved in a new table `wallet_day_balances` (migration 0019). The wallet is stored only as a hash, and rows are kept 120 days. Past days are read once; after that only today, missing days and newly held tokens are read.
- Owner's wallet, cold database, before → after:
  - History 7d: 11–20 s → 4–6 s.
  - History 30d: 37–51 s → 13–24 s.
  - History 1y: 110–149 s → 22–52 s.
  - History repeat 30d/1y: 0.4–1.2 s (BNB Chain 30d: 7 s, while prices were still being worked out).
  - P&L 90d (ETH): 130 s → 31 s. P&L repeat 30d: 0.4–0.6 s.
  - The page draws the newest week first and then older days ("Reading day 12 of 30"). P&L rows appear as each wallet and network answers.
- Pre-warm job (every 30 minutes):
  - Covers only signed-in users' synced portfolios, on their plan's networks; at most 60 wallet/network pairs a round.
  - Reads only yesterday's balances and prices.
  - Pauses at 80% of the Alchemy monthly budget.
  - Expected cost: about 26 CU per wallet per network per day.
- P&L correctness:
  - Not counted as swaps (listed in a separate "Liquidity and new tokens" table, with no profit or loss): liquidity added or taken back, LP tokens, mints from the zero address, and moves between the user's own wallets.
  - Airdropped tokens never bought or sold aren't listed.
  - Sales without a price show "No price", and the total says "No price" / "No sales" instead of +$0.00.
  - One line explains what the total includes and what was left out. Stablecoins count as $1.
- Layout:
  - Summary: total, 24-hour change, change since the last look, and a sparkline of the last history reading. Buttons: Refresh, Export, Add wallet, and a "…" menu with backup and sync.
  - Tabs: Overview, Holdings, History, P&L, Activity. The tab is kept in the address (#holdings). Arrow keys move between tabs; on phones the tabs scroll sideways.
  - Holdings:
    - sortable by token, amount, value and 24h;
    - % of portfolio and a 24h column;
    - coin logos for network coins, USDT and USDC (other tokens get a letter mark; no outside logo service);
    - holdings under $1 or without a price are collapsed into "Small and unpriced (N)".
  - The 24-hour change comes from a new free endpoint, `/api/v1/portfolio/changes`: on-chain DEX prices now and 24 hours ago for up to 15 tokens per network, cached 5 minutes.
  - History:
    - area chart with a zero baseline, value and date axes, and a tooltip that follows the pointer or the arrow keys;
    - days where coins moved in or out are marked "Deposit" / "Withdrawal", and the change is split into moved value and price moves;
    - by-network and largest-holdings breakdowns side by side.
  - The safety card appears only when there is something to show; otherwise a one-line status with Try again.
- Tests:
  - Unit: `portfolio-day-change.test.ts`, `wallet-days.test.ts`, plus updates to `portfolio-history.test.ts` (saved days, windows, deposits) and `realized-pnl.test.ts` (liquidity and mints).
  - E2E: new `portfolio-tabs.spec.ts` (tabs, keyboard, address, sorting, small group, newest-first history parts, chart tooltip, axe). portfolio, activity and watchlist specs now open the right tab.
  - 7 languages. CSS unchanged (84,356 bytes).

**Add Network: every EVM network, searchable, with node checks (task 7, 2026-12-09, branch next-features, local).** The Add Network page now lists 2,271 EVM networks from the public chain list ethereum-lists/chains (MIT licence; notice in `public/data/evm-chains.LICENSE.txt`, credit line on the pages). The list is a snapshot in the repository, refreshed by `node scripts/refresh-evm-chains.mjs` (review the diff before committing); filters in `src/lib/chainlist/build.ts`: deprecated and red-flagged chains dropped, only https nodes without `${KEY}` placeholders, logins or private hosts, an https explorer required, all text cleaned. The full list (705 KB, 110 KB gzipped) loads only when the page opens; the 50 popular networks are bundled with the server. Layout: Popular tiles, then search (name, coin or chain ID; "56" finds BNB Chain first), filter chips (All, Popular, Supported by CRYPY, Mainnets, Testnets, Layer 2), "Show testnets", result count, "Connected to: X", 50 rows a page, a row opens its details in place (copyable facts, explorers, nodes). CRYPY's 8 networks are marked "Supported by CRYPY"; others say "From the public chain list. CRYPY's tools don't cover this network yet." Before adding, each node is checked by `POST /api/v1/rpc-health` from CRYPY's server (eth_chainId must match, latest block age, speed; kept a minute; only nodes in the bundled list or CRYPY's own are ever contacted, private addresses refused, 30 requests a minute). It runs on the server because the site's content security policy only lets the browser reach a few fixed nodes; the page says speed is measured from our server. The fastest working node is picked; a node with the wrong chain ID can't be picked and adding is blocked when none answers correctly. `?search=` and `?chain=56` links fill the search or open a network and never add. New pages for the 50 popular networks: `/tools/add-network/<slug>` ("Add BNB Chain to MetaMask"), in the sitemap. Wallet: `addNetwork(chainId, chain?)` now accepts a checked custom network. 7 languages. Cost: free (public nodes, no keys). Checks: typecheck, lint, unit (1,485 passed), build, e2e (add-network, a11y, foundation, seo, seo-pages, languages, launch-polish, wallet-safety-2) passed.

**Top holders for big tokens (task 8, 2026-12-09, branch next-features, local).** The token page's Top holders card no longer stops at "more than 150,000 transfers". The source is picked in this order, and each list says where it came from:

1. CRYPY's own Holder Snapshot, for tokens it can replay.
2. GoPlus's list of the largest holders, for tokens with more holders than the snapshot's transfer limit, for tokens already known to be too big (saved as `holders-too-big` after a snapshot stopped at the limit), and for any snapshot that can't run (too many transfers, budget, busy, daily limit, error). GoPlus's list reuses the same cached GoPlus answer the security check reads; answers saved before this change are asked again once. Every balance, the supply and the account types are then read on-chain at one block. It is free and never uses a daily snapshot. The list shows "Top N holders, source GoPlus, list updated <time>. Balances read on-chain at block N".
3. If neither is available, a calm note links to the explorer's holder page, plus Holder Snapshot at a chosen block when the token isn't too big.

The snapshot route now refuses known-too-big tokens before anything is counted. The "Uses one of your daily Holder Snapshots" line shows only when a snapshot will really run; otherwise the card says "Free".

The table shows rank, address (link, copy, tags: exchange, pool, locker, burn, known contract, contract/wallet, whale, token owner/creator), share with a bar, and amount. The summary reads "Top 10 hold X% · excluding pools, burn and lockers: Y%". Failure messages are muted with an icon instead of orange text.

API cost: no new paid source. The GoPlus answer is cached (normally no extra call), plus one multicall and a few reads on the free nodes. It never spends Alchemy on a snapshot that can't finish. Etherscan's token holder list (tokenholderlist) wasn't used because it is a paid endpoint.

Live check: CAKE on BNB Chain showed 9 holders, top 9 at 97.3% (94.5% is the burn address), 2.84% without pools, burn and lockers. USDT on Ethereum showed the top 10 at 45.4%.

Checks: typecheck, lint, unit (1,498 passed) and build passed. e2e (top-holders: CAKE and USDT live, the switch after a too-many snapshot, the explorer note; token-security, holder-snapshot, plan-limits, foundation) passed.

**Holder Snapshot: estimate first, big tokens, progress, cancel, resume, airdrop list (task 8b, 2026-12-09, branch next-features, local).**

- Estimate first. Before anything is counted, two small Alchemy reads (the first transfer, and the newest 1,000 transfers before the block) give the transfer count: exact when the history fits in one page, otherwise the recent rate stretched over the token's life (`src/lib/holder-snapshot/estimate.ts`). Rough estimates get 1.5x the 150,000 limit before a token counts as too big. The estimate waits at most 8 s and is cached 10 minutes. An exact "too big" is saved (`holders-too-big`).
- Small tokens: the full snapshot as before, now with a progress bar and the time left (from the estimate and the read speed), and a Cancel button.
- Big tokens, "now": GoPlus's list of the largest holders with every balance read on-chain (the task 8 service), labelled "Largest holders (from GoPlus, balances checked on-chain)". Free, no daily snapshot. On BNB Chain USDT it shows within 10 s.
- Big tokens at a past date: an honest note that a full list isn't possible and nothing was counted, plus, for Pro, "today's largest holders" with their balances at that block from an archive node. That uses one daily snapshot, given back if it can't be read, and the page says the holders on that day may have been different. The estimate number isn't shown for big tokens (a stretched rate can be far off); the note only says it's over the limit.
- No-charge rules: the estimate refusal, GoPlus "now", failed runs (as before) and cancelled runs are never counted. Only a real snapshot or the Pro archive read uses a daily snapshot.
- Server job: "Your snapshots" list (GET /api/v1/holder-snapshots, kept an hour); cancel (POST {action:"cancel"}; the job stops when nobody follows it); each page is retried 3 times; a run that stops on an error keeps its progress for 30 minutes, and the next attempt at the same token and block carries on from that page. Finished snapshots are still shared per token and block.
- Result view: tag chips (exchange, pool, locker, burn, contract or wallet, whale, token owner or creator), share bars, search, three filters (hide contracts / pools and lockers / burn addresses), free top 50 and Pro full list with CSV/Excel/JSON as before, and an airdrop list (minimum balance, leave out non-people, CSV of address and amount; Pro export).
- The limits moved into a small note under the button. 7 languages.

API cost: about 240 Alchemy compute units per estimate (cached), which saves up to 18,000 units on every big token that used to run 150 pages and fail. GoPlus "now" is free. The Pro past-block list costs one archive multicall.

Checks: typecheck, lint, unit (1,512 passed; new: estimator, mode choice, progress, filters, airdrop math, what is counted, estimate cache, resume) and build passed. CSS 84,408 bytes. e2e passed (218): mocked progress, cancel, past-block note and Pro list, airdrop export; live USDT on BNB Chain now (under 10 s), USDT at block 90,000,000, and a small Ethereum token's full snapshot.

**SEO for every page (task 9, 2026-12-09, branch next-features, local).**
The audit is in `docs/SEO-AUDIT.md`: a crawl of 390 pages of the production build, the top issues, the indexing policy, the keyword list and the speed figures.

- **Sitemap index:**
  - `/sitemap.xml` is now an index of one file per page type and language: `/sitemaps/<pages|tools|networks|learn|tokens>-<locale>.xml`. It is built by `src/server/seo/sitemap.ts` and replaces `app/sitemap.ts`.
  - Every URL lists its language versions plus x-default.
  - lastmod is given only where a real date exists: guide dates, token check dates, the network list date.
  - Only languages marked complete are listed. A language switched to complete appears automatically.
- **Canonical and robots:**
  - The locale layout no longer gives every page the homepage's canonical URL.
  - Address, transaction and token result pages now point to themselves, with `noindex, follow` (`resultPageMeta`).
  - Beta languages stay `noindex, follow` (`localeRobots`).
- **Breadcrumbs:** `Breadcrumbs` writes BreadcrumbList structured data when given `path`. Added to the tools hub, Pro, Hardware wallets, the Token Creator guide and the legal pages.
- **Titles and headings:**
  - The legal pages got search titles and descriptions.
  - Tools get an optional `h1` (the phrase people search for, such as "Token Approval Checker") in 7 languages.
  - The JSON/CSV description was lengthened.
- **Thin pages:**
  - The 50 "Add <network>" pages gained a manual settings list, a layer 1 or layer 2 note, a fake-network warning and a 4-question FAQ (with FAQPage structured data), all from each network's own data.
  - The Hex, Base58/Base64 and JSON/CSV tools got an "about" section.
- **Internal links:** a "Popular tools" row in the footer, and "Tools by category" on the homepage (every open tool as a plain link).
- **Learn:** 3 new guides in all 7 languages: add-bnb-chain-to-metamask, check-transaction-status, find-token-holders. 7 more topics are listed in the audit.
- **Tests:**
  - `seo.spec.ts` now also fails on missing hreflang or x-default, a missing BreadcrumbList, a wrong sitemap index and wrong result-page robots or canonicals.
  - New `tests/unit/sitemap-index.test.ts`.
  - The other sitemap tests read through `tests/e2e/sitemap-urls.ts`.

**Not done:**

- Lighthouse: the install was blocked by this machine's permission settings and the owner didn't ask for it, so the speed table uses Chromium's own measurements.

All 7 languages indexed (owner decision 2026-12-09, in the thread): es, pt-BR, ru, tr, vi and zh-CN are now "complete" in `src/i18n/locales.ts`. They are indexable, in the sitemap index and hreflang, and picked from the browser's language unless the visitor chose one (the NEXT_LOCALE cookie wins). About 60 titles and descriptions that were too long in those languages were shortened. The SEO test now checks every page in all 7 languages, with titles unique per language and Chinese measured by display width (at least 80, about 40 characters).

Owner step: in Google Search Console and Bing Webmaster Tools, resubmit `https://crypy.org/sitemap.xml`, which is now a sitemap index.

**Still for the owner:** the pause rehearsal and the first real use. (The deployer's leftover 0.0092903 BNB went back to the owner's wallet: `0x8c9f4f950e5bf3ada6a821f803333357386e8b8fbda4ea3aff41f1b8733ca5e0`, block 138206696; the deployer holds 0.) The
"Mainnet deployments" section of `contracts/token-creator/README.md` (launch plan section 6) is not written here:
`contracts/` is outside this work.

## Tron support step 1 (X-22) 2026-12-08 (branch `tron-step1` from `next-features` 738aae0, local, not pushed)

- **What:** Tron addresses, transactions and TRC-20 tokens pasted into search open real pages with live Tron data.
  Read-only: no wallet connection, no signing. Plan, status and security review: `docs/TRON-STEP-1-PLAN.md`.
  - Address page: TRX, staked TRX, energy and bandwidth, TRC-20 balances (TronGrid's free index, or the 10 common
    tokens one by one when TronGrid is busy, which the page says), USD values from SunSwap v2. Free.
  - Transaction page: kind, result and failure reason, sender and receiver, function, TRX moved, cost (TRX burned,
    energy and bandwidth), TRC-20 transfers and approvals. Free (deep check, as every transaction page).
  - Token page: name, symbol, decimals, supply, price; says plainly that token security checks don't run on Tron yet.
    Free.
  - Approvals tab: open permissions found from the wallet's own approve calls, each read live; coverage stated. Free,
    limited: newest 200 transactions; Pro up to 1,000. Removing one is explained (TronLink or Tronscan).
- **Data, all free:** PublicNode (Tron JSON-RPC and HTTP API), Alchemy's Tron JSON-RPC when the key is set, TronGrid
  (optional free `TRONGRID_API_KEY`; without it TronGrid is strictly rate-limited and the pages fall back or say so).
- **Commits:** 5b0438d plan, 1fb4180 A, 27e10cc B1, d626746 B2, 922aa5d C, 5a3fbea D, 294bbeb E, 3512d39 search.
- **Checks (2026-12-08):** typecheck, lint, 1,290 unit tests, build, CSS 84,478 bytes (budget 84,480), Tron live
  tests (LIVE=1). Full e2e: 637 passed, 36 skipped, 2 failed. The timelock test (mobile) passed on a rerun. The
  saved-results R3 test (desktop) failed twice: BNB Chain stayed "still reading" for 60 s on the EVM address page.
  This is an EVM path the Tron work doesn't change; the free BNB Chain nodes were slow (Alchemy's daily limit was
  reached that day). Re-run it after the Alchemy Pay As You Go change.
- **Not yet on Tron:** activity, internal TRX transfers, NFTs, token security checks, revoke (step 2 with TronLink),
  portfolio and watchlist.

## Alchemy Pay As You Go 2026-12-08 (branch `alchemy-payg`, local, not pushed)

The owner moved Alchemy to Pay As You Go (the free plan's month ran out and pages stalled). Budget $50 a month.

- **Budget (f8a292d):** `ALCHEMY_PLAN` (`payg` default, or `free`), `ALCHEMY_MONTHLY_BUDGET_USD` (50) and
  `ALCHEMY_USD_PER_MILLION_CU` (0.525) give about 95M units a month; `ALCHEMY_MONTHLY_CU` still overrides. The month
  is still spread over the days left (90% margin, at most twice a normal day; ordinary/background shares unchanged);
  past the day's share reads go to the free nodes, never an outage. Pace 250 → 8,000 CU/s (`ALCHEMY_CU_PER_SECOND`).
  Alchemy's "monthly capacity" and "usage limit" answers count as quota used up. Wide eth_getLogs: Alchemy is the last
  provider for log searches and the timelock check on PAYG (the free plan allows 10 blocks; the free nodes stay first).
  Admin page: plan line and the month's spend in units and dollars; Telegram alerts to admins at 50%, 80% and 100%.
- **Full-history approvals, Pro only (4c60ce0):** owner decision 2026-12-08. Pro lists also search every Approval and
  ApprovalForAll event the wallet ever emitted (Alchemy eth_getLogs, block 0 to now), newest range first, splitting
  on "too many results" or Alchemy's 10 s query timeout, at most 12 searches and 13 s. Plan limit
  `fullApprovalHistory` (Pro) is read on the server by the approvals page and API; Pro lists are cached and saved apart
  (`approvals-full`). Free lists keep GoPlus, popular apps and recent events, with a note that Pro searches the full
  history; Pro lists say "complete", "reached back to block N" or "couldn't run now". Serious warnings and single
  revokes unchanged (free). **API-cost:** 60 units a search, usually one (about $0.00003); worst case 720 units.
  Checked live: Ethereum busy wallet 1 search 4.4 s complete (4,616 events); BNB Chain exchange wallet partial from
  block 69,090,774 after 2 searches; an empty BNB wallet 2.2 s complete.
- **Saved-results R3 (b72fde0):** not provider limits. The "still reading" notice reloaded the page only once; when the
  chain was still reading at that moment, no further reload came. Each reload now schedules the next (U7 limits kept).
  R3 passes; the same reads finish in 4–15 s.
- **Checks:** typecheck, lint, 1,278 unit tests, build (`.next-a`, CSS 84,478 bytes), e2e: status-admin, timelock,
  approvals, approval-history, address, Pro/plan, activity/portfolio and saved-results specs passed.
- **Owner:** set `ALCHEMY_PLAN=payg` (default) and `ALCHEMY_MONTHLY_BUDGET_USD=50` on the server (or keep
  `ALCHEMY_MONTHLY_CU=95000000`, which overrides), and a $50 Usage Limit in Alchemy's dashboard as the hard cap.

## Add Liquidity inside CRYPY (TC-3 part 1) 2026-12-07 (branch `next-features`, local, not pushed)

- **What:** "Add liquidity here" on the Token Creator result page (step 2; the exchange's own page stays as the second
  option) and the standalone tool `/tools/add-liquidity?chain=&token=` (Developer group, status "soon" until the Token
  Creator opens; shown on test networks when `TOKEN_CREATOR_TESTNETS=on`). v2 pools only; no CRYPY contract: the
  wallet calls the exchange's own router. Pair coin: the network's coin, or USDT/USDC where listed.
- **Flow:** amounts with Max and 25/50/75%; new pool: starting price, ≈ $ (native coin on mainnets, stablecoins at
  $1), market value and pool share; existing pool: current price and the other side filled in; slippage 0.5% (1%,
  2%), exact amounts for a first deposit; deadline 20 minutes; exact approvals (reset to 0 first when needed), tested
  with eth_call before the wallet opens; result: LP received, pool, transaction and "Lock this liquidity" (Token Lock
  prefilled). Warnings: first liquidity sets the price, under $1,000, trading not open for a wallet that isn't exempt,
  sell tax on a marked pool, above maxTx, not enough balance. "CRYPY charges no fee" is shown.
- **Safety:** routers only from `lib/token-creator/onchain.ts` (each checked on-chain 2026-12-07: `factory()` and
  `WETH()` match); builders in `wallets/evm/add-liquidity.ts` decode the calldata again (router, function, amounts,
  recipient = the wallet, value, deadline ≤ 30 min, minimums no more than 5% below); the runner is on the reviewed
  send list (ESLint and `approvals.test.ts`). Amounts typed with "," or "." read correctly in all 7 languages.
- **API-cost:** one multicall of public reads per token/exchange/pair choice, plus gas estimates in the browser
  (the person's own wallet RPC); the native price comes from the cached batch-prices route. **Free.**
- **Tests:** `tests/unit/add-liquidity.test.ts` (16: math, parsing, builders, router list); fork test
  `pnpm test:fork` (`tests/fork/add-liquidity.fork.ts`): the page's own transactions against the real PancakeSwap v2
  router (BNB Chain) and Uniswap v2 router (Ethereum) on a local anvil copy: new pool, adding to it, and a refused
  deposit when the price moved: **6 passed**. Typecheck, lint, 1,177 unit tests and the build (into `.next-a`, so the
  owner's dev server was not touched) passed. e2e ran on port 3200 with the lock fixes below.
- **PancakeSwap links:** BSC testnet now opens `pancake.xyz/v2/add/tBNB/<token>?stablePoolType=classic&chain=bscTestnet&persistChain=1`
  (the owner found pancakeswap.finance didn't load tBNB); BNB Chain links add `persistChain=1`; Uniswap links already
  name the chain. Unit tests for each.

## Release check of Curve and Balancer (since e01282f) 2026-12-07 (local, not pushed)

- **Full e2e on port 3200:** 622 passed, 36 skipped, 2 failed (7.1 minutes). Both failures passed when run again on
  their own (8 of 8). Neither test touches code changed since e01282f:
  - `saved-results.spec.ts` "a slow chain shows its last reading at once" (timing under load).
  - `timelock.spec.ts` on mobile: the timelock type label briefly appeared twice on the address page (strict-mode
    count of 2). It's flaky and on its own passed. It's worth looking at if it repeats.
- **Security review of Curve (ac762c4) and Balancer (093fc62):**
  - External calls: every read is an `eth_call` (registry, `get_dy`, the Vault's `queryBatchSwap` from the zero
    address) plus receipts and transfer searches. Nothing is signed or sent. Addresses are checksummed before use and
    transfer hashes from Alchemy are checked as 32-byte hex.
  - Caps: Curve at most 3 pools per quote coin; Balancer at most 6 receipts, 12 pool ids, and one symbol read per pool
    and paired coin. Test sales go in small multicall batches. Both cards are cached 10 minutes, run in the heavy
    queue, and sit behind the token page's request check (crawlers and rate-limited visitors get no lookups).
  - Untrusted text: Curve pool names (40 characters), Balancer share-token symbols (32) and paired-coin symbols go
    through `sanitizeTokenText` (control and direction characters removed) and render as plain text in an isolated
    direction element. Links use checksummed pool addresses only.
  - Known limit (by design, stated on both cards): anyone can create a pool. A pool built to answer test sales falsely
    can show a price on the Balancer card. Balancer prices are never used by the price engine. Curve's round 4 reads
    only registry pools and needs a $5,000 sale under 5% loss, like every other pool.
  - **Fixed:** if the coin's USD price came back as zero or a broken number, sizing the test sales threw an error and
    the whole Balancer card showed "couldn't be read". Now a price is used only when it's a finite number above zero
    (`usableUsd` in `v4-prices.ts`), in both the Balancer and Curve cards. Unit test added.
- **Checks after the fix:** typecheck, lint, unit 1,266 passed, build, e2e token-market + foundation 52 passed. CSS
  84,478 bytes.

## Phase 3 step 8b: Balancer pools (F-105, Free, limited) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:** a new "Balancer pools" card on the token page's Market tab. It lists the Balancer v2 pools the
  token was recently traded in or added to: the pool's name, its number of coins, and, when the pool also holds a
  stablecoin or the wrapped coin, a price and a tested depth. The card is shown only when such pools are found (or
  the search couldn't run).
- **How:**
  - Every Balancer v2 pool keeps its coins in one Vault (Balancer's official contract, the same address on every
    network). CRYPY uses it on a network only when that Vault reports the network's wrapped coin, checked once a day.
    A live check found it on Ethereum, BNB Chain, Base, Arbitrum, Polygon, Optimism and Avalanche; not on Linea.
  - The token's recent transfers (the same search the Uniswap v4 card uses, now shared in `recent-pool-txs.ts`) give
    up to 6 transactions. Their Vault Swap and PoolBalanceChanged events name the pools (up to 12).
  - The Vault's own `queryBatchSwap` (a read, nothing is sent) prices a $1,000 sale of the quote coin, then $5,000,
    $50,000 and $500,000 sales test the depth: the largest sale losing less than 5%. A sale the pool refuses (for
    example over its 30% trade limit) counts as too thin.
- **Honesty:** anyone can create a Balancer pool and choose its name; the card says so. Statuses shown: priced, too
  thin, refused a $1,000 sale (paused, empty or closed pool), couldn't be tested just now, or holds no stablecoin or
  wrapped coin. A live check found a depegged thin rETH/USDC pool, which is shown as too thin, not priced.
- **Not included:** Balancer v3 (a separate, newer Vault) isn't read yet. Only pools with recent trades are found.
  Balancer prices aren't used by the price engine (Curve and Uniswap already cover these tokens).
- **Level: Free, limited.** Same `morePools` limit: free plans list 3 pools, Pro up to 10. The Pro page row now
  names Uniswap v4, Curve and Balancer pools in all 7 languages.
- **API cost:** no paid API. One Vault read per network a day. For the card: the recent-transfer search (2 transfer
  pages or log searches), up to 6 receipts, and 3 to 4 multicalls, cached 10 minutes.
- **Tests:**
  - Unit `balancer.test.ts` (5, fixed answers): event topics, the sale query's shape, the amount bought, list order
    and the limit.
  - Live `balancer-live.test.ts` (3, all passed): the Vault on 7 networks; BAL's 80/20 BAL–WETH pool priced within 3%
    of its other price; rETH and wstETH pools priced only when they agree with other pools.
  - e2e `token-market.spec.ts`: BAL's Balancer pools (Pro up to 10, the first priced), and free plans see at most 3.
- **Checks run:** typecheck, lint, unit (1,265 passed), build, e2e token-market + foundation + languages + pro +
  plan-limits (96 passed). CSS unchanged at 84,478 bytes.

## Phase 3 step 8a: Curve pools (F-105, Free, limited) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:**
  - **Prices:** tokens that no Uniswap v2 / v3 / v4 or PancakeSwap pool could price now get a price from Curve. This
    is round 4 of the price engine and runs only for tokens still without a price. For example, crvUSD on Ethereum
    is now priced from its Curve pools.
  - **Token page, Market tab:** a new "Curve pools" card. It lists the token's pools against stablecoins, the wrapped
    coin or the coin, with the pool's name from Curve's registry, the price and the tested depth. The card is shown
    only when Curve lists pools for the token.
- **How:**
  - Curve's official AddressProvider names each network's MetaRegistry (entry 7, read once a day).
  - A live check found registries on all 8 networks: Ethereum 2,522 pools, BNB Chain 452, Base 1,178, Arbitrum 689,
    Polygon 1,667, Optimism 237, Avalanche 59, Linea 0.
  - The registry gives the pools holding the token and a quote coin (up to 3 per coin) and their coin indices. Pools
    reached only through a base pool are left out.
  - Each pool is asked what selling $1,000 of the quote coin gets; that is the price. The pool's own `get_dy` is used,
    in whichever of its two forms the pool answers.
  - Sales of $5,000, $50,000 and $500,000 test the depth, as for Uniswap v4: the largest sale losing less than 5%.
- **Honesty:**
  - Anyone can create a Curve pool, and the pool's creator chooses its name. The card says so.
  - Statuses shown: priced, too thin, didn't answer a $1,000 test sale (empty or closed pool), or couldn't be tested
    just now.
- **Level: Free, limited.** Free plans list 3 pools and Pro lists up to 10. The plan limit is now `morePools`
  (renamed from `v4Pools`, which was never pushed). Its Pro page row reads "Uniswap v4 and Curve pools listed, each"
  in all 7 languages.
- **API cost:** no paid API. One AddressProvider read per network a day. For the card: 4 to 5 multicalls, cached
  10 minutes. For prices: the same reads, only for tokens no other pool priced.
- **Tests:**
  - Unit `curve.test.ts` (4, fixed answers): candidates, base-pool routes skipped, the get_dy form, price and depth,
    list order.
  - Live `curve-live.test.ts` (3, all passed): registries on 8 networks; stETH, crvUSD, CRV and WBTC priced from Curve
    alone within 1.7% of the other pools; stETH's pool list (the ETH pools priced at $500,000 depth).
  - e2e `token-market.spec.ts`: stETH's Curve pools (Pro up to 10, the first one priced), and free plans see at most 3.
- **Checks run:** typecheck, lint, unit (1,260 passed), build, e2e token-market + foundation + languages + pro +
  plan-limits (92 passed). CSS unchanged at 84,478 bytes.

## Release check of `next-features` against `origin/main` 2026-12-07 (local, not pushed)

- **Checks run (final, on the fixed code):** unit 1,256 passed (162 live tests skipped), build passed, full e2e on
  port 3200: 619 passed, 35 skipped, none failed (7.1 minutes). CSS 84,478 bytes. A baseline run before the fixes
  also passed (unit 1,254, e2e 618).
- **Migration 0018** (`0018_daily_prices`): only adds two tables (`daily_prices`, `day_blocks`) and their unique
  indexes. No existing table changes. It runs automatically when the server first connects to the database (Drizzle
  migrator in `server/db/client.ts`, both PostgreSQL and PGlite). The journal order is correct (index 18, after 0017).
- **Security review of the Phase 3 commits** (df5a67b to a001e6b):
  - **Fixed: shared prices could use decimals sent by a visitor.** Portfolio history passed the token decimals from
    the request body into the daily-price reads, which are saved for everyone. Wrong decimals could have saved a
    wrong price for a token and day. The reads now take decimals from the chain. The 15-minute answer cache is also
    keyed by the decimals sent.
  - **Fixed: no daily cap on the archive endpoints.** Portfolio history and realized profit and loss shared the
    Portfolio limiter (60 a minute, no daily cap). They now have their own limiter: 60 a minute and 2,000 a day per
    visitor.
  - **Checked, no change needed:**
    - Both new APIs accept same-origin requests only. Bodies are checked with zod: addresses, at most 60 tokens,
      at most 50 own wallets, and a body size limit.
    - The network is checked against the plan on the server, and so are longer periods (`locked` otherwise).
    - Every call has a fixed cost cap: at most 60 new price days, 53 balance reads and 1 to 3 transfer pages.
    - Wallet addresses are never saved, only kept in 15-minute memory caches. The new tables hold tokens, days and
      blocks only.
    - Large transfers and Uniswap v4 pools are limited by plan on the server and run behind the page limiter.
    - The large-transfer alert is checked as Pro when it is saved and again by the checker every round.
    - Holder charts are only sent with the full holder list.
    - "My pools" reads at most 10 created tokens and 50 locks.
    - The CSV import never leaves the browser. It has a size check before reading, row and asset caps, a linear
      parser, and a refusal of files that look like they hold a recovery phrase or private key.
- **Production settings:** the only new one is `TOKEN_CREATOR_TESTNETS=on` (already in `.env.example`). Archive reads
  use the existing `ALCHEMY_API_KEY`; nothing else is new. `BSC_RPC_URL` and `ETH_RPC_URL` appear only in the
  fork tests.
- **Archive access:** checked live with the Alchemy key on the owner's PC. It read balances 100,000 and 5,000,000
  blocks back on all 8 networks (Ethereum, BNB Chain, Base, Arbitrum, Polygon, Optimism, Avalanche, Linea). The
  server's own key was not visible from here. If it is a different key or app, those networks must be enabled on it.
  If old state can't be read, Portfolio history and realized profit and loss say past balances can't be read right
  now; nothing breaks.
- **Docs:** ARCHITECTURE.md section 12zzd (Phase 3 data features); the Phase 3 plan now says what was built.

## Phase 3 step 7: Uniswap v4 pools (F-105, Free, limited) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:**
  - **Prices:** tokens that no Uniswap v2 / v3 (or PancakeSwap) pool could price now get a price from a Uniswap v4
    pool. Only hook-free pools with the standard fee settings, paired with a stablecoin or the chain's coin, are used.
    This runs only for tokens still without a price, so it adds no cost to tokens priced before.
  - **Token page, Market tab:** a new "Uniswap v4 pools" card lists the token's v4 pools. It shows the paired currency,
    the fee, and the price and tested depth of hook-free pools.
  - **Hooked pools:** pools with hooks get a "Hooks" badge, the hooks contract (linked) and the line "custom code
    runs on every trade in this pool, so CRYPY doesn't use it for a price". They are never priced.
- **How a pool is found:**
  - The standard hook-free pools are found by computing their pool ids.
  - Pools the token traded in recently come from its newest transfers to or from the PoolManager and the PoolManager
    events in those transactions.
  - Each pool's settings come from its Initialize event or the PositionManager, and are checked against the pool id.
    Pools the PositionManager doesn't know (common with hooks) get one Initialize log search by pool id.
- **Depth test:** v4 pools have no balance of their own, so the V4Quoter simulates selling $5,000, $50,000 and
  $500,000 of the paired currency into the pool. The largest sale that loses less than 5% is the pool's depth.
  A pool that can't take $5,000 that way is "too thin to price". When the test sales can't be quoted at all (a
  provider error), the pool says so instead of being called thin.
- **Networks:** Ethereum, BNB Chain, Base, Arbitrum, Polygon, Optimism and Avalanche (Uniswap's official
  deployments; a live test checks each chain's StateView, PositionManager and V4Quoter report the same PoolManager).
- **Level: Free, limited.** Free plans list 3 pools and Pro lists up to 10. Pools with hooks are sorted right after
  the priced ones, so a free list still shows the warning. New plan limit `v4Pools` (3 / 3 / 10), with a row on the
  Pro page in all 7 languages.
- **API cost** (cached 10 minutes per token): 2 transfer-index pages (240 CU) or 2 log searches over the last 3,000
  blocks, up to 6 receipts, at most 1 more log search, and 3 to 4 multicalls. The quote probes go in small batches of
  about 6, because one provider refused a single call holding dozens of quotes. No paid API.
- **Provider fix:** an Infura answer "range … exceeds limit of 10000" is now treated as a refusal, so the request moves
  on to the next provider instead of failing.
- **Tests:**
  - Unit `uniswap-v4.test.ts` (9, fixed answers): real pool ids, key order, prices from sqrtPriceX96, depth from
    probes, list order, fee percentages.
  - Live `uniswap-v4-live.test.ts` (5, all passed):
    - deployments on 7 chains;
    - Ethereum ETH–USDC;
    - recent pools on Base and Ethereum;
    - WBTC, UNI and LINK priced from v4 within 0.2% of the v2 / v3 price;
    - UNI's pool list priced, and a fresh Base pool with hooks found and labelled without a price.
  - e2e `token-market.spec.ts`: UNI's pools on the Market tab (Pro up to 10, the first one priced, hooked rows
    labelled), and free plans see at most 3.
- **Checks run:** typecheck, lint, unit (1,254 passed), build, e2e token-market + foundation + languages + pro +
  plan-limits (82 passed). CSS unchanged at 84,478 bytes.
- **Known limits:** only pools the token traded in recently (newest 20 transfers each way) or the standard hook-free
  pools are found; an older pool with hooks and no recent trades isn't listed. Dynamic-fee pools show their current
  fee.

## Phase 3 step 6b: Realized profit and loss (F-097, Pro with a free 7-day preview) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:** a new "Profit and loss taken" panel on the Portfolio. One click reads what the saved wallets
  bought and sold on-chain during a period: 7 days free, 30 and 90 days on Pro. It shows the profit or loss taken,
  per token and network: amount bought and its cost, amount sold and what it brought, and the result.
- **Method** (shown on the page, "an estimate, not tax advice"):
  - A swap is one transaction in which the wallet sent one asset and received another.
  - A buy costs the value of what was given; a sale brought the value of what came back. Both use that day's
    closing prices (foundation A).
  - Average cost. Holdings at the start are valued at the closing price of the day before the period.
  - Coins received from others join at that day's price. Sends leave at average cost, with no profit or loss.
  - Transfers between the visitor's saved wallets are moves.
  - A sale of more than was known to be held has an unknown cost and is not added up; the page says so.
- **Honesty notes on the page:**
  - On BNB Chain, Base and Arbitrum the transfer index has no internal transfers, so a token sold straight for the
    chain's coin shows only one side. Those token sends are listed apart as "may be sales" (count and value); they
    are not counted as sales.
  - The page also names unpriced swap sides, cut-off lists and days still waiting for prices.
- **Data and API cost per wallet and network, the first time:**
  - Transfer-index pages, both ways: 7 days 2 × 120 CU, 30 days 4 × 120 CU, 90 days 6 × 120 CU.
  - One old-state multicall for the opening balances (≈ 26 CU).
  - Day blocks and closing prices of new trade days, shared and saved (at most 60 new days per call; the rest
    "pending", asked again by the page).
  - Answers are kept in memory for 15 minutes. Wallet addresses are never saved.
- **Level:** Pro, with the free 7-day preview (`realizedPnlDays` 7 / 7 / 90, shown on the Pro page). The server
  refuses longer periods for free plans (`status: locked`).
- **Files:**
  - `lib/portfolio/realized.ts`: the method, pure.
  - `server/services/realized-pnl.ts`
  - `chains/evm/wallet-transfers.ts` (adapter `getWalletTransfers`)
  - route `POST /api/v1/address/{address}/realized`
  - `modules/tools/portfolio/realized.tsx`
  - messages `utilities.realizedPnl` and `pro.rows.realizedPnlDays` in all 7 languages.
- **Tests:**
  - unit `tests/unit/realized-pnl.test.ts` with fixed answers: buys, sells, opening holdings, gifts, own-wallet
    moves, unknown cost, possible sales, pending, combining, and the service with a fixed adapter.
  - Live `tests/unit/realized-pnl-live.test.ts` (LIVE=1) **was run on this PC and passed**: 7 real days for a busy
    BNB Chain wallet (61 tokens, opening balances, prices, 52 "may be sales").
  - Limit of the live check: that wallet made no swaps in those 7 days, so the swap calculation is checked by the
    fixed-answer tests only.
  - e2e `portfolio.spec.ts` adds the 7-day preview with fixed answers and the locked Pro periods.
- **Checks:**
  - typecheck, lint, unit tests (1,245 passed, 157 skipped) and build pass.
  - e2e portfolio, foundation, languages, pro, plan-limits and u5-tools pass. The live two-wallet portfolio test
    failed once in one run (a real wallet didn't finish reading) and passed on the next run.
  - CSS 84,478 bytes.

## Phase 3 step 6a: Buy prices from a CSV file (F-102, F-240, Free) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:** imports buy prices from an exchange's trade export (Binance, Coinbase, Kraken, OKX, Bybit and
  the like) or the visitor's own sheet (`asset, side, amount, price`, optional `fee`, `date`). Columns are found by
  their header names; semicolon files with decimal commas work too.
  - **Profit Calculator:** "Import buys from a CSV file" fills the buys and the buy fees for one coin (chosen when
    the file has several). More than 10 buys are combined into one row at their average price (the same cost).
    Sells in the file are counted and named, not used.
  - **Portfolio:** a new "Your buy prices" panel keeps each coin's average buy price, amount bought, cost and number
    of buys and sells in this browser (`crypy.portfolio.buyPrices`). The holdings table gains a "vs. your buy"
    column: today's price against the average buy, in % and in USD on the amount held now. Only the chain's own
    coins and CRYPY's checked list of well-known tokens are matched, by symbol, so a look-alike token never
    borrows a real coin's buy price.
- **Honesty rules:** only trades priced in US dollars or a dollar stablecoin are used. Every other kind of row is
  counted and named in the result: other currencies, deposits and sends, unreadable rows, and fees paid in another
  coin. Fees paid in the coin itself are valued at the trade price. The page says the figures are an estimate, not
  tax advice. A file that holds a recovery phrase, or names a private key, is refused unread.
- **API cost:** none. The file is read in the browser; nothing is uploaded and nothing is looked up. The e2e tests
  check that no request is sent.
- **Level:** Free (per the plan).
- **Files:**
  - `lib/portfolio/buy-import.ts`: CSV reading, column detection, pairs, summaries and saved prices.
  - `modules/tools/shared/buy-file.tsx`
  - `profit-calculator/csv-import.tsx`
  - `portfolio/buy-prices.tsx`
  - messages `utilities.buyImport` in all 7 languages.
- **Tests:**
  - unit `tests/unit/buy-import.test.ts`: Binance, Coinbase and Kraken exports, a semicolon sheet, errors and
    secrets, combined rows, saved prices, and the comparison with today's price.
  - e2e `u5-tools.spec.ts`: a profit-calculator import.
  - e2e `portfolio.spec.ts`: buy prices with fixed answers.
- **Checks:**
  - typecheck, lint, unit tests (1,238 passed, 156 skipped) and build pass.
  - e2e portfolio and u5-tools: 30 passed. Foundation and languages passed in the run before. In that run, one live
    test (two real wallets, desktop) did not finish reading; it passed on the next run.
  - CSS 84,478 bytes, unchanged: a new negative-margin class that pushed it over the budget was replaced (class names are not quoted here: Tailwind scans Markdown too).

## Phase 3 step 5: Portfolio history (F-095, Pro with a free 7-day preview) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:** a new "Portfolio history" panel on the Portfolio tool. One click reads the saved wallets' value at
  the close of each past day: 7 days (free preview), 30 days and a year (53 weekly points) on Pro. It shows the latest
  value, the change over the period, a line chart, each network's part and the largest tokens. Balances are read, not
  replayed: one multicall per wallet, network and day at that day's last block on the old-state node, for the tokens
  held now plus tokens moved during the period (Alchemy transfer index, one page each way, so sold tokens count on the
  days they were held). Each day is valued with foundation A's closing prices; tokens without a reliable price that
  day are counted as "unpriced", never guessed. Days still waiting for prices are asked again a few times.
- **API cost per wallet and network, the first time:** 7 days ≈ 240 CU (transfer pages) + 180 CU (7 multicalls);
  30 days ≈ 240 + 780 CU; a year ≈ 240 + 1,400 CU. Prices and day blocks are shared and saved once. Answers are kept in
  memory for 15 minutes; wallet addresses are never saved. Rate-limited with the Portfolio limiter, run through the
  heavy-work queue.
- **Level:** Pro, with the free 7-day preview (`portfolioHistoryDays` 7 / 7 / 365, shown on the Pro page). Longer
  periods show a "Pro" link for free plans; the server also refuses them (`status: locked`).
- **Files:** `lib/portfolio/history.ts`, `server/services/portfolio-history.ts`, `chains/evm/balance-history.ts`
  (adapter `getBalancesAtBlock`, `getTokensMovedSince`), route `POST /api/v1/address/{address}/history`,
  `modules/tools/portfolio/history.tsx`; messages `utilities.portfolioHistory` and `pro.rows.portfolioHistoryDays` in
  all 7 languages.
- **Tests:** unit `tests/unit/portfolio-history.test.ts` with fixed answers (days, valuing a day, adding series, one
  wallet with a sold token, cache). Live `tests/unit/portfolio-history-live.test.ts` (LIVE=1) **was run on this PC and
  passed**: 7 real days for a busy BNB Chain wallet. e2e `portfolio.spec.ts` adds the 7-day preview with fixed answers
  and the locked Pro periods.
- **Checks:** typecheck, lint, unit tests (1,228 passed, 156 skipped) and build pass; e2e portfolio, foundation,
  languages, pro and plan-limits: 88 passed. CSS 84,478 bytes (budget 82 KB rounded, unchanged by this step's few
  classes).

## Phase 3 foundation A: Daily price history (own archive reads) 2026-12-07 (branch `next-features`, local, not pushed)

Owner 14:18 (via the project assistant): own archive reads only, no DefiLlama.

- **What it is:** each token's USD closing price per UTC day, worked out once by CRYPY's own DEX-pool price method at
  the last block of the day, saved in two new tables (`daily_prices`, `day_blocks`; migration `0018_daily_prices`)
  and shared by everyone. "No reliable price" (no pool deep enough, or before the chain existed) is saved too, so it
  is never read again. No third-party price service. The service is `server/services/daily-prices.ts`; the chain
  part is behind the adapter (`getDayCloseBlock`, `getPricesAtBlock`, EVM in `chains/evm/daily-prices.ts`).
- **Cost of one new day on a network:** finding the day's last block (block headers on the node rotation, once per
  network and day, saved) and two multicalls at that block on the old-state node (Alchemy's archive when configured,
  about 52 CU, whatever the number of tokens). At most 14 new days per call, newest first; the rest are returned as
  "pending". Requests for the same day share one read. Without an old-state node the service says so (`archive:
false`) instead of guessing.
- **Level:** no page of its own; it feeds Portfolio history (step 5) and realized profit and loss (step 6).
- **Tests:** unit `tests/unit/daily-prices.test.ts` with fixed answers (days, read once, newest first, limit, saved
  "no price", new tokens only, no archive). Live `tests/unit/daily-prices-live.test.ts` (LIVE=1 with the key from
  .env.local) **was run on this PC and passed**: 2026-12-04 on BNB Chain closed at block 137,471,266 (checked against
  the next block's time), with BNB and CAKE priced from PancakeSwap at that block.
- **Checks:** typecheck, lint, unit tests (1,223 passed) and build pass; e2e foundation and languages: 58 passed.

## Phase 3 step 4c: Large-transfer alert (F-126, Pro) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:** on a watched token, a new Watchlist choice "Large transfer": an alert (Telegram, browser, history)
  when one transfer moves at least 0.1%, 0.5%, 1%, 2% or 5% of the supply (default 1%). The alert says who sent and
  received it, with names only from CRYPY's own lists; a move into an exchange wallet is a warning, otherwise info,
  and the text says it "isn't proof". Mints and burns are left to the mint alert. At most 5 alerts per token per round.
- **How it is checked:** each checker round, one `eth_getLogs` per network for the Transfer events of every watched
  token with the alert on (contract-address filter, free providers, not Alchemy), with its own cursor and adaptive
  step, so the wallet searches are unchanged. Supplies come from one multicall for the tokens that moved. First round
  starts from now; nothing older is alerted.
- **API cost:** one log search per network per round while anyone has the alert on (none otherwise), plus a multicall
  when a watched token moved. Free providers only.
- **Level: Pro only**, at most 10 tokens per account (new plan limit `largeTransferAlerts`: 0 / 0 / 10, on the Pro
  page). Turning it on without Pro is refused (403), above the limit refused (409), with a clear message; asking for it
  when adding an item saves it switched off. Items keep the choice when Pro ends, but the checker skips them until
  Pro again. Free accounts see the choice with a "See Pro" link instead of a switch.
- **Texts:** 7 languages (Watchlist, alert messages, Pro page row). No new CSS.
- **Tests:** unit `tests/unit/large-transfer-alerts.test.ts` (share rule, alert text and severity, who is watched, a
  checker round with fixed answers: only the watched token is searched, the cursor moves) and
  `tests/unit/watchlist.test.ts` (Pro only, the 10-token limit, thresholds). e2e watchlist checks the free view.
- **Checks:** typecheck, lint, unit tests (1,219 passed) and build pass; e2e watchlist, foundation, languages,
  plan-limits, browser-alerts (78 passed) and pro (12 passed).

## Phase 3 step 4b: Large transfers on the token page (F-125) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:** the token page's Market tab lists the largest of the token's newest transfers: amount, share of
  supply, US dollar value at today's price (said so), date, a transaction link, and both sides labelled from CRYPY's
  own lists (pool, lock contract, exchange wallet, known contract, burn address, the token itself) or "Unknown wallet".
  Mints and burns are left to the mints card. Text says a big move to an exchange "can come before a sale, but it
  isn't proof".
- **Data and API cost:** Alchemy's transfer index, newest first, 1,000 a page: free plans 1 page (120 CU), Pro 3 pages
  (360 CU); pool labels need a few `eth_call`s on free nodes; the price comes from the existing 5-minute quote cache.
  Cached 5 minutes per token and page count, and run through the heavy-work queue. Without Alchemy: the last 1,000
  blocks' Transfer events from free nodes (at most 5,000 events), said on the card.
- **Level (Free, limited):** visitors and free accounts see the 5 largest of the newest 1,000 with a Pro note; Pro sees
  the 20 largest of the newest 3,000. New plan limit `largeTransfers` (5 / 5 / 20), shown on the Pro page.
- **Refactor:** the address labels used by Holder Snapshot moved to `server/chains/evm/security/address-labels.ts`
  so both features use the same rules.
- **Texts:** 7 languages. CSS 84,445 bytes (+80; 82 KB rounded, within budget).
- **Tests:** unit `tests/unit/large-transfers.test.ts` (untrusted rows, ranking, pages, dollar values); live e2e in
  `token-market.spec.ts` for Pro (up to 20, labels, transaction links, no Pro note) and visitors (at most 5, Pro note).
- **Checks:** typecheck, lint, unit tests (1,213 passed) and build pass; e2e token-market, foundation, languages and
  plan-limits pass (token-market 8 passed after a fix to tiny shares showing as 0%).

## Phase 3 step 4a: Whale list (F-127) 2026-12-07 (branch `next-features`, local, not pushed)

- **What it does:** on the token page's Top holders card and in Holder Snapshot, unlabelled wallets holding 1% or more
  of the supply are marked "Whale (unknown wallet)", with a line saying how many there are and how much they hold
  together. Exchanges, pools, lock contracts, burn addresses, the token itself and known contracts are labelled and
  never counted; contracts aren't either. A big unknown wallet is "only big, not good or bad", never named.
- **API cost: none.** Uses the rows the snapshot already read.
- **Level: Free** (labels on data already shown; the lists themselves keep their own limits).
- **Texts:** 7 languages. No new CSS classes (84,365 bytes, unchanged).
- **Tests:** unit `tests/unit/top-holders.test.ts` (whale rule, totals); e2e token-security and holder-snapshot check
  the whale line.
- **Checks:** typecheck, lint, unit tests (1,207 passed) and build pass; e2e holder-snapshot, token-security,
  foundation and languages: 78 passed.

## Phase 3 step 3: Counterparties and contract usage (F-013, F-012) 2026-12-07 (branch `next-features`, local, not pushed)

- **Who this wallet deals with (F-013):** on the Activity tab, the addresses it sent to or received from most, counted
  by transactions on each side, with the newest date. Exchanges and scam-listed addresses get a label from CRYPY's
  own lists. Self-transfers, zero amounts and spam tokens are left out.
- **Apps and contracts used (F-012):** the known contracts among them (routers, wrapped coins and others CRYPY knows
  by name), most used first.
- **API cost: none extra.** Worked out from the transfers the tab already loaded, with CRYPY's own lists.
- **Level (Free, limited):** free plans see the top 3 of each from the newest 20 transfers, with a Pro note; Pro sees
  up to 20 of each from the whole first page. Marked "From recent activity"; an unknown address is "simply unknown, not
  good or bad". Step 2 (.bnb names) was skipped: SPACE ID publishes no .bnb contract addresses to check on-chain.
- **Texts:** 7 languages. No new CSS classes (84,365 bytes, unchanged).
- **Tests:** unit `tests/unit/counterparties.test.ts`; the live Activity e2e checks the card when it appears. Checked
  by hand on a live BNB Chain wallet: three counterparties listed with counts and dates, the Pro note shown.
- **Checks:** typecheck, lint, unit tests (1,205 passed) and build pass; e2e activity, foundation and languages: 64
  passed.

## Phase 3 step 1: Holder charts (F-066, F-067) 2026-12-07 (branch `next-features`, local, not pushed)

Owner 13:53: "Lets go forward"; steps 1–4 of docs/PHASE-3-PLAN.md, in order.

- **How the supply is spread (F-066):** under a finished Holder Snapshot, holders grouped by the share each one holds
  (1% or more, 0.1–1%, 0.01–0.1%, 0.001–0.01%, under 0.001%), with each group's count and share of the supply.
- **Holders over time (F-067):** the holder count at the end of each day with transfers, from the same replay of the
  token's transfer history (at most 180 points, thinned evenly). The page says it comes from the transfer history.
- **API cost: none extra.** The replay already read every transfer; the transfers are now asked for with their block
  time (`withMetadata`), still one call per 1,000 transfers.
- **Level:** the headline numbers (holders, top 10, top 50) stay free; the charts come with the full list (Pro, or the
  snapshot unlocked with credits). Locked: a Pro link in its place, no chart data sent.
- **Texts:** 7 languages. No new CSS classes (84,365 bytes, unchanged).
- **Tests:** unit `tests/unit/holder-charts.test.ts` (groups, unknown supply, day-end counts equal to the plain replay,
  thinning, day parsing); e2e Holder Snapshot spec checks the locked link and the charts after unlocking.
- **Checks:** typecheck, lint, unit tests (1,203 passed) and build pass; e2e holder-snapshot, foundation and languages:
  64 passed.

## Phase 3 plan written 2026-12-07 (plan only, nothing built)

- `docs/PHASE-3-PLAN.md`: the bigger data features (holder charts, .bnb names, counterparties, large transfers and
  whales, portfolio history, realized profit and loss, more pool designs, Token Market Stage 2 and its indexer, opBNB,
  more lockers), each with what it does, usefulness, level, data source and cost, effort and risks; two shared
  foundations (daily price history, indexer); the recommended order and the owner's decisions.

## Token Creator and Lock launch polish 2026-12-07 (branch `next-features`, local, not pushed)

- **Share cards (link previews).**
  - A created token's result page and a lock's page now have their own preview image on X and Telegram (the F-237 card design).
  - Token card: type (standard, or tax with trading open or not), supply, owner (or "Renounced"), Sourcify match, the reading's date.
  - Lock card: still locked, share of supply, unlock date, and status ("Locked until …", "Unlocking now", "Unlocked", "Lock ended").
  - Test networks say so on the card. Never a verdict: the footer says CRYPY never calls a token safe.
  - Checked with real BNB Chain Testnet data (lock #1, CRYPY/WBNB LP; the SUN tax token).
- **One launch switch.** Adding the BNB Chain addresses to `tokenCreatorDeployments` now also:
  - publishes the prepared Learn guide "How to create a token" in 7 languages (hub, sitemap, `/learn/create-a-token`);
  - lists it under "Learn more" on the Token Creator, Token Lock and Liquidity Manager pages;
  - indexes the three tool pages and the beginner guide, and adds them to the sitemap.
  - Until then those pages stay noindex and out of the sitemap, and the guide answers 404.
- **SEO.**
  - The beginner guide has a description and language alternates.
  - The structured data of the Token Creator and Token Lock lists their fees (BNB and ETH) instead of "free".
- **API cost: Free.** One card is one saved row or receipt plus one multicall, cached 5 minutes, rate-limited like the other share cards. No paid source.
- **Tests.**
  - Unit: card texts (no "safe", Sourcify-only "verified", test-network note), the launch switch both ways, prepared-guide dates and tools.
  - e2e: `tests/e2e/launch-polish.spec.ts` (preview tags, API input checks, noindex and sitemap, fees in the structured data).
- **Checks:**
  - typecheck, lint and build pass; unit tests: 1,197 passed.
  - e2e for launch-polish, foundation, SEO, Learn, share card, token-creator and token-lock: all passed.
  - CSS unchanged at 84,365 bytes. The budget test rounds it to 82 KB, exactly at the 82 KB budget: no room is left for new CSS classes.

## Liquidity Manager: Remove liquidity and My pools (TC-3 part 2) 2026-12-07 (branch `next-features`, local, not pushed)

- **Release check first.**
  - Full e2e: 587 passed, 0 failed.
  - Security review of the branch (Add Liquidity transactions, deploy script). Two fixes:
    - token symbols read by the Add Liquidity panel now go through `sanitizeTokenText`;
    - "Lock this liquidity" now fills in the LP amount just received (`&amount=`, a plain decimal checked by the lock page).
  - No other findings. A small leftover router allowance remains possible when the pool price moves within the slippage (official router only).
- **Placement.** `/tools/add-liquidity` is now the "Liquidity Manager", with tabs Add, Remove and My pools in the link (`?tab=`). The tool keeps its id and route, so the Token Creator links keep working.
- **Remove.**
  - Network, token, exchange and pair coin, as in Add.
  - Shows the LP balance, the pool share, what the LP stands for, and the LP kept in the wallet's CRYPY locks (with a link to them).
  - Amounts: 25/50/75%/Max or an exact amount. Slippage 0.5/1/2%. 20-minute deadline.
  - Exact LP approval, then `removeLiquidityETH`, or `removeLiquidity` for stablecoins.
  - Tokens with transfer rules use `removeLiquidityETHSupportingFeeOnTransferTokens`. If the plain form fails on the token's transfer, the page switches to it automatically.
  - Every transaction is tested with eth_call before the wallet opens. The result shows what the pool paid (Burn event).
  - Warnings: transfer fee, trading not open.
- **My pools.**
  - Positions of the connected wallet, or of any pasted address (read-only, no Remove or Lock buttons).
  - Covers the tokens it created with CRYPY (at most 10) plus one looked-up token or pool (LP) address.
  - Shows LP in the wallet, LP in CRYPY's lock, the share and what it stands for.
  - Buttons: Add more, Remove, Lock.
  - A full list of every pool a wallet holds would need an indexer; the page says so.
- **API cost: Free.** Remove reads through the wallet's network (2–4 multicalls). My pools: 3–5 RPC multicalls per request, rate-limited like the Token Creator. No paid source.
- **Texts:** 7 languages, with "?" help on the amount and the lookup.
- **Tests:**
  - Unit: `tests/unit/remove-liquidity.test.ts` (9 tests); the approvals test lists the new runner (2 sends, exact approval).
  - Fork: `pnpm test:fork` (14 passed) against the real PancakeSwap v2 and Uniswap v2 routers. Partial removal pays exactly as predicted; minimums not met remove nothing; the fee form removes the rest; a 3% fee-on-transfer token fails the plain form as "transfer-failed" and works with the fee form.
  - e2e: tabs, links, the API's input checks, and the lock amount prefill.
- **Checks:** typecheck, lint, unit tests (1,192 passed) and build all pass. e2e for add-liquidity, token-creator, token-lock, foundation and layout: 70 passed. CSS unchanged at 84,365 bytes.

## Mainnet launch prep 2026-12-07 (docs, script and config only; nothing deployed; local, not pushed)

- Owner's choice: one plain wallet, `0xEa59C9588E41ab0A654AA26d6849388fB597e7bb`, does four jobs.
  - It is the same wallet as the Pro payment receiver (`TREASURY_ADDRESS` in `src/config/payments.ts`, a code constant, not an env variable).
  - It is the fee treasury, the guardian, and the timelock's only proposer and executor.
- Checked:
  - The EIP-55 checksum is valid.
  - There is no contract code on BNB Chain or Ethereum, so it is a plain wallet.
- Deploy script (`contracts/token-creator/script/DeployCrypyFactories.s.sol`; contracts `src/` unchanged):
  - The Safe check stays the default.
  - `ALLOW_EOA_TREASURY=1` allows a plain wallet on mainnets and prints five WARNING lines.
  - Zero addresses are always refused.
  - `run()` now reads the env and calls `deploy(...)`, which tests call directly. Tests share one process environment and run in parallel.
  - Tests: 3 new Foundry tests. `forge test`: 196 passed.
- Site config: `TOKEN_CREATOR_MAINNET_CONTROLLER` in `src/config/token-creator.ts`, equal to `TREASURY_ADDRESS`. 2 unit tests.
- `contracts/token-creator/MAINNET-LAUNCH.md` is rewritten as exact BNB Chain steps:
  - the values, a dry run, the gas estimate, the deploy command and `cast` checks;
  - the site switch: filling the `bsc` row makes the tools live on their own;
  - the `.env.local` values, emergencies, and a later move to a Safe.
- No hardware wallet (owner, 2026-12-07). MAINNET-LAUNCH.md now deploys from a fresh, single-use deployer:
  - created with `cast wallet new crypy-bsc-deployer --eoa`, straight into an encrypted keystore, so the key is never shown or typed;
  - funded with 0.01 BNB from 0xEa59…;
  - dry run, then deploy, both with `--account crypy-bsc-deployer`;
  - `cast` checks that the deployer holds no timelock role;
  - the leftover BNB is sent back to 0xEa59…, and the deployer is abandoned.
- Gas estimate: a dry run against BNB Chain on 2026-12-07 (simulation only, nothing sent) estimated 18.4M gas (forge estimate, with its 30% margin), about 0.00092 BNB at 0.05 gwei.
- Checks: typecheck, lint and unit tests (1,183 passed) all pass. The build passes. e2e for token-creator, token-lock, add-liquidity and foundation: 48 passed.

## Public test-network mode 2026-12-07 (owner: open on test networks now, main networks tonight; local, not pushed)

- **Switch:** the existing server setting `TOKEN_CREATOR_TESTNETS=on` (in `/opt/crypy/app/.env.local`). No new flag:
  it is safe in production (test networks are read through their own public nodes, never reach other tools, and every
  page says test coins have no value).
- **Tool status from the deployments:** `tcToolStatus()` (config/token-creator.ts) makes the Token Creator / Add
  Liquidity and the Token Lock "testnet" while only test networks have CRYPY's contracts and "live" as soon as a main
  network address is added: opening BNB Chain tonight is the addresses only. A "testnet" tool is open, shows "Open on
  test networks" on its page and a "Testnet" tag in the menu; main networks show "Coming soon" and can't be picked;
  the forms start on BNB Chain Testnet. Test networks stay available next to the main ones while the setting is on.
- **Fixed for production:** the CSP allowed the test networks' nodes only when the setting was on _at build time_
  (GitHub's build doesn't have it), and the Add Liquidity page decided the same at build time; both now work with
  the server's setting at run time.
- **Crawlers:** the tool landing pages stay indexable (they describe the tool and say it's on test networks); the
  create, lock, result and "My" pages stay noindex and show crawlers a short notice instead of reading networks.
- **Tests:** `token-creator-public-testnets.test.ts` (4), CSP test updated; e2e (port 3200, build made without the
  setting and served with it, as on the server): token-creator, token-lock, add-liquidity, layout, foundation pass.

## Lock page and sidebar fixes 2026-12-07 (owner's BSC testnet test of lock #2; local, not pushed)

Checks: typecheck, lint, 1,177 unit tests, build (into `.next-a`), e2e on port 3200: 572 passed, 35 skipped; the
first run's 13 failures (CSS 83 KB over the 82 KB budget; sidebar fit at 1440×900) fixed and those two files re-run:
46 passed.

- "Other locks for this token" (lock page) and "Locks on this token" (token page): each column has its own spacing,
  the amount shows its unit (e.g. Cake-LP) and is right-aligned; on phones the status moves under the date so the
  table fits. The history table got the same spacing.
- Desktop sidebar: the list already scrolled above the fixed Collapse footer, but its scrollbar was invisible until
  hovered, so a row running under the footer looked like an overlap. The thin scrollbar now stays visible. (The round
  "N" button over "Collapse" in the owner's screenshot is Next.js's own dev-mode indicator; it isn't on crypy.org.)
- Unlock chart: checked that a gradual lock whose unlocking starts later stays flat at 0% until the start date (unit
  test against the contract's rule); an axis starting after the unlock began now starts at the share already unlocked.

## Live on crypy.org 2026-12-07

- The owner pushed `token-creator` and `next-features`, fast-forwarded `main` to 8764188 and ran `update.sh`
  (GitHub's build, no gap). Migrations 0014–0017 ran on start. VAPID keys set on the server; the owner's browser
  notification test worked. Rollback point: 57df994. Token Creator and Token Lock pages are public but stay off
  (no main-network contracts; test networks off).

## Roadmap batches 2A and 2B 2026-12-07 (branch `next-features`, pushed and live 2026-12-07)

From the published roadmap "CRYPY — Full roadmap: now, next and later". One commit each.

- **X-15 Permit2 approvals explained (16423d9).** An approval to Uniswap's Permit2 (or a spender's allowance under
  Permit2) gets a short note under the spender saying what Permit2 is and that revoking it stops every app using it.
  API-cost: none: Free.
- **F-158 "All NFTs" approvals explained (3f6de4c).** setApprovalForAll rows get a note that the spender can move
  every NFT of that collection, now and later. API-cost: none: Free.
- **F-174 Timelock inspector (2cfacb1).** On the address page of an OpenZeppelin TimelockController or a
  Compound-style Timelock: kind, minimum delay, grace period, and up to 20 operations scheduled in recent blocks, each
  with its state read from the contract (waiting with the time it becomes ready, ready, executed, cancelled, expired),
  sensitive functions (upgrade, ownership, roles, delay) marked as heuristic. Limit: free nodes keep events of recent
  blocks only (about 10,000–20,000 blocks when checked: about 1–3 days on Ethereum, a few hours on BSC); the card says how far
  back it searched. A full history needs a log index (Etherscan, decision pending). API-cost: one multicall for any
  contract; for a timelock up to 5 log reads, a block read and one multicall, cached 10 minutes: Free, limited.
- **F-073 Compare two deployed contracts (17cc25e).** The Bytecode Comparer loads both sides from an address and
  network and shows a settings table (code size, owner, proxy implementation and admin, Sourcify status and name,
  same/different). API-cost: about 4 reads and a Sourcify check per side, rate-limited: Free.
- **F-235 Balances as CSV (f033eb8).** The address page's balances can be downloaded as a spreadsheet-safe CSV (Pro;
  visitors see the locked Pro button). API-cost: none (data already on the page): Pro.
- **X-05 Profit and loss calculator: skipped, already built** as the Profit Calculator (average cost, profit or loss,
  break-even after fees).
- **X-04 Contract address predictor (45be786).** New tool: the address a CREATE (deployer + nonce) or CREATE2
  (factory + salt + init code or its hash) deployment will get, worked out in the browser; tested with the EIP-1014
  examples. API-cost: none: Free.
- **F-283 Favourite and recent tools (124cbb9).** A star on every tool page; favourites and the last tools used are
  listed on /tools, kept only in this browser. API-cost: none: Free.
- **F-103 Portfolio backup and restore (4cd72f2).** The Portfolio's wallets, labels and settings can be saved to a
  file and restored (checked, 256 KB max, public addresses only). API-cost: none: Free.
- **F-090 Manual entries (478d6c7).** Exchange or other off-chain balances can be added by hand (up to 30), always
  labelled "entered by you" and shown in a separate total that never changes the on-chain total; text that looks like
  a key or recovery phrase is refused. API-cost: none: Free.
- **F-213 Address QR reader (71937a6).** "Scan QR" in the home search reads a wallet address from the camera (in the
  browser, nothing uploaded; EIP-681 and `chain:` prefixes understood), loaded only when opened. API-cost: none: Free.
- **F-047 skipped:** waits on the Etherscan terms decision.
- **CSS budget:** after this batch the shared CSS file measured 83 KB; brought back to 82 KB by reusing existing
  classes (overlay, grid columns), no budget raise.
- **Checks (2026-12-07, after batches 2A and 2B):** typecheck, lint, 1,161 unit tests (154 skipped) and the build
  pass. Full browser run: 582 passed, 35 skipped, 3 failed; two were older tests clicking "the" search button, which
  now finds two (Scan QR was added), fixed by naming the button; the third (mobile watchlist sign-in) passed on
  rerun. The rerun of both files: 21 passed, 3 skipped, 0 failed.

## Approved gaps 2026-12-07, round 2 (branch `next-features`, local only; nothing pushed or deployed)

- **Contract age (CRYPY's own data).** `server/chains/evm/contract-age.ts` finds when a contract was created by
  halving the block range with eth_getCode on a node that keeps old state (25–30 reads), then that block's time;
  kept a week once found. Used by: Approvals (the "New contract" reason now also works when GoPlus has no creation
  date: up to 3 unknown spenders per check, in parallel with the source checks, so no extra waiting), the risky
  contacts check (below), and Token Security's "Who created this token" card, which now shows the token's age and a
  heuristic note when it is under 7 days old. API-cost: medium per contract, capped and cached: Free, limited. Without
  a node that keeps old state the age is simply unknown (nothing is guessed). Unit tests with a stand-in node; the
  token browser test checks CAKE's age line.

- **Unverified or very new contracts in the risky contacts check (F-049 follow-up).** The Activity tab now also checks
  the contracts the wallet sent to (newest first, from the transfers loaded on the page; known names, list matches and
  pools of known exchanges left out): code not published on Sourcify, or created less than 30 days before the latest
  transfer to it (CRYPY's own contract age). Findings stream in under the list check with the heuristic label; with
  none, one line says so and that this doesn't mean safe. Through the chain adapter (`getContactContracts`), cached a
  day. API-cost: one type read, one multicall, up to 5 Sourcify checks and 5 age searches per network per page,
  cached: Free, limited. Tried live on vitalik.eth's Ethereum activity (none found among the contracts checked).
  Unit tests for picking and judging; the activity browser test checks the result line when it appears.

- **Bridge destinations (F-034 part 2 "not yet").** The transaction page now says where bridged funds go, from free
  and reliable sources only: the bridge's own deposit event, read from the receipt (Across `FundsDeposited`:
  destination chain id and recipient; OP Stack `ETHBridgeInitiated` / `ERC20BridgeInitiated` on the Base and OP
  Mainnet bridges: recipient), used only when the listed bridge emitted it for this sender; otherwise a rollup's own
  bridge that has one destination (Arbitrum, Optimism, Base, Polygon, Linea bridges on Ethereum). It says whether the
  recipient is the same wallet, and still that arrival isn't checked. Event signatures were checked against live
  Ethereum logs. Not covered: Stargate (destination in LayerZero ids, not decoded), Arbitrum/Polygon/Linea recipients,
  and Across deposits made through other apps. API-cost: none (the receipt is already read): Free. Unit tests on two
  real saved transactions (Across → Arbitrum, Base bridge rETH); browser test on the Across one.
- **Telegram alerts and browser notifications in the person's site language.** Every alert text (about 70, in
  `alertMessages` of each language file) is now written in the watcher's language when the alert is found: the
  checker loads each account's language (`users.locale`, migration 0017, default English) and passes it to the alert
  builders (`lib/alerts/texts.ts`; amounts use the language's number format). Telegram messages, buttons, the summary
  after quiet hours, browser notifications and "Send test" follow it, and links open the site in that language. The
  bot answers in the linked account's language, or in a chat not linked yet in the Telegram app's language when CRYPY
  has it. The language is saved from the Watchlist page's own requests (connect Telegram, quiet hours, turn on
  browser notifications, send test), read from the page address the browser sends (Referer); "Download my data" and
  the FAQ mention it. Alerts already in the history keep the language they were written in. API-cost: none. Unit
  tests (Spanish and Russian alerts, buttons and links, page language, Telegram app language); the English texts are
  unchanged, so the existing alert tests pass as before.

- **Checks (2026-12-07, after round 2):** typecheck, lint, 1,129 unit tests (151 skipped) and the build pass. Full
  browser run: 564 passed, 36 skipped, 0 failed. The shared CSS file is at its 82 KB budget (a new class pushed it
  1 KB over; fixed by reusing an existing one, b32495c).

## Next features 2026-12-07 (branch `next-features` from `token-creator`, local only; nothing pushed or deployed)

- **Portfolio: one more network for free accounts.** The approved Free/Pro plan (2026-12-05) lets a signed-in free
  account add one network to Ethereum and BNB Chain; Portfolio now has that picker (kept in this browser). The
  server applies it only on a free account's plan (`portfolioChains` in `lib/plans/plans.ts`): Pro reads every
  network a wallet uses, visitors see how to get one more (sign in) and the Pro link, and a stored choice can't
  widen a visitor's scan. API-cost: one more network's balances per wallet, within the plan's approved allowance.
- **Safe multisig transactions (Pro).** Address pages of a Safe now list, for Pro, its transactions waiting for
  signatures (nonce still ahead of the Safe's own, with "2 of 3 signatures") and its latest executed ones (links to
  the transaction page), from Safe's own Transaction Service (api.safe.global). Owners, threshold and nonce are still
  read from the contract. Other plans see the locked Pro section. The service's answers are checked field by field
  (`lib/safe/transactions.ts`); method names only as plain identifiers. The Pro page now lists the row.
  API-cost: free service; without a key it allows 5,000 requests per 30 days per server, so one request per Safe and
  network, kept 2 minutes, with a daily budget (150 a day without a key, 2,000 with one) and a stop when the
  service's own remaining count runs low. `SAFE_API_KEY` (free, Safe's developer dashboard) is optional.
- **F-031: replaced or dropped pending transactions.** While a transaction page reads a transaction as pending, its
  sender and nonce are saved (saved results, kind `pending-tx`, 7 days; public data only). If the network later
  doesn't know the hash, the page no longer says only "not found": the sender's nonce, read from the chain, tells
  "replaced" (nonce moved past it: a speed-up, cancel or other transaction confirmed instead; it can never confirm)
  from "dropped" (nonce still unused: it left the waiting pool and may be sent again), with a link to the sender's
  activity. Never seen pending here: the normal "not found". API-cost: one nonce read, only on such pages (light,
  free). New adapter method `getNonce`. Tested with unit tests (verdict and the saved-results flow); a real
  replaced or dropped transaction can't be produced in browser tests.
- **X-06: vesting calculator** (`/tools/vesting-calculator`, Calculators). Amount, start date, cliff, total length
  and an optional part at the start; after the cliff the rest unlocks in monthly steps or in a straight line (the
  same rule as a gradual Token Lock). Shows the cliff end, the monthly amount, the full-unlock date, a month-by-month
  table with totals, and how much is unlocked on any date. Exact decimals, in the browser; nothing is sent.
  The Token Lock form links to it when "Gradual" is chosen, and the calculator links back to Token Lock.
  API-cost: none (Free). Unit tests for the maths, browser tests for the page and the link.
- **F-104: Pool lookup** (`/tools/pool-lookup`, Developer). A token's v2 pools with another token (default: the
  network's wrapped coin) on the exchanges of the Token Creator's list (`DEXES` in `lib/token-creator/onchain.ts`):
  PancakeSwap v2 (BNB Chain), Uniswap v2 and SushiSwap v2 (Ethereum), Uniswap v2 and Aerodrome volatile (Base),
  Uniswap v2 and Camelot v2 (Arbitrum), QuickSwap v2 and Uniswap v2 (Polygon). Each pool address is computed (CREATE2),
  so a pair with no pool yet still shows where its pool will be; a pool counts only when its `token0` matches the pair.
  Shows both reserves, the spot price and the LP supply, with links to the pool's address page and the token's
  Token Security page. Reader in `server/chains/evm/v2-pairs.ts`, API `GET /api/v1/pool-lookup`. Concentrated pools
  (v3/v4) are not covered here (the token page's Market tab lists them). API-cost: one multicall per lookup (4 + 3
  per exchange, at most 2 exchanges), cached a minute, behind the search rate limit: light, Free. Unit tests (reader
  with a stand-in multicall, prices); browser tests read USDT/WBNB on PancakeSwap v2 live, plus axe.
- **F-225: browser notifications for watchlist alerts** (opt-in, alongside Telegram). Watchlist → "Where alerts go"
  has a "Browser notifications" part: nothing is registered or asked until "Turn on in this browser"; the browser
  asks for permission, a small service worker (`public/push-sw.js`: shows notifications, opens CRYPY's own page on
  click, nothing else) is registered, and the subscription is saved (`push_subscriptions`, migration 0016; up to 10
  browsers per account; "Turn off" deletes it; "Send test"). Delivery (`server/alerts/deliver.ts`) sends to browsers
  and Telegram with the same quiet hours and free/Pro pacing; an alert counts as sent when one channel took it;
  ended subscriptions (404/410) are forgotten. Web Push is built on Node's crypto, no new package: RFC 8291
  encryption (checked against the RFC's own worked example) and RFC 8292 VAPID signing. The server posts only to the
  known push services (Google, Mozilla, Apple, Microsoft), never to another address. Privacy texts (account box,
  FAQ, privacy page) and "Download my data" now include the notification browsers. Needs `VAPID_PUBLIC_KEY` and
  `VAPID_PRIVATE_KEY` (made once with `node scripts/vapid-keys.mjs`); without them the option isn't shown.
  API-cost: none (push services are free). Level: Free, same pacing as Telegram. Tests: unit (RFC vector, VAPID,
  endpoint allowlist, delivery with the real in-memory database), browser (turn on/off with a stood-in push
  subscription, blocked permission, server refuses unknown push addresses). A real push service round trip can only
  be tried on a real server with keys (morning step).
- **Test fix:** the status page test looks inside the Tools region (a streamed copy can exist for a moment).
- **Test fix:** the watchlist test accepts either correct line under the count: "once an hour" (free plan) or "aren't
  being checked" (a server started with `CRYPY_WORKER=off`, as in the local `.env.local`). Before, it passed only when
  the alerts data arrived after the check.
- **Checks (2026-12-07, after all six items):** typecheck, lint, 1,109 unit tests (151 skipped) and the build pass.
  Full browser run: 558 passed, 36 skipped, 2 failed (both the watchlist test above, both screen sizes; fixed, and the
  watchlist spec then passed: 10 passed, 2 skipped).

- **Docs and Watchlist texts:** ARCHITECTURE §12zza and FEATURE_REGISTRY describe this branch. The Watchlist tool
  card and how-to (7 languages) now mention browser notifications, and the free allowance now says 1 watched
  item (it wrongly said 3; the code allows 1 free, 50 with Pro).
- **F-053 follow-up: current max-transaction and max-wallet values.** Token Security → Transfer restrictions now shows
  the value read from the token itself when a well-known public getter (`_maxTxAmount`, `maxTransactionAmount`,
  `maxWalletSize`, `maxWallet`…) is in its code: "at most X TOKEN per transaction (Y% of the supply)", or that it is
  set to the whole supply (no limit now; the owner may lower it). Labelled heuristic (the meaning comes from the
  getter's name). One extra multicall, only for tokens with such a getter, with the usual optional-read time limit:
  light, Free. Cooldown values and limits kept in private storage are still not read. Unit tests: getter detection
  (incl. a selector hidden in PUSH data), one multicall, failed or malformed answers dropped.

- **Final checks (2026-12-07, after the F-053 follow-up):** typecheck, lint, 1,115 unit tests (151 skipped) and the
  build pass. Full browser run: 559 passed, 36 skipped, 3 failed: the watchlist text test (it still expected the old
  "Alerts in Telegram with quiet hours"; updated) and, on the phone size only, the token star test (a streamed second
  copy of the token header for a moment; the test now waits for one). Those spec files then passed (48 passed), incl.
  the new live test reading SafeMoon v1's `_maxTxAmount`. The full run before the follow-up: 561 passed, 35 skipped,
  0 failed.

## Overnight queue 2026-12-06 (branch `token-creator`, local only; nothing pushed or deployed)

- **Reliability (402004d):** the saved-results browser tests failed in a full spec run because a balance reading kept
  in memory for a page's reload answered after the outage drill was set. The drill now drops kept readings older
  than the drill file; the tests wait for step 1's reading to finish and look at Ethereum's notice only (BNB Chain
  can be slow for real on free nodes). No test skipped. Unit tests: vitest `testTimeout` 20 s, `hookTimeout` 30 s,
  `maxWorkers` 50% (PGlite tests went past 5 s with every core busy); they pass while a build runs.
- **Docs (7871a31):** milestone table and ARCHITECTURE.md brought in line with the code (see the commit).
- **Internal transfers on BNB Chain, Base, Arbitrum: not built.** API-cost check, 2026-12-06: no free source for
  BNB Chain (Etherscan's free plan excludes it, Blockscout doesn't index it, Alchemy has no internal transfers
  there) or Base (Etherscan free excludes it; Blockscout lists Base for paid plans only). Arbitrum works with a free
  Blockscout key (100K credits a day, 40 per call: about 2,500 lookups a day), which the owner would have to create;
  it would be Pro only under the standing rule.
- **Developer-only notices removed (e6a483e):** no "Beta" badge, language chip or "translation not checked" notice,
  no lawyer-review notice on legal pages, no Beta/Coming-soon lists on the status page. Wave 1 languages stay
  `noindex` and are never auto-detected.
- **Accessibility and phones (8a467a9):** axe (WCAG 2.2 AA) now covers the 8 main tools and every Token Creator and
  Lock page in both themes; new 390 px test (no sideways scroll) on the same pages. Fixed: unnamed step buttons on
  the create page on phones; a low-contrast chip in the light theme.
- **Security self-review (no change needed):** pass endpoint (same origin, Pro only, wallet must match the session,
  limits per visitor and account, signer checked against the contract), the other six new APIs (strict address and
  hash checks, rate limits), CSP (test-network RPCs only when switched on), the signer key (validated, server only,
  never logged), page guards and `noindex` on result pages.
- **Speed (7fc81ea):** `scripts/perf/lab.mjs` measures pages as a phone with a 4× slower CPU and slow 4G, without
  downloading Lighthouse. Address 1.19 s LCP / 105 ms TBT / CLS 0 (estimated 99); transaction 1.10 s / 100 ms / 0
  (99); home 1.12 s / 76 ms / 0 (100); token 1.13 s / 91 ms / 0 (99). The 76–81 on record is Lighthouse's simulated
  model; a real Lighthouse or PageSpeed Insights run needs the owner (download, or the production site).
- **Learn guide prepared (df36777, 1333e5a):** "How to create a token safely, step by step" in all 7 site
  languages, hidden until launch (`src/content/learn/prepared/`; publishing steps in its `index.ts`).
- **Startup JavaScript (d2447a9):** the "your label" control loads after the page (same line drawn before and
  after, a click while loading opens the editor when ready). Startup scripts, gzip: address 229.2 → 212.1 KB,
  transaction 236.4 → 234.4 KB, token page unchanged.
- **Full-run fixes (7d251fa):** a full browser run opens more result pages than one visitor's daily allowance, so
  the daily parts of the page and lookup limits are off under the test-only `CRYPY_TEST_NO_DAILY_CAPS=1` (per-minute
  limits still apply); Terms description lengthened (SEO rule); status test scoped to the shown region.
- **Second full-run fixes:** the "Add your label" button says it isn't ready (aria-disabled, no visual change)
  until the page's scripts have attached, so an early tap is no longer swallowed silently; in test runs only, the
  test addresses (203.0.113.x, never real visitors) get 60 result pages a minute instead of 20 (unit-tested: a real
  address keeps 20 even with the switch set); the batch-revoke test skips with a reason when live data leaves one
  revoke untested (the batch correctly stays closed).
- **Branch review (wallet, server, UI of the Token Creator and Lock), fixes:**
  - "Source code verified" (trust strip, review step, result page) only with Sourcify's answer; before, the
    badge and the result page's line showed regardless.
  - No second creation or lock from a second click after success (the button stays off while the next page loads
    or a sent lock confirms).
  - A Pro discount is no longer missed when the plan loads after the review step's automatic check.
  - USDT-style tokens with a partial allowance: the lock's check tests the reset to 0 (what is sent first) instead
    of an approval the token refuses, which had kept Lock disabled for good.
  - Right after an approval, the lock's test call is retried a few times (a node may not have the block yet).
  - A transaction replaced in the wallet by a different one counts as not done (was "done" for owner actions).
  - A token that doesn't answer `decimals()` can't be locked through the form (it was assumed to have 18).
  - Token picker: switching network or wallet clears the old list and goes back to the lighter list.
  - Focus after a failed step goes to the error when the field isn't on screen; the two date fields of "make the
    lock longer" have their own names; a bad date can't break "My tokens".
- **Event readers:** the creation and lock readers keep a cursor per set of contracts, not per network, so a
  factory or lock contract added to a network already being read is read from its own deployment block (before,
  its earlier events would have been skipped). Existing test-network cursors start over once; saves are idempotent.
- **Left as is:** the lock summary shows the standard fee and a Pro discount applies on the click (the user never
  pays more than shown).
- **Blocked:** an end-to-end test of create → result → lock needs a deployed factory (the result page reads the
  creation from the chain); it can be written after the testnet deploy.

## Token Creator and Token Lock: TC-2 prepared — Base and Arbitrum (2026-12-06, branch `token-creator`, local only)

Nothing is deployed and nothing changes for visitors yet: a TC-2 network appears only once its addresses are in
`tokenCreatorDeployments`.

- **Networks:** Base and Arbitrum, plus the Base Sepolia, Arbitrum Sepolia and Polygon Amoy test networks (RPCs,
  explorers, faucets, the testnet helper, wallet config and CSP).
- **Exchanges:** each is checked on-chain (computed pool = the factory's getPair / getPool):
  - Base: Uniswap v2 and Aerodrome
  - Arbitrum: Uniswap v2 and Camelot v2
  - Polygon: QuickSwap v2 and Uniswap v2
  - Uniswap v3/v4 on Base and Arbitrum, shown as not lockable
  - **Aerodrome:** LP is lockable, but tax tokens are off there. The pool's fee transfer gets taxed; a fork test proves it.
- **Fees:** proposed, same as Ethereum (in ETH); owner to confirm. The deploy script refuses Base and Arbitrum mainnet
  until `tc2FeesApproved`.
- **Polygon is blocked by the contracts:** every fee is capped at 1 coin and 1 POL is ~$0.06. This is an owner
  decision: a contract change plus a new audit, or no Polygon.
- **Gas:** the 4 deploy transactions use 14.27M gas on Base and Arbitrum, about 0.00009 ETH and 0.0003 ETH that day.
  No Glamsterdam-style repricing on these networks or their test networks.
- **Tests:**
  - fork tests: 24 passed, 3 skipped, on 5 networks
  - forge test: 193 passed
  - unit tests: 1070 passed with 4 workers
- **Owner steps:** in MAINNET-LAUNCH.md section 10.
- **Uncertain:** the Aerodrome, Camelot and QuickSwap "add liquidity" pages are app pages that answer any path. Those
  links open the exchange's liquidity page and ask the user to paste the token address.

## Token Creator and Token Lock: mainnet launch prep (2026-12-06, branch `token-creator`, local only)

Nothing was deployed or sent. All of this is local, and the owner signs every mainnet step.

- **Fork tests** (`contracts/token-creator/test/fork/CrypyFork.t.sol`, run with `FOUNDRY_PROFILE=fork forge test`):
  9 passed, 1 skipped, on mainnet forks of BNB Chain and Ethereum. Each test deploys the real script and uses the real
  PancakeSwap v2, Uniswap v2 and SushiSwap v2 routers. Covered:
  - tax buys, sells and wallet sends
  - limits and cooldown
  - LP time and vesting locks
  - the guardian pause, on both factories and the lock
    The default `forge test` is unchanged: 191 passed.
- **Mainnet dry run** on forks: the script succeeds on chains 56 and 1. It needs about 18.4M gas with forge's margin, about
  0.0009 BNB / 0.0047 ETH at that day's prices. Glamsterdam (EIP-8037) makes Ethereum contract creation about 7x more
  gas, measured on Sepolia; the advice is to deploy on Ethereum before it goes live.
- **Static analysis:** the Slither re-run found nothing new. Aderyn and Mythril can't run on this Windows machine (no
  build, no C compiler); they are listed in the README to run on Linux/CI.
- **`contracts/token-creator/MAINNET-LAUNCH.md`:** the owner's step-by-step mainnet checklist. It covers:
  - Safes
  - hardware-wallet deploy
  - constructor values and fees
  - pass signer
  - dry run
  - Sourcify
  - read-only checks
  - site config and going live
  - Glamsterdam
  - rollback
- **Translations:** every new Token Creator / Lock / scanner / testnet-helper string is translated into es, pt-BR, ru, tr,
  vi and zh-CN. Only the beginner guide stays English (`messages/pending-translation.json`).
- Percent fields accept a decimal comma ("2,5"), for languages that write it that way.
- The "Tested and reviewed" section adds a line about the fork tests on the real exchanges.
- **Still open:**
  - the owner's audit report link (`TOKEN_CREATOR_AUDITS`), so no "Audited" badge yet
  - the Uniswap / PancakeSwap v2 add-liquidity links need a check in a browser
  - mainnet deploy by the owner

## Token Creator and Token Lock: testnet mode (2026-12-05, branch `token-creator`, local only)

The owner deployed the contracts to **BSC testnet** and **Sepolia**: same addresses on both networks.
The addresses, transaction hashes and checks are in `contracts/token-creator/README.md` ("Testnet
deployments"). The website can now run trials there:

- **Setting.** `TOKEN_CREATOR_TESTNETS=on|off` (server only, default `off`, listed in `.env.example`).
  When it is off, nothing changes for visitors: testnet pages show 404, the APIs refuse testnet
  chains, and the worker skips them (verification rounds only pick rows of networks in use).
- **Scope.** Test networks exist only in `src/config/token-creator.ts` (`TOKEN_CREATOR_TESTNETS`,
  `TcChainKey`). They are never added to `src/config/chains.ts`, so search, token pages, prices,
  portfolio, scanners and other tools never see them. Even with the setting on,
  `/token/bsc-testnet/…` stays 404.
- **Server.** New `src/server/token-creator/networks.ts`:
  - `tcChain`, `tcChainKeys`, `tcClient` / `tcLogsClient`, `tcChainName(s)`, `tcExplorerLink`.
  - Mainnets keep the metered provider rotation. Testnets use their free public RPCs outside the
    site's budgets.
  - Every Token Creator and Lock module, API and page now goes through these helpers.
- **Browser.**
  - The builders look up the contract by wallet chain id (`tcKeyByEvmId`). They still call only
    the configured addresses.
  - wagmi knows `bscTestnet` and `sepolia`, so the wallet can switch to them (or add them).
  - "Add to wallet" works for the testnets. Testnet pool addresses: PancakeSwap v2 testnet and
    Uniswap v2 Sepolia (computed pairs checked on-chain).
- **Pages.**
  - The create and lock forms list the testnets after the mainnets, with a "test networks are on"
    notice. Fees are read from the testnet contracts.
  - The result page and the lock page show a Testnet notice. Token links go to the testnet explorer.
  - The result page shows the template check (the scanner's "Made with CRYPY" test) in its
    verification box, because test tokens have no token page.
- **Checked:**
  - typecheck, lint, unit tests (1,027 passed; new `tests/unit/token-creator-testnets.test.ts`).
    The full suite with default workers had 2–4 different timeouts per run under load; every failing
    file passed alone, and the full suite passed with `--maxWorkers=4`.
  - build; e2e (token-creator, token-lock, foundation, layout, seo: 61 passed, 11 skipped).
  - A live read-only run with the setting on: the testnet fees were read from the chain, the lock
    form read WBNB testnet, and a deploy transaction was correctly reported as "not a Token Creator
    transaction". The same run with the setting off gave 404 and refusals.
- **Fix (same day, after the owner first tried it).** The create page said "The network couldn't be reached" on BNB Chain Testnet. The cause was the site's Content Security Policy: it lets the browser contact only listed RPC nodes, and the testnet nodes weren't listed, so the browser's first read (the factory fee) was refused.
  - `next.config.ts` now adds the testnet RPC hosts only when `TOKEN_CREATOR_TESTNETS=on`. `tests/unit/csp.test.ts` keeps that list in step with `src/config/token-creator.ts`.
  - The browser now tries every testnet RPC in turn. dRPC refused testnet calls, so it was replaced: BSC testnet uses publicnode and two bnbchain seed nodes; Sepolia uses publicnode, Tenderly and 1RPC.
  - The "test networks" notice no longer names the developer setting.
  - A real contract revert was already shown as its specific reason, not as "couldn't be reached".
- **First testnet token.** The owner created a tax token, "CRYPY.org", on BSC testnet
  (0x701a181dc607448D6a8c0c8aE45bdf9A9cA1b0bA). Template check: verified. Sourcify: exact match.
  The wallet dialog calls a testnet an "unsupported network", which is expected: testnets are not
  site chains.

### Create page, result page and Token Lock trust section (2026-12-05, local only)

- **Create page ("CreatePro" design, approved by the owner).**
  - Header with an icon, and a trust strip with only checkable facts: source verified on
    Sourcify (with link), OpenZeppelin v5, non-custodial. The audit badge and card appear only
    when `TOKEN_CREATOR_AUDITS` lists a real report.
  - Test network bar.
  - "Load example" and "Tax token example" only fill the form. The tax example leaves the tax
    wallet empty on purpose.
  - A "?" button with a longer explanation for each field.
  - Network cards with logos, a larger supply input with a readout, and a preview card with a
    "can never" box.
  - "How it works" and a compact trust line by the Create button.
  - A "Security and transparency" section: tests and review, rules CRYPY can't break, and the
    contract addresses per network. Each ✓ is Sourcify's answer, kept for 6 hours
    (`src/server/token-creator/transparency.ts`).
  - The Token Lock create page has the same strip and section.
- **Result page.**
  - Success hero: avatar, copyable address, Add to wallet, explorer and Share.
  - Token details card and a verification card with status chips (Sourcify links to its page
    once verified).
  - A numbered "Next steps" checklist with "?" help. Each tick is read from the chain:
    - pool marked;
    - pool has liquidity (`poolHasLiquidity`);
    - trading open;
    - owner gone.
  - Add liquidity links to the exchange's own page (`addLiquidityUrl`; PancakeSwap and Uniswap,
    testnets included).
  - "Lock the liquidity" opens the lock form prefilled with the pool's LP token
    (`/token-lock/new?chain=&token=`, checked like typed input).
- **Sourcify stayed "In progress" on the owner's machine.** Cause: `.env.local` has
  `CRYPY_WORKER=off`, so the job that submits new tokens never ran. Now the result page runs a due
  verification itself after the page is sent (`verifyIfDue` with `after()`). The retry waits still
  apply, so reloads send nothing extra. Checked live: the owner's token went from "In progress"
  to "Verified".
- **Wallet showed "Connect wallet" on the result page.** I couldn't reproduce this with a test
  wallet on BSC testnet: the session survived client navigation, a reload and opening the result
  page as the owner. Two weak spots were fixed:
  - Right after a page load, the bridge passed on wagmi's "disconnected" before reconnect began.
    This showed "Connect wallet" for a moment, and if the page changed in that moment it erased
    the saved-session flag, so the next page never reconnected. The bridge now waits for wagmi's
    answer (at most 5 s).
  - A returning user's wallet shows as reconnecting until then. The owner steps say
    "Reconnecting your wallet…" instead of asking to connect.

### Exchange choice after creating a token (2026-12-06, local only; roadmap TC-1)

- The result page asks "Where will people trade your token?" with exchange cards (`DEXES` in
  `lib/token-creator/onchain.ts`): BNB Chain: PancakeSwap v2 (recommended), PancakeSwap v3; Ethereum: Uniswap v2
  (recommended), SushiSwap v2, Uniswap v3/v4. Test networks keep their one v2 exchange. Each card says whether its
  liquidity can be locked in CRYPY. v3/v4 positions are NFTs: "can't be locked in CRYPY yet", and off for tax tokens
  (those pools refuse tokens that arrive short, so sells would fail).
- The steps follow the choice: tax tokens mark that exchange's pool (the server reads `isPool` for every v2 pool), "Add
  liquidity" opens that exchange (SushiSwap can't be opened with the token chosen, so the page says to paste it), the
  tick reads that pool's reserves, and the lock link carries that pool's LP token. The lock picker finds LP tokens
  from every v2 exchange.
- Checked: SushiSwap v2 factory and pool code hash on-chain (computed WETH/USDC and WETH/DAI pools match `getPair`) and
  Etherscan's factory label; PancakeSwap v3 add page opens with the token chosen. Not opened in a browser this time
  (needs the owner's approval of the site): Uniswap's create-position link without a version (format from Uniswap's
  own liquidity-planner skill) and the PancakeSwap v2 link (unchanged).
- Roadmap: TC-2 (Base, Arbitrum, Polygon, testnet first) and TC-3 (liquidity manager) added to DEVELOPMENT_ROADMAP.md,
  left uncommitted with the owner's own edits there.
- Checked: typecheck, lint, `pnpm test` (1061 passed / 151 skipped), build, e2e token-lock, token-creator, foundation
  and layout (60 passed, 8 skipped), plus the result page in a browser.

### Test network helper: switch network, test coins, faucets (2026-12-06, local only)

- Under the network cards of the Token Creator and Token Lock forms (`token-creator/network-helper.tsx`). On a test
  network: whether the wallet is on it, with a "Switch wallet to …" button (switch, or add it first: EIP-3326/3085 via
  `wallets/evm/wallet-add.ts`, on click only, nothing signed); the wallet's test-coin balance against this step's CRYPY
  fee plus room for gas; and faucet links when it isn't enough (new tab, "outside site, never pay or share your
  recovery phrase"). Once the wallet is on the network with enough coins it shrinks to one "Ready" line, and the balance
  is read again when the person comes back to the tab. On a main network: only a quiet switch line when the connected
  wallet is elsewhere.
- Faucets live in `config/token-creator.ts` (checked live 2026-12-06): BNB Chain's own faucet (needs a small BNB
  balance on BNB Chain, said up front) and QuickNode (listed by BNB Chain's docs); Google Cloud and Alchemy for
  Sepolia. Sepolia's coin is now called SepoliaETH, as wallets name it.
- New `GET /api/v1/token-creator/balance` (test networks only, free public nodes, rate limited): no API cost.
- Checked: typecheck, lint, `pnpm test` (1056 passed / 151 skipped), build, e2e token-lock, token-creator, foundation
  and layout (60 passed, 8 skipped), plus a browser run with a test wallet on both pages (real testnet balances).

### Network logo cards (2026-12-06, local only)

- The Token Lock form chooses its network with the same logo cards as the Token Creator (a shared radio-group
  component, `token-creator/network-cards.tsx`): real chain logos from `/public/chains`, test networks grouped with a
  "Testnet" tag, accent border when selected, one column on phones. No other Token Creator or Lock page had a network
  dropdown.
- Checked: typecheck, lint, `pnpm test` (1048 passed / 151 skipped), build, e2e token-lock, token-creator, foundation
  and layout specs (60 passed, 8 skipped).

### Token Lock: professional redesign (2026-12-05, local only)

- **Token picker** on the lock form: tabs "My CRYPY tokens" (tokens the wallet created with the Token Creator, and
  the v2 LP tokens it holds for them), "LP tokens", "My wallet" and "Paste". Each row: avatar, name, symbol, Token /
  LP chip, "Made with CRYPY", balance and "x% already locked with CRYPY"; a search box. Picking only fills the token
  field: the form checks it like a typed address. A link's `?token=` still opens on "Paste". Test networks work (their
  wallet list isn't available, which the picker says).
  - Server: `server/token-lock/candidates.ts` and `GET /api/v1/token-lock/candidates`. LP tokens are found by
    CREATE2 address arithmetic against the coin and the main stablecoins on the network's main v2 exchange (no
    index), then one multicall each for balances, names and totals locked.
  - API cost: Free. The wallet list is read only when the "LP tokens" or "My wallet" tab opens, through the address
    pages' cached balance service, and counts as one deep check of that wallet (the same daily allowance as its
    address page). Over the allowance the list says so and the other tabs keep working.
- **Create form**: quick unlock-date choices (3 and 6 months, 1 and 2 years) and "Load example", which fills only the
  schedule (6 months, then gradual for a year), never a token or an amount.
- **Lock page**: hero with a lock icon, title (token name or "PAIR LP"), large status chip, a live countdown (days,
  hours, minutes), "Copy link" and the explorer link; an unlock progress bar (withdrawn, unlocked and withdrawable,
  still locked); share of total supply (or of the LP supply); details with lock ID, the creating transaction and the
  lock contract's Sourcify tick (only with Sourcify's answer); "Check it yourself" with on-chain links (how to call
  getLock on the explorer); "Other locks for this token" with the total locked; a "?" on the owner actions.
- **My locks**: cards with icon, status, amount, progress bar, countdown and "View lock".
- Checked: typecheck, lint, i18n check passed; `pnpm test` 1048 passed / 151 skipped (3 new); `pnpm build`
  passed; e2e token-lock (picker and "Load example" added), token-creator, foundation (performance budget), layout and
  token-security specs: 72 passed, 8 skipped. No lock exists on a test network yet, so the lock page and My locks were
  checked visually with a temporary local sample (removed) and a mocked list response in the test browser.

### Token scanner: precise findings for CRYPY template tokens (2026-12-05, owner-approved, local only)

- Applies only to a **confirmed** CRYPY template: a TokenCreated event from a configured CRYPY factory names the token
  AND its code matches the template byte for byte (the same gate as the "Made with CRYPY" line). Lookalikes and
  every other token keep the general findings.
- `server/token-creator/made-with.ts` `crypyTemplateFacts` reads the code's hard limits and the token's current
  settings (cap and amount minted, taxes and their maxima, limits, cooldown, trading open, auto-open date); the
  scanner passes them to `evaluate` as `facts.template`. The rule is in `lib/security/template.ts`.
- While an owner is active, the owner-power findings say what the code allows and the value now, at Medium or Low:
  mint up to the fixed cap with N left (Medium; passed when the cap is reached), taxes can only go down with their
  maxima (Low), limits only loosen (Low), cooldown only shortens (Low), trading opens once and never closes
  (Low while closed; passed once open). A setting that is off and can never be switched on is a passed check.
  The owner finding itself always stays. A contract owner steps each down one level, like every owner power. With
  no active owner (or with roles) the general rule applies unchanged.
- A failed test buy on a template whose trading is closed now says why: "Buying is blocked until trading opens",
  Medium, with the auto-open date (was an unexplained High).
- Outside providers (GoPlus) and the comparison are unchanged; the owner card adds one line saying the limits come
  from the template's code.
- Step 3 "What buyers will see" uses the same rule on the form's values (`templateFactsOf` in
  `lib/token-creator/buyers.ts`).
- API cost: no request on networks without a CRYPY factory; otherwise one multicall of the token's settings per
  check, after the cached confirmation.
- Texts are English only for now (listed in `messages/pending-translation.json`).
- Checked: `pnpm typecheck`, `pnpm lint`, `pnpm i18n:check` passed; `pnpm test` 1045 passed / 151 skipped
  (8 new: gate with lookalike code, findings, levels, comparison unchanged, preview); `pnpm build` passed; e2e
  token-creator, token-security, foundation and layout specs passed (desktop and mobile).

### Beginner help for the Token Creator and Token Lock (2026-12-05, local only)

- **"?" on every choice.** Each field and option on the create page has a short explanation, where useful a
  one-line example, and a "Learn more" link to the matching guide section. Step 3, the Token Lock create page,
  the lock details page and the result page's next steps have them too (`info-tip.tsx`, `HelpProvider`).
- **Gentle warnings** (they never block) on choices buyers often read as risky: buy or sell tax above 5%, any
  transfer tax, keeping the owner, a capped supply, very tight limits.
- **Step 3: "What buyers will see".** How CRYPY's own token scanner will describe the token, using its own
  check titles, tax bands and power levels (`lib/token-creator/buyers.ts`, `taxSeverity` and
  `POWER_SEVERITY` exported from `lib/security/evaluate.ts`). The owner powers come from running the
  scanner's source analysis on the template (`server/token-creator/scanner-view.ts`), so a template change
  shows up by itself. No overall verdict, never a "safe" one; liquidity and holder checks are left out because
  they depend on what happens later. With an owner, "Owner can mint new tokens" and "Owner can change fees"
  show as High: this is how the scanner reads the templates today.
- **Step 3: "What happens when you press Create"** (4 plain steps).
- **Beginner's guide** `/token-creator/guide`: 10 sections (before you start, basics, supply, owner, taxes,
  limits, liquidity, lock, giving up ownership, verified code) and a glossary. English only and `noindex`:
  Learn articles must exist in every site language (unit-tested) and go in the sitemap, so the guide moves to
  Learn, translated, when the Token Creator goes live.
- The result page's trust line now reads "What you can check yourself" (was "Why this is safe to use").
- API cost: none (static text; the template powers are worked out from bundled files).
- Checked: `pnpm typecheck` passed; `pnpm lint` passed; `pnpm test` 1037 passed / 151 skipped (5 new);
  `pnpm build` passed; e2e token-creator, token-lock, foundation (performance budget) and layout specs passed
  (desktop and mobile; 1 new test for the guide and the buyers box).

## Token Creator contracts, Phase 1 (2026-12-05, branch `token-creator`, local only)

Foundry project in `contracts/token-creator/` (roadmap step C0 plus the Standard and Tax templates,
both factories and the shared fee base). Details, results and static-analysis notes:
`contracts/token-creator/README.md`.

- Built: CrypyStandardToken, CrypyTaxToken (taxes, limits and the one-way rule), one factory per template,
  shared fee base (exact fee to treasury, EIP-712 Pro pass, guardian pause, daily limit, 48 h timelock
  owner), deploy script (not run).
- Checked: `forge test` 152 passed / 0 failed (unit, fuzz, invariant); `forge coverage` 100% lines,
  statements, branches and functions on `src/`; Slither 0.11.6 reviewed (no bugs); gas per template
  recorded. Web `pnpm lint` and `pnpm typecheck` still pass (ESLint now ignores the Solidity libraries).
- Not done: Aderyn (no Windows build on this machine), fork tests and testnet run, audit, the Token and
  LP Lock (C4) (built next, see below). Nothing deployed to any chain.
- Owner decisions (2026-12-05): hard max fees 0.2 / 0.3 BNB and 0.06 / 0.1 ETH (in the deploy script);
  factory addresses may differ per chain; one-way rule from deploy, max wallet on buys only, pools never
  exempt and renounce opens trading are approved.

## Token and LP Lock (C4) contract (2026-12-05, branch `token-creator`, local only)

`contracts/token-creator/src/lock/CrypyLock.sol`, in the same Foundry project so it is audited with the
Token Creator. Fee handling moved into a shared `src/fees/CrypyFeeBase.sol` (factories unchanged).

- Built: time locks and linear vesting for any ERC-20 including v2 LP tokens; no withdrawal before
  unlock; owner can only extend or transfer a lock; fee-on-transfer amounts recorded as received; locks
  listed by token and by owner; optional native fee with the same timelock/guardian/Pro pass design.
- Checked: `forge test` 191 passed / 0 failed (whole project); coverage 100% lines, statements, branches
  and functions; Slither reviewed (no bugs); gas recorded in the README.
- Not done: v3 LP positions (NFTs), rebasing tokens, native-coin locks (out of scope); Aderyn; fork
  and testnet tests; audit.
- Owner decision (2026-12-05): lock fee 0.05 BNB (hard max 0.1) / 0.015 ETH (hard max 0.03), Pro
  half price; set in the deploy script. Testnet deployment checklist (BSC testnet, Sepolia) is in the
  contracts README — prepared, not run; the owner deploys from their own hardware wallet.

## Token and LP Lock website (2026-12-05, branch `token-creator`, local only)

Built to the owner-approved designs "Lock — create a lock" and "Lock — lock details page" (approved 17:29 UTC with
"make it more professional looking"). The tool `token-lock` stays `status: "soon"` (category Developer, next to the
Token Creator): nothing links to the lock form until the lock contract is deployed (owner's step) and the tool is
switched on. No lock address is configured, so every Lock button is off.

- Pages: landing `/tools/token-lock` (approved fee per network: 0.05 BNB / 0.015 ETH, Pro half; what every lock
  guarantees; how-to; FAQ); lock form `/token-lock/new` (1 token with detected name, symbol, LP pair and balance;
  2 amount with 10/15/25/50%/Max of the balance and "% of total supply"; 3 schedule, all at once or gradual, with
  chart and caption; 4 withdrawal wallet; sticky summary with fee read from the contract, gas estimate and the two
  wallet steps); lock page `/token-lock/<chain>/<id>` (public: amount, status, countdown, tiles, schedule chart with
  Today marker, details, history, guarantees, owner-only Withdraw / Make longer / Move); My locks
  `/token-lock/mine`; "Locked with CRYPY" on the token page from `locksByToken` (nothing without a lock address).
  Form, lock and My locks pages are noindex and `/token-lock` is disallowed in robots.txt.
- Trust chips: "Non-custodial" and "No early unlock, ever". "Audited contract" appears only when
  `LOCK_AUDIT_REPORT_URL` (config/token-creator.ts) is set to a real report, and links to it. It is null now.
  "Lock contract · verified" from the design is left out until verification can be checked.
- Wallet: `wallets/evm/token-lock.ts` builds and re-checks every transaction: approve only the configured lock for
  exactly the amount (a lower non-zero allowance is first reset to 0), never unlimited; createLock only to the
  configured lock with its fee or a lower Pro pass fee; owner steps to the lock with value 0.
  `token-lock-runner.ts` tests each step with `eth_call` first and checks the lock owner before owner steps.
  ESLint and the signing-files unit test allow only `sendTransaction` there.
- Server: `server/token-lock/` reads lock state from the contract only; the worker reads the lock's events into
  `lock_events` (migration 0015) for history, once a lock address is set; APIs `token-lock/token` and
  `token-lock/mine` (60/min per visitor). Pro pass API accepts `kind: "lock"` (EIP-712 name "CRYPY Lock").
- API cost (Free; paid by the lock fee): form page 1 multicall per lock per minute (cached); token facts
  `getCode` + 1–2 multicalls + balance + fee per token entered; lock page 2 multicalls (cached 15 s) plus the
  database; My locks 3 reads + 2 multicalls per network; token page nothing on networks without a lock, else
  3 reads + 2 multicalls; event reader at most 20 log requests per network per minute.
- Texts: `tools.token-lock` in en.json, listed in pending-translation.json.
- Not done / owner's steps: deploy the lock (then set `lock` and `fromBlock` in config/token-creator.ts), test on
  chain, then switch the tool on. History shows events a few minutes after each transaction (worker).

**Checks (as run):** typecheck passed; lint passed; `pnpm test` 126 files passed, 26 skipped (1020 tests passed,
151 skipped); build passed (CSS 84,283 bytes, within the 82 KB budget); Playwright, after the last build:
token-lock, token-creator, foundation, seo, layout, tx and saved-results specs: 85 passed, 1 failed, 15 skipped, 3
did not run (the rest of the serial saved-results file); the full suite
earlier had 468 passed, 3 failed. The sidebar overflow failure was this work (the tool was in the Security group)
and is fixed. The mobile tx test passed on re-run. `saved-results.spec` still fails: a known failure that also
happens before this work (see API usage fix).

## Token Creator website (2026-12-05, branch `token-creator`, local only)

Built to the owner-approved designs (Features step, Review and create, result page, My tokens, phone) and the plan
doc's "Page design and user steps". The tool stays `status: "soon"`: it is not shown as live and nothing links to
the create pages until the factories are deployed (owner's step) and the tool is switched on.

- Pages: landing `/tools/token-creator` (approved fees per network, what a CRYPY token can never do, how-to, FAQ;
  per-tool "not live yet" text); create `/token-creator/new` (3 steps, live preview, fee from the factory, Pro
  price, read-only `eth_call` test before the wallet opens, then one confirmation); result
  `/token-creator/done/<chain>/<tx>` (reads TokenCreated from the receipt, refreshes while pending, verification
  status, next steps: add to wallet, token page, mark the main v2 pool, open trading, give up ownership); My
  tokens `/token-creator/mine` (factory events by creator). Create/result/My tokens are noindex and disallowed in
  robots.txt.
- Wallet: `wallets/evm/create-token.ts` builds and re-checks every transaction (to = configured factory only,
  value = factory fee or Pro pass fee, owner = creator or nobody; owner actions to the token, value 0);
  `create-token-runner.ts` reads the fee, simulates, then sends. ESLint and the signing-files unit test allow only
  `sendTransaction` there.
- Server: `server/token-creator/` (factory state, Pro pass signing with `TOKEN_CREATOR_PASS_SIGNER_KEY`, event
  reader, Sourcify verification always, Etherscan API V2 only with `TOKEN_CREATOR_EXPLORER_VERIFY=on` and
  `ETHERSCAN_API_KEY`, kept off until the owner confirms Etherscan's terms); table `created_tokens` (migration
  0014); worker job `token-creator` every 60 s only when a factory is configured; APIs `pass` (POST, signed-in
  Pro only, same wallet, 5/min and 30/day per visitor and account), `creation`, `mine`.
- Scanner: "Made with CRYPY Token Creator" on the token page only when a TokenCreated event from a configured
  factory names the token AND its runtime code matches the template (immutables masked). Not an endorsement; every
  other check still runs.
- ABIs, template runtime code and verification sources come from the Foundry build:
  `contracts/token-creator/script/export-web.mjs` (run after `forge build`).
- API cost (Free; paid by the creation fee): create page 1 multicall per factory per minute (cached); result
  page a receipt, a block and 1 multicall; My tokens the database plus 1 multicall per network; event reader at
  most 20 log requests per network per minute; Sourcify free; scanner line no requests on networks without a
  factory, otherwise getCode plus 1 multicall cached for a day. With no factory configured (today) the server
  makes no Token Creator requests at all.
- Checked: `pnpm typecheck` passed; `pnpm lint` passed; `pnpm test` 124 files passed / 26 skipped, 999 tests
  passed / 151 skipped (19 new); `pnpm build` passed; e2e token-creator, foundation (performance budget), seo,
  seo-pages, a11y, layout and token-security specs: 161 passed, 11 skipped, 0 failed (desktop and mobile). The
  full e2e suite was not run.
- CSS budget: Tailwind was also scanning the Solidity sources and generated files (+1 KB of unused classes);
  `globals.css` now excludes them (`@source not`), CSS 84,131 bytes (budget 82 KB). Budget unchanged.
- Not done: translations (texts listed in `messages/pending-translation.json`, English shows); USD values next to
  fees; testnets in the site's network list; the Token and LP Lock pages; deployment (factory and lock addresses
  in `config/token-creator.ts` stay empty, so the Create button is off).

### Token Creator website: security review (2026-12-05, local only)

- Fixed: a Pro pass can only lower the fee (the browser refuses a pass above the factory fee before the
  wallet opens); the test before signing, and the test right before sending, must return a real token address
  (any other answer means it isn't a CRYPY factory, so nothing is sent); the pool to mark is worked out in the
  browser from the token's address, never taken from the server's answer.
- Accepted: the result page saves a creation from its receipt before the confirmations the event reader waits
  for. In a rare chain reorganisation the row could name a token that no longer exists; the scanner line still
  requires the token's code on-chain, and verification gives up after 24 hours.
- Checked: typecheck, lint passed; `pnpm test` 1000 passed / 151 skipped; build passed (CSS 84,131 bytes);
  e2e token-creator and foundation specs 38 passed.

## Free vs Pro limits (2026-12-05, owner-approved plan "CRYPY — Free vs Pro limits")

Built: all numbers live in `src/lib/plans/plans.ts` (visitor / free account / Pro).

- **Deep checks a day** (5 / 15 / no cap, fair use 1000): address pages (all tabs), token pages (both tabs) and
  transaction pages. Each subject counts once per UTC day (`src/server/plans/page.ts`, usage table, hashed ids); a
  used-up allowance shows a notice with "See Pro" and "Sign in free". A database problem lets the page through.
- **Networks:** free plans read Ethereum and BNB Chain; a free account may pick one more in the chain menu; Pro reads
  all 8. Non-Pro address scans skip the all-network discovery (fewer provider reads). Locked networks show a "Pro" tag.
- **Activity:** last 20 transactions for free plans; older pages and CSV export are Pro.
- **Token page:** visitors see key warnings (critical/high checks, look-alike warnings), free accounts all findings,
  Pro everything (holders, liquidity holders, facts). Market tab: price / price and liquidity / full (chart, trades,
  pools). Look-alike tokens listed 3 / 10 / all. Top holders 20 / 20 / full.
- **Transaction page:** summary and warnings for free plans; app names, actions, parties, batch steps, extra transfers,
  the technical view and the report/JSON/raw exports are Pro (the tx API is Pro only).
- **Daily lookups** (new `DAILY_LIMIT` answer): contract reads 3 / 10, timestamp-block 3 / 10, site checks 5 / 20,
  transaction previews 2 / 5, Pro no cap (`src/server/plans/daily.ts`).
- **Other numbers:** server bulk scan 20×1 / 50×3 / 10,000×50; browser bulk scan 25 / 50 / 10,000; Portfolio 2 / 3 /
  50 wallets; approval histories 1 / 3 / 30; holder snapshots: sign-in needed (1 a day) / Pro 10; token discovery:
  sign-in needed (25 wallets once a day) / Pro 500×50; watchlist: sign-in needed (1 item) / Pro 50; token watchlist
  3 / 10 / 100.
- **Alerts:** free accounts get Telegram messages at most once an hour (alerts found in between go out together); Pro
  as soon as found (better than the promised 5 minutes).
- **Exports Pro only everywhere:** bulk scan (CSV too), Portfolio CSV, holder snapshot, activity, transaction reports.
- Unchanged and free on every plan: single revokes, a token's serious warnings, look-alike address warnings, gas,
  the safety card, calculators and browser-only tools (address book backup, JSON/CSV converter).
- Texts: English plus Spanish, Portuguese, Chinese, Russian, Turkish and Vietnamese (machine-quality, native review
  pending like the rest of wave 1). The planned languages show English for the new texts.
- Browser tests run with `CRYPY_TEST_NO_DAILY_CAPS=1` (playwright.config.ts only) so long runs aren't stopped by the
  daily allowances; the plan views still apply. Unit tests: `tests/unit/plan-limits.test.ts`.

Checks (2026-12-05): typecheck, lint, 980 unit tests and the build pass. Browser tests: 457 passed, 3 failed,
20 skipped. The failures aren't from this work: the outage drill in `saved-results.spec.ts` also fails on the previous
commit (`ec99a59`, checked), and the batch revoke test (both screen sizes) stops because one live approval (ZKC) can't
be test-run on the latest block today, so the batch is correctly refused.

Not built / known gaps:

- Safe multisig transactions and Portfolio's "one more network" for free accounts: built 2026-12-07 on branch
  `next-features` (see "Next features 2026-12-07").
- Past-date scans and saved scan lists were already Pro only.
- The token security and market APIs are shared and edge-cached, so their plan views are applied on the page, not in
  the API answer.
- Activity "basic details" is the 20-row cap plus Pro-only older pages and exports; rows themselves are unchanged.

### Locked Pro sections (2026-12-05, owner-approved design "CRYPY locked Pro sections")

- Where a free plan stops, the section keeps its real title and shows a heavily blurred placeholder of shapes only
  (no text, no numbers, no data; hidden from screen readers) under a lock card with what Pro adds and "See Pro"
  (`src/components/plans/pro-locked.tsx`, server wrapper `ProLockedSection` in `plan-gate.tsx`).
- Used on: token page (who holds the liquidity, top holders), market tab (chart, trades and pools), transaction page
  (full explanation), activity (older activity after the newest 20).
- Export buttons free plans can't use keep their place with a lock and a Pro badge (`ProLockedLink`): activity,
  portfolio, transaction page, holder snapshot, batch scanner menu.
- Not locked as sections (kept as notices): daily limit, networks note, more look-alike tokens. Token facts, owner
  history, mints and creator are covered by the "Top holders" lock text rather than separate cards.

## API usage fix (2026-12-05, owner-approved roadmap U1–U18)

The site ran out of provider allowances at low traffic. The cause was not Alchemy's cap (it was right) but about 100
node requests per page view: all-chain scans, routing to the fastest provider instead of the cheapest, hedged second
requests, automatic reloads and short discovery waits; plus one shared 50,000-a-day cap for every extra provider, which
matched none of their real plans. Built on `main`, one commit per step, not pushed (`5aad183` … `9a7578b` and the docs
commit):

- **U3, U4, U11** `provider-plans.ts`: each free plan in its own units (dRPC, Ankr, Chainstack, NodeReal, Infura),
  monthly plans spread over the days left, per-second limits (`provider-pace.ts`), and a provider that answers "quota
  used up" is skipped until midnight UTC.
- **U5, U6** cheapest first (public nodes, free keyed plans, Alchemy last); a quota provider is hedged to only after
  3.5 s; "not found" answers are asked of at most 2 more providers.
- **U7, U8** at most 6 automatic reloads per page, each waiting longer (5 s up to 38 s, about 100 s in all), only while
  the tab is visible; result pages 20 a minute and 300 a day per
  IP, search 30 a minute and 600 a day.
- **U1, U2** Site health shows node requests by tool, and result pages by who asked (browser, no script, crawler,
  limited). Uses a `crypy_js=1` cookie (no personal data) to tell browsers from scripts.
- **U9, U10** wallet chain discovery waits 4 s (was 2 s) before widening; search and full overviews kept 5 minutes,
  token security 15 minutes.
- **Edge caching** gas (10 s), token security (5 min) and token market (15 s) answers carry `CDN-Cache-Control`, so
  Cloudflare can keep them; browsers still keep nothing (`Cache-Control: no-store`).
- **U12** Telegram message to admins at 70%, 90% and 100% of a provider's daily share. **U14** background work uses at
  most 30% of each extra plan (50% of Alchemy, as before).

**Not built (owner's decision):** U15–U17 (moving more heavy features to Pro). Most heavy features are already Pro-
limited; limiting address or transaction pages would break the 2026-12-03 rule that they stay free. **U13** (more free
providers: OnFinality, BlockPI, GetBlock) needs the owner's sign-ups.

**What the owner needs to do:** push and deploy; in Cloudflare add a Cache Rule for `/api/v1/gas*` and
`/api/v1/token/*` that respects the origin cache time, turn on Bot Fight Mode and the free rate-limiting rule; decide
U15–U17; sign up for U13 providers if wanted.

**Checks (final tree):** typecheck passed; lint passed; `pnpm test` 121 files passed, 26 skipped (972 passed);
build passed; Playwright 444 passed, 7 failed, 20 skipped. Re-run alone, 5 of the 7 passed. Still failing: `address.spec`
"real balances on both chains" and `saved-results.spec` (both also fail on the tree before this work, `bf75df7`:
vitalik.eth and the Binance wallet take 20+ s to read cold), and `address.spec` "chain filter" (same live-data wait;
passed once on re-run). The browser run found two problems in this work, both fixed: 3 reloads stopped slow wallets
from filling in (now 6, spaced out), and a shared `Cache-Control` on the gas answer held a second browser request open
(now `CDN-Cache-Control`). Also fixed an old test locator (`u4-tools.spec` "Name" matched the header search).

## Morning summary (2026-12-05, owner's morning list 1–8)

All 8 items built and committed on `main`, one commit each (8 commits since `458b9af`). Nothing was pushed; the redis
branches were not touched. No paid API was added. New texts are in all 7 languages.

**Checks.** F-064, F-069 and F-065 each had typecheck, lint, unit tests, build and their Playwright specs run on their
own (results in each section below). F-166, F-078, F-237, F-221 and F-193 were built one after another and checked
together on the combined tree, not commit by commit. Last full run (with all 8 in place): typecheck passed; lint
passed; `pnpm test` 117 files passed, 26 skipped (958 passed); build passed. Playwright: token-security + share-card
14 passed (after F-193). Earlier on the same tree: token-security, safe, gas, token-watch, share-card and
holder-snapshot 27 of 28 passed; the one failure was a 30 s page-load timeout under load, so that test now allows
90 s and passed on re-run. Live tests (LIVE=1) for F-064, F-069, F-166, F-221 and F-193 passed.

| #   | Item                              | Commit    | Main choice made                                                                    |
| --- | --------------------------------- | --------- | ----------------------------------------------------------------------------------- |
| 1   | F-064 New-mint alert              | `71b95e3` | Mints without a Transfer event (e.g. USDT `issue`) not listed; alert uses supply    |
| 2   | F-069 Token deployer              | `f739028` | "Other contracts" = those in the deployer's first 100 transactions, up to 10        |
| 3   | F-065 Top holders                 | `7d57a89` | Starts on a click (uses a daily snapshot); exchanges = Binance's published wallets  |
| 4   | F-193 Scam-clone detector         | `d3d1df4` | Strict template rules; list starts with 2 templates; proxies "too small to compare" |
| 5   | F-166 Safe multisig viewer        | `f8cf9e9` | Read from the contract only (no Safe API); up to 10 modules listed                  |
| 6   | F-237 Shareable safety card       | `e17c2eb` | Card image in English only (font); wallet card summarises approvals                 |
| 7   | F-078 Gas cost for common actions | `118b17b` | Standard gas estimates per action, v2 and v3 swaps shown apart                      |
| 8   | F-221 Token watchlist (local)     | `54cefb1` | Badge only from a saved check ≤ 6 h old; list stays in this browser (no sync)       |

**Limits**

- F-193: the template list is small (2 templates, from 1,500 Ethereum pool tokens; a BNB Chain run found none that met
  the rules). It catches only exact clones of those two. GoPlus had no answer for these tokens, so the evidence shows
  Honeypot.is only. "No match" is never called safe.
- F-065: works on the live chains with Alchemy transfer history (those Holder Snapshot supports); not run live
  through the card here, so no snapshot allowance was used.
- F-237: the share images and og:image tags were tested locally; social sites only see them once deployed.
- F-221: a list saved in one browser isn't seen on other devices.
- `src/lib/holder-snapshot/replay.ts` and `src/server/holder-snapshot/service.ts` show as modified in `git status`
  only because of line endings (their content matches the commit). `git checkout --` on them clears it.

**What you need to do**

1. Review and push `main` when ready, then deploy as usual.
2. After the deploy: open a Safe address (e.g. `0xCF60916b6CB4753f58533808fA610FcbD4098Ec0`) and check the Safe
   card; share a token check on Telegram or X and check that the card image shows.
3. Optional: grow the scam-template list by running `node scripts/build-scam-templates.mjs 6000` (about 30 minutes,
   free; `CHAINS=bsc` or `CHAINS=ethereum` to pick one), review the new entries in `src/config/scam-templates.json`
   and commit them.

## F-193 Scam-clone detector: approach and build (2026-12-05, owner's morning list)

- **What:** on the token Security tab, a heuristic card "Same code as known honeypots?": the token's runtime code is
  fingerprinted (Solidity/Vyper metadata removed, every PUSH20–PUSH32 constant blanked so owners, routers, wallets
  and immutables don't matter, then keccak256) and compared with a curated list of honeypot templates. A match shows
  the evidence: each token the template was seen in, with the provider, its answer and the date, linked to its page.
- **The list, from verifiable sources only (`src/config/scam-templates.json`, config, rebuilt by
  `node scripts/build-scam-templates.mjs [pools]`):** tokens from recent PancakeSwap v2 / Uniswap v2 pools (read
  from the factory on free public nodes) are fingerprinted and checked with Honeypot.is (free). A fingerprint becomes
  a template only when 2+ different tokens with it were flagged as honeypots, none with it passed the simulated sale,
  the failure wasn't just a pool too small for the sale (INSUFFICIENT_* reasons ignored), and GoPlus doesn't say any
  of them can be sold. No paid API.
- **Choices made:** strict rules over a long list (a false "clone of a honeypot" is worse than a miss); code under
  1,000 bytes (proxies, minimal clones) is reported as "too small to compare" instead of matched; no match is never
  called a sign of safety; when the list is empty the card says nothing was compared. First list (2026-12-05, 1,500 tokens of Ethereum pools checked; an earlier BNB Chain run found none that met the rules): 2 templates, one shared by 9 flagged tokens (all with a 94.75% sell tax), one by 2; GoPlus had no answer for these tokens, so the evidence shows Honeypot.is only. A short list matches few tokens: re-running the script (more pools, both chains) grows it.

**Built (2026-12-05):** files `lib/security/code-fingerprint.ts`, `lib/security/scam-clone.ts` (`matchTemplate`),
`config/scam-templates.{ts,json}`, `scripts/build-scam-templates.mjs`, adapter `getCodeFingerprint`,
`cachedScamClone` (1 day), `components/entity/token-scam-clone.tsx` (first card after the owner section); texts in
7 languages. Tests: new `tests/unit/scam-clone.test.ts` (6), new `tests/unit/scam-clone-live.test.ts` (LIVE=1, passed: listed tokens match their template through the adapter, USDC code doesn't), e2e `token-security.spec.ts` (card shown, honest
no-match text).

## F-221 Token watchlist (local): approach and build (2026-12-05, owner's morning list)

- **What:** a "Follow token" star on every token page; the Watchlist tool shows "Followed tokens" (up to 20) with
  price, 24-hour change and a badge with the headline of CRYPY's last full security check. No account: the list is in
  the browser's localStorage; the server answers for the tokens asked about and stores nothing.
- **Data, no paid cost:** prices from on-chain DEX pools (the Portfolio's pricing), the 24-hour change from the same
  pools read at the block of 24 hours ago (old-state node: free Alchemy, or a free node that answers them; else "—").
- **Choice made:** the badge uses CRYPY's saved check (at most 6 hours old) and never starts a new one, so a list
  of 20 tokens can't spend the free GoPlus allowance; tokens without a recent check say "Not checked in the last 6
  hours" and link to their page. A list in another browser or device is separate (no sync without an account).

**Built (2026-12-05):** files `lib/token-watch/list.ts` (saved-list parsing, starring, change), `server/chains/evm/
token-quotes.ts`, adapter `getTokenQuotes`, `cachedTokenQuotes` (5 min) and `savedTokenLevel`,
`POST /api/v1/token-watch`, `components/token-watch/{star-button,token-watch-list}.tsx`; texts in 7 languages. Real
result: CAKE $1.276 now, $1.438 a day earlier. Tests: new `tests/unit/token-watch.test.ts` (3),
`tests/unit/token-watch-live.test.ts` (LIVE=1, passed), e2e `token-watch.spec.ts` (star, list, remove: passed).

## F-237 Shareable safety card: approach and build (2026-12-05, owner's morning list)

- **What:** a 1200×630 PNG made on the server with `next/og`: for a token, its security check's headline and counts
  (critical, high, medium, not checked); for a wallet, its approvals check (approvals, needing attention, unlimited,
  chains checked, and approvals to known scam contracts first). Each card carries the check's date and "Not a
  guarantee: CRYPY never calls a token or wallet safe". A "Share this check" box (token Security tab, wallet
  Approvals tab) has "Share on X", "Share on Telegram" and "Open the image"; the pages name the card as their
  preview image, so the shared link shows it.
- **Data:** the same cached results the pages show (`cachedTokenSecurity`, `cachedApprovals` on the chains the
  wallet uses); no extra provider work beyond a normal page view. Rate-limited like the pages' APIs.
- **Choices made:** the image text is English in every language (the image font covers Latin script only; the share
  text and page are translated). The wallet card summarises approvals (the wallet's safety check) rather than
  balances.

**Built (2026-12-05):** files `lib/share/card-text.ts` (pure text, tested), `lib/share/card-image.tsx`,
`app/api/v1/token/[chain]/[address]/card`, `app/api/v1/address/[address]/card`, `components/entity/share-bar.tsx`,
page metadata (og:image, twitter large image); texts in 7 languages. Tests: new `tests/unit/share-card.test.ts`
(3, including "never says safe"), e2e token-security (share links, token PNG) and new `share-card.spec.ts`
(wallet PNG, Approvals tab box, og:image): passed.

## F-078 Gas cost for common actions: approach and build (2026-12-05, owner's morning list)

- **Already there:** the Gas Tracker's "What common actions cost now" table (coin transfer 21,000, token transfer
  65,000, approve 46,000, swap 180,000, NFT 85,000 gas, priced at the average speed, rollup data fee added).
- **Changed:** the swap row is split into "Swap on a v2 DEX (one pool)" (120,000 gas) and "Swap on a v3 DEX (one
  pool)" (180,000, through the v3/universal router), in the table and in the manual fee calculator's presets; every
  cell now shows the coin amount under the dollar amount (plain digits, never e-notation). The note under the table
  already calls these estimates.
- **Choice made:** the gas figures are usual amounts for standard contracts, not measured per chain; tokens with
  fees or hooks and multi-pool routes use more (said in the code comment and the table note).

**Built (2026-12-05):** files `lib/gas/compute.ts`, `modules/tools/gas-tracker/{widget,workspace,manual-fee-widget}.tsx`;
texts in 7 languages. Tests: `tests/unit/gas.test.ts` updated, e2e `gas.spec.ts` checks both swap rows and the coin
amounts (passed).

## F-166 Safe multisig viewer: approach and build (2026-12-05, owner's morning list)

- **What:** on an address page, for each chain where the address is a contract, a card when it is a Safe multisig:
  how many signers must approve ("4 of 7"), the signers (links), Safe version, transactions executed (nonce), enabled
  modules (warned: each can move funds without the signers), the transaction guard and the fallback handler. A Safe
  where one signer is enough says so.
- **Data, no paid cost:** one multicall to the contract (`VERSION`, `getThreshold`, `getOwners`, `nonce`,
  `getModulesPaginated(0x1, 10)`) and two storage reads (Safe's guard and fallback-handler slots). An address is a
  Safe only when the version looks like Safe's and the threshold fits the owners. Cached 5 minutes.

**Built (2026-12-05):** as planned. Files: `lib/safe/types.ts`, `server/chains/evm/safe.ts` (`getEvmSafe`), adapter
`getSafe`, `cachedSafe`, `components/entity/safe-multisig.tsx` (after the EIP-7702 notices); texts in 7 languages.
Real result: the ENS multisig on Ethereum reads as Safe 1.1.1, 4 of 7 signers, nonce 32, no modules. Tests: new
`tests/unit/safe.test.ts` (2), `tests/unit/safe-live.test.ts` (LIVE=1, 2 passed), e2e `safe.spec.ts` (2 passed).
**Checks (owner's PC, run on the whole morning tree):** typecheck, lint, build passed; Playwright passed (see the
morning summary).

## F-065 Top holders: approach (2026-12-05, owner's morning list)

- **What:** a "Top holders" card on the Security tab: the 20 largest holders with their share of the supply and a
  label (liquidity pool, lock contract, burn address, the token itself, exchange wallet, known contract, or plain
  contract/wallet), and the top-10 share counted without pools, burn addresses and lock contracts (those don't
  sell like a person can).
- **Engine reused:** the card starts (or joins) a "now" Holder Snapshot through the existing
  `/api/v1/holder-snapshots` API and reads its first 50 rows, which everyone gets without unlocking. So the caps
  (150,000 transfers, 2 running, 10 queued), the 10-minute sharing of "now" snapshots and the plan's daily
  snapshot limit (Free 2 a day) all apply unchanged. Snapshots that someone just took are shared and cost nothing.
- **Choice:** the card waits for a click ("Show top holders") instead of starting by itself, because each start
  reads the whole transfer history from Alchemy and uses one of the person's daily snapshots.
- **Exchanges:** a new cited list, `config/exchange-wallets.ts`: the Ethereum and BNB Chain wallets Binance
  published in its proof-of-reserves post (10 Nov 2022). Only Binance for now; other exchanges are added only from
  their own published lists.
- **Limits:** networks without Alchemy's transfer history say so; tokens with more than 150,000 transfers can't be
  listed (the engine's cap, said on the card).

**Built (2026-12-05):** as planned. Files: `config/exchange-wallets.ts` (27 Binance wallets, cited),
`lib/holder-snapshot/top-holders.ts` (`concentration`), `components/entity/token-top-holders.tsx` (+ `-client.tsx`),
the `exchange` label in the snapshot engine and the Holder Snapshot tool; texts in 7 languages. Tests: new
`tests/unit/top-holders.test.ts` (4); e2e token-security "top holders" (fixed API answers, so no daily snapshot is
used in tests). **Checks (owner's PC):** typecheck passed; lint passed; `pnpm test` 113 files passed, 23 skipped
(944 passed); build passed; Playwright token-security + holder-snapshot: 14 passed. Not run live through the card
(a real snapshot uses Alchemy allowance); the engine itself is unchanged apart from the new label.

## F-069 Token deployer: approach (2026-12-05, owner's morning list)

- **What:** a "Who created this token" card on the Security tab: the creation block and date, the creating wallet
  (link to its address page) and transaction, the factory contract when the token was made by another contract, and
  other contracts that wallet created itself. It says plainly when something can't be found.
- **Data, no paid cost:** the creation block by halving the range with `eth_getCode` at past blocks (about 27 reads,
  old-state node: free Alchemy, or a free node that answers them); that block's receipts (`eth_getBlockReceipts`, one
  request) give the creating transaction: the receipt whose `contractAddress` is the token, or else the one whose logs
  the token emitted (made by a factory). Other contracts: Alchemy's Transfers API, the wallet's first 100 outgoing
  transactions, those with no recipient (contract creations), and their receipts (at most 10). Cached 1 day.
- **Limits:** without an old-state node nothing can be found (said on the page); a token made by a factory without
  an event in its creation transaction shows its block only.

**Built (2026-12-05):** as planned. Files: `lib/security/deployer.ts` (`creationReceipt`, `firstBlockWith`),
`server/chains/evm/deployer.ts` (`getEvmDeployer`, `parseReceipts`, `creationHashes`), adapter `getDeployer`,
`cachedDeployer` (1 day, heavy line), `components/entity/token-deployer.tsx` (after the mints card); texts in 7
languages. **Choice made:** "other contracts" are those the wallet created itself among its first 100 transactions
(deployers usually deploy early); up to 10 listed, with "there may be more". Real results: PEPE created in block
17046105 by 0xfbfe…8c9a directly (transaction 0x2afae776…); CAKE on BNB Chain found with its creating wallet. Tests:
new `tests/unit/token-deployer.test.ts` (6), `tests/unit/token-deployer-live.test.ts` (LIVE=1, 2 passed); e2e
token-security checks the card on CAKE. **Checks (owner's PC):** typecheck passed; lint passed; `pnpm test` 112
files passed, 23 skipped (940 passed); build passed; Playwright token-security: 8 passed.

## F-064 New-mint alert: approach (2026-12-05, owner's morning list)

- **What:** a "New tokens minted" card on the token Security tab: every mint found (a Transfer from the zero address),
  newest first, with amount, share of today's supply, recipient, date and transaction; which mints came after launch
  (more than a day after the first mint), with a warning for those in the last 30 days; and who can still mint (the
  existing owner-power check). Watchlist: a new "New tokens minted" switch on watched tokens; the hourly check
  compares the total supply with the last reading and alerts when it grew.
- **Data:** Alchemy's Transfers API, filtered to transfers from the zero address for this token (one request of up to
  100 mints, newest first; free plan). Without Alchemy, the last 5,000 blocks' Transfer-from-zero events from free
  nodes, and the card says so. The Watchlist alert uses the supply the hourly security report already reads: no
  extra reads.
- **Limits:** a token that mints without a Transfer event (non-standard) isn't seen by the history; the supply
  comparison still catches it for watched tokens. Cached 1 hour per token.

**Built (2026-12-05):** as planned. Files: `lib/security/mints.ts` (`summarizeMints`, `shareOfSupply`,
`supplyIncrease`), `server/chains/evm/mints.ts` (Alchemy or recent events), new shared
`server/chains/evm/alchemy-transfers.ts`, adapter `getMints`, `cachedMints` (1 h), `components/entity/token-mints.tsx`
(after the history card); Watchlist: rule `mint` (`mintOn`: on for new items, off for items saved before),
`mintAlert` (alerts/build.ts), `supply` kept in the item's state by the hourly check, Telegram icon 🪙; texts in 7
languages. **Choice made:** tokens that create supply without a Transfer event (e.g. USDT's `issue`) aren't listed;
the card says so, and the Watchlist alert still catches them through the supply. Tests: new
`tests/unit/token-mints.test.ts` (8), `tests/unit/token-mints-live.test.ts` (LIVE=1, 2 passed: USDC mints listed,
USDT none); e2e token-security (mints card on CAKE) and watchlist (switch on a new token). **Checks (owner's PC):**
typecheck passed; lint passed; `pnpm test` 111 files passed, 22 skipped (934 passed); build passed; Playwright
token-security + watchlist: 18 passed, 2 skipped (Telegram tests need the stand-in server).

## Morning summary (2026-12-04, owner's overnight list 1–8)

All 8 items worked through: 7 built and committed on `main`, 1 blocked (written down). Nothing was pushed.
Typecheck, lint, unit tests and build were run for every commit and passed (any unit test that failed under full-suite
load passed on re-run, as noted). Playwright ran for the affected specs.

F-049 also leaves out unverified or very new contacts and exploited-protocol lists (see its approach).

| #   | Item                                      | Commit    | Checks (owner's PC)                                                                          |
| --- | ----------------------------------------- | --------- | -------------------------------------------------------------------------------------------- |
| 1   | F-049 Risky contracts (Activity tab)      | `e2c94d8` | 892 passed (2 failed under load, passed on re-run); activity + approvals 18 passed           |
| 2   | F-053 Transfer restrictions (Security)    | `64a86cd` | 903 unit tests passed; token-security 8 passed                                               |
| 3   | F-041 Single-NFT approvals with revoke    | `fd61970` | 909 passed; approvals + approval-history 16 passed                                           |
| 4   | F-051 follow-ups (contacts, Overview)     | `167b751` | 913 passed; activity + foundation + watchlist 48 passed                                      |
| 5   | F-115 Liquidity add/remove history        | `bb3da08` | 915 passed (1 timing test failed under load, passed on re-run); token-market 4 passed        |
| 6   | F-099 Portfolio concentration warning     | `1f5ae26` | 919 passed; portfolio 4 passed, 2 failed (the known live-data "two wallets" test, see below) |
| 7   | X-13 More lockers (GemPad, Mudra, DXLock) | `f5f9728` | blocked: no official contract addresses published; nothing added (docs only)                 |
| 8   | F-063 Owner and upgrade history           | `389f73e` | 927 passed; live test 2 passed (LIVE=1); token-security 8 passed                             |

**Not done / limits**

- X-13: GemPad, Mudra and DXLock publish no contract addresses that could be read (details below). Their locks still
  show as "held by a contract", never as locked.
- F-063: full history needs a node that keeps old state. With the server's free Alchemy key it works on every chain;
  without one only Ethereum (via dRPC's free node) gets full history, other chains show the last 5,000 blocks' events
  and say so. At most 5 changes per value are shown (e.g. USDC shows "partial").
- F-041: no wallet with an active single-NFT approval was found to try live (all GoPlus examples were already cleared
  on-chain, and correctly not shown).
- F-051: the Watchlist checker's saved-contacts path is unit-tested, not yet seen on the server.
- `portfolio.spec.ts` "two wallets…" fails on mobile because the live balances are still loading. It fails the same
  way on commits before tonight's work, so it isn't caused by these changes.

**What you need to do**

1. Review and push `main` when ready (8 new commits since `d0823f7`). Deploy as usual; the worker also picks up F-051.
2. After the deploy, open a token's Security tab (e.g. CAKE) and check that "Owner and upgrade history" shows the full
   history. That confirms Alchemy answers the old-block reads, which are cached for 6 hours per token.
3. X-13: if you have official GemPad, Mudra or DXLock locker addresses (from their support, or a verified explorer
   label), send them. I'll check each one on-chain and add it.
4. Optional: try revoking a single-NFT approval from a wallet that has one (F-041).

## F-063 Contract owner and upgrade history: approach (2026-12-04, owner's overnight list)

- **What:** on the token page's Security tab, under "What the owner can do", a card "Owner and upgrade history": the
  current owner, implementation (upgradeable proxies) and proxy admin, and each change found, newest first: ownership
  transferred or renounced, upgraded to new code, proxy admin changed, with the block, date, from → to, and the
  transaction with its event (OwnershipTransferred, Upgraded, AdminChanged) when one was emitted.
- **Why not an event search:** free nodes refuse wide event searches (checked tonight: publicnode ≤ 10,000 blocks and
  no old blocks; dRPC free ≤ 100 blocks; BNB Chain's node: "limit exceeded"). A full search back to a token's creation
  would take thousands of requests.
- **How instead:** state at past blocks. The owner (`owner()` / `getOwner()`) and the EIP-1967 implementation and
  admin slots are read at earlier blocks and each change is found by halving the range (about 27 reads per change on
  BNB Chain). The event and transaction are then read from that one block. Old-block reads need an archive node: the
  server's free Alchemy key, or a free node that answers them (dRPC on Ethereum, tested tonight); no paid service.
- **Limits, shown on the page:** at most 5 changes per value and a read budget per check; a change that was later
  undone between two readings can be missed. Without an archive node only the last ~10,000 blocks' events are searched
  and the card says so. Cached 6 hours.

**Built (2026-12-04):** as planned. Files: `lib/security/control-history.ts` (`changePoints`, `changeLabel`,
`recentChanges`), `server/chains/evm/control-history.ts` (readers, event matching, recent-events fallback),
`server/chains/evm/providers.ts` (`oldStateClient`: Alchemy, else free nodes that pass an old-block probe), adapter
method `getControlHistory`, `cachedControlHistory` (6 h) in `server/services/lookups.ts`,
`components/entity/control-history.tsx` (streamed in under "What the owner can do"); texts
`entity.tokenSecurity.history.*` in 7 languages. Also reads the older ZeppelinOS proxy slots (USDC) and events whose
addresses aren't indexed (USDC's OwnershipTransferred and Upgraded). A change in the last 30 days (other than the first
setting) gets a heuristic note. Real results (2026-12-04): CAKE (BNB Chain) first owner and transfer to MasterChef in
Sept 2020, with transactions; PEPE (Ethereum) first owner, then renounced Apr 2023; USDC two upgrades (2021, 2024),
admin and owner changes (partial: the 5-change limit). Tests: new `tests/unit/control-history.test.ts` (8); new
`tests/unit/control-history-live.test.ts` (LIVE=1, 2 passed); `tests/e2e/token-security.spec.ts` checks the card
on CAKE. **Checks (owner's PC):** typecheck passed; lint passed; `pnpm test` 110 files passed, 21 skipped (927
passed); build passed; Playwright token-security: 8 passed.

## X-13 More lockers (GemPad, Mudra, DXLock): blocked (2026-12-04, owner's overnight list)

Not added. The rule for lockers is that an address goes in only when it comes from the project's own published
source and its read methods are checked on-chain. None of the three publishes one that could be read tonight:

- **GemPad (GemLock):** gempad.app and docs.gempad.app render only a title without JavaScript; no GitHub
  organisation found (github.com/gempad-app: 404).
- **Mudra:** mudra.website's locker docs (dated June 2021) describe the screens and fees but give no contract address
  or read functions; the only address on the site is the MUDRA token.
- **DXLock (dx.app, formerly DxSale):** dx.app and docs.dxsale.network describe DxLock without addresses; the old
  DxSale locker drained in May 2026 stays untrusted.
  Addresses on forums, press releases and explorer pages were not used. Until then, liquidity held by these contracts
  keeps showing as held by an unidentified contract (never as locked). **Owner:** if you have the official addresses
  (e.g. from each project's support or a verified explorer label), send them and I'll check them on-chain and add them.

## F-099 Portfolio concentration warning: approach (2026-12-04, owner's overnight list)

- **What:** on the Portfolio page, a note when one holding is half or more of the portfolio's priced value (total at
  least $100): "{share} of this portfolio's value is in {symbol}". When that holding is not a chain's own coin and not
  on CRYPY's checked list of well-known tokens, the note is a warning and links to the token's security page. The
  text states a fact and a risk, never advice ("information, not investment advice").
- **Data:** the combined holdings the page already computes (`combinePortfolio`); a pure rule in
  `lib/portfolio/concentration.ts`. No extra reads.

**Built (2026-12-04):** as planned. Files: `lib/portfolio/concentration.ts` (`concentration`, `isKnownHolding`),
`modules/tools/portfolio/tracker.tsx` (note in the summary panel, `data-testid="portfolio-concentration"`); texts
`utilities.portfolio.concentration*` in 7 languages. Tests: new `tests/unit/portfolio-concentration.test.ts` (3);
`tests/e2e/portfolio.spec.ts` checks the note when the live total shows one. **Checks (owner's PC):** typecheck
passed; lint passed; `pnpm test` 109 files passed, 20 skipped (919 passed); build passed; Playwright portfolio: 4
passed, 2 failed — both "two wallets…" ("Top holdings" not shown yet: live balance reads still running), the same
known failure recorded under F-051 (it fails on the commit before that work too). On re-run desktop passed; mobile
failed the same way twice, before reaching the new check.

## F-115 Liquidity add/remove history: approach (2026-12-04, owner's overnight list)

- **What:** on the token page's Market tab, above the existing "Liquidity added and removed" list: a summary of the
  history read (how many additions and removals, when liquidity was last added and last removed) and a warning when
  much of the pool's paired side was removed in the last 7 days (50% or more: "large removal"; 20% or more:
  "liquidity removed"), with the amount and its USD value where the paired token has a price.
- **Data:** only what the Market tab already reads: the pool's token movements (classified into adds and removes by
  `readFlows`) and the pool's current paired-token reserve (read when the pools are found). Share = removed in 7 days
  ÷ (reserve now + removed − added in 7 days): an estimate (trades also move the reserve), labelled heuristic. When
  the history read doesn't reach back 7 days, the page says from when it covers. No extra reads, no paid API.

**Built (2026-12-04):** as planned. Files: `lib/market/liquidity-history.ts`, `lib/market/answer.ts`
(`liquidityHistory`), `server/market/service.ts` (keeps the paired reserve), `components/entity/token-market.tsx`
(`LiquiditySummary`); texts `entity.tokenMarket.liq*` in 7 languages. Only the chosen pool is summarised (the
Market tab reads one pool's history at a time). Tests: new `tests/unit/liquidity-history.test.ts` (3);
`tests/e2e/token-market.spec.ts` checks the summary and the warning (fixed API answer). **Checks (owner's PC):**
typecheck passed; lint passed; `pnpm test` 107 files passed, 1 failed, 20 skipped (915 passed, 1 failed) — the
failure was `balances-first-view.test.ts` (a timing test under full-suite load), which passed on re-run (1/1);
build passed; Playwright token-market: 4 passed.

## F-051 follow-ups: saved contacts for the Watchlist checker, Overview card: approach (2026-12-04, owner's overnight list)

- **Contacts in the database:** the Watchlist checker's "real contacts" of each watched wallet (used to spot
  look-alike addresses) were kept only in the worker's memory and lost on restart. They are now saved per wallet and
  network in the existing saved-results table (kind `peer-contacts`: only public addresses and when they were last
  seen, kept 30 days like the memory). After a restart the checker loads them; a wallet with nothing saved is seeded
  from its saved Activity reading (real, non-spam, non-suspicious transfers of the last 30 days). Saved when a new
  contact appears, otherwise at most every 6 hours. No extra chain reads.
- **Overview card:** the address Overview tab shows a short warning when the wallet's saved Activity readings (any
  scanned network, at most 7 days old) contain suspicious transfers, with the counts, the reading's time and a link to
  the Activity tab. Nothing saved, or nothing found: no card (never "safe"). No extra reads.

**Built (2026-12-04):** as planned. Files: `lib/alerts/build.ts` (`peersFromActivity`, `rememberPeers` now returns
new-contact wallets), `server/alerts/checker.ts` (`loadPeers`, `savePeers`), `server/saved/store.ts`
(`peer-contacts`, `readSavedForSubjects`), `components/entity/saved-suspicious.tsx` on the Overview page; texts
`entity.suspicious.overviewTitle/overviewFrom/overviewLink` in 7 languages. Tests: new
`tests/unit/peer-contacts.test.ts` (3), a PGlite test in `saved-results.test.ts`, and `tests/e2e/activity.spec.ts`
now checks the Overview card when the Activity reading flags transfers (live data: the branch runs only when the test
wallet has flagged transfers). The checker's load/save path is not covered by an automated test (it needs the worker
and a database round); it uses the tested store functions. **Checks (owner's PC):** typecheck passed; lint passed;
`pnpm test` 107 files passed, 20 skipped (913 passed, 140 skipped); build passed; Playwright activity + foundation +
watchlist: 48 passed.

## F-041 NFT approval discovery: approach (2026-12-04, owner's overnight list)

- **What:** single-item ERC-721 approvals (`approve(spender, tokenId)`) in the Approvals tab, next to "all items"
  approvals, with a revoke button. Shown as "Item #id only"; counted under NFTs.
- **Finding them, zero cost:** GoPlus's NFT approval list already names single items (`approved_token_id`, checked on a
  real answer; it also keeps items whose approval was cleared long ago), and the approval history saves active
  single items as leads (with the id). Every lead is read on-chain at one block: shown only when `ownerOf(id)` is the
  wallet and `getApproved(id)` is the spender (at most 100 items per chain, two calls each in one multicall).
- **Revoke:** a fourth allowed shape in `wallets/evm/revoke.ts`: `approve(0x0, id)` to the collection, checked by
  `assertRevoke` (zero address, the same id, value 0, no extra data); after the receipt the runner reads
  `getApproved(id)` again. Batch revoke accepts it (repeated items refused).
- **Not in scope:** ERC-1155 has no single-item approvals; recent Approval events for NFT collections the wallet holds
  are not searched (free nodes need each contract named).

**Built (2026-12-04):** as planned above. Files: `lib/approvals/types.ts`, `server/security/external.ts`
(`itemId`), `server/chains/evm/approvals.ts` (`itemStillApproved`), `server/approval-history/service.ts`
(`leadsOf`), `wallets/evm/revoke.ts`, `revoke-runner.ts`, `batch-revoke.ts`, `approvals-view.tsx`,
`revoke-dialog.tsx`; texts `entity.approvals.ui.oneItem/oneItemNote/oneNft` in 7 languages. Checked live: GoPlus
lists BAYC #7282 and #9622 as approved for one wallet, but on-chain both have no approved address now, so CRYPY
correctly leaves them out. **Not verified live:** a wallet with an active single-item approval (none found tonight);
the revoke is covered by unit tests only. Tests: new `tests/unit/nft-approvals.test.ts` (6), updated
`approval-history.test.ts`. **Checks (owner's PC):** typecheck passed; lint passed; `pnpm test` 106 files passed,
20 skipped (909 passed, 140 skipped); build passed; Playwright approvals + approval-history: 16 passed.

## F-053 Transfer restrictions check: approach (2026-12-04, owner's overnight list)

- **What:** a "Transfer restrictions" card in Token Security, one row per kind of restriction that can stop a holder
  from selling or sending: selling blocked (the trade test), blacklist, whitelist-only trading, max transaction /
  max wallet limits, cooldowns between trades, a trading on/off switch, and pausable transfers.
- **Evidence per row, each labelled:** the trade test (simulated, observed in a read-only call), functions read from
  verified source with who may call them (verified source, but whether they're used is still a possibility), functions
  found in compiled code (heuristic), and GoPlus's fields (`is_blacklisted`, `is_whitelisted`, `transfer_pausable`,
  `trading_cooldown`, `is_anti_whale`, `anti_whale_modifiable`, `cannot_sell_all`, `cannot_buy`) shown with GoPlus's
  name. A row with nothing found says "not found in these checks", never "safe"; a row nobody could check is
  "not checked".
- **Data:** only what the token check already reads (code, Sourcify source, trade simulation, the GoPlus answer it
  already fetches). New: whitelist function names in the code/source lists, and the trading switch is split from
  pause by name. No extra network reads, no paid API. GoPlus fields are optional, so saved answers keep working.
- **Not in scope:** reading the current value of each limit (max-tx amounts, cooldown seconds) from storage, since
  names and storage layouts vary per contract.

**Built (2026-12-04):** `lib/security/restrictions.ts` (pure `transferRestrictions`) and a "Transfer restrictions"
card under the trade test in `components/entity/token-security.tsx` (7 rows, state chip, one evidence line per
source with its label). GoPlus's restriction fields parsed in `server/security/external.ts`; new `whitelist` owner
power in `bytecode.ts` and `source.ts` (also shown in the owner card and compared with GoPlus). Texts in 7 languages.
Tests: new `tests/unit/token-restrictions.test.ts` (9); `tests/e2e/token-security.spec.ts` checks the card on CAKE.
**Checks (owner's PC):** typecheck passed; lint passed; `pnpm test` 105 files passed, 20 skipped (903 passed, 140
skipped); build passed; Playwright token-security: 8 passed.

## F-049 Risky contracts check: approach (2026-12-04, owner's overnight list)

- **What:** on the address Activity tab, a card listing addresses this wallet dealt with that public drainer and scam
  lists name (ScamSniffer's address list and CRYPY's own drainer list, the same lists the Approvals tab and the
  Signature Safety Checker use): money or tokens the wallet sent to them (most serious), transfers it received from
  them, and tokens in its history whose contract is listed. Each row says which list, how many transfers, the last
  one (linked) and that it is a heuristic from an outside list; nothing is ever called safe, and a wallet with no
  match gets "none of the addresses on this page are on the lists we check", not a clean bill.
- **Data:** only the transfers the Activity tab already read, checked against the lists already in the server's
  memory (no extra network reads, no paid API). Approvals to listed contracts stay flagged on the Approvals tab
  (existing F-054 rule); the card points there.
- **Not in scope tonight:** "unverified or very new" contracts the wallet sent to (would need a code and creation read
  per contact; the Approvals tab already rates unverified and new spenders), and an exploited-protocol list (no free
  list with checked addresses was found; nothing is added until one is).

**Built (2026-12-04):** `lib/activity/risky.ts` (pure: `contactsToCheck`, `riskyContacts`) and
`components/entity/risky-contacts.tsx` on the Activity tab, using `addressFlags` (ScamSniffer + CRYPY's drainer list,
already in memory). Payments to a listed address come first with "check your permissions now" and a link to the
Approvals tab; listed token contracts and incoming transfers from listed addresses follow. With no match, one muted
line says how many addresses were checked and that this doesn't mean they're safe; when ScamSniffer's list isn't
loaded, the page says only CRYPY's own list was used. Texts `entity.risky.*` in 7 languages. Tests: new
`tests/unit/risky-contacts.test.ts` (4); `tests/e2e/activity.spec.ts` checks the result line when transfers are
shown. **Not done:** unverified / very new contacts and exploited-protocol lists (see approach). **Checks (owner's
PC):** typecheck passed; lint passed; `pnpm test` 102 files passed, 2 failed, 20 skipped (892 passed, 2 failed) —
the 2 were `db-disk.test.ts` and `market.test.ts` under full-suite load, both passed on re-run (7/7); build passed;
Playwright activity + approvals: 18 passed (with live data the transfers branch depends on whether full history is
available in the test run).

## Transaction explainer part 2: F-034 protocol action names + F-033 batch decoder (2026-12-04, owner chose)

**Approach (written before building):**

- **Registry, not guessing.** A new config registry (`src/config/protocols.ts`) lists contracts per chain by
  protocol and category (DEX, aggregator, bridge, lending, NFT market, batch). Every address was checked on its chain
  (it has code; Aave pools answer `ADDRESSES_PROVIDER()`, Compound v3 markets `baseToken()`, Venus markets
  `underlying()` from the Comptroller's own list, Stargate pools `token()`, Seaport `name()`) and named by Sourcify
  where verified. A contract that isn't listed stays "unknown"; nothing is named from a function name alone.
- **Named actions from evidence already read.** Swaps get the exchange from a factory-verified pool, else from the
  listed router or aggregator that was called ("Swapped 1.2 ETH for 3,400 USDC on Uniswap v3"); amounts stay the
  real token movements. Lending (Aave v3, Compound v3) is read from the protocol's own events, only when a listed
  pool emitted them; Venus from the call to a listed market plus the matching token movement. Bridges: a listed
  bridge was called and assets left the wallet (destination not claimed). NFT sales: Seaport's `OrderFulfilled`
  event from a listed Seaport contract (buyer, seller, NFT, price); Blur from the call plus the NFT and payment
  movements. Wrapping keeps its existing rule.
- **Batch decoder (F-033).** The server decodes the full call data once (no extra network for the common cases):
  Multicall3 (`aggregate`, `aggregate3`, `aggregate3Value`, `tryAggregate`, block variants), `multicall(bytes[])`
  and its deadline/blockhash variants, Universal Router `execute` commands (each command named and its inputs read
  for the common ones; Permit2 permits flagged), and Safe `execTransaction`, including MultiSend packed batches.
  Each inner call shows its target, the decoded function (known list first, then the target's Sourcify ABI for at
  most 4 targets, with a timeout) and a plain explanation. Risky inner calls (approve, increaseAllowance,
  setApprovalForAll, permit, Permit2 approvals and permits, ownership changes, Safe delegate calls) are flagged.
- Zero extra paid cost: only the data the page already reads, plus free Sourcify for unknown inner calls. Texts
  in en, es, pt-BR, ru, tr, vi, zh-CN. Tests use real mainnet transactions saved as fixtures
  (`tests/fixtures/tx/`, made with `scripts/tx-fixture.mjs`).

**Built (2026-12-04):**

- Registry `config/protocols.ts` (8 networks): Multicall3; Seaport 1.5/1.6 and Blur (Ethereum; Seaport 1.6 on Base);
  Aave v3 pools on all 8 networks and the Ethereum ETH gateway; Compound v3 markets (Ethereum USDC/WETH/USDT, Base,
  Arbitrum, Polygon); 9 Venus markets on BNB Chain; Across SpokePools (6 networks); Stargate router and pools;
  the official Arbitrum, Optimism, Base, Polygon and Linea bridges on Ethereum; ParaSwap v5/v6.2; Safe MultiSend
  contracts. Exchanges and aggregators come from the existing known-contracts list.
- `/tx` headline names the app when the evidence allows ("Swapped … on Uniswap v3", "Supplied 0.5 WBTC to Aave v3",
  "Bought an NFT for 0.2 ETH on OpenSea (Seaport)"), with a line saying how it was recognised; a new "Apps in this
  transaction" box lists every named action with its evidence. Unknown stays unknown.
- New "N calls inside this transaction" box (Simple and Advanced views) for Multicall3, multicall, Universal Router
  and Safe batches: target, function or router command, plain explanation, coin value, "may fail" and risk chips
  (approvals, unlimited approvals, full NFT access, permits, Permit2, ownership changes, delegate calls), and a
  warning line when any call changes permissions. Unknown inner calls get their name from the target's verified
  source (Sourcify, free; at most 4 targets, 2.5 s).
- Texts in en, es, pt-BR, ru, tr, vi, zh-CN (`entity.tx.story.named.*`, `entity.tx.story.batch.*`).
- Tests: new `tests/unit/tx-explainer.test.ts` (18 tests, real mainnet fixtures: Uniswap v3 via SwapRouter02,
  Universal Router, 1inch v6, Aave v3 supply and ETH gateway, 3 Seaport trades, Multicall3 `aggregate3Value`, Safe
  MultiSend, plus synthetic Permit2 and unlimited-approve batches); 2 new e2e tests in `tests/e2e/tx.spec.ts`.
- **Not done:** where bridged funds arrive (needs the destination network's data); Venus and Blur are named from the
  call plus movements, not their own events; PancakeSwap Universal Router commands beyond the shared set stay
  unnamed; Seaport on networks other than Ethereum and Base isn't listed yet (not checked); swaps routed through an
  aggregator into a bridge (e.g. LI.FI) are not named.
- **Checks (2026-12-04, owner's PC):** `pnpm typecheck` passed; `pnpm lint` passed (0 problems); `pnpm test`: 101
  files passed, 2 failed, 20 skipped (888 passed, 2 failed, 140 skipped). The 2 failures were 5-second timeouts in
  `token-security.test.ts` and `batch-extras.test.ts` under full-suite load (a different test on each run); both
  files passed on re-run (22/22). `pnpm build` passed. Playwright `tx.spec.ts` + `tx-preview.spec.ts`: 30 passed.

## F-051 Suspicious transfer warnings: usefulness and approach (2026-12-04, owner approved)

**Why it helps:** address poisoning is one of the most common ways people lose large amounts today. A scammer
watches a wallet's transfers, then puts a look-alike address into its history (a zero-value `transferFrom`, a tiny
"dust" payment, or a fake USDT/USDC), hoping the person copies it next time. CRYPY already reads every transfer the
check needs (Activity tab, Portfolio activity, transaction page, the Watchlist checker), so the warnings cost no
extra API calls.

**Approach (all heuristic, never a "safe" verdict):**

- One pure, browser-safe rule set (`lib/activity/suspicious.ts`) used by the Activity tab, Portfolio activity, the
  transaction page and the Telegram checker: look-alike addresses (same first and last 4 hex characters as the wallet,
  its other Portfolio wallets, an address it really transacted with, or an address-book entry, but a different
  address), zero-value token transfers that are not part of a real operation, dust from unknown senders, and tokens
  copying a well-known symbol (USDT, USDC…) from a contract that is not the real one on that network (CRYPY's
  checked token list). Payments the wallet really made to a look-alike are flagged as the most serious case.
- Rows get a warning badge and a plain explanation ("never copy addresses from your history"); the Activity tab gets
  a summary card; attempts can be hidden (real payments to a look-alike never are); `/tx` pages warn about such
  transfers; Watchlist wallets get a "poisoning attempts" alert (on by default for own wallets, at most one a day per
  wallet and network, through the existing quiet hours and limits).

**Built (2026-12-04):**

- Rules: `lib/activity/suspicious.ts` (wallet history) and `lib/tx/suspicious.ts` (one transaction); details in
  ARCHITECTURE.md §12zi. Legit cases that stay unflagged: moves between own wallets, zero or dust parts of a
  transaction that really moved value (swaps, claims), known contracts, dust from addresses the wallet really dealt
  with, coins sent with 0 value, tokens CRYPY has no real-contract list for.
- Activity tab and Portfolio activity: warning badge and explanation on each row (the two addresses shown with 12+10
  characters so the difference is visible), a summary card above the list, "Hide poisoning attempts (n)" remembered
  in this browser (payments that really went to a look-alike are never hidden). Saved address-book entries count as
  addresses to protect. Zero-value incoming tokens now show as suspicious instead of plain spam.
- Transaction pages: a warning box for zero-value-only transactions (marked as "someone else's wallet" when tokens
  left a wallet that didn't send it), dust batches, fake tokens and look-alike pairs, plus a browser-only check of
  the addresses against the visitor's address book.
- Watchlist: new choice "Address poisoning attempts" (on for own wallets, off for others; items saved before follow
  their approvals choice). The checker sends at most one alert per wallet, network and day; quiet hours, mute and
  the digest apply as for every alert. Texts in `entity.suspicious` and `utilities.watchlist.rulePoisoning*` in en,
  es, pt-BR, ru, tr, vi, zh-CN.
- **Not done:** a summary card on the address Overview tab (it would need an activity read there; the card is on the
  Activity tab); the checker remembers each wallet's real contacts in the worker's memory only (lost on restart), so
  look-alikes of contacts older than the worker's uptime are caught by the zero-value and fake-token rules only; no
  e2e test for the Activity tab or /tx warning (both are server-rendered from live data and can't be mocked with
  `page.route`), they are covered by unit tests.
- Tests: new `tests/unit/suspicious.test.ts` (case differences, own wallets, address book, legit zero-value
  operations, dust, fake tokens, payments to look-alikes, the portfolio feed, the transaction rules and the alert
  rules incl. defaults, dedupe and legit cases); new e2e test in `tests/e2e/portfolio-activity.spec.ts` (badges,
  card, explanation, hide choice).
- **Checks (2026-12-04, owner's PC):** `pnpm typecheck` passed; `pnpm lint` passed (0 problems); `pnpm test`: 104
  files passed, 20 skipped; 885 tests passed, 140 skipped (includes the Redis session's tests, which were in the folder
  at the time); `pnpm build` passed; Playwright (portfolio-activity, activity, tx, watchlist, portfolio, foundation,
  languages): 102 passed, 2 skipped, 2 failed. The 2 failures are `portfolio.spec.ts` "two wallets…" ("Top holdings"
  not shown: the live balance reads hadn't finished) and, in the first run, the B-034 safety-badge test (GoPlus
  busy). The "two wallets" test fails the same way on the commit before this work (e4662b2, checked in a separate
  copy), so it isn't caused by F-051; B-034 passed on re-run.

## Fix: approval history and Holder Snapshot stopped by the background allowance (2026-12-04)

Found by the owner: on crypy.org every network of an approval history said "paused until 00:00 UTC". Checked on the
live site: Market (visitor work) read Alchemy fresh at the same moment, while Holder Snapshot was refused "budget".
Both jobs ran inside `runInBackground`, so they could use only the background share of the day's Alchemy allowance
(`ALCHEMY_BACKGROUND_SHARE`), which the server's own jobs had used up.

- **Fixed:** both jobs are visitor work now (`runJob` started directly instead of inside `runInBackground`; Holder
  Snapshot's availability check too). They are started by a person and capped per person per day.
- **Approval history reads the page's networks** (the chain choice, e.g. "Used (4)"): the page sends its scanned
  networks (`chains`) and the service reads only those, not all eight.
- **When nothing could be read** on any network (failed, paused or not available), the section shows each network's
  reason and the new `nothingRead` message instead of zero counts and "No permission changes were found". The day's
  use is refunded, and such a job is no longer shared for 10 minutes, so "Read again" really reads again. The check is
  one browser-safe helper, `nothingRead` in `lib/approvals/history-state.ts`, used by the page and the server.
- **Texts:** `entity.approvalHistory.nothingRead` in the 7 languages that have this section (en, es, pt-BR, ru, tr,
  vi, zh-CN).
- **Tests:** new `tests/unit/visitor-jobs.test.ts` (the history's budget checks don't run as background work and it
  reads only the networks asked for; Holder Snapshot's availability check uses the visitor budget; a nothing-read
  history is refunded once and not shared, one that read something is shared). It fails against the old
  `runInBackground` code. The approval-history e2e test now checks that the page's networks are sent, and a new e2e
  test checks the nothing-read message, the per-network reasons and that "Read again" starts a new read.

**Checks (run 2026-12-04 on the owner's PC, Node 26.13.1):** typecheck, lint, Prettier (changed files) and the
translation check clean. Unit: 844 passed, 3 failed, 140 skipped. The 3 failures are not from this fix: they fail the
same way on the last commit (4c916f5) without these changes: `http-agent.test.ts` (Node's dispatcher is now
`Dispatcher1Wrapper`, not `Agent`) and two in `batch-scan-plans.test.ts` (time out at 5 s; the daily-scans refusal
isn't reached). Build passed. Browser: approval-history, holder-snapshot and approvals specs 20/20 (desktop and
mobile). The full browser suite wasn't rerun for this small fix.

**The 3 unit failures, fixed the same day** (owner's choice: fix them first, then push):

- `http-agent.test.ts`: the test was wrong, not the code. From Node 26 (undici 8) fetch's agent sits in
  `undici.globalDispatcher.2` and `.1` holds undici's `Dispatcher1Wrapper` around it; `preferHttp1` already replaces
  both (checked on Node 26.13.1: the agent's options become `allowH2: false`, fetch works). The test still expected an
  `Agent` in `.1`; it now checks the newest slot holds the agent and an older one is the agent or the wrapper. The
  production server runs Node 26 too (`scripts/server/setup.sh`, `NODE_MAJOR="26"`).
- `batch-scan-plans.test.ts` (2 timeouts): a real bug. Cancelling a server scan waited for the network: the engine
  waited for reads in flight (the server's RPC readers don't pass the cancel signal on to their requests) and the job
  then waited for its price lookup (up to seconds with retries). Each cancel took about 0.5–0.6 s here, more on a slow
  connection, and the tests cancel 4–5 scans in 5 s. Now `withTimeout` in `lib/batch-scan/engine.ts` stops waiting as
  soon as the scan is cancelled, and `server/batch-scan/jobs.ts` no longer waits for prices after a cancel: a cancel
  ends the job in about 30 ms. New tests (engine and jobs) fail on the old code.

**Checks after these fixes:** typecheck, lint, Prettier (changed files), translation check clean. Unit: 849 passed,
0 failed, 140 skipped. Build passed. Browser: batch-balance spec 26/26.

## Approval history feeds the Approvals list (2026-12-04)

Owner's go on the suggested next step.

- **What the history finds now reaches the list:** when a wallet's approval history finishes, everything that may
  still hold (not revoked; single-NFT approvals left out) is saved per network as leads (saved kind
  `approval-leads`, up to 300, kept 30 days after last use). Every Approvals check of that wallet afterwards adds them
  to its places to look (source `history`): token and approve-all leads are read on-chain like the others, Permit2
  leads for tokens approved to Permit2. Only allowances confirmed on-chain are shown, with the usual rating and revoke
  button; a lead that no longer holds is never shown.
- **At once:** the history's status route clears the list's cache for that wallet when the job finishes (cache tag
  `approvals:<wallet>`), and the page refreshes itself once when the history found active permissions the list didn't
  show ("Adding them to the list above…"). If they still aren't there afterwards, the warning stays with revoke advice.
- **Texts:** in 7 languages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 842 passed (new: which history rows become
leads; one older test's stand-in for Next.js caching needed `cacheTag`). Live on Ethereum: a real active USDT approval
to an address the scan doesn't check by itself was shown from a history lead alone (source `history`), and a lead
with no allowance was not shown. Build passed. Browser: approvals and approval history 14/14; full run 433 passed, 3
failed: the failed-transaction page test (desktop and mobile; passes alone, it times out only under the full suite's
load on the free nodes) and the accessibility test, whose transaction half couldn't get a receipt from a free node;
rerun alone, the accessibility test passed (approvals page included).

## Approval history (2026-12-04)

Owner's choice. Deferred since M6 ("needs the Stage 2 indexer"): no free provider can search a wallet's Approval events
across all history (Alchemy's free plan: 10 blocks a search, dRPC 100).

- **How, at zero cost:** a probe (2026-12-04, Alchemy's public `docs-demo` key from the built-in browser) showed that
  Alchemy's Transfers API with category `external` and `excludeZeroValue: false` lists zero-value contract calls (82
  of Vitalik's latest 100 transactions), so every transaction a wallet sent can be listed. Per network: those
  transactions (newest 3,000), plus transactions in which its tokens or NFTs left it without it sending them (signed
  permits used by others, allowances spent); their receipts read from the free nodes in the normal rotation (no
  Alchemy units); every ERC-20 Approval, ApprovalForAll, single-NFT Approval and Permit2 Approval / Permit / Lockdown
  of the wallet decoded; a timeline per (token, spender): approved, raised, lowered, revoked, approved by signature,
  and uses by the spender counted; today's allowance read on-chain in one multicall: active, used up, revoked,
  expired.
- **On the Approvals tab**, under the current list, on request: a background job (like Holder Snapshot; 2 at a time,
  10 waiting, kept an hour, the same wallet shared for 10 minutes). Summary, filters (status, network, search),
  timelines with transaction links, drainer-list flags, and **active permissions the list above doesn't show** pointed
  out (that list comes from outside lists, common apps and the last few hours of events).
- **Free for everyone** (basic safety): 3 histories a day without an account, 10 signed in, 30 with Pro; a day's use
  is given back when no network could be read.
- **Not shown (said on the page):** permits signed but never used; transactions older than the newest 3,000 per
  network.
- **Texts:** in 7 languages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 841 passed (new: decoding of every event kind
incl. Permit2 Lockdown and malformed logs, timelines, spends, statuses). Live, on free nodes: real USDT Approval events
on Ethereum and BNB Chain re-found in their transactions' receipts by the decoder, every field matching. Build passed.
Browser: the new test 2/2; full run 432 passed and 4 failed: transaction pages and the timestamp converter showing
"couldn't reach the blockchain right now" (free public nodes refusing this workspace again) and the Transaction Preview
hand-over, which passed when rerun with the Approvals tests (18/18).

## Live check of today's features, and a Holder Snapshot fix (2026-12-04)

Checked on crypy.org after the owner published (built-in browser, the site's own API):

- **Token Market:** CAKE on BNB Chain: 8 pools found, the deepest (PancakeSwap v2 CAKE/WBNB) chosen, 6,000 transfers
  covering about 37 hours, 1,055 trades in 24 hours, price 0.00282 WBNB. The newest trade (0.52 WBNB in, 184.18 CAKE
  out) matches CRYPY's own reading of that transaction; its address is the receiving contract (a trading bot), as the
  page notes say.
- **Holder Snapshot:** FLX (Reflexer) on Ethereum at block 26,558,521: 75,822 transfers, 3,750 holders, every balance
  matched the token's `balanceOf`, the Uniswap v2 pool labelled.
- **Found:** the holders add up to 882,435 FLX of a 957,122 supply. FLX is a DSToken, whose `mint` emits `Mint`, not
  `Transfer`; whoever received minted tokens and never moved them can't be seen in a transfer history. **Fixed:** the
  result now says how much of the supply the list doesn't account for (when over 0.1%) and why (7 languages; browser
  test updated, 4/4).

## Portfolio activity (2026-12-04)

Owner's choice. (The Activity tab of an address already merged all 8 networks with filters and CSV; the gap was
several wallets at once.)

- **"Recent activity" in Portfolio Tracker:** every transfer of all saved wallets on every network in one list,
  newest first. Nothing is read until "Show activity" is pressed; each wallet is read through the same Activity API as
  its own page (3 at a time), and the wallet list never leaves the browser except as those per-wallet requests.
- **Moves between your own wallets** appear in both wallets' histories; they become one row, "Moved … Main →
  Savings", with their own filter and count.
- **Only complete rows are shown:** each network of each wallet returns its newest transfers with a cursor for older
  ones, so the merged list is complete only back to the newest point where some wallet or network still has older
  transfers unread. Rows older than that are held back (with a count and why) until "Load older" reads further; the
  rows at the boundary itself wait too, since another transfer at that moment may not be read yet.
- **Filters and export:** wallet, network, received / sent / between my wallets, search, hide likely spam (the
  Activity tab's spam and address-poisoning rules, per wallet); CSV with wallet and label columns. Plan limits are the
  Activity tab's (older pages, CSV with a free account).
- **Texts:** in 7 languages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 837 passed (new merge tests: own moves once,
the sender's side kept, held-back rows and what to read next, older pages, spam). Build passed. Browser: the new
Portfolio activity test and the Portfolio tests 8/8. Full run: 430 passed, 4 failed; reruns failed different
live-node tests each time (transaction pages, the timestamp converter, ENS) with "couldn't reach the blockchain right
now" from the free public nodes, which were refusing this workspace after a day of live tests. None of them use the
changed code.

## Token Market & Charts, Stage 1 (2026-12-04)

Owner's choice "Token Market & Charts" (M5.5, approved 2026-11-20).

- **Market tab on every token page** (/token/<chain>/<address>/market; the Security tab is unchanged and the tabs
  are now links): the token's pools on the exchanges CRYPY reads (up to 8, by value), price, 24h change, volume and
  trades (buys and sells), total liquidity, a candlestick chart with volume (1m, 5m, 15m, 1h, 4h, 1d; TradingView
  Lightweight Charts, Apache-2.0, attribution logo kept, loaded only on this tab), the 100 most recent trades with
  links to the address and transaction, and liquidity added and removed. Updates every 15 seconds while open.
- **Where the trades come from:** each pool's token movements in Alchemy's Transfers API (into and out of the pool,
  both tokens, newest first, up to 3 pages each way or 7 days), grouped per transaction: token out + paired token in
  = buy, the reverse = sell, both in or out = liquidity added or removed; anything else is left out. Free nodes only
  search a few hundred blocks of swap events at a time, so they can't give days of history. A pool's history is read
  once, kept in server memory (10 minutes after the last viewer) and topped up with new blocks only, shared by
  everyone looking at it.
- **Honest labels:** how much history was read ("whole history" or "the N most recent movements, back to <date>"),
  24h figures only when the history reaches back 24 hours, USD at today's price of the paired coin (stated), an
  older reading marked when a refresh fails, warnings for low liquidity (< $10,000), new pools (< 3 days) and
  liquidity almost all in one pool, and a reminder that trading activity says nothing about safety. No buy or swap
  buttons.
- **Texts:** in 7 languages.
- **Not yet:** pool designs CRYPY doesn't read (Uniswap v4, Curve, Balancer, LFJ, SyncSwap); trades routed through a
  pool that holds no tokens itself (v4 singleton); long history (Stage 2 indexer); the paired coin's price at the time
  of each trade. A run with a real Alchemy key wasn't possible here (no key in this workspace); the trade logic was
  checked against real pools instead (below).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: new market tests (trades, liquidity, netting,
cut-off blocks, candles, 24h figures, transfer parsing) pass. Live, on free nodes: a Uniswap v2 WETH/USDC pool on
Ethereum and a PancakeSwap v3 CAKE/USDT pool on BNB Chain, their real Transfer logs turned into trades by the same code
and compared with the pools' own Swap events: every swap transaction became exactly one trade in the right direction,
and no trade lacked a swap. Full unit run: 832 passed (with a 30 s time limit; at the default 5 s some database tests time out on this 2-core
machine when the browser suite runs at the same time). Build passed. Browser: 430 passed and 2 failed in the full run
(452 tests incl. the 4 new ones): the Transaction Preview input test on desktop and mobile, while unit tests ran on
the same machine; it passed 6/6 when rerun alone (page unchanged). The new Market tests and Token Security 12/12.

## Holder Snapshot (2026-12-04)

Owner's choice "Holder snapshot", with access "Preview free, full list paid".

- **New tool `holder-snapshot`** (/tools/holder-snapshot): every holder of an ERC-20 token at the latest block, the
  last block before a UTC date and time, or a block number. The server reads the token's whole transfer history
  (Alchemy `alchemy_getAssetTransfers`, 1,000 a page, up to 150 pages = 150,000 transfers), adds up balances, then
  checks the 5,000 largest against the token's own `balanceOf` at that block. Where they differ (rebasing or
  reflection tokens) the token's figure is shown and marked. The 1,000 largest get a type (wallet, EIP-7702 wallet,
  contract) and labels: the token itself, its liquidity pools, lock contracts, burn addresses, known contracts.
- **Access:** everyone sees the holder count, top-10/top-50 shares, supply and the 50 largest holders. The full list,
  its filters past 50 and CSV/Excel/JSON exports are included in Pro, or unlocked per snapshot for 1 scan credit per
  100 holders (signed-in people). Snapshots a day: 2 without an account, 5 signed in, 10 with Pro. A snapshot that
  fails for CRYPY's reasons (allowance used up, node error, too many transfers) gives the day's use back; the same
  "now" snapshot asked for within 10 minutes is shared and doesn't use one.
- **Jobs:** in server memory, at most 2 running and 10 waiting, one per person at a time, kept for an hour, never
  linked to who asked. The page follows the job (id in session storage, so a reload picks it up).
- **Texts:** tool page, FAQ, widget, Pro page rows and usage name in 7 languages.
- **Sidebar:** rows 0.5 px tighter so all tools still fit a 1440×900 window.
- **Not yet:** only networks with an Alchemy transfers API (the 8 live ones where a key is set); tokens over 150,000
  transfers (major stablecoins) are refused; the live run with a real key wasn't possible here (no key in this
  workspace), so the first real snapshot should be checked on the server.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: new holder-snapshot tests pass (replay, ranking,
shares, unlock cost, plan limits, transfer parsing); full run 820 passed, 6 timed out at 5 s on this 2-core machine
and all passed when rerun alone (none touch this tool). Build passed. Browser: 426 passed and 2 failed in the full run (448 tests incl. the 4 new
ones): the desktop sidebar overflowed by 10 px with the 7th wallet tool (fixed: rows 0.5 px tighter), and the Tx
Preview hand-over test, which passed on rerun (page unchanged). After the fix and a new build: layout, Tx Preview and
Holder Snapshot specs 24/24.

## Finishing the new networks: payments, lockers, more exchange designs (2026-12-04)

Owner's choice "Finish the new networks".

- **Payments:** CRYPY Pro, scan credits and batch-revoke fees are now accepted on Optimism (5 confirmations),
  Avalanche (3) and Linea (5), in the coin and USDT/USDC (16 stablecoin options in all). Recent-state reads for the
  batch-revoke fee check were tested on each chain's nodes.
- **Lockers:** UNCX Uniswap v2 and v3 lockers on Optimism and Avalanche, UNCX's older Trader Joe and Pangolin lockers
  and Team Finance on Avalanche (addresses from UNCX's repositories; code compared with the deployments already in
  use; read methods checked by the liquidity live test). Linea has no UNCX, Team Finance or PinkLock deployment, so
  locked liquidity there still shows as held by a contract.
- **New exchange designs** (`server/chains/evm/pool-lookup.ts`, shared by prices and token security):
  Solidly-style volatile pairs (Velodrome, Aerodrome, Etherex legacy, Lynex legacy), concentrated pools keyed by tick
  spacing (Velodrome and Aerodrome Slipstream, Etherex), Nile's fee-tier pools and Algebra pools (Lynex). Prices now
  found for VELO on Optimism and, on Linea, ETH, WBTC, wstETH, weETH and ezETH (before: none). Base gains Aerodrome as
  a deeper source for AERO, cbETH and wstETH. Linea's ETH is now priced on Linea (Etherex); the Ethereum fallback
  stays for when its pools thin out.
- **Trade test contract:** a Solidly-pair branch (the pair is called directly: quote, send, swap what arrived, so a
  transfer fee shows as tax) and the `algebraSwapCallback` and `ramsesV2SwapCallback` names (Lynex, Nile). Rebuilt
  with solc 0.8.28; the local EVM check now also measures a 1% fee token on a Solidly pair (buy, transfer and sell
  all 1%). Every design was run alone on real pools (live test).
- **Texts:** the exchange list in the Token Security FAQ (7 languages); the two last "5 EVM chains" descriptions now
  say 8.
- **Not yet:** LP positions of the new concentrated designs aren't read (holders show as not found); LFJ Liquidity
  Book on Avalanche (its WAVAX–USDC pools hold under $6k today; prices come from Trader Joe and Uniswap); SyncSwap on
  Linea (another pool design); a second Aerodrome Slipstream factory seen on-chain wasn't confirmed as official.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 819 passed + 1 timing test that passed on its
own rerun. Live: 100 passed (chains, new chains incl. every design alone, security, liquidity, prices, transactions).
Local EVM trade-test check: 8/8. Build passed. Browser: 423 passed, 1 Tx Preview input test failed once on mobile
and passed 12/12 on rerun (page unchanged).

## More networks: Optimism, Avalanche and Linea (2026-12-04)

Owner's choice "More networks". Every tool now covers 8 EVM chains. Everything below was checked against real nodes
on 2026-12-04 (no paid service):

- **Config:** `config/chains.ts` entries (Optimism 10, Avalanche C-Chain 43114, Linea 59144), free public nodes
  (publicnode, the chains' own nodes, dRPC), Alchemy networks `opt-mainnet`, `avax-mainnet`, `linea-mainnet`,
  `OPTIMISM_RPC_URLS` / `AVALANCHE_RPC_URLS` / `LINEA_RPC_URLS` (optional), wallet (wagmi) chains, CSP hosts, badges.
- **Balances, portfolio, batch scanner:** common tokens checked on-chain (decimals, checksums); batch-scanner picks
  (USDT, USDC, DAI, WETH, WBTC, LINK, OP, WAVAX, BTC.b, LINEA).
- **Prices:** Uniswap v2/v3 (Optimism); Trader Joe, Uniswap v3, Pangolin (Avalanche); PancakeSwap v3, Uniswap v3,
  PancakeSwap v2 (Linea). Linea's ETH pools on these exchanges hold under $5,000 of stablecoins, so Linea's ETH price
  is taken from Ethereum (same coin; new `nativePriceFrom`, latest prices only, labelled with its source).
- **Token Security:** trade test and pool discovery on each chain (routers' `factory()` checked; Trader Joe and
  Pangolin routers use `WAVAX()`). No lockers listed yet on these chains (official addresses not confirmed): locked
  liquidity there shows as held by a contract, never as locked.
- **Approvals, Transaction Checker, alerts:** known routers, aggregators and Permit2 per chain (each has code; v2/v3
  routers' factories match), recent-event windows of 10,000 blocks (tested on the free nodes), confirmations and
  block times for alerts.
- **Gas:** Optimism's Ethereum data fee from the OP-stack GasPriceOracle (as Base); Avalanche and Linea have none.
  Gas pages `/gas/optimism`, `/gas/avalanche`, `/gas/linea` with their own explanations in 7 languages.
- **Transaction Preview:** offered on 7 chains; not on Avalanche, whose free nodes don't answer `eth_simulateV1`
  (new `simulate` capability; the API refuses it too).
- **Token check pages:** 29 more curated tokens (79 in all).
- **Fixes found on the way:** a date → block search failed on Optimism and Avalanche because some free nodes answer
  "no such block" for old blocks: those blocks are now asked of each node in turn. A batch read at a block from before
  Multicall3 existed now moves to the latest block (or, for a past-date scan, to another node) instead of failing.
- **Batch Scanner layout (owner report, same day):** with 8 networks the Chains and Assets panels outgrew the address
  list. Chains now sit beside the list in one column (both cards end level), Assets has its own full-width row, each
  token's contracts show as compact chips (decimals once when equal), the coin line lists each symbol once, and pick
  labels say "7 of 8 networks" instead of naming one chain wrongly. Checks: all unit tests, build, browser suite
  423 passed + 1 slow live ENS look-up that passed on rerun.
- **Not on the new chains yet:** payments (CRYPY Pro checkout stays on the 5 earlier chains), internal transfers in
  Activity, lockers. Alchemy's transfer history and wallet discovery on the new networks are used when the key allows
  them; otherwise the pages fall back to the chain's own recent data, as on the other chains.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 820 passed (new: chain list and capabilities).
Live (real nodes): chains-live 45/45, new-chains-live 15/15, security, liquidity, gas, transactions, batch, prices,
preview, approvals, past-scan and contract-reader live tests all passed. Build passed. Browser, full run: 424 passed,
20 skipped, 0 failed.

## Fix: Alchemy units over-counted; token discovery when the allowance is used up (2026-12-04)

Found from the owner's server log (`BudgetExhaustedError: Daily budget used up for alchemy`), /admin (928,426 of
923,142 units today) and Alchemy's dashboard (about 1.26M units this month in total, about 345k forecast for today).

- **Cause:** CRYPY counted the Portfolio API's "Token Balances By Wallet" call (wallet chain discovery on address
  pages, R2) at 1,000 units; Alchemy's table says 200. With about 725 such calls today, CRYPY counted about 580k units
  that Alchemy never charged, so it stopped using Alchemy for the day while about two-thirds of the real allowance was
  left. Now 200, and the table also lists eth_simulateV1 (40), eth_feeHistory (10), alchemy_getTokenMetadata (10) and
  the common 20-unit methods (checked against Alchemy's published table 2026-12-04).
- **Token discovery:** a run isn't started (and the day's search isn't counted) when Alchemy's allowance is used up;
  a run that hits it stops with "paused until 00:00 UTC. This search wasn't counted." and gives the search back
  once; a failed chunk gives its wallets back to the run, so retries don't end it as "ended" (what the owner saw).
- **Owner step:** today's counter in the database still holds the old, too-high number. After the update, set it to
  Alchemy's figure (see the reply on 2026-12-04); from then on the processes add their own counts to it.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 817 passed, 85 skipped (new: Alchemy unit
costs, run give-backs). Build passed. Browser, full run: 424 passed, 20 skipped, 0 failed (new: the discovery
"allowance used up" message).

## Batch Scanner: balances at a past date or block (Part B, 2026-12-04)

Owner: "build next" (away; the last open Batch Scanner Part B item was taken).

- **New option "Balances at"** under the scan mode: Now (default), a past date and time (UTC, every chosen network)
  or a block number (one network). Pro only, server scans only; for others the options are shown disabled with a
  "Pro" badge and a link to /pro, and the server refuses (`past-pro`).
- **How:** the scan route works out, per network, the last block at or before the time (`evmBlockAtTime`; a time
  in the future or a block not yet mined is refused, `past-future`) before anything is charged. The job reads every
  row at that block: the engine takes it as the pinned block; past-date readers add Alchemy (which keeps every
  block) and never fall back to the latest block (`readBatchBalances(…, strict)` → `NoStateError`, the node is
  rested and another asked). Free nodes without old state (publicnode) are skipped; dRPC on Ethereum and Alchemy
  answer.
- **Results:** a note above the table: "Balances as of 2025-06-30 12:00 UTC. block … on Ethereum · …". Values use
  today's prices (said under the option); tokens created after that block show as unreadable.
- Translations: all new texts in the 6 Beta languages; /pro lists "Balances at a past date or block".

**Not checked here:** a full past-date scan through Alchemy (no key in this workspace). Owner check after the update,
with a Pro account: scan a few wallets at a date a month ago and compare one balance with an explorer's
"balance at block".

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 816 passed, 85 skipped (new: UTC reading of
the date, every row at the asked block with the past readers, no fallback to the latest block, long rest for nodes
without old state); live (`LIVE=1`): an Ethereum scan at block 18,874,368 read every row at that block and matched an
independent `eth_getBalance`. Build passed. Browser, full run: 424 passed, 20 skipped, 0 failed (new: the Pro gate on
the page and on the server).

## Fixes: wallet disconnect and sign-out, Pay with no wallet, token discovery errors (2026-12-04)

Reported by the owner with screenshots.

- **Disconnecting now also signs out.** Before, "Disconnect" in the wallet window only disconnected the wallet; the
  CRYPY session stayed, so Watchlist and /pro still showed the account as signed in. While signed in the button now
  reads "Disconnect and sign out", says so underneath, ends the session and reloads the page.
- **"Pay from my wallet" with no wallet connected** did nothing (the wallet code wasn't loaded). It now opens the
  wallet window and says which wallet to connect ("Connect the wallet you signed in with (0x…), then press Pay
  again"). Once connected the window closes and the page says to press Pay; nothing is sent until then. A different
  account now names both addresses.
- **Token discovery "couldn't be run right now" on the server:** the cause isn't visible from here. Now each request
  is retried twice on limits, outages and proxy error pages; a network that still fails is reported under its own
  heading with the reason (e.g. "HTTP 524") while the other networks carry on; requests hold 10 wallets instead of
  20; token names are read for at most 8 s; and the server logs one line per network and minute when wallets'
  token lists fail (`[crypy] token discovery on <chain>: …`, keys removed). Owner check: try again after the update;
  if it still fails, send the reason shown on the page and the log lines.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 812 passed, 84 skipped. Build passed. Browser,
full run: 422 passed, 20 skipped, 0 failed (new: Pay with no wallet opens the wallet window and never sends, disconnect
signs out; discovery reports a failing network and keeps going).

## Batch Scanner extras: gas, ENS names, token discovery (Part B, 2026-12-04)

Owner approved ("go next", then chose "Batch Scanner extras").

- **Wallets that can't pay gas:** after a scan, the page reads today's fees (the Gas Tracker's shared reading) and
  marks every wallet that holds tokens but has less coin than one token transfer costs now at the average fee (plus
  the rollup data fee on Base and Arbitrum). A notice gives the count and the cost per network; a filter shows only
  them; a fuel mark sits next to their coin balance; "Copy wallets that can't pay gas"; the exports get a column
  "Enough gas for a token transfer" (yes / no). Free, worked out in the browser.
- **ENS names:** "Show ENS names" reads the primary names of up to 2,000 scanned wallets from ENS on Ethereum (200 per
  request, batched into multicalls; only names that point back to the wallet and are in normalized form). Names show
  under the label, are searchable, and go into the exports ("ENS name"). Free.
- **Find other tokens these wallets hold:** looks through a sample of the scanned wallets with Alchemy's token index
  (first 100 tokens per wallet), then lists per network the tokens they hold: how many wallets hold each, the total
  held, the value (on-chain prices for the 30 most widely held), likely spam hidden behind a switch. "Add to scan" puts
  a token into the next scan (up to the usual 5), then "Scan again". Plan limits: wallets per search 25 / 100 / 500
  and searches per day 3 / 10 / 50 (visitor / free account / Pro), shown on /pro. Runs are kept in server memory for
  30 minutes; addresses aren't stored or logged.
- Translations: all new texts in the 6 Beta languages.

**Not checked here:** token discovery against real data (this workspace has no Alchemy key; tested with fixed
answers). Owner check after the update: scan a few wallets that hold several tokens, press "Find tokens" and compare
the list with their address pages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 812 passed, 84 skipped (new: gas cost per chain
incl. rollup fees, enough/short/unknown, discovery totals across chunks, ranking with spam last, prices, scan
columns, wallet samples, run allowances); live ENS test (`LIVE=1`) passed. Build passed. Browser, full run: 420
passed, 20 skipped, 0 failed (new: the three extras after a real scan, with fixed fee, name and discovery answers).

## Transaction Preview (2026-12-03)

Owner approved ("go").

- **New tool `/tools/tx-preview`** (Security): paste a transaction request (JSON as a wallet or dApp shows it,
  eth_sendTransaction's params or the whole JSON-RPC call) or a signed raw transaction (its sender is recovered from
  the signature in the browser), check the network and the sender, press Preview.
- **How:** `POST /api/v1/tx-preview` simulates the call on top of the latest block with `eth_simulateV1`
  (`traceTransfers`, `validation: false`) through the usual provider rotation. Free public nodes answer it on all 5
  live chains (checked 2026-12-03). Nothing is signed or sent; the request is not stored or logged.
- **What it shows:** would succeed or fail (with the revert reason), what the sender would send and receive (coins,
  tokens with approximate USD, NFTs by id; wrapping shows as the coin out and the wrapped token in), the permissions it
  gives (amount, unlimited, approve-all, single NFT, revokes), who it interacts with (contract / wallet / EIP-7702
  smart account, source verified or not, known name), the function name, gas used and the block.
- **Findings and verdict** (never "safe"): drainer-list addresses, unlimited or approve-all permissions, permissions
  to plain wallets, contract calls where assets only leave, unverified contracts, data sent to an address with no
  code, EIP-7702 delegations in the request (not simulated), reverts. Caveats: current state only, contracts can
  detect simulations, the network fee isn't included.
- **Signature Safety Checker:** a pasted transaction request now offers "simulate it in Transaction Preview"; the
  request is handed over in the tab's session storage, never in the link.
- Rate limit 15 previews a minute per visitor; visitor outcomes recorded as `tx-preview` (admin dashboard).
- Desktop sidebar rows 2 px tighter so every tool still fits on a 1440×900 screen.
- Translations: all texts in the 6 Beta languages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 805 passed, 83 skipped (new: request parsing incl.
signed raw transactions, net changes, NFTs, wrapping, findings and verdicts, revert reasons); live simulation tests
(`LIVE=1`, 4 passed: coin send, unlimited USDT approval, WETH wrap with USD, BSC revert). Build passed. Browser, full
run: 414 passed, 20 skipped, 4 failed: the sidebar fit (fixed above, then passed), and 3 live-data tests (ENS and two
old Ethereum transactions: publicnode no longer returns old receipts and dRPC was rate-limited during the run); all
passed on re-run.

## Stabilization S4: background worker as its own service (2026-12-03)

Owner approved ("lets go"; Urdu and Arabic not needed now).

- **What changed for the server:** the background work (alerts checker and delivery, Telegram bot, payments, scans of
  saved lists, Pro reminders, health checks, daily token checks, safety lists, housekeeping) now runs in its own
  service, `crypy-worker` (the same build, `next start` on port 3100 of this machine only; nginx never sends
  visitors there). The website instances (crypy@3000/3001) only serve visitors. A slow job or a crash in the
  background no longer slows down or stops the site, and the reverse.
- **Updates:** `update.sh` starts the new website, switches nginx, then restarts the worker on the new build. The new
  website holds the background work until the worker answers, then `.crypy-worker` names `worker`; if the worker
  doesn't start, the website keeps the work (nothing stops) and the update prints how to see why.
- **Limits shared correctly between the two:** per-second and per-minute limits are split by `CRYPY_RATE_SHARE`
  (website 0.7, worker 0.3: Alchemy 175 + 75 of 250 CU/s, GoPlus 21 + 9 of 30 a minute). Daily budgets are now
  shared through the database: each process adds what it counted since its last save and takes today's totals back
  every minute (before, the last save of one process overwrote the other's count).
- **The website reads what the worker reports:** which chains the alerts checker could search comes from the new
  `worker_status` table (migration 0013).
- **Saved lists:** when the worker service starts, lists the previous worker was scanning are released and run again
  at once (instead of waiting 3 hours).
- Checked here with a real PostgreSQL 16 and both processes running from the production build: website answers, the
  worker runs the jobs (safety lists, token checks, health round, checker status saved), the website runs none.
  Memory: website about 210 MB, worker about 290 MB.
- **Not moved:** visitors' server scans (Batch Balance Scanner) still run in the website process, because the page
  follows them in that process's memory; an update still ends a scan that is running (as before).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 791 passed, 79 skipped (new: worker naming and
take-over, rate shares, scripts, shared daily usage between processes, saved-list release). Build passed. Browser,
full run: 407 passed, 20 skipped, 1 failed (Timestamp converter, live data; passed on re-run).

**Owner check after the update:** `systemctl status crypy-worker --no-pager` shows "active (running)", and
`cat /opt/crypy/app/.crypy-worker` shows `worker`. Check memory with `free -m` (the worker adds about 300 MB).

## Paid features Part 4: hardware wallets page (X-30, 2026-12-03)

Owner approved ("go next").

- **Page `/hardware-wallets`** (indexable, in the sitemap, linked from every page's footer): why use a hardware
  wallet, what to compare, five makers in alphabetical order (BitBox, Keystone, Ledger, Tangem, Trezor) with their
  current models, a plain description and feature chips, a button to each maker's own store (new tab), how to buy
  and set one up safely, how to use it with CRYPY (Approval Checker, Signature Check), and a "not advice" note.
- **Affiliate links:** `src/config/hardware-wallets.ts`, one entry per maker with `url` (the maker's store) and
  `affiliateUrl` (empty). When the owner adds an https affiliate link, the button uses it with
  `rel="sponsored nofollow noopener noreferrer"`, shows "Affiliate link", and the page shows the disclosure; until then
  it says "CRYPY earns nothing from the links on this page". No prices, ratings or reviews (prices change; the makers'
  stores are the source); the order is alphabetical and never depends on a commission. No logos (trademarks).
- Facts checked on 2026-12-03 against the makers' sites and 2026 reviews (lineups: Ledger Nano S Plus, Nano X, Nano
  Gen5, Flex, Stax; Trezor Safe 3, 5, 7; Keystone 3 Pro; BitBox02 and Nova; Tangem cards).
- Translations: all texts in the 6 Beta languages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 784 passed, 79 skipped (new: links https only,
affiliate links used only when https, every wallet and feature has text). Build passed. Browser, full run: 408
passed, 20 skipped, 0 failed (new: the page's order, links, safety text, no prices, footer link; accessibility of
/hardware-wallets and /account/lists).

## Paid features Part 3: Bulk scan Pro (X-28, 2026-12-03)

Owner approved ("go", with Claude's recommendation: weekly for any size, daily up to 2,000 wallets).

- **Saved lists (Pro):** in the Batch Balance Scanner, "Save this list" keeps the addresses, chains and tokens on the
  account (labels stay in the browser), with a name, a re-scan choice (only when asked / every week / every day) and
  Telegram alerts on changes. Up to 20 lists of up to 10,000 wallets. "Load a saved list" puts one back in the scanner.
- **Re-scans:** the first scan runs a few minutes after saving; then weekly or daily, or "Scan now" (once every 10
  minutes). The background worker runs one due list at a time through the same scan engine and line as visitors'
  server scans. Lists of people whose Pro ended stay saved and wait (no scans, "Scan now" refused).
- **What changed:** each scan is compared with the one before: balance changes per wallet, chain and asset (up to
  2,000 listed), wallets that changed, went up or down, were newly funded or emptied, and cells that couldn't be
  compared. The last 5 scans are kept per list.
- **Pages:** /account/lists (all lists: last and next scan, re-scan choice, alerts, Scan now, Load in scanner, Delete)
  and /account/lists/{id} (rename, history of kept scans, "What changed" table, balances with scan-time USD values,
  CSV download). Linked from Plan and usage. Private (noindex, under /account in robots.txt).
- **Alerts:** a Telegram message (English, like the other alerts) when a scan finds changes and the list's alerts are
  on, linking to the list's page.
- **Plans:** new limit `savedLists` (0 / 0 / 20) on the Pro page table and Plan and usage. Pro card: "Saved lists,
  re-scanned every week, with change alerts".
- **Privacy:** the privacy page and the scanner's "Is my list stored?" answer now say that a list saved with Pro is
  kept on the account with its last 5 results until the list or account is deleted, and is in the data download.
  **These sentences are new legal text: please have your lawyer look at them.**
- **Server:** migration 0012 (`scan_lists`, `scan_results`); `/api/v1/scan-lists` (+ `/{id}`, `/{id}/run`,
  `/{id}/results/{resultId}`); worker job `scan-lists` every 2 minutes; nginx allows 1 MB on `POST /api/v1/scan-lists`
  (a 10,000-wallet list is about 450 KB). Translations: all new texts in the 6 Beta languages.
- **Known limits:** many large daily lists would compete with visitors' server scans for the free providers' capacity;
  watch the scan line on /admin as Pro grows. Alerts ignore quiet hours for now (like Pro reminders).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 782 passed, 79 skipped (new: schedules, input
cleaning, snapshots, comparison, saving rules and limits, ownership, due runs, 5 kept, alerts, Pro ended, busy line,
crash release, message text). Build passed. Browser, full run: 396 passed, 20 skipped, 2 failed (live-data tests:
Timestamp converter and ENS lookup; both passed on re-run). New browser tests: visitors and signed-in non-Pro see the
right messages and the server refuses; the Pro screens with stubbed server answers (save from the scanner without
labels, lists page, Scan now, a list's changes and balances, Load in scanner).

**Owner test needed (with your Pro account):** save a small list with weekly re-scans and alerts on, wait for its first
scan on /account/lists, press "Scan now" after 10 minutes, and check the "What changed" page.

## Fix: a large server scan looked stuck on "Starting…" (owner report 2026-12-03)

Owner report (screenshot): a 4,519-wallet, 5-chain scan on credits stayed on "Starting… 0%" with the header
"Scanning 1 wallets"; after a refresh the page found the scan again and showed it. What was found:

- The header, the "with a balance" count and the progress totals used the **editor's** list, which is capped by the
  plan's current limit. After the scan took the credits, that limit fell (to 1), so the page said "Scanning 1
  wallets" and "0 / 1". They now use the scan's own list.
- "Empty addresses" counted wallets not read yet (4,519 while nothing was read). An address is now empty only when
  every chain was read and found nothing.
- The page never applied a progress answer before the refresh. The server side was tested here with the same size
  (4,519 wallets × 5 chains on credits: created in 47 ms, all 22,595 cells read in 6 s), so the progress requests
  themselves weren't getting answers in the browser. The exact reason can't be seen from here (server and Cloudflare
  logs are on the owner's side). Changes so it can't be silent again, and so the reason shows:
  - each progress request gives up after 20 s and is asked again; answers that aren't JSON (a Cloudflare or nginx
    page) are recognised, and `Retry-After` is honoured;
  - after 15 s without an answer the page says so, with the reason ("timeout", "offline", "HTTP 429", an error
    code), and that the scan keeps running on the server;
  - a large scan's rows now arrive in steps of 5,000 (`MAX_VIEW_ROWS`, about 0.7 MB) instead of one answer of
    several MB; the page asks for the rest at once (`more`).
- Credits were charged correctly (the server tests the same case: free scan's 100 wallets, the rest on credits).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 774 passed, 79 skipped (new: rows in steps,
none lost or repeated; an address still being read isn't empty). Build passed. Browser, full run: 390 passed, 20
skipped, 0 failed (new: progress answers blocked with a 429 page → the notice names it and clears once answers
return).

## Fix: large server scans couldn't start (owner report 2026-12-03)

Owner report (screenshot): a 4,976-wallet list paid with credits showed "The scan couldn't be started. Please try
again." Cause: nginx accepts request bodies up to 64 KB, and a 4,976-wallet list is about 220 KB, so nginx answered
413 (an HTML page) before the app saw the request. The page couldn't read that answer and showed the generic message.

- `scripts/server/nginx-site.sh`: `location = /api/v1/batch-scans` allows 1 MB (10,000 wallets are about 450 KB; the
  app keeps its own 600 KB cap). Every other route keeps 64 KB. Applied by `update.sh`, which rewrites the nginx site
  and keeps the old one if `nginx -t` refuses it.
- The page now says when a list is too large for one scan instead of "try again".
- Wording: the browser option no longer says "Bigger lists" (it isn't bigger when credits raise the server limit); the
  ready line reads "Ready — addresses: 4,976 · chains: 5 · assets: 1" (no "1 assets", number formatted); the limit chip
  names the limit ("24 over your limit of 4,976, not scanned"). Translated into the 6 Beta languages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 773 passed, 79 skipped (new: a 4,976-wallet
list on credits is accepted and the nginx rule is present). Build passed. Browser, full run: 387 passed, 20 skipped,
1 failed (the live ENS lookup test, unrelated; passed on re-run). New: a 413 answer shows the "too large" message.

## Paid features Part 2: batch revoke (X-27, 2026-12-03)

Owner approved ("go"). Several approvals on one network are now removed in one wallet confirmation.

- **How it works:** on the approvals page, "Revoke N on <network> in one confirmation" appears under the flagged
  summary and on each group with 2 or more approvals on one network (up to 20; the chain filter picks another network).
  The dialog checks that the wallet can batch atomically (EIP-5792), tests every revoke against the latest block, shows
  the list and the fee, and opens the wallet once. All calls happen together or none do. The result shows each
  approval as cleared or not, read again from the chain.
- **Price:** $1 per batch in the network's own coin, added as the last call of the same batch to CRYPY's treasury
  constant; free with Pro. No account is needed to pay the fee. Revoking one at a time stays free, and the dialog
  always offers it (also when the wallet can't batch, the fee can't be prepared, or anything fails).
- **Safety:** only the new `batch-revoke-runner.ts` may send a batch (ESLint: `sendCalls` only; unit scan: exactly one
  call, built by `buildBatchRevoke`). `assertBatch` refuses any added, changed, reordered or redirected call, a fee in a
  token, from another wallet, on another network or to another address. Nothing is sent before the click.
- **Server:** fee quotes and reports (`/api/v1/batch-fee`), checked on-chain; inside a batch the fee is read from the
  treasury's balance change in that block (batch fee only). Usage lines "Batch revoke" on Plan and usage (fee paid or
  included in Pro); fee payments appear in the payment list and admin earnings.
- **Pro page:** "Coming soon" removed; batch revoke is a listed Pro feature; intro updated.
- Translations: all new texts in the 6 Beta languages.
- **Known limits:** wallets without atomic batching on that network (many today) get the one-at-a-time flow. A wallet
  that sends batches through ERC-4337 sends from another address, so its fee isn't recognised (`wrong-sender`; the
  revokes themselves work). The fee check needs recent state from the node; if it can't be read, it is retried and
  given up after 6 hours, never credited unseen.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 772 passed, 79 skipped (new: batch builder and
final check, fee quotes, in-batch fee reading incl. unreadable state, fee and usage routes, signing scan extended).
Build passed. Browser, full run: 383 passed, 20 skipped, 3 failed — two were the Pro page test still expecting
"Coming soon" (updated), one a first-load timing failure in an approvals test; all 20 Pro and approvals tests then
passed on a re-run (new: wallet that can't batch gets the free flow with nothing sent; wallet that can batch gets one
`wallet_sendCalls` with the exact zeroing calls, atomic, and the fee to the treasury last).

**Owner test needed:** with a wallet that supports batching (for example MetaMask with smart-account features on
Ethereum or BNB Chain), revoke 2 small approvals in one confirmation and check the $1 fee arrives.

## Billing foundation: fair credits, usage, Plan and usage page, reminders, admin payments (2026-12-03)

Owner report: after buying 5,000 credits and using the 10 free scans, the scanner refused ("today's 10 scans used")
although credits were left; usage and credits weren't visible anywhere. Owner approved the plan: billing foundation
now, before batch revoke and Bulk scan Pro.

- **Fair credits** (`lib/plans/plans.ts` `scanCost`, the same rule on the page and the server): while today's free
  scans last, a scan is free up to the plan's wallets per scan and each wallet above costs 1 credit; once they're used,
  a signed-in person keeps scanning on credits (1 per wallet); visitors are refused past their limits. The free use is
  taken atomically; if another scan took the last one meanwhile, the scan is priced on credits instead.
- **Usage record:** new table `usage_events` (migration 0011, with `users.pro_reminder`): one line per server scan of a
  signed-in person (wallets, chains, free use, credits). Deleted with the account, pruned after 400 days, included in
  "Download my data" (with payments). `/api/v1/plan` now also returns today's free scans and when they start again;
  new `/api/v1/usage` (history and payments).
- **Batch Scanner:** a usage meter under "On CRYPY's servers" (free scans today with a bar, when they start again,
  free wallets per scan, credits) and a line before the Scan button saying what the scan will use, or why it can't
  run and what to do (with "Buy credits"). Scan is disabled when the server would refuse. Numbers formatted
  ("6 / 5,100"). The plan is one shared store on the page and refreshes after every scan.
- **Plan and usage page** (`/account`, private: noindex, robots-disallowed): plan with end date and days left, credits,
  today's free scans with a bar and reset time, your limits, what you used (date, scan size, free scan or credits),
  payments with transaction links and a downloadable receipt (HTML: receipt number, date, wallet, product, price,
  amount, network, CRYPY's wallet, transaction, what was added). Linked from the wallet menu (plan badge and credits)
  and from the Pro page.
- **Pro ending reminders:** a banner on every page in the last 7 days of Pro (only for people who used a wallet on this
  device; hideable), and Telegram messages 7 days and 1 day before the end (worker job `pro-reminders`, hourly, once
  each per end date; English like other alerts).
- **Admin → Payments:** earnings today / 7 days / this month / all time (value actually credited), the last 14 days
  as bars, payments to look at (not accepted, still checking, short or late) and the last 30 payments.
- Translations: all new texts in the 6 Beta languages (admin stays English).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 762 passed, 79 skipped (new: cost rule, Pro
reminders incl. sending once, earnings by credited value, usage history and pruning, and the scan route for signed-in
people: 10 free scans, then credits 1 per wallet, refusal when credits run out, credits only for wallets above the
free limit). Build passed. Browser, full run: 382 passed, 20 skipped, 0 failed (new: Plan and usage signed out and
signed in, wallet menu badge and link, scanner meter and cost line; accessibility on /en/account).

## Pro page redesign (owner request 2026-12-03)

Owner: the Pro page didn't look professional enough; build the redesign directly (no mockup first).

- **Hero:** headline, one line on who Pro is for, "Get Pro" and "Compare plans", and four trust points (pay with
  crypto, no automatic renewal, paid from your own wallet, checked on the blockchain).
- **Pricing:** Free and Pro cards with a Monthly / Yearly switch (yearly first: $49 a year, "$4.08 a month, paid
  yearly", "Save 32%"), a feature checklist and a button on each card; batch revoke marked "Coming soon". "Get Pro"
  picks the plan in the checkout and scrolls to it. Pay as you go in its own strip with "Buy scan credits".
- **Always free:** six safety features in a grid, with "paying never changes what a check says".
- **Comparison table:** grouped (scanning, tracking and alerts, exports and history), the Pro column highlighted, each
  plan's note under its name; fits a phone without sideways scrolling.
- **Checkout:** three numbered steps (what to buy, network with chain logos, coin with logos) beside an order summary
  with the total; it can be filled in before signing in, and the summary's button is "Connect and sign in" until
  then. The quote shows a three-step progress line (amount ready, sent and confirming, added to your account), the
  exact amount, the wallet with a copy button and the time left. History with status chips.
- **FAQ** opens one question at a time; a closing "Ready for bigger scans?" band.
- USDT and USDC logos added (`public/coins/`, cryptocurrency-icons, CC0-1.0). No new dependency.
- All texts in the 6 Beta languages. No fake reviews, user counts or countdowns.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 754 passed, 79 skipped. Build passed. Browser,
full run: 376 passed, 20 skipped, 0 failed (Pro test updated: yearly/monthly switch, "Get Pro" picks the plan in the
checkout, network and coin choices, order total). Accessibility found one low-contrast badge ("Save 32%" on the
selected switch in light theme), fixed before the full run. Screenshots checked: desktop light and dark, phone.

## Paid features Part 1: owner's live test and fixes (2026-12-03)

- **Owner's real payments on crypy.org passed:** 6 USDT on BNB Chain (Pro, 05:16 UTC) and 1 USDC on BNB Chain (5,000
  scan credits, 05:24 UTC, tx 0x8366…bd7e from 0x73f5…39ab), both confirmed on-chain and credited.
- **Owner decisions:** the legal pages, including the payment paragraphs, were reviewed by the owner's lawyer; the
  treasury stays the owner's own wallet (no Safe).
- **Seen on-chain:** within two minutes of the first payment, two look-alike addresses (0xEa59eeD2…97bb and
  0xeA545a…E7bb) sent 0.00006 USDT to the treasury: address poisoning aimed at whoever copies the treasury address
  from its history. Checkout never uses copied addresses (it builds the payment itself), so it is unaffected.
- **Fixed:** the confirmation said "Added: 0 days of Pro, 5000 scan credits"; it now names only what was bought
  ("5,000 scan credits added", "30 days of Pro added"). Batch revoke isn't built yet (Part 2), so the page no longer
  sells it as if it were: "Coming soon" beside the $1 batch revoke and the "Batch revokes without a fee" row, and the
  Pro text and intro say it is coming. All 7 languages.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit (payments): 19 passed. Build passed. Browser:
Pro page and its accessibility tests 16 passed (new: batch revoke marked "Coming soon").

## Paid features Part 1: plan limits, crypto payments and CRYPY Pro (checklist #10, X-26, 2026-12-03)

Owner decisions 2026-12-03: free with limits plus Pro; prices Pro $6/month or $49/year, scan credits $1 per 5,000
wallets, batch revoke $1 (Part 2); payments in each network's coin or USDT/USDC on Ethereum, BNB Chain, Base,
Arbitrum and Polygon, straight to the owner's wallet `0xEa59…e7bb` (an ordinary wallet for now; a 2-of-n Safe is
advised before Pro is announced).

- **Three levels** (`src/lib/plans/plans.ts`, one table): visitor, free account (wallet sign-in), Pro.
  Server scan 50 / 100 / 10,000 wallets and 3 / 10 / 50 scans a day; browser scan 100 / 200 / 10,000; Excel and JSON
  export Pro only (CSV for everyone); portfolio 5 / 10 / 50; watchlist none / 3 / 50; Activity CSV with a free
  sign-in; older Activity pages 2 / 2 / all. Safety is never limited: token and contract checks, the approvals list,
  single revokes, signature and site checks, address and transaction pages, calculators, developer tools.
- **Enforced on the server** where the server does the work: Batch scans (wallets per scan, scans per day in
  `usage_counts`, counted atomically; visitors under a daily one-way hash of the IP), watchlist size (items kept when
  Pro ends; only new ones refused). Shown in the browser for browser-side work (portfolio, browser scans, exports,
  Activity pages), each with a link to /pro.
- **Scan credits:** a signed-in person can scan above the plan's limit, one credit per extra wallet, taken in one
  statement and given back if the scan doesn't start.
- **Payments:** quote (exact amount, 15 minutes; coins priced from on-chain DEX prices, rounded up) → the browser
  checks the payment against the treasury constant and the configured token before the wallet opens (`pay-runner.ts`,
  `sendTransaction` only) → the transaction hash is reported → the server reads the receipt (success, enough
  confirmations, sent by the signed-in wallet, native coin or token Transfer to the treasury) and credits in one
  database transaction. A hash is used once. Short or late payments are credited by value (coins within 2% count in
  full); late reports after a quote expired still count; a coin payment is never credited at zero when its price is
  missing (it waits). The worker re-checks every minute and gives up after 6 hours. Payment records stay after an
  account is deleted (bookkeeping), without the link to the account.
- **/pro page:** prices, what's always free, the limits table, checkout (sign-in, product, network, coin, quote, pay,
  status, history) and FAQ; linked from the footer and from every limit notice, in the sitemap (a sidebar link made the sidebar
  overflow a 1440×900 screen, so it was left out). Privacy and terms have new payment
  paragraphs (lawyer review still pending for the legal pages).
- **Old texts updated:** Batch Scanner (500 → plan limits), Portfolio (20), Watchlist (10).
- **Translations:** all new and changed texts in es, pt-BR, zh-CN, ru, tr, vi.
- **Not done here (later parts):** batch revoke with the $1 fee (#11), Bulk scan Pro saved lists and weekly re-scans
  (#12), hardware-wallet affiliate page (#13). No automatic refunds; refunds by contact.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 754 passed, 79 skipped (22 new: plans, payment
maths, the payment builder, daily uses, credits, quotes and settlement incl. short/late/expired/wrong sender, the
batch-scan route's plan refusals). Build passed. Browser: new `pro.spec.ts` (page, API sign-in rules, signed-in quote:
exact amount to the treasury, nothing sent when the wallet can't switch network), batch, watchlist and activity tests
updated to the limits; /en/pro added to the accessibility test. Full browser run: 373 passed, 20 skipped, 3 failed: the
sidebar no longer fit a 1440×900 screen with a Pro link (link removed from the sidebar), and two live-chain reads (an
unknown ENS name on Ethereum; an old Ethereum block's time on public nodes, "couldn't be read right now"). After a
rebuild the layout, ENS and gas files passed (the block-time test once more on its own: 6 of 6).

## Free-tools batch 2: checklist "make first" #5–#9 (2026-12-02)

- **#5 Address labels (F-014):** the Address Book (browser only, never sent) now shows everywhere an address is: under
  the address on its Overview, Approvals and Activity pages ("Add your label" / edit / remove in place) and beside
  every address link on transaction pages. An address that only looks like a saved one (same first and last
  characters) gets a red address-poisoning warning on its page. The book's storage moved to a shared store
  (`src/modules/tools/address-book/store.ts`) used by the tool and the labels.
- **#6 Add Network / Add Token (X-03):** new tool `/tools/add-network` (Wallet): each live network with its name,
  chain ID, coin, public RPC and explorer (copy buttons) and an "Add … to wallet" button; a token page gets "Add
  {symbol} to wallet" (hidden for names that contain links). Only `wallet_switchEthereumChain`,
  `wallet_addEthereumChain` and `wallet_watchAsset`: nothing signs or sends. The connected wallet is used when there is
  one (new WalletActions `addNetwork` / `addToken`), otherwise the wallet injected in the page, otherwise the connect
  dialog opens. Network details come from CRYPY's chain list only.
- **#7 ENS (F-247, F-248):** the search box accepts `.eth` names (normalized, ENSIP-15) and opens the address they
  point to; an unknown name gets its own message. Address pages show the primary ENS name, read through the ENS
  Universal Resolver on Ethereum, which returns it only when the name points back to the address (forward-verified);
  names not in normalized form are not shown. Cached 5 min (forward) / 1 h (reverse); outages are never cached.
- **#8 Contract Reader (F-186) and verified-ABI decoding (F-024):** new tool `/tools/contract-reader` (Developer).
  `GET /api/v1/contract/abi` loads the contract's functions from Sourcify (free, open; cached 1 day, "not verified"
  1 hour) and follows proxies: the current EIP-1967 implementation is read on-chain, Sourcify's recorded one is the
  fallback, and an unverified proxy in front of verified code still works. `POST /api/v1/contract/read` runs only
  view/pure functions of that verified ABI with arguments checked against their types (eth_call; at most 40 per
  request); a revert is reported as an answer, an outage as an error. Functions without inputs are read on load;
  amounts are also shown with the contract's decimals for supply/balance-like names. Write functions are listed,
  never called. The Transaction Decoder gets "Decode with a verified contract's code": only the contract address is
  sent; the call data is decoded in the browser. Token pages link to "Read contract". ABI input from Sourcify is
  treated as untrusted (only well-formed functions, size and nesting limits). New admin outcome rows "Contract code
  (Sourcify)" and "Contract Reader reads".
- **#9 Batch Scanner export (X-07):** "Export" menu with Excel (.xlsx), CSV and JSON. The .xlsx is written in the
  browser by a small dependency-free writer (`src/lib/export/xlsx.ts`: one sheet, bold frozen header, text as inline
  strings so nothing runs as a formula); amounts are Excel numbers (15 significant digits), while CSV and JSON keep
  every digit (JSON also has raw integers, decimals, contracts and the blocks read).
- **Translations:** all new and changed texts in es, pt-BR, zh-CN, ru, tr, vi.
- **Not done here:** ENS names other than `.eth` (DNS names on ENS); ENS avatars and text records; labels inside the
  Approvals and Activity tables (they are on the pages' headers and transaction pages); calling write functions.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 732 passed, 79 skipped (17 new; 3 new live
checks run with LIVE=1 against Sourcify and Ethereum: USDC proxy followed, vitalik.eth both ways). Build passed.
Browser, full run: 351 passed, 20 skipped, 3 failed: the Address Book test picked the search box by the word "Name"
(the search label now says "ENS name"; test made exact) and an in-text link without an underline (accessibility;
fixed, all such links in the batch underlined). The new pages were added to the accessibility test, which found a
copy button directly inside a definition list on Add Network (fixed). After a rebuild, the accessibility, Address
Book and batch tests were run again: all passed. New `wallet-safety-2.spec.ts`: 8 tests × 2 screens.

## Wallet-safety batch 1: checklist "make first" #1–#4 (2026-12-02)

Owner decision 2026-12-02: build the 15 "make first" picks of the feature checklist, safety tools first.

- **Public safety lists (new, shared):** two free lists whose terms allow commercial use, credited wherever they are
  shown: MetaMask eth-phishing-detect (DBAD licence; ~120,000 phishing domains, its list of real sites and its
  famous-site list for look-alikes) and ScamSniffer scam-database (GPL-3.0 data, "free for commercial use"; ~364,000
  phishing domains and ~2,500 scam addresses; the open copy is published 7 days late, which the pages say). The worker
  checks every hour and downloads once a day into the new `security_lists` table (migration 0009); every process
  reads it into memory at most hourly. Domains are kept as sorted 64-bit hashes (~4 MB in memory), not strings;
  entries with a path (one page on a shared host) are left out because CRYPY only ever receives a host name. A
  process with no stored copy says "no copy yet" and never guesses. `CRYPY_WORKER_SKIP=security-lists` turns the job
  off. New admin outcome rows: "Website Safety Check" and "Drainer address check".
- **#1 Signature Safety Checker (X-01):** the Signature Request Decoder renamed and extended (same page,
  `/tools/signature-decoder`). A verdict on top (danger / warning / check / no danger signs found: never "safe").
  New request types: transactions (approve, increaseAllowance, setApprovalForAll, transfer, Permit2 approve, coins
  sent, unknown calls, EIP-7702 authorization lists), EIP-7702 authorizations (chainId 0 = every chain; known smart
  accounts named; known sweepers flagged), Safe transactions (delegatecall, owner and module changes), and Sign-In
  with Ethereum messages compared with the site the visitor says they're on. Optional button: the request's addresses
  (and nothing else) checked against the drainer lists (`GET /api/v1/address-flags`, at most 20 addresses).
- **#2 Website Safety Check (X-02, new tool `/tools/site-checker`, Security):** the browser keeps only the host name
  (path, query and fragment never leave the page; the API refuses anything but a bare host). Verdicts: on a blocklist,
  look-alike of a famous site (MetaMask's rule: one edit away), caution (heuristic: punycode letters, bare IP, free
  hosting, a wallet/app name on a site that isn't its real one), on MetaMask's list of real sites (not a safety
  promise), or no list knows it. Shows when each list was downloaded. `GET /api/v1/site-check?host=`.
- **#3 EIP-7702 delegation check (F-046):** the address lookup now returns the delegate contract. The address page
  and its Approvals tab show one notice per chain where the wallet delegated: a known smart account (MetaMask
  EIP7702StatelessDeleGator v1.3.0, Uniswap Calibur v1.0.0 and v1.1.0, each confirmed from the publisher's docs), a
  known drainer (two sweepers from published security reports, or ScamSniffer's list: "the key is in a thief's
  hands"), or unknown (studies found most delegations point to sweepers). Also whether the delegate's source is
  published (Sourcify, 2.5 s wait at most). `src/config/known-delegates.ts` holds the named contracts with sources.
- **#4 Known bad spender list (F-054):** approvals to a spender on a drainer list are "Malicious (drainer list)" and
  need attention, with their own reason; GoPlus's reason wins when both flag it; a listed contract CRYPY names as
  official is "disputed" (never known-good). Applied when the report is served, so saved reports follow list updates.
- **Not done here:** fuzzy look-alike checks beyond MetaMask's famous-site list; path-level entries of shared hosts;
  real-time lists (ScamSniffer's live API is paid). More known smart-account delegates (Coinbase, Trust Wallet, OKX,
  Ambire…) are added once their addresses are confirmed from their own docs.
- **Translations:** all new and changed texts in es, pt-BR, zh-CN, ru, tr, vi.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 715 passed, 76 skipped (30 new). Build passed.
Browser, full run: 337 passed, 20 skipped, 3 failed: the signature tool's page title was over 60 characters (fixed:
titles shortened in every language) and two live-data transaction tests (a node answered "receipt not found" for
a known transaction). After the fix and a rebuild, the SEO, accessibility and transaction tests were run again: 79
passed, 3 skipped, 0 failed. New `wallet-safety.spec.ts`: 5 tests × 2 screens, all passed.

## R5: cleanup; infrastructure rebuild finished, feature freeze lifted (2026-11-28)

- **Owner decision (2026-11-28):** R5 cleanup, then more chains (R6), then new features.
- **Removed:** the B-035 all-chains token list (`wallet-tokens.ts`, its setting `CRYPY_WALLET_TOKENS` and its tests):
  switched off on the server since 2026-11-27 and replaced by R2 discovery and the per-chain list's first view. The
  balances health check now reads like a page does. Unused code found by a scan of imports and exports: a dropdown
  menu component from the original setup, `FactList`, `shortHex`, `featuredTools`, `cachedTxLookup`, two unused
  constants and one unused test helper. `getChainByCaip` stays (the lookup other chain families will need).
- **Checked, already on the new layer:** the transaction page, activity and the alerts checker read token details
  from the registry (since R1); approvals since R4. Left as they are, on purpose: the token page's "is this a token"
  check (needs the total supply read live) and the batch scanner's per-chain token check (asks each chain directly
  whether the contract is a token there).
- **Owner's server:** the `CRYPY_WALLET_TOKENS=off` line in `.env.local` is now ignored and can be deleted.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 685 passed, 76 skipped (11 tests of removed
code removed with it). Build passed. Browser: 330 passed, 20 skipped, 0 failed.

## Measured after R4 part 1 (2026-11-28)

- **Server, four runs after the update: 30, 31, 31 and 31 of 31 targets** (the one miss: gas 2.04 s on the first
  request after the update). Alchemy units per run 5,308–11,556.
- **Approvals, step times:** every step finishes within ~0.1 s of the GoPlus approval list (e.g. reads 7.0 s, prices
  7.0 s, Sourcify 7.1 s on BNB Chain): GoPlus's own answer time (about 3–13 s) is the floor of a fresh scan. Visitors
  see stored readings in 0.3 s meanwhile.
- **Activity: no change, and my diagnosis was partly wrong.** The run used 2,400 transfer-list units both before and
  after (20 calls: 2 per chain for 2 wallets): the two first-transaction calls were already being skipped by their
  1.5 s limit. The real cause is that the speed script reads two wallets' activity on five chains at the same time,
  20 calls at 120 units each against Alchemy's 250 units a second, so the last chain waits ~9–10 s. A single visitor's
  wallet needs half that (about 5 s for the last chain), and stored readings show in 0.3 s. Storing the first
  transaction still saves those calls when they would have run.
- **Decision:** R4 closes here. What remains is outside CRYPY: GoPlus's answer time and Alchemy's free per-second
  limit; both are hidden by stored readings and the 3-second cut-off.

## R4 part 1: faster Approvals and Activity scans, with step times (2026-11-28)

- **Activity's 10 s on Polygon was a queue, not a slow chain.** A first page made 4 Alchemy calls per chain (sent,
  received, and two to find the wallet's first transfer) at 120 units each: 2,400 units for five chains, paced at 250
  units a second, so the last chain asked (Polygon 10 s, Arbitrum 9, Base 7, BNB Chain 6) waited ~10 s. A wallet's
  first transfer never changes: it is now found once and stored per wallet and chain (`first-activity`, kept 30 days
  after the last lookup), so later first pages make 2 calls per chain. Expected: the last chain's wait roughly halves.
- **Approvals, per chain:** each chain now waits only for its own balances (it waited for every chain's); token names
  and decimals come from the shared token registry (were read from each contract on every scan); prices come from
  the stored prices refreshed every 3 minutes (were worked out live, up to 7 s). Each scan now reports when each step
  finished (`readMs`: held, goplus, recent, reads, prices, permit2, spenders, sourcify), and `pnpm perf:server` prints
  the slowest. Measured here (public nodes, no Alchemy key): held tokens ~3.0 s, GoPlus's approval list 4.6–5.5 s,
  everything else within 0.2 s after GoPlus. GoPlus's list looks like the floor; the server's numbers will tell.

**Checks:** typecheck, lint, Prettier clean. Unit: 696 passed, 76 skipped (new: the first transfer is asked for
once, stored, and the next first page makes 2 calls instead of 4). Build passed. Browser: 330 passed, 20 skipped,
0 failed.

## Measured after the update warm-up (2026-11-28)

- **Two runs, each right after an update/restart with the warm-up:** 29 of 31 and 30 of 31. The address page frame
  was 0.04–0.08 s in both (was 0.31–0.35 s on the first request after a restart): the warm-up works, and Portfolio
  safety stayed fast after both restarts (0.29–0.56 s).
- **Misses, each once and on the first minutes of a fresh process:** the Ethereum transaction 3.25 s (1.06 s after the
  next restart; providers' speeds are relearned after a start, so the first reads may go to a slow one), CAKE token
  security second visit 0.52 s, the exchange wallet's second balance visit 0.31 s (target 0.3). Watched, not acted on.

## Confirmed after a restart; update warm-up (2026-11-28)

- **Portfolio safety after a restart: 0.36 s** (was 12–21 s on the first request after each update); no "slow
  portfolio safety" log line. Closed.
- **One miss left in that run:** the address page frame took 0.35 s (target 0.2) on the first request to the freshly
  started process. A new process loads each page's code on its first request.
- **Built:** `update.sh` now warms the new version before nginx switches to it: it opens every result page type
  (address, approvals, activity, transaction, token, search) with no user agent, which CRYPY treats as a crawler
  (the code loads, no blockchain lookups), the main tool pages, and each API with invalid input (loads, answers 400
  at once), plus gas. Tried here against a production build: all answered, the pages came back as the crawler
  version; the very first page took 8.8 s on the fresh process, which visitors no longer wait for. ShellCheck clean.

## Measured after the GoPlus "not listed" fix (2026-11-28)

- **Server, 14:05 UTC, both runs after the update: 31 of 31 targets.** Alchemy units per run 7,006–8,852.
- **Portfolio safety, first request after the update: 12.7 s**; the new log line showed why: approvals 253 ms, token
  flags 12,697 ms. Expected for this one run: the "not listed" GoPlus answers were never in the database before this
  update, so this run asked GoPlus once more and saved them. To confirm, the next restart should show Portfolio safety
  under a few seconds.

## Measured after R3; Portfolio safety after a restart, second fix (2026-11-28)

- **Server, 13:10 UTC (after the R3 update):** first run 30 of 31 (the exchange wallet's second balance visit 0.39 s,
  target 0.3), second run 31 of 31. Alchemy units per run 7,112–10,906.
- **Portfolio safety, first request after the update: 13.9 s** (was 16–21 s): the 6-hour reuse helped but wasn't
  the whole cause. Found: when GoPlus hasn't analysed a token it answers "not listed", and that answer was kept only
  in memory for 10 minutes, never in the database, so after every restart Portfolio asked GoPlus again about each
  such token, at one call every 2 s. Now saved like a full answer (reused 1 hour, 6 for Portfolio). Portfolio safety
  also logs a line whenever it takes over 5 s (`[crypy] slow portfolio safety: approvals … ms, flags … ms`, no
  addresses), so if anything else is slow after an update, the server log names the part.

**Checks:** typecheck, lint, Prettier clean. Unit: 695 passed, 76 skipped (new: a "not listed" answer survives a
restart without a new GoPlus call). Build passed. Browser (Portfolio, token security, approvals, token checks): 22
passed, 0 failed.

## R3: one slow chain never holds up the others; Portfolio badges after a restart (2026-11-28)

- **Why:** a chain with no stored reading was waited for however long it took, so one slow chain held up the whole
  address page (every other chain, the total and the chain cards) and the Portfolio's wallet row.
- **Built:** pages wait at most 3 s (`PENDING_MS`) for a chain with no stored reading (`freshSavedOrPending`). Then
  they show the other chains and the total, with "Ethereum: still reading… It isn't empty: this page updates by
  itself when it's ready.", a "Still reading…" chain card and "Not included yet (still reading): Ethereum." under
  the total. The read continues and is kept for the page's own reload. Portfolio re-reads such wallets quietly, says
  "Still reading: Ethereum. The total updates by itself in a moment." and doesn't save its "since you last looked"
  total until every chain is in. Approvals and Activity still wait for every chain's holdings (they need them).
  Visitor outcomes count "chain still reading" as partial, never as an error. New texts in all 7 languages.
- **Portfolio safety after a restart (16–21 s on the first request after the last two updates):** its badges ask
  GoPlus about up to 8 tokens per wallet, and saved answers were reused only for an hour, so on a freshly started
  server those calls queued behind page checks at GoPlus's free pace (one every 2 s). Portfolio now reuses a saved
  GoPlus answer up to 6 hours old (the limit for safety data); pages keep the 1-hour rule. Likely cause, to confirm
  with the next measurement after an update.
- **Design note:** this uses the page's existing self-update instead of rebuilding the page into one streamed piece
  per chain: the same result (no chain waits for another beyond 3 s) with far less change to a page that has many
  cross-chain parts (cards, filter, total, notices).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 694 passed, 76 skipped (new: "pending" after
the give-up time and the reload gets the fresh read; quick chains and failures unchanged; outcome counted as
partial; Portfolio reuses a 2-hour-old GoPlus answer, pages don't). Build passed. Browser: 330 passed, 20 skipped,
0 failed (new: a chain 4 s slow with nothing saved shows "still reading", the total says it isn't included yet, and
the page fills it in by itself; desktop and phone).

## Measured after R2 part 2 (2026-11-28)

- **Server, two runs right after the update:** first run 30 of 33 (with the owner's extra wallet), second 31 of 31.
  The three misses in the first run were all first requests to the freshly started version: address page frame
  0.31 s (target 0.2), Binance 8 balances again 0.39 s (target 0.3), and Approvals for the test wallet 5.75 s (Base
  had no stored approvals reading, so it waited for a fresh scan; R4 makes those scans faster).
- **Alchemy token-list units fell 80%:** `alchemy_getTokenBalances` 580 per run (was 2,920), because each wallet's
  list is now read once and shared. Total per run 7,006 (baseline 28,680).
- **Binance 8** (the extra wallet) already had stored readings (it is used in the batch-scanner tests), so this run
  doesn't show a truly new spam-heavy wallet: 1.60 s first, within target.
- **To look at in R3:** Portfolio safety took 16 s and 21 s on the first request after the last two updates (0.03 s
  after that). It happens only on a freshly started server.

## R2 part 2: token lists show a first view after 2 s (2026-11-28)

- **Why:** wallets full of airdropped tokens spent 4.7–5.9 s per chain paging through Alchemy's token list before the
  chain could be shown. Stored readings hide that for wallets seen before; a wallet nobody had looked up waited.
- **Built:** one shared token list per wallet and chain (`sharedTokenList` in `server/chains/evm/balances.ts`); a
  page shows what has arrived after 2 s (`FIRST_VIEW_MS`) plus the chain's well-known tokens (read directly, so they
  are never missed), marked "still reading this wallet's full token list"; the list keeps going in the background
  (up to 10 pages or 15 s, was cut at 5 s) and is kept 2 minutes, so the page's own reload and Portfolio's quiet
  re-reads get the whole list. Each page's token details go into the token registry while the next page loads. A
  result still completing is never kept as the answer for reloads (`freshOrSaved` `keep` option). Background work
  (alerts checks) waits for the whole list, as before.
- **Not done (judged not worth it):** skipping the token list on chains where discovery found no tokens: an empty list
  answers in one request, and the slow chains are the ones full of tokens.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 690 passed, 76 skipped (new: the shared list —
shared while running, pages so far, warming, kept 2 minutes, failures not kept; a slow list gives a first view after
2 s with the well-known tokens and "completing", and the reload gets the full list; a completing result isn't kept).
Build passed. Browser: 329 passed, 19 skipped, 0 failed. To measure on the server: a spam-heavy wallet nobody has
looked up yet should show each chain within about 3 s.

## Measured after the R2 fix: 31 of 31 targets (2026-11-28)

- **Server, 09:35 UTC, both runs: 31 of 31 targets** (baseline 2026-11-26: 20). Search 0.12–0.73 s; address page
  0.67–0.72 s with the frame in 0.01–0.06 s (baseline 6.3–7.8 s); balances 0.30–1.07 s; approvals 0.27–0.30 s and
  again 0.01–0.12 s (were 2.8–6.4 s); activity 0.28–0.59 s; token security 0.26–0.52 s (baseline 8.5–9.8 s);
  transaction 0.05–0.35 s; gas 0.76–1.04 s.
- **Alchemy units per run: 7,714–7,776** (baseline 28,680; 105,478 with the old all-chains list).
- **Still slow underneath** (hidden by stored readings, but felt by wallets nobody has looked up yet): fresh balance
  reads of spam-heavy wallets 4.7–5.9 s per chain, approvals up to 7.1 s per chain, activity up to 10.7 s on Polygon.
  Next: R2 part 2 (balances read only where discovery found tokens), then R3/R4.

## R2 part 1 measured; second visits to Approvals fixed (2026-11-28)

- **Server after R2 part 1 (owner, 2026-11-27): 29 of 31 targets** (before: 25). Address page 0.8–1.8 s (was
  2.3–4.9 s); balances, activity and token security under 1 s on first and repeat; the exchange wallet now passes.
  Alchemy units per run 9,092–16,286; discovery counted at 1,000 units a page (7 and 2 pages in the two runs) until
  its real cost shows on the dashboard.
- **The two misses: "Approvals, again" took 2.8–6.4 s** although the first visit answered in 0.3 s from stored
  readings. Reproduced here on one CPU core with stored readings: first 0.26–1.4 s, again 4.6–5.8 s. Timing lines
  showed the second request never ran the approvals code: it waited for Next.js to finish storing the first answer,
  which Next.js does only after every cached helper started inside it has finished. The fresh approval scan started
  by the first visit called cached helpers (GoPlus, Sourcify, balances), which take seconds.
- **Fix:** no cached function waits on a fresh read any more. The outside-source helpers the fresh reads call (GoPlus
  token reports, GoPlus approval lists, Sourcify) are remembered in a small in-memory cache (`server/memo.ts`, same
  lifetimes as before, one read per key at a time, keyed by priority too) instead of Next.js "use cache"; Approvals
  and Activity read holdings through a shared one-minute memory (`overviewForChecks`). The stored reading is also
  asked for before the fresh read starts, and whichever arrives first is used; "looked up" times are written at
  most hourly. A first attempt ran fresh reads in a context captured at server start; it broke GoPlus (cached
  functions don't run outside a request) and was dropped before delivery — caught by the browser tests (FLOKI's
  liquidity card) and the GoPlus log line going silent.
- **Measured here after the fix (one core, stored readings):** approvals again 0.31 s and 0.008 s (were 5.8 s and
  4.6 s); activity again 0.006–0.01 s; after the refresh, fresh results with GoPlus answering (FLOKI ok; approvals
  4 of 5 chains ok, one held back by GoPlus's free pace).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 685 passed, 76 skipped (new: the in-memory
cache — one shared read, lifetime per answer, failures not kept, size cap; stored reading asked first; fresh read
finishing first wins; a failing fresh read gives the stored reading without "checking for changes"). Build passed.
Browser: 329 passed, 19 skipped, 0 failed. The Portfolio test now waits up to a minute for the "since you last
looked" total, which is saved once every wallet shows fresh numbers (stored balances can come first since R2).

## R2 part 1: activity map, stored first, instant search (2026-11-27)

- **Activity map:** which chains a wallet holds tokens on now comes from one discovery request for every Alchemy chain
  (Portfolio "Token Balances By Wallet", at most 2 pages), stored for 30 days after the last lookup and refreshed in
  the background after 6 hours. It replaces one well-known-token check per chain on every visit, and also finds
  wallets that only ever received less-known tokens. Coins, sent transactions and contract code still come fresh
  from the search lookups, so a chain the wallet just started using is never skipped by Approvals. Chains that
  couldn't be confirmed are scanned (never skipped). Falls back to the old per-chain check when Alchemy fails.
- **Stored first:** a wallet or token looked up in the last days shows its saved reading after 0.25 s (was 2.5 s),
  with its age and "checking for changes", while the fresh read finishes and the page updates itself. Safety data
  keeps its 6-hour limit.
- **Search:** a transaction hash opens its page at once (the page finds the chain; a hash on several chains offers
  the choice); a pasted address is looked up before Enter is pressed, so its page opens at once.
- **Cost to watch:** discovery is counted at 1,000 Alchemy units per page until its real cost is known: the owner's
  dashboard method `data/assets/tokens/balances/by-address` after the deploy.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 680 passed, 76 skipped (new: discovery page
reading, page limit and early stop, fallback to the per-chain check, unconfirmed chains kept "unknown", stored map
used after a restart, 30-day cleanup). Build passed. Browser, full run: 328 passed, 19 skipped, 1 failed — Portfolio
didn't save its "since you last looked" total when a wallet came from a stored reading (now more frequent); fixed:
Portfolio re-reads such wallets quietly, like token lists still completing. Re-run after the fix (Portfolio, saved
results, address, transaction, chain picker, approvals, foundation): 88 passed, 4 skipped, 0 failed.

## Measured after R1 part 2 (2026-11-27)

- **Server, 11:48 UTC, second run:** 25 of 31 targets (baseline 20); address page full first view 2.3–3.2 s
  (baseline 6.3–7.8); token security 1.3–1.7 s (8.5–9.8); Alchemy units per measurement run 10,322 (baseline 28,680;
  105,478 with the all-chains list). Slowest steps now: approvals 4–7.5 s per chain, activity up to 7.3 s per chain,
  spam-heavy balance lists 1.1–3.7 s per chain — visitors see stored results after 2.5 s while these finish. Next:
  R2 (discovery, active chains only).
- Automatic deployment from GitHub was prepared, then withdrawn at the owner's request (commit reverted); deployments
  stay manual (owner pushes and runs `update.sh`).

## R1 part 2: stored prices, price job, step times (2026-11-27)

- **Measured after R1 part 1 (owner's server, 08:46 UTC):** 20 of 31 targets; balances 2.8–3.2 s; one run cost
  105,478 Alchemy units, 91,000 of them the all-chains token list (B-035) reading up to 30 pages per spam-heavy
  wallet in the background. The owner switched it off (`CRYPY_WALLET_TOKENS=off`, site restarted 08:50:49 UTC);
  discovery in R2 replaces it.
- **Why balances stay slow:** pricing searches every exchange, pair and fee tier for each of up to 300 tokens per
  chain (dozens of on-chain reads per token), on every fresh read, and spam tokens never have a pool.
- **Built:** stored prices on the token registry (a price under 3 minutes is reused; "no reliable price" remembered
  6 hours, never for well-known tokens; older stored prices used if live pricing fails; the native coin's price
  shared for a minute) and a background price job every 3 minutes for tokens viewed in the last week (health check
  "Token price refresh"). Each fresh chain reading now carries its step times (`readMs`), which `pnpm perf:server`
  prints as "slowest steps".

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 670 passed, 76 skipped (new: price reused,
"no price" remembered and asked again after 6 hours, well-known tokens never marked, fallback to older prices and
"nothing priced", the price job's list). Build passed. Browser: 329 passed, 19 skipped, 0 failed. Local speed script
run: step times shown (approvals per chain, activity per chain).

## R1 part 1: shared token registry (2026-11-27)

- **Alchemy costs measured (R0):** the owner's dashboard showed 186,100 units for `data/assets/tokens/by-address` on
  2026-11-26, for at least 202 requests that day: 360 to ~920 units per request, not the 200 CRYPY counted. The budget
  meter now counts it at 1,000 until R2 measures it exactly. On 2026-11-24 (old method) the day used 1.6M units, mostly
  `eth_call` (738,600).
- **Token registry:** a token's name, symbol and decimals are read from the chain once and kept in the database
  (`tokens`, migration `0008_tokens`, applied on the next start), shared by every visitor and tool; memory in front;
  unreadable contracts (spam) asked again after a day; deleted after 90 days unused (hourly cleanup); left out of
  backups. Balances, the transaction page, activity and the alerts checker use it (one shared reader,
  `evmTokenDetails`), replacing four separate readers and a memory-only cache that was lost on every restart.
- **Expected effect on the server:** wallets full of spam tokens no longer have their tokens' details read again on
  each fresh visit or after a restart; measured with `perf:server` after the deploy.

**Checks:** typecheck, lint, Prettier, translation check clean; ShellCheck clean (backup.sh). Unit: 666 passed, 76
skipped (new: registry read once then memory and database, chains kept apart, unreadable remembered a day and asked
again, failed reads not stored, Alchemy details stored, readable never overwritten, 90-day cleanup with the real
migration). Build passed. Browser: 329 passed, 19 skipped, 0 failed.

## Infrastructure redesign approved; R0 (measure) started (2026-11-26)

- **Owner decisions:** features frozen until the data layer is rebuilt (INFRASTRUCTURE_DESIGN.md, steps R0–R7); zero
  paid APIs (one account per provider, never several free accounts); EVM chains first, then every chain family;
  automatic chain detection by default and manual chain choice as an option, both free; stored results with automatic
  deletion; pages open at once and fill in; the design's speed targets (§2) decide when a tool is done.
- **R0 tools built:**
  - `pnpm perf:server` (`scripts/perf/server.mjs`, read-only): search, address page (time to first bytes and to the
    end), balances, approvals, activity, Portfolio safety, token security, transaction and gas, each asked twice, for
    fixed public wallets, a new random address every run and optional `--wallet` addresses; prints the times against
    §2 and the Alchemy units CRYPY counted during the run (from /api/v1/health); writes perf-report.md/.json.
  - `scripts/perf/alchemy-cost.mjs`: 20 requests per Alchemy wallet-endpoint variant (balances 1 network, balances 5
    networks, tokens with names 5 networks), 2 minutes apart, printing each time window for the dashboard comparison.
- Tried here against a local build (no Alchemy key, so only the script itself was checked): 20 cases ran, report
  written. Real numbers come from the server.
- **Baseline on the server (owner, 2026-11-26 22:1x UTC), 20 of 31 targets met:** search 0.13–0.59 s (again 0.02);
  address page frame 0.05–0.72 s, full page 6.3–7.8 s (again 0.4–2.0); balances 3.0–4.5 s with stored readings shown
  because fresh reads passed 2.5 s (again 1.4–2.1); approvals 6.5–7.0 s, activity 5.5–5.7 s, token security 8.5–9.8 s
  (again 0.01–0.02); transaction 0.43 s; gas 0.95 s. Alchemy units counted by CRYPY for the run: 28,680, of which
  18,200 for the all-chains token list (91 pages for three spam-heavy wallets). Alchemy dashboard: 5M of 30M units
  used this month; peak throughput 275.7 of 300 units/s in the last 7 days.
- Alchemy cost test (`alchemy-cost.mjs`) ran: 20 requests each, 0.14–0.18 s per request, all answered; the
  dashboard shows usage per day only, so the per-request cost is read from the day's per-method totals.

## B-035: balances read all chains at once with Alchemy's Portfolio API (2026-11-26)

- **Measured on the server (owner):** first visits took 6.9 s (test wallet), 8.0 s (vitalik.eth) and 2.9 s (an
  exchange wallet, shown from an earlier reading because the fresh read took too long); token lists were cut off
  on 4 of 5 chains. Repeat visits were already fast (0.03 s). Cause: the per-chain token list (100 per page, one
  page after another, every token ever held) plus CRYPY's own name/decimals reads, under a 5 s limit per chain. All
  three test wallets hold 2,400–2,900 tokens with a balance, nearly all airdropped spam.
- **Tested on the server:** Alchemy's "Tokens By Wallet" answered all 5 chains (BNB Chain included) in 0.33 s per
  page of 100 with names and decimals; 30 pages in 7.8–8.0 s. 200 compute units per page (20 for the old list).
- **Built (owner approved):**
  - `server/chains/evm/wallet-tokens.ts`: one shared reading per wallet across all chains, up to 30 pages; a page
    shows after at most 1.5 s past the first page, with the well-known tokens always read directly; the reading
    continues and is kept 2 minutes, so the page's reload gets the full list at once.
  - Address pages: a "{chain}: still reading this wallet's full token list…" notice that updates the page by itself
    (7 languages) instead of the "checked the first N entries" note while reading continues.
  - Portfolio: a wallet whose list is still being read is read again quietly every 4 s (at most 6 times).
  - The old per-chain list stays as the fallback (first page failing, daily budget used, `CRYPY_WALLET_TOKENS=off`)
    and for background work (alerts checks: nobody waits, a tenth of the cost). The balances health check reads one
    page only (200 units instead of up to 6,000).
- **Not verified here:** this workspace has no Alchemy key, so the new path runs for real only on the server; unit
  tests cover parsing, sharing, the first view, completion, the 30-page cut-off, failures and the fallback.
- **Owner's server:** `.env.local` has two `ALCHEMY_API_KEY` lines (line 12 empty, line 54 the key in use);
  harmless, to be tidied.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 662 passed, 76 skipped (new: page parsing incl.
Polygon's "matic-mainnet" name and unsafe text, one shared reading, first view and completion, 30-page cut-off,
failures, the health check's one page, balances built from the list, fallback). Build passed. Browser: 329 passed,
19 skipped, 0 failed.

## B-034 fixed: Portfolio shows balances at once; safety checks finish and are remembered (2026-11-26)

- **Measured:** one wallet's lookup = chains 0.2–0.3 s, balances 0.4–0.7 s (here, no Alchemy key), approvals 4.6 s
  alone, but every safety check ran out of time (20 s approvals, 8 s flags) as soon as a few wallets were read
  together, and the whole wallet waited for it. Cause: Portfolio's GoPlus calls were "background", allowed 8 a minute
  (shared with the daily token checks), while one wallet needs up to 13 (an approval list per chain + up to 8 token
  checks). The server's log confirmed it: up to 26 background GoPlus calls held back a minute. B-033 confirmed on
  the server after the update: 308, 308, no proxy errors.
- **Fix (owner approved 2026-11-26):**
  - Each wallet is read in two requests: balances (`/portfolio`) show at once; the approvals and flagged-token
    badges say "Checking…" (counters "…") until `/portfolio?part=safety` answers. 4 balance reads and 2 safety reads
    at a time.
  - New priority "portfolio" for GoPlus (≤ 15 a minute, never the last 2 slots, behind page reports, ahead of
    background, waits up to 30 s) and for the heavy-check line (at most 3 at once), so a big portfolio can't slow the
    Token Security or Approvals pages. Safety timeouts 45 s (approvals) and 35 s (flags).
  - Owner decision: automatic but remembered. A complete safety result is kept in the browser for 6 hours
    ("Checked 2 hours ago · Check again"); opening the Portfolio again within that time costs no GoPlus calls. An
    incomplete result isn't kept, so it is tried again on the next visit. Refresh reloads balances and keeps
    remembered results. Privacy page (7 languages) says so.
  - Visitor outcomes: `portfolio` now counts the balances request, `portfolio-safety` the safety request.
  - Timing log (`CRYPY_DEBUG_TIMING=1`): "portfolio balances …" and "portfolio safety …" lines per wallet.
- **Measured after (here, 3 wallets, cold server):** balances 1.0–1.1 s each, all 3 in parallel; safety 1.8 s and
  6.4 s, both complete (before: none complete); a third wallet right after waited 38 s for GoPlus's free capacity
  (complete approvals, 2 token checks skipped) — the 6-hour memory keeps that from repeating on every visit.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 651 passed, 76 skipped (new: GoPlus Portfolio
share and order, heavy-line Portfolio share, safety outcome rules, the 6-hour memory incl. defensive reading). Build
passed. Browser: 329 passed, 19 skipped, 0 failed (new: balances shown while safety is held back, "Checking…",
remembered on reload with no new request, "Check again" asks again). Screenshots checked on desktop and phone.

## B-033 fixed: a backslash in the address no longer answers 500 (2026-11-26)

- **Cause:** a scanner asked for every tool page with an encoded backslash on the end (`/en/tools/<id>%5C`). On the
  server (Node 26) the 404 rewrite for these failed ("Failed to proxy … EPROTO") and the visitor got 500. The owner
  reproduced it on the server: app 500, public 500. With Node 22 here the same address answered 404.
- **Fix:** `src/proxy.ts` now sends any address containing a raw or encoded backslash (any case) once, with a 308, to the
  same address without it; the query string is kept. No real page has a backslash, so nothing a visitor uses changes.
- **Tests:** `tests/unit/proxy-backslash.test.ts` (cleaning rules, redirect, unknown tools still 404) and a check in
  `tests/e2e/seo.spec.ts`.
- **To confirm after deploy:** the same three server commands should print 308, 308 and 0.

**Checks:** typecheck, lint, Prettier clean. Unit: 643 passed, 76 skipped. Build passed (no warnings). Browser: 327
passed, 19 skipped, 0 failed.

## First look at real usage; two log errors fixed (2026-11-26)

- **Usage (Cloudflare and /admin, last 24 h):** about 35% of requests were the owner's own; search engines crawl a lot
  (Googlebot 264, Bingbot 73, YandexBot 163 requests); 424 scanner requests blocked; real people used the data tools
  only a few times (balances 5, portfolio 10, approvals 3). Owner: the site is new and will be promoted once it is
  complete. Decision: no new tools for now; fix what the data shows in the tools people open (bug list B-032–B-036).
- **B-032 fixed:** token reports where the pool rejects a sale for the token's fee logged a formatting error on the
  server (and the owner-holds-liquidity case had the same hidden problem); the page chose the right sentence only after
  formatting the general one. Now the right sentence is chosen first. Tests: `token-security-text.test.ts` and a test
  that formats every check the rules produce (300+ variants) with a translator that throws on a missing value.
- **Build warning removed:** the backup health check read its folder in a way that made the build trace the whole
  project; marked `turbopackIgnore` like the other file reads.
- **B-033 investigating:** the 500s seen at Cloudflare were one burst on 2026-11-25 13:29 UTC (the 404 rewrite for an
  unknown page proxied as an outside https request); not reproducible with today's build, none since. (Reproduced on
  the server later the same day and fixed; see below.)

**Checks:** typecheck, lint, Prettier clean. Unit: 639 passed, 76 skipped. Build passed (no warnings). Browser: 327
passed, 19 skipped, 0 failed.

## JSON Diff removed; backups live (2026-11-26)

- **Backups live:** the owner ran `crypy-backup setup` on the server: first R2 copy (205 KB) uploaded and checked,
  round trip (download, decrypt, read) passed, the opening key is in the owner's password manager and gone from the
  server, and the first restore test passed with every table's counts equal to live (2 users, 2 accounts, 1
  portfolio, 1 status update).
- **JSON Diff removed** (owner decision, after the first usefulness review of U5: a generic developer tool with many
  free alternatives and little to do with wallet safety). Page, sidebar entry, texts in 7 languages and tests removed;
  `/tools/json-diff` now answers 404 and is out of the sitemap. Registry: F-212 Rejected.
- **Checks:** typecheck, lint, Prettier, translation check clean. Unit: 635 passed, 76 skipped. Build passed.
  Browser: 327 passed, 19 skipped, 0 failed.

## S4: backups that are copied off the server and tested (2026-11-25)

Owner decision 2026-11-25: backups before more tools; off-server copy in Cloudflare R2. Owner's working rule from the
same day: judge whether a feature really helps people before building it; a short usefulness check per feature goes
to the owner first.

- **Why:** the daily dump was kept only on the droplet (lost with it), a failed dump told nobody, and a restore had
  never been tried. Accounts, watchlists, alerts, Telegram links and portfolios live only in that database.
- **`scripts/server/backup.sh`**, installed by `update.sh` (`install-backup.sh`) as `/usr/local/sbin/crypy-backup`, a
  root-owned copy taken from git HEAD (the app can't change what root runs). Cron: nightly 03:17 UTC `run`, Sundays
  04:47 `restore-test`.
  - `run`: `pg_dump` (data of `saved_results`, sign-in codes and Telegram link codes left out: they rebuild themselves,
    and looked-up addresses needn't be copied off-site), checked with `pg_restore --list`, kept 14 days; once set up,
    encrypted with `age` to a public key, copied to R2 with `rclone` (checked size), R2 copies over 14 days deleted
    (matches the privacy page's 14 days).
  - `restore-test`: restores the newest dump into a throwaway database, compares users, accounts, watch items,
    alerts, portfolios and status updates with the live database (a table missing, or empty while live has rows,
    fails), drops it, and checks that a recent copy exists in R2.
  - `setup` (owner, once): R2 account, bucket and token; makes the age key pair, does a full round trip (backup →
    R2 → download → decrypt → read), prints the opening key once for the owner's password manager and deletes it
    from the server.
  - Results in `/var/lib/crypy-backup/{backup,restore}.json` (times, sizes, counts, step names; no secrets). R2 keys
    in `/etc/crypy/backup.env` (root only), passed to rclone through the environment.
- **App:** new health check `server:backup` (hourly; `lib/health/backup.ts` rules): fails on a failed backup or R2
  copy, a missed night (> 26 h) or a failed restore test, so the owner gets the usual Telegram message after two
  failing checks; "slow" (no message) while R2 isn't set up or the restore test is over 8 days old. /admin's
  "Database backups" row shows the real state. Skipped where backups aren't installed (PC, browser tests).
- **Privacy page** (7 languages): one sentence added: an encrypted copy of each backup is stored with Cloudflare,
  and only CRYPY holds the key.
- **README:** "Backups": the owner's R2 setup and the restore steps for a lost server.
- New on the server: `rclone` and `age` (Ubuntu packages, installed by `crypy-backup setup`). No new app dependency.

**Checks:** ShellCheck clean (backup.sh, install-backup.sh, update.sh, setup.sh). Typecheck, lint, Prettier,
translation check clean. Unit: 638 passed, 76 skipped (5 new: the rules, the check reading real status files,
skipped when not installed, unreadable files). Build passed. Browser: 329 passed, 19 skipped, 0 failed.
Rehearsed here with a real PostgreSQL 16 database (the real migrations, sample accounts and lookups), real `age`, and
a stand-in for R2 (downloading rclone into this workspace was refused, so rclone itself and Cloudflare's side run for
the first time on the server, in `crypy-backup setup`): backup without R2, setup with round trip (key shown once then
removed, config root-only, nothing secret in the log), restore test passing, a backup missing people's data failing
with the tables named, no copy in R2 failing, R2 upload and R2 listing failures recorded with their step (the
server's own copy kept), 14-day pruning here and in "R2", the installer twice (no changes the second time) ignoring a
tampered working copy, and a real restore onto a freshly set-up database (data back, owned by the app's role).

## Utilities U5: five more browser-only tools (2026-11-25)

Owner decision 2026-11-25: next work = the U5 utilities batch (chosen over backup tests and a separate worker service).
The liquidation calculator first considered is already part of Loan-to-Value (U2), so a profit calculator took
its place. Registry: 6 rows now Existing / Verified (F-060, F-096, F-155, F-161, F-209, F-212).

- **Profit & Average Cost Calculator** (`/tools/profit-calculator`, Calculators): up to 10 buys of one coin, buy
  fees, a typed selling price and selling fee: average cost (fees included), profit or loss in dollars and percent,
  break-even price after the selling fee. Exact decimals; nothing is looked up; labelled as not a tax figure.
- **Contract Bytecode Comparer** (`/tools/bytecode-compare`, Developer): two bytecodes → identical / same code with
  different Solidity metadata / different code (same length: the differing places, and a note when they fit 32-byte
  immutables) and the first differing byte. Each side: size (EIP-170 limit), code hash (EXTCODEHASH), hash without
  metadata, compiler version and IPFS/Swarm source hash read from the CBOR metadata, EIP-1167 minimal proxies (with
  the implementation address), EIP-7702 delegations and creation code. Says matching code doesn't make a contract safe.
- **NFT Token URI & Metadata Decoder** (`/tools/nft-uri-decoder`, Developer): a tokenURI/uri() value or metadata
  JSON; decodes `data:` URIs (base64 or plain), fills ERC-1155 `{id}`, gives IPFS and Arweave gateway addresses (shown
  to copy, never opened or fetched), lists name, description and traits, previews only images stored inside the URI
  (as an `<img>`, so SVG scripts can't run). Notes: `javascript:` links and scripts inside SVGs (critical), HTML,
  ordinary web hosting, http, SVGs loading outside files (medium), on-chain and IPFS/Arweave storage (information).
- **JSON Diff** (`/tools/json-diff`, Developer): its own JSON reader keeps every number exactly as written (wei
  amounts aren't rounded; 1.0 = 1), reports syntax errors with line and column and repeated keys; lists added,
  removed, changed and type-changed values with paths like `$.fees.sell` (first 2,000), copyable as text.
- **Calldata Gas Calculator** (`/tools/calldata-gas`, Developer): zero and non-zero bytes, data tokens, intrinsic
  gas (21,000 + 4/16 per byte, + 32,000 and 2 per word for contract creation, EIP-3860), the EIP-7623 floor (21,000 +
  10 per token) and below how much execution gas the floor applies; optional gas price and coin price for the cost;
  the selector links to the Transaction Data Decoder (in the URL fragment). Says L2 data fees aren't included.
- All five sit in the folded Calculators and Developer groups, so the sidebar doesn't grow. Translations in the 6
  Beta languages; `messages/pending-translation.json` is empty. No new dependencies. CSS 82,829 bytes (budget 82 KB).

**Checks:** typecheck, lint, Prettier and the translation check clean. Unit: 633 passed, 76 skipped (18 new: profit
maths, break-even, row errors; Solidity metadata, identical / same code / different, proxies and delegations; data:
URIs, SVG scripts, javascript: links, web hosting, `{id}`, gateways; exact big numbers, paths, repeated keys, error
line and column; an ERC-20 transfer's bytes, intrinsic gas and floor, creation costs, exact prices). Build passed.
Browser, full run: 329 passed, 19 skipped, 0 failed; 5 new U5 tests (desktop and mobile), each checking that nothing
typed is sent.

## Utilities U4: five security and developer tools (2026-11-25)

Owner decision 2026-11-25: U4 = the batch recommended from the registry.

- **Signature Verifier** (`/tools/signature-verifier`, Security): paste a message (text or hex bytes) or EIP-712
  typed data (also a wallet's `[address, data]` params) and its signature: shows the signer, the exact hash that was
  signed and, with an expected address, whether it matches. Smart-contract wallets (ERC-1271) are explained, never
  called forgeries; a match is never called "safe".
- **Raw Transaction & RLP Decoder** (`/tools/raw-tx-decoder`, Developer): legacy, EIP-2930, EIP-1559, blob and
  EIP-7702 raw transactions: network, sender (recovered), transaction hash, recipient, value, gas and fees (with gwei
  and coin readings), signature parts; call data links to the Transaction Data Decoder (in the URL fragment). Any
  other RLP is shown as a tree. Decoding never broadcasts, and the page says that anyone holding a signed raw
  transaction can.
- **File Hash Checker** (`/tools/file-hash`, Security): SHA-256, SHA-512 and SHA-1 of a chosen file with the
  browser's Web Crypto (files up to 1 GB, never uploaded); reads published checksums as projects write them
  (`sha256sum` lines, BSD style, `sha256:` prefix, Base64); clear match / mismatch with what to do.
- **Bitcoin Fee Calculator** (`/tools/bitcoin-fee`, Calculators): virtual bytes from inputs (legacy, nested SegWit,
  native SegWit, Taproot) and outputs (five types), fee in sats and BTC exactly (rounded up), dollars only from a
  typed price; labelled as an estimate for single-signature spends.
- **Address Book** (`/tools/address-book`, Wallet): trusted EVM, Bitcoin and Solana addresses with names, saved only
  in this browser (all tabs in step; export / import JSON, up to 200); any pasted address is checked: saved, a
  **look-alike** (same first and last 4 characters, different middle: the address-poisoning pattern) or unknown.
  Recovery phrases and private keys are refused and never stored.
- **Sidebar:** the Utilities group folds too (like Calculators and Developer) so every tool still fits on a 1440×900
  screen; it opens itself on its pages. New shared `Notice` box (existing colours only).
- Translations of all new texts in the 6 Beta languages; `messages/pending-translation.json` is empty. No new
  dependencies. CSS 82,468 bytes (budget 82 KB).

**Checks:** typecheck, lint, Prettier and the translation check clean. Unit: 615 passed, 76 skipped (15 new: real
signatures from Anvil's public test key (message, hex, EIP-712, wallet params, mismatch), signed EIP-1559 and legacy
transactions (sender, hash, fields), RLP trees, Bitcoin sizes and rounding, SHA vectors and checksum formats,
address-book matching, look-alikes, Bitcoin case, round trip). Build passed. Browser, full run: 318 passed, 19
skipped, 1 failed: the page-change spinner test, timing under the full load; passed 3 of 3 alone (unchanged by this
batch). 5 new U4 browser tests, each checking that nothing is sent (the file test too).

## S4: the site is built on GitHub, the server only downloads it (B-019, 2026-11-25)

- Building on the 1-CPU server took about 3 minutes per update and slowed the live site meanwhile (B-019); with
  frequent updates that was the server's heaviest work.
- New workflow `.github/workflows/server-build.yml`: on every push to `main`, GitHub builds both server folders
  (`.next-a` and `.next-b`, in parallel: the folder name is part of the build) in `/opt/crypy/app`, the same path as
  on the server, and publishes them as a pre-release `build-<commit>` (about 85 MB each, without the build cache; the
  last 5 are kept). Free for public repositories; no secrets: only the two public `NEXT_PUBLIC_` values, as repository
  variables.
- `update.sh` now downloads GitHub's build of the exact commit it pulled (waits while GitHub is still building; falls
  back at once if GitHub's run failed or none started within 3 minutes, or after 20 minutes), checks its SHA-256, the
  commit inside it and that it was built with the same `NEXT_PUBLIC_` values as the server's `.env.local`; any doubt →
  it builds on the server as before, and says why. `CRYPY_BUILD_HERE=1` always builds on the server. Then the no-gap
  switch as before.
- CSS budget raised from 80 to 82 KB (owner decision 2026-11-25; compressed about 0.3 KB more per visitor).

**Checks:** typecheck, lint, Prettier, ShellCheck clean; the workflow file parses. Unit: 600 passed, 76 skipped. Build
passed; a build packed without its cache, as GitHub ships it, unpacked and served every page type. Browser: 309 passed,
19 skipped, 0 failed. `update.sh` rehearsed with stand-ins: GitHub build used (cache kept, static files collected),
none appearing, a failed run, no run started, GitHub's API unreachable, different site address, corrupted download,
build for another commit, forced build on the server. GitHub's own run can only be tested by the first real push.

## S4/S5: updates without a gap (B-023, 2026-11-25)

- Cloudflare saw 502s, 500s and 503s around updates: each update restarted the app, and for those seconds nginx had
  nothing to pass visitors to. Updates are frequent now, so this added up.
- Now `update.sh` builds the new version (as before), **starts it beside the live one on the other port**
  (`crypy@3000` / `crypy@3001`, systemd template written by `scripts/server/app-unit.sh`), waits until it answers,
  moves nginx to it with a graceful reload (open connections finish on the old process), gives the old process 20 s
  to finish streaming pages and stops it. If the new version doesn't answer, it is stopped and the live site is never
  touched; if nginx refuses the new settings, everything stays as it was. The first update with this script moves
  the site from the old single service (`crypy`) to `crypy@3001` by itself.
- The background worker (alerts, Telegram bot, health and token checks, housekeeping) runs in one process only: the
  file `.crypy-worker` names the port of the process that runs it, and update.sh hands it over at the switch
  (`server/worker-owner.ts`, read every 5 s). Free-plan counters are saved by both. On the PC nothing changes.
- For about a minute per update two app processes run; the 2 GB server has room for that once the build is done.
- New server files (not in git): `.crypy-port`, `.crypy-worker`, `.crypy-instance-<port>.env`. The app's log is now
  `journalctl -u 'crypy@*'`. `setup.sh` starts new servers as `crypy@3000`.

**Checks:** typecheck, lint, Prettier clean; ShellCheck clean on update.sh, app-unit.sh, nginx-site.sh, setup.sh.
Unit: 600 passed, 76 skipped (3 new: owner without a port, without the file, hand-over). Build passed. Browser: 309
passed, 19 skipped, 0 failed. `update.sh` run here with stand-ins for git, pnpm, systemd, curl and nginx: from the old
single service, a normal second switch, a new version that doesn't answer (live untouched) and nginx refusing (stays).
Two real production instances side by side here: both answered pages, only the owner ran background work.

## S3: health score per node provider on /admin (2026-11-25)

- New table on /admin, "Node providers (last hour)": every live chain's providers (host name and type: Alchemy, your
  key, public) with the requests CRYPY really sent in the last hour, the share answered, failed, "too many requests",
  refused (a plan that doesn't serve that kind of request, such as old data: not counted against the provider),
  average answer time, whether it is resting now (whole provider or which kinds of request), and which kinds of
  request went wrong most. Failing providers come first within each chain. No URLs or keys.
- Measured in the node transport (`server/chains/evm/provider-health.ts`, 5-minute buckets in memory, kept one hour):
  "good" from 98% answered, "uneven" from 90%, "poor" below. Built with the existing admin table styles: the
  stylesheet stays at 82,430 bytes.

**Checks:** typecheck, lint, Prettier, i18n check clean. Unit: 597 passed, 76 skipped (5 new: idle, score without
refusals, uneven and poor, one-hour memory, providers kept apart). Build passed. Browser: 309 passed, 19 skipped,
0 failed (the admin test now checks the table lists all 5 chains' providers and shows no URLs).

## S3: one line for heavy checks (2026-11-25)

- Token security reports and approval scans (one per chain) are the heaviest work: several node rounds, GoPlus and
  simulations each. Before, any number ran at once, so a burst of visitors or bots together with the daily token
  checks, health checks and Portfolio badges could overload the 1-CPU server and the free nodes and slow every page.
- Now (`server/heavy/queue.ts`) they share one line per server: at most 6 run at a time, of which at most 2 are
  background work; waiting checks start pages first. More than 60 waiting: a new check is refused like a failed
  check (the page shows its saved reading, or says it couldn't check right now). Background checks give up after
  2 minutes in line. Pages already show the saved reading after 2.5 s while their fresh check keeps its place.
  A server log line each minute when anything waited or was refused. Limits are settings (`HEAVY_MAX_RUNNING`,
  `HEAVY_MAX_BACKGROUND`, `HEAVY_MAX_QUEUED`); defaults chosen for the 1-CPU droplet, to be adjusted from the logs.

**Checks:** typecheck, lint, Prettier clean. Unit: 592 passed, 76 skipped (6 new: running limit, background share and
pages first, background inside `runInBackground`, full line refused, background giving up, failures freeing their
place). Build passed. Browser: 309 passed, 19 skipped, 0 failed.

## S3: GoPlus calls wait in line instead of failing (2026-11-25)

- Before, GoPlus calls had a fixed allowance per minute (30, of which background checks could take 8 at the start of
  the minute). A call that found the allowance used was refused at once, so a busy moment showed "not checked" (or a
  saved answer) although GoPlus would have had room 2 seconds later.
- Now (`server/security/goplus-budget.ts`): a smooth pace, one call every 2 s (30 a minute), at most 10 saved up. A call
  with no free slot waits in a line: page reports first, up to 4 s; background checks (Portfolio badges, daily token
  checks) behind every page call, up to 20 s, never taking the last 4 slots and at most 8 a minute. After GoPlus says
  "too many requests", everyone pauses 60 s and calls that can't wait that long are told at once. The once-a-minute
  log line now also counts calls sent after waiting. Saved GoPlus answers (earlier today) still fill in when a call is
  refused.

**Checks:** typecheck, lint, Prettier clean. Unit: 586 passed, 76 skipped (GoPlus pace tests rewritten: burst and
pace, background share and reserve, waiting, page before background, giving up, pause). Build passed. Browser: 309
passed, 19 skipped, 0 failed.

## Utilities U3: developer tools (2026-11-25)

- **New sidebar group "Developer"** (folds like Calculators, opens itself on its pages). The Hex Converter and the
  Transaction Data Decoder moved into it from Utilities; their pages and links are unchanged.
- **Keccak-256 Hash & Function Selector** (`/tools/keccak-hash`): Keccak-256 and SHA-256 of text (UTF-8) or hex bytes;
  when the input is a function, event or error signature (`transfer(address,uint256)` or a full Solidity line with
  names and `indexed`), shows the canonical form, the 4-byte selector or the event topic. Covers the catalog's
  Keccak, function selector and event topic calculators.
- **ABI Encoder & Decoder** (`/tools/abi-encoder`): reads a JSON ABI, a build artifact with `abi`, or human-readable
  lines; rejects unknown types (e.g. `uint257`); lists functions, events and errors with selectors and topics; encodes
  a call (addresses checksummed, integers as exact BigInt, arrays and tuples as JSON); decodes call data and event
  logs (topics + data). Only builds bytes: nothing is signed or sent. The Transaction Data Decoder links unknown or
  mismatched functions here with the data in the URL fragment (`#data=`), which browsers never send to a server.
- **Base58 & Base64 Converter** (`/tools/encoding-converter`): text, hex, Base64 (padding optional), Base64URL and
  Base58 (Bitcoin alphabet, no checksum) both ways, with byte size; says when bytes aren't readable text. Its FAQ warns
  never to paste a private key.
- **JSON & CSV Formatter** (`/tools/json-csv`): format, minify and validate JSON with the line and column of an error;
  JSON list of objects ↔ CSV (RFC 4180 quoting, comma or semicolon). CSV cells starting with `=`, `+`, `-` or `@` get an
  apostrophe so a spreadsheet can't run them as formulas. Download is made in the browser.
- No new dependencies (viem and `@scure/base` were already there). Translations of all new texts in the 6 Beta
  languages; `messages/pending-translation.json` is empty.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 583 passed, 76 skipped (10 new: Keccak/SHA-256
and selector vectors, ABI read/encode/decode round trip and logs, Base58/Base64 vectors, JSON errors and CSV safety).
Build passed. Browser, full run: 308 passed, 19 skipped, 1 failed — two new SEO titles were over 60 characters;
shortened, rebuilt, and the SEO and U3 files re-run: 14 passed, 4 skipped. 6 new U3 browser tests, each checking that
nothing typed is sent. CSS 80.5 KB (82,430 bytes): still exactly at the 80 KB budget with rounding, 1 byte of room.

## Utilities U2: three DeFi calculators, Bitcoin and Solana formats, signature decoder (2026-11-24)

- **Loan-to-Value & Liquidation Calculator** (`/tools/loan-to-value`): LTV, health factor (collateral value ×
  liquidation threshold ÷ debt), room left at the maximum LTV (negative when over), liquidation price and how far the
  price can fall; states safe / close (< 1.2) / liquidatable (< 1). Covers the catalog's "liquidation threshold
  calculator" too. Says protocols use their own prices, thresholds and growing interest.
- **Impermanent Loss Calculator** (`/tools/impermanent-loss`): 50/50 constant-product pools, loss = 2·√r ÷ (1 + r) − 1
  from both tokens' price changes, with held vs pooled dollar values. Fees, rewards and v3 are stated as not included.
- **Slippage & Price Impact Calculator** (`/tools/slippage-calculator`): minimum received / maximum sent from a
  tolerance; price impact, total cost (with the pool fee, 0.3 % by default), spot, execution and after-trade prices for a
  v2 pool from typed reserves. Read-only.
- **Address Formatter** now recognises Bitcoin (legacy P2PKH and P2SH by base58check; native SegWit, SegWit script and
  Taproot by bech32 / bech32m per BIP-173 and BIP-350; testnet) and Solana public keys (32 bytes in base58), catches
  Bitcoin checksum typos and mixed-case bech32, and says what a valid format does and doesn't prove. New dependency:
  `@scure/base` 1.2.6 (base58 / bech32; MIT, audited, already installed as part of viem, now a direct dependency).
- **Signature Request Decoder** (`/tools/signature-decoder`, Security): paste EIP-712 typed data (object, JSON string,
  or the wallet's `[address, data]` params) or a `personal_sign` message (text or hex). Recognises ERC-2612 permits,
  DAI-style permits, Permit2 PermitSingle / PermitBatch / transfers and Seaport orders; flags unlimited amounts,
  spenders not on CRYPY's list (names only from `known-contracts.ts`), no or very long expiry, missing or unsupported
  chains, orders that pay someone else, raw 32-byte hashes (blind signing) and unreadable bytes; shows every field and
  the EIP-712 hash. Unknown request types are never called harmless. Nothing is signed, sent or looked up.
- **Sidebar:** the Calculators group folds (closed by default, opens itself on a calculator page), so new calculators
  don't push the sidebar past one screen. Short sidebar names for the new tools.
- Translations of every new and changed text in the 6 Beta languages; `messages/pending-translation.json` is empty.
  Found while translating: an English error text containing "{ to }" was read as a placeholder; reworded everywhere.

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 573 passed, 76 skipped (19 new: LTV, impermanent
loss table, slippage and v2 impact, Bitcoin/Solana test vectors, signature decoder). Build passed. Browser: 298 passed,
18 skipped, 0 failed (6 new U2 tests, each also checking that nothing typed is sent). CSS 80.5 KB: at the 80 KB budget
(rounded); the next batch needs a little room, see below.

## Utilities U1: five browser-only tools (owner decision 2026-11-24)

Owner decisions 2026-11-24: browser-only tools may be built during stabilization; new screens are built directly
without design approval first (the owner reviews them on the site); each batch is built in English, then translated
into the Beta languages in one pass before it ships; Learn guides only where they really help.

- **Token decimals** (Unit Converter, `#token-decimals`): token amount ↔ base units for any decimals 0–36, both ways,
  exact BigInt, with 6 / 8 / 18 shortcuts; refuses more decimal places than the token has.
- **Your own fee** (Gas Tracker and each chain's gas page): gas × gas price (gwei or wei), exact in wei, gwei and the
  coin; dollars only from a price the visitor types. Says that a gas limit gives the highest possible fee, and that
  rollups add an Ethereum data fee. Typical gas shortcuts (send, token send, approve, swap, NFT).
- **Token Supply & Valuation Calculator** (`/tools/token-valuation`, new "Calculators" group): market cap
  (circulating × price) and FDV (maximum, else total supply × price, labelled) kept apart; circulating share, created
  but not circulating, not yet created; warns when FDV is 1.5× the market cap or more; refuses contradictory supplies.
  Never fetches a price.
- **APR / APY & Compound Interest Calculator** (`/tools/apy-calculator`): APR or APY, daily to yearly compounding,
  days / months / years up to 100 years, a deposit at the end of each period, year-by-year table, effective APY and
  the formula. Fixed-point decimals with 30 digits (`lib/math/decimal.ts`; APY→period rate by an exact Newton root);
  only the display is rounded. Warns that it is an estimate and not a promise of returns.
- **Address QR code** (Address Formatter and a QR button beside the address on every address page): drawn in the
  browser from the checksummed address (the `qrcode` library, already a dependency, loaded on opening); the network is
  chosen and printed beside the code and on the downloadable PNG, with a warning that the same 0x address exists on
  every EVM network. The Address Formatter now refuses anything that looks like a recovery phrase or private key.
- **Navigation:** sidebar group "Calculators" with short names (Market Cap & FDV, APY Calculator); sidebar rows are a
  little tighter so every tool still fits on a 1440×900 screen.
- **Translations:** all new and changed texts in the 6 Beta languages. New mechanism: `messages/pending-translation.json`
  lets a batch's new keys stay English-only while it is built; `pnpm i18n:check` counts them, and the list is empty
  again before delivery (it is now).
- No new dependency, API route or server work. CSS 80.3 KB (budget 80, rounded).

**Checks:** typecheck, lint, Prettier, translation check clean. Unit: 553 passed, 76 skipped (19 new: exact decimals,
valuation, compound interest incl. 100 years daily, token decimals, manual fee). Build passed. Browser: 286 passed,
17 skipped, 1 failed: the admin page's accessibility test on a phone ran before the streamed heading arrived (12 of 12
alone); the test now waits for the heading, and the accessibility file then passed 56 of 56. New browser tests (12,
desktop and phone): each tool's results, refusals and that nothing typed is sent; QR download name; recovery phrase refused.

## QUIC error on first load (B-031, owner report 2026-11-24)

Edge sometimes showed a QUIC error on a first load, then reloaded by itself about 2 s later. Cause: Cloudflare offered
HTTP/3 (`alt-svc: h3`), which runs over UDP; networks that block or throttle UDP (VPNs, some routers and providers)
make that connection fail, and the browser falls back to HTTP/2. The owner turned off HTTP/3 (with QUIC) in Cloudflare;
checked from outside: no `alt-svc: h3`, pages answer over HTTP/2. Browsers remember HTTP/3 for up to 24 hours, so the
error may still appear until then. Our server never used QUIC (nginx speaks HTTP/2 to Cloudflare). Right after the switch, Edge on the owner's PC
showed ERR_CONNECTION_RESET for a few minutes while the site answered normally from outside and from `curl` on the same
PC (200 in 0.5 s); it cleared by itself (Edge's leftover connections). HTTP/3 was turned back on meanwhile, so it is on
for now; plan: turn it off again at a quiet moment, fully restart Edge, and watch whether the QUIC error returns.

## Day 2026-11-25: S3 started — saved GoPlus answers, crawlers cost nothing, per-method provider rest

Unattended (owner out); nothing deployed, committed or pushed. No new screens; one new notice text (7 languages).

- **GoPlus answers saved (B-005, S3):** token answers are reused without a call for up to 1 hour and kept as a
  fallback for 24 hours (the shown time is when GoPlus answered); approval lists are reused for 5 minutes and a
  fallback list up to 24 hours old is marked partial. Kinds `goplus-token` / `goplus-approvals` in `saved_results`
  (same table, same 7-day clean-up). Test: `tests/unit/goplus-store.test.ts`.
- **Crawlers cost nothing on result pages (B-021 follow-up):** `src/lib/crawler.ts` recognises crawlers, link
  previews and scripted clients by user agent (an empty one counts as scripted). On address, approvals, activity,
  token, transaction and search pages they get a short notice and no blockchain lookups at all (`pageAccess()` in
  `page-guard.ts` replaces `pageRequestAllowed()`). Page titles for link previews still work. Real browsers
  (including the browser tests' headless Chrome) are unaffected. Tests: `tests/unit/crawler.test.ts`, one e2e test.
- **Per-method provider rest (S3):** a node that times out, answers malformed or with HTTP 5xx on one kind of
  request now rests for 60 s for that method only; cheap reads keep using it. A second method failing in the same
  minute, a connection failure or "too many requests" still rests the whole provider. Ranking, the "wake one if all
  rest" rule and the last-try rule look at the method asked. Test: `tests/unit/provider-method-rest.test.ts`.

- **Provider capability map (S3):** `pnpm providers:map` (`scripts/providers/map.mjs`, read-only, prints host names
  only) measures each provider: right chain, speed, largest batch, old-block reads (100,000 blocks back), token
  events over 1,000 blocks, wallet-wide event searches. `--candidates` also tests keyless nodes CRYPY doesn't use;
  `--md` prints a table. Run here 2026-11-25 on the public nodes (no keys in this workspace):
  - Old-block reads: only eth.drpc.org, base.drpc.org and base-rpc.publicnode.com answered; BNB Chain, Arbitrum and
    Polygon have no free public node that does (Alchemy or an extra provider needed).
  - Token events over 1,000 blocks: PublicNode on Ethereum, Base, Polygon and Arbitrum's own node; dRPC stops at 100.
  - Wallet-wide searches (alerts checker): dRPC on every chain and Arbitrum's own node; PublicNode refuses them, and
    on BNB Chain no public node CRYPY uses allows them (bsc-dataseed answers "limit exceeded").
  - Candidates: 1rpc.io answers on all 5 chains but limits event searches to 50 blocks and was rate-limited during
    the run; eth.llamarpc.com and base.llamarpc.com were down (HTTP 525), polygon-rpc.com didn't answer, bsc.drpc.org
    was rate-limited, rpc.mevblocker.io is a transaction-protection service. None is worth adding as is; the owner's
    keyed free providers (dRPC, Ankr, Chainstack, NodeReal, Infura) remain the way to add capacity. The owner can run
    `pnpm providers:map` on the server to see the keyed ones too.

**Checks:** typecheck, lint, Prettier, i18n clean. Unit: 535 passed, 76 skipped (live tests). Build passed.
Browser: 275 passed, 17 skipped, 0 failed.

## Morning 2026-11-25: B-014 faster, B-007 measured, B-015

Unattended (owner asleep); nothing deployed, committed or pushed.

- **B-014 fixed (date → block):** block headers are read in rounds of several at once (newest; block 1 and blocks
  10, 100, 1,000 … back; then the interpolated block with ±1, ±8, ±64 steps around it) instead of one after another.
  Measured here on public nodes, all 5 chains together: recent date 3.3 s → 1.3 s, old date 2.6 s → 0.55 s, same
  blocks as before. Tests: `tests/unit/block-time.test.ts` (offline: uneven block times, several blocks in one second,
  block 0 at time 0, future estimate), and the live test now checks the exact first block on all 5 chains for an old
  and a recent date.
- **B-007 measured, decision for the owner:** a 271 KB address page is 41 KB as sent (Cloudflare compresses it), the
  USDT token page 321 KB → 46 KB. About two thirds is Next.js's page data, sent a second time so the browser can take
  over the page and navigate without full reloads; that is how Next.js works. The biggest repeat is the sidebar's
  styling (~8 KB before compression), which could only shrink by adding CSS (at its budget). Recommendation: won't fix.
- **B-015:** not reproducible here (the slow part is Alchemy's history; no Alchemy key in this workspace). Repeat
  visits open at once from saved readings now; measure the first visit live.
- **Test made robust:** the S2 outage test failed once in the full run: after the drill ended, Ethereum's free public
  nodes really failed for a while under the test load, so the page rightly kept showing the saved reading. The test
  now presses "Try again" as a visitor would, for up to 90 s.

**Checks:** typecheck, lint, Prettier clean. Unit: 527 passed, 76 skipped (live tests). Live block test: 7 passed.
Build passed. Browser: 274 passed, 16 skipped, 0 failed (the earlier run: 1 failed, the outage test above).

## Overnight 2026-11-25: saved readings at once, transactions, search, B-016, B-027

Unattended work (owner asleep); nothing deployed, committed or pushed; no new screens (board 60's state 2, approved).

- **Saved readings shown at once while a slow read finishes** (B-006, B-013, B-018, B-025; board 60 state 2):
  `server/saved/fresh-or-saved.ts`. Each chain (balances, approvals, activity first page) and each token report
  starts a fresh read; when it isn't back within 2.5 s and a saved reading is young enough, the saved one is shown at
  once with a blue "… shown from 12 minutes ago · checking for changes…" notice. The read finishes in the background
  and is saved; the page reloads itself 5 s later and gets it at once (kept 1 minute for that reload). At most one
  fresh read per chain and subject runs at a time, shared by every visitor. Token reports also use a curated token's
  daily check (at most 6 h old). A token, wallet or chain nobody has looked up yet is still as slow as before: the
  live numbers after the update will tell how much this helps.
- **Transactions:** a confirmed transaction (final, or 64+ confirmations) is saved; when the chain can't be read, the
  page shows it with its age ("a confirmed transaction doesn't change: only its confirmation count and today's dollar
  values may have"). Pending transactions are never saved.
- **Search when no chain answers:** the address pages, the header search and the no-JavaScript search page now open a
  valid address's page anyway, so its saved readings show (before: "couldn't reach the networks").
- **B-016 fixed:** right after a restart, "Daily token checks" says "slow: first round still running" instead of failing.
- **B-027 cause found and fixed:** on phones every page view prefetched about 4 pages (bottom tabs); every page also
  prefetched the logo's home link, and tool, guide and gas pages their related links. The long lists suspected in the
  bug list were not the cause (checked: Next.js didn't prefetch them). These links now prefetch only on touch, hover
  or focus, so the B-029 spinner and quick opening stay. Measured here: 48 automatic prefetches over 5 page views on a
  phone before, 0 after; 19 on desktop before, 0 after.
- **Outage drill:** the test file also takes `slow:chain:address` (that read waits 4 s).
- **CSS:** the new notice first pushed the stylesheet to 80.6 KB (over the 80 KB budget); it reuses existing styles
  now: 80.3 KB.

**Checks:** typecheck, lint, Prettier and the i18n check are clean. Unit: 525 passed, 73 skipped (new: the
fresh-or-saved helper 5, slow and failed chains on the overview 2, saved transactions, the offline address page,
B-016). Build passed. Browser: 274 passed, 16 skipped, 0 failed (new: a slow chain shows "checking for changes" and the
page updates itself; no automatic prefetches on 6 main pages, desktop and phone, and hovering still prefetches).
Found while testing: a fresh reading kept for a minute even when no page waited for it hid the outage drill; it is now
kept only when a page was shown a saved reading.

## Spinner too fast with "reduce motion" on (owner report 2026-11-24)

The page-change spinner (B-029) turns once every 0.7 s. The site's "reduce motion" rule (for visitors whose device asks
for less animation) shrank every animation to 0.01 ms, so on those devices the spinner flickered instead of turning.
Now loading spinners (the page-change one and every `animate-spin` icon) keep turning, at a calm 1.5 s per turn, when
"reduce motion" is on; other animations stay off. New browser test checks the speed both ways (0.7 s and 1.5 s).
Layout and budget tests: 44 passed.

## Saved results: never an error when a good answer exists (S2, boards 60–61, approved 2026-11-24)

Owner decision: wallet results are saved in the database and deleted 7 days after the wallet was last looked up; no IP
or visitor id is stored with them.

- **Saved per chain** (`saved_results`, migration 0007): balances, activity (first page), approvals, token security
  and gas. When a fresh read of a chain fails, its last reading is shown with its age, for at most 7 days (balances,
  activity), 6 hours (approvals, token security) or 10 minutes (gas). A complete reading is never replaced by an
  incomplete one (a well-known-tokens-only list, recent-only activity) unless it is over a day old. Approvals and token
  security are saved only when every source answered.
- **One shared notice** on every tool: "Read 12 minutes ago · Refresh"; amber "Ethereum: shown from 2 hours ago …
  Try again" per chain; grey dashed "BNB Chain: not checked … this isn't 'empty'" instead of red error boxes. The total
  says "Includes Ethereum from an earlier reading." Chain cards say "From 2 hours ago", and a chain that wasn't checked
  no longer says "No coins or tokens" (that was wrong before too). Token reports: "Report from 3 hours ago … Check
  again before you buy." Revoke still reads the chain first. Gas: "From 3 min ago" on the chain card.
- **Partial answers are no longer kept for 30 minutes**: an answer with a missing or saved chain is cached for 1 second,
  so "Try again" really reads again. Full answers keep their lifetimes.
- **Portfolio:** lists chains shown from an earlier reading, and skips "since you last looked" while any chain is
  missing or saved (a missing chain used to be able to look like a loss).
- **Privacy page and Portfolio FAQ** updated in all 7 languages.
- **Outage drill:** `CRYPY_FAULT_CHAINS=polygon` on staging makes Polygon look down for every tool (S2's "Done when");
  browser tests use `CRYPY_FAULT_FILE` for one address at a time.
- **Differences from the boards:** states 1 and 2 are one line ("Read 12 minutes ago · Refresh"): the page doesn't
  update itself when a background refresh finishes; Refresh or the next visit shows it. The approvals page keeps its
  own "checked at" line instead of the new one.
- **Not covered yet:** the transaction page and search (a search failing on every chain still shows an error); the
  staging check needs the staging server (S4).

**Checks:** typecheck, lint, Prettier and the i18n check are clean. Unit: 518 passed, 73 skipped (11 new: saving,
age limits, quality rule, size cap, 7-day deletion, overview fill-in, and per tool: gas, approvals, activity, token
security). Build passed. Browser: 270 passed, 14 skipped, 0 failed. New test: a chain taken down for one address shows
the saved reading with its age, the other says "not checked" (never "empty"), and "Try again" reads them fresh. The
first full run had one failure in this new test (it counted a hidden copy of streaming text); fixed, then 5 of 5 alone
and the full run passed.

## "Scan in my browser" (S2 Part A.2, board 55; always free, owner decision 2026-11-24)

- **Choice before the scan.** "On CRYPY's servers" (recommended, private, up to 500 wallets in the page) or "In my browser" (always free, up to 10,000 wallets). Choosing the browser first shows the warning that public node services see the visitor's IP address and the wallets.
- **Same engine, run in the page** (`modules/tools/batch-balance/browser-scan.ts`, loaded only when that mode runs). It reads from each chain's keyless public nodes (`config/chains.ts`), with the same retries, splitting, waiting and cross-check as the server. The reader code moved to `lib/batch-scan/read.ts`, so server and browser share it.
  - Prices: only the token contracts go to CRYPY (`GET /api/v1/batch-prices`, cached 60 s), never the wallet list.
  - The page's CSP now allows every public node; `tests/unit/csp.test.ts` keeps the CSP and `config/chains.ts` in step.
- **Rows the public nodes can't read** (the engine stops trying after 10 minutes in the browser) get "Finish them on CRYPY's servers": a server scan of just those rows, merged into the same table.
- **Found and fixed while load-testing:**
  - The results view did work proportional to wallets × rows on every render: listing empty addresses, and sorting with a position lookup per comparison. With 10,000 wallets on 5 chains (50,000 rows) this froze the page. The scan's own timers ran late, so nodes looked slow and chunks shrank to a few wallets; after 8 minutes only 201 balances had been read.
  - Now every pass over the rows is memoized and linear (sort keys computed once), and new rows go into the table at most every 0.75 s. This also helps big server scans.
- **Load test (real Chromium, public nodes):** 10,000 wallets × 5 chains × 1 asset, complete in 34 s; nothing left unread.
  - Pasting a 10,000-line list takes about 0.2 s in the page.
  - Playwright's `fill` is the slow part for huge text, not the page, so the test sets the value as a paste would.
- **Checks:**
  - Typecheck, lint, Prettier and the i18n check are clean.
  - Unit: 507 passed, 73 skipped. New: reader error mapping, one reader per public node, the bigger list limit, the CSP covering every public node.
  - Build passed; CSS is 80.2 KB of the 80 KB budget.
  - Browser: 267 passed, 13 skipped, 0 failed. New: browser mode shows the warning, reads from public nodes and never calls the server scan.

**Owner's first browser-mode scan (2026-11-24):** 10,000 wallets × 2 chains, complete, 110 cross-checked, all matched, nothing left unread. But every price was missing, so the total showed $0.00. That couldn't be reproduced here: the price API answers, and the browser test now checks that the total isn't $0.

- Prices are now tried 3 times (waiting as the server asks) and once more when the scan ends.
- Big numbers are formatted ("10,000", not "10000").
- The tool description mentions the 10,000-wallet browser mode in all 7 languages.
- The owner checked `https://crypy.org/api/v1/batch-prices?chain=bsc&tokens=` on the live site: it answers (BNB $548, USDT $1). Most likely cause: the old page asked for prices only once and never retried. The owner will confirm with a new browser scan.
- **A missing price is never shown as $0.00** (approved 2026-11-24). If wallets hold something on a chain whose prices never arrived, the "Total value" card says "Price unavailable" (or the partial total), names the chains, and offers "Try again", which asks for those prices once more. This works in both modes. A single token without a reliable price is normal and is still marked per cell.

Checks: typecheck, lint, Prettier and the i18n check are clean; unit 507 passed, 73 skipped; build passed; browser 269 passed, 13 skipped, 0 failed. New browser test: the price service fails → "Price unavailable", never $0.00 → "Try again" loads the prices.

## Batch scanner that never shows a failed row, and loading feedback (S2 Part A, B-028, B-029; designs approved 2026-11-24, boards 55–59)

**Cause found (reproduced here):**

- The page sent one request per 100 wallets per chain: 25 for the owner's scan. Our limit is 40 a minute per visitor.
- A second scan within a minute had 10 of 25 batches refused ("too many requests"). The page gave up on any wait over 10 s, so those rows showed as failed.
- On the server, viem split every batch into 1 KB multicall pieces: about 100 node requests per batch, around 800 per scan. That made free nodes refuse too.

**Built:**

- **Scan engine** (`lib/batch-scan/engine.ts`, plain code, shared with the browser mode in Part A.2):
  - Chunks go to the healthiest node.
  - "Slow down" answers rest that node for as long as it asks.
  - Timeouts and "too big" answers split the chunk, down to single wallets, and the node's chunk size is remembered.
  - Empty or wrong answers count as failures.
  - Cells a node couldn't read are read elsewhere, up to 3 times.
  - When every node is down, the chain waits, says "stalled" after 10 minutes and gives up only after 1 hour.
  - At the end a sample (2%, at least 5 wallets) is read again by a different node at the same block. A third reading settles any disagreement and corrects the row.
  - A pruned block is read at the latest block instead, and the block range is reported.
- **Server readers** (`server/batch-scan/readers.ts`):
  - One reader per node provider; Alchemy is excluded, so its units stay with pages.
  - At most 2 scan requests at once per provider. Extra providers stop at 40% of their daily budget, so pages keep theirs.
  - One multicall request per chunk instead of 1 KB pieces.
  - A multicall whose every call failed is a failed read, not unreadable balances.
- **Scan jobs** (`server/batch-scan/jobs.ts`, `service.ts`):
  - At most `SCAN_MAX_RUNNING` (4) scans at once; up to `SCAN_MAX_QUEUED` (50) wait in line, with their place and expected start.
  - One scan per visitor at a time. `SCAN_MAX_WALLETS` (1,000) per scan, `SCAN_DAILY_WALLETS` (5,000) per visitor per UTC day.
  - Tokens are checked per chain first ("not on this chain"). Prices are read separately, with retries.
  - Results are kept 1 hour after the scan ends; an abandoned place in line is dropped after 30 minutes.
  - Lists live in memory only, never logged or written to disk.
  - The outcome of each scan goes into "What visitors got".
- **API:**
  - `POST /api/v1/batch-scans` (same-site, 10 starts a minute) answers with the scan's id, or why it can't start: busy, daily limit, too many, already running.
  - `GET /api/v1/batch-scans/{id}?since=N` (progress plus new rows) and `POST …/{id}` (pause, resume, cancel), 300 a minute.
- **Page:**
  - Before the scan: number of balances and the expected time.
  - While running (board 56/58): overall and per-chain progress with plain states ("Nodes busy, slowing down and retrying · nothing lost"), pause and cancel, and results usable at once.
  - The scan survives a refresh (sessionStorage in this tab; labels never leave the browser).
  - Finished (board 57): block ranges per chain and the cross-check result. "Checks that failed" became "Still being read". The rare-outage box has "Try these now".
  - Refusals are shown as messages, never errors; when a scan is already running, "Stop that scan" is offered.
- **Privacy page and FAQ (7 languages):** lists are held in memory while scanning and deleted within 1 hour. The outdated "2 chains" answer was corrected.
- **Not built yet:** the "In my browser" choice on board 55 is Part A.2, next. Until then the page shows only the server scan.
- **Loading feedback (B-029, board 59):**
  - The clicked sidebar item or bottom tab shows a spinner.
  - After 150 ms, a thin bar runs along the top and the page fades a little. Screen readers hear "Loading".
  - Sidebar pages are prefetched when the pointer rests on them, focus reaches them or a finger touches them. Result pages are never prefetched.
  - Measured here, tool pages answer in 10–150 ms. The 2–5 s delays on the live server most likely come from pages not being prefetched (sidebar links had prefetch off) while the server was busy (Meta's crawler, updates). Server-side fixes continue in S2 and S4.

**Load tests (this workspace, public nodes only, no API keys):**

| Test                                                                              | Result                                                                                                                                                       |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Owner's scan (500 wallets × 5 chains × 6 assets), 10 times in a row, same visitor | 10 of 10 complete, 0 unread, about 2.1 s each, every cross-check matched                                                                                     |
| 10,000 wallets on BNB Chain                                                       | complete in 25 s, 0 unread                                                                                                                                   |
| 10,000 wallets × 5 chains × 6 assets (300,000 balances), twice                    | complete in 25–32 s, 0 unread. The first try found 800 unread rows on Arbitrum (whole failed multicalls reported as unreadable); fixed, see "Server readers" |
| 100 scans at once (500 × 5 × 6 each), with pages measured meanwhile               | all 100 complete, 0 unread, the last one ended after 85 s (in line). Pages: p50 12 ms, p95 157 ms (idle: 10 / 44 ms)                                         |

This workspace has more CPU than the 1-vCPU droplet: the limits stay as set until the same tests run on the server.

**Checks:**

- Typecheck, lint, Prettier and the i18n check are clean.
- Unit: 503 passed, 73 skipped. New: engine 12 (slow down, splitting, wrong answers, unread cells, outage, stall, correction, block range, cancel, give up, pause, sample), jobs 6 (end to end, line, one at a time, daily allowance, pause/cancel, 1-hour retention), plus a live test (500 × 5 chains × 6 assets, all read, cross-checks matched).
- Build passed. CSS stays inside the 80 KB budget at 80.2 KB (a first version was at 80.5 KB and was slimmed).
- Browser: 264 passed, 12 skipped, 0 failed. Before that, a mobile run failed once on a hidden duplicate label in my new test; fixed. New tests: server scan and finding it again after a refresh, the offer to stop a running scan, and the spinner plus top bar on a slow page change.

## Cloudflare traffic check and B-010 (2026-11-24)

**Who visits.** Cloudflare showed 49k requests and 31k "visits" a day. Most are bots; real people are likely a few hundred page views a day.

- **Meta's AI crawler** (`meta-externalagent/1.1`, ASN 32934) made about 30k requests in 7 days. It opened address pages in every language, even though robots.txt disallows them.
  - The owner blocked Meta-ExternalAgent in AI Crawl Control.
  - robots.txt now also lists each language's result pages explicitly (`/en/address/`, `/zh-CN/tx/` …), besides the `/*/address/` wildcards. Test: tests/unit/robots.test.ts.
- **Googlebot** made about 10k requests a day (good).
- **The 404s** (about 1.1k a day) are scanners looking for `/.env`, `/.git/config` and `/wp-login.php`. The owner added a Cloudflare custom rule that blocks those paths at the edge.
- **DMARC** is now on with p=none (reports only). Move it to quarantine after about 2 weeks of reports.
- Bug list: B-021 to B-027 added; B-021, B-022 fixed; B-024 won't fix. Still open:
  - B-023: 502s around updates
  - B-025: 499s from slow pages
  - B-026: unexplained 403s
  - B-027: prefetch load

**B-010 fixed: a real token reported as "not a token".**

- Cause: one node answered empty code, or failed the decimals/supply read, and that single answer was final.
- Fix: before concluding "not a token", token security asks up to 3 other providers at once (`token-recheck.ts`, cooling-down providers skipped, 4 s limit). The first full answer is used. A bad node can't invent a valid answer, so any full answer is trusted.
- Real wallets and non-token contracts still return "not a token", only after the other providers agree.
- Logic in `token-basics.ts`; tests: tests/unit/token-recheck.test.ts (5).

**Planned for S3:** an app-side limit on result pages, so any future bot that ignores robots.txt costs little.

## First live numbers: audit on the server and "What visitors got" (2026-11-24)

Live audit (server, real Alchemy key and GoPlus): 52 cases, 43 ok, 9 partial, **0 findings, 0 errors** (wrong data or
crashes: none). Visitor numbers after a few hours: errors 0% on every tool (the 2 "token security" errors were the
audit's own "not a token" cases, see below); partial results: balances 16.5% (token lists cut for big wallets),
approvals 72.7% (GoPlus busy or partial), activity 35.7%, portfolio 66.7%. Findings, all in the bug list:

- **Activity lost its history on Base, Arbitrum and Polygon (B-017, fixed):** a first page sends Alchemy 4 calls per
  chain at once (sent, received, first sent, first received: 20 × 120 units); at 250 units a second the last chains
  waited over 4 s, gave up and fell back to "recent only" on most visits. Now the transfer lists go first and may wait
  up to 10 s; the first-activity calls come after them with a 1.5 s limit (a busy second costs only the first-activity
  date, never the history). New test: 5 chains at once against a stand-in Alchemy; it failed before the fix
  (Arbitrum and Polygon "recent") and passes now.
- **Updates slowed the live site (B-019, improved):** during the 9-minute build every chain check timed out, the home
  page check failed and memory fell to 5% free. The build now runs at the lowest CPU and disk priority (`nice`,
  `ionice`); the full fix is building elsewhere (S4).
- **"Not a token" counted as an error (B-020, fixed):** a missing report means the address isn't a token there, which
  the page explains; failures throw and are still counted.
- **Can show "not a token" for a real token (B-010, cause found):** one bad node answer (empty code, unreadable
  decimals) is taken as final. Next: ask another provider before concluding that.
- Slow first visits measured live: balances 29.1 s for Vitalik and 12.1 s for the test wallet (B-018, needs a timing
  log), approvals 10.8 s, token security 9.6–9.9 s (USDT, CAKE). Saved results (S2) are the main fix.
- Earlier gas and BNB Chain balance failures (B-008, B-009) haven't come back since the broken-answer fix (B-001).

**Checks:** typecheck, lint, Prettier, i18n check: clean. Unit 479 passed, 72 skipped. Build passed. Browser: first run
258 passed, 1 failed (the token page's trade test while GoPlus was at its limit; 8 of 8 alone, twice); second full run
260 passed, 0 failed.

## Stabilization S0 and S1 started (owner decision 2026-11-24)

Owner's answers: pause new features until S6; more free providers per chain; a staging droplet; the bug list in a
Sheet ("CRYPY — Bug list", 16 entries so far). Plan: DEVELOPMENT_ROADMAP.md "Stabilization".

**S0 — See every failure (built):**

- Every visitor request to a tool is classified and counted: **full**, **partial** (something missing and the page says
  so: a chain unavailable, a cut or well-known-only token list, prices missing, GoPlus unavailable, activity limited to
  recent transfers, approvals' recent-event search skipped) or **error**, with time taken. Rules: `lib/outcomes/classify.ts`
  (pure). Search, balances, approvals, activity, token security, transactions, gas, batch balances, portfolio,
  timestamp & block and token info, on their pages and APIs (`observe` in `server/outcomes/record.ts`). The answer is
  passed on unchanged; counting never breaks a page.
- Every error that reaches Next.js while serving a visitor is counted too (`onRequestError` in `instrumentation.ts`),
  as "Server errors" with the tool it belongs to.
- Counts only: per tool and 5-minute bucket (full, partial, errors, slow ≥ 3 s, total time, the 12 most frequent
  reason codes). Reasons are cleaned of addresses, hashes, URLs, long numbers and keys. Saved every minute in
  `visitor_outcomes` (migration `0006_visitor_outcomes`), counts added so several processes can save; kept 90 days.
  CRYPY's own background work isn't counted.
- **/admin → "What visitors got (last 24 hours)":** per tool the requests, full / partial / error shares, slow
  requests, average time, the 7-day error share and the most frequent reasons.
- **Telegram to the owner** when a tool fails for visitors (over 2% of requests in 10 minutes, at least 3 errors), and
  once when it works again.

**S1 — Audit (tool built, first run):** `scripts/audit/run.mjs` runs 51 cases through every tool's API on all 5
chains: normal, empty and tricky inputs (wrong checksum, spaces, unknown hash, a contract or a wallet as a token),
paging, and consistency checks (fee = gas used × price + L1 fee; gas speeds in order; balances equal to a direct
read from a public node at the same block; activity only involves the wallet, newest first, no repeats on page 2;
totals add up; never a "safe" verdict). It waits when CRYPY asks it to slow down, and writes `audit-report.md`.

- First run here (no Alchemy key, no GoPlus access in this workspace): 51 cases, 0 findings, 0 errors, 12 partial
  (all explained by the missing key and GoPlus). Slow first visits recorded as bugs: token security 9–10 s (USDT,
  CAKE), approvals 4.7 s, activity 3.8 s, date → block 3.3 s.
- Found while building it: the outcome rules first counted "recent events not searched" on chains where the wallet
  holds no token (nothing to search); fixed before release (the page itself never showed that warning).
- **Next:** the owner runs the audit on the server (real Alchemy key and GoPlus), which gives the real picture; a
  week of S0 numbers; then S2 (saved results) and S3 (sources).

**Checks (2026-11-24):** typecheck, lint, Prettier, i18n check: clean. Unit: 478 passed, 72 skipped (9 new: every
classifier, reason cleaning, route mapping, counting with a throwing classifier, the reason cap, saving twice into the
same bucket with the real migration, the alert rule). Build passed. Browser: 260 passed, 12 skipped, 0 failed, plus the
admin test now expecting the new section (10 of 10). A live run with the worker on saved without errors.

## Faster updates without downtime (owner report 2026-11-24: "each update takes 5–10 minutes")

The owner's server log: compile 67 s, TypeScript check 82 s, 1,548 pages generated in 3.8 min on the 1-CPU droplet.
And `update.sh` built inside the live site's own `.next`, which `next build` empties first: for those minutes visitors
could get errors or pages without styles, and the build competed with the site for memory.

- **No downtime:** the new version is built into the folder that isn't live (`.next-a` / `.next-b`), then
  `.crypy-dist` names it and the app restarts (a few seconds). `next.config.ts` reads the build folder from
  `CRYPY_DIST_DIR` (while building) or `.crypy-dist` (at start); anywhere else it stays `.next`. If the new version
  doesn't answer within a minute, the previous folder is put back automatically; a failed build never touches the
  live site.
- **Static files of recent versions side by side** in `.static` (nginx serves from there): a page already open in a
  browser keeps finding its files after the switch. Files unused for 30 days are removed.
- **Only the languages people can choose are built in advance** (`builtLocales`: complete + Beta). The 5 hidden ones
  (Urdu, Arabic, Hindi, French, German) still answer when their address is opened, rendered on request. 928 pages
  instead of 1,548 (−40%).
- **No second type check on the server** (`CRYPY_SKIP_TYPECHECK=1`, set only by `update.sh`): it already ran before
  the push.
- `update.sh` now runs the freshly pulled copy of itself (a script rewritten by `git pull` while bash reads it could
  misbehave), and prints how long the update took.
- `tsconfig.json` lists the type folders of both build folders, so Next.js never edits it on the server (an edited
  tracked file would stop the next `git pull`).
- Expected on the droplet: about 3–4 minutes per update (compile about 1 min, pages about 2.3 min), with the site
  up the whole time except the restart. The next step (stabilization S4): build on GitHub Actions (free for a public
  repository), so the server only downloads and switches, in under a minute.

- **First run on the server (owner, 2026-11-24):** the build into `.next-a` succeeded, then the script stopped at the
  static-file copy: `find`, run as the `crypy` user from root's home folder, couldn't return to it ("Failed to restore
  initial working directory: /root: Permission denied"). Nothing was switched; the site kept running the previous
  version. Fixed: the script works from the app folder. Re-tested with a real second user starting in `/root`.
- That run compiled in 3.5 min instead of 67 s: a new build folder has no build cache. Measured here: a folder's own
  cache cuts compiling from 34 s to 2.3 s; a cache copied from another folder doesn't help (40 s). So the first build
  into each of `.next-a` and `.next-b` is slow once; after that each reuses its own.

**Checks (2026-11-24):** typecheck, lint, Prettier, i18n check: clean. Unit 469 passed, 72 skipped. Builds into
`.next-a`, `.next-b` and `.next` passed, `tsconfig.json` unchanged by them. Browser: 260 passed, 12 skipped, 0 failed,
with the site served from `.next-a` through `.crypy-dist`; hidden languages answered on request (0.1–0.7 s the first
time). `update.sh` run with stand-ins for git, pnpm, systemd and curl: first switch from `.next`, second switch
(old `.next` removed), a new version that doesn't answer (rolled back), a failed build (live site untouched), a normal
update after that. ShellCheck clean.

## Admin dashboard findings fixed (owner report 2026-11-24)

The owner's /admin showed: Alchemy at 1,000,010 of 1,000,000 units for the day, "Wallet activity (Ethereum)" down
16 times ("no transfers for a wallet that has them"), "Cannot convert undefined to a BigInt" on the BNB Chain, Base,
Arbitrum and Polygon connections, the alerts checker, approvals, token security, transaction lookup and gas, and
memory down to 5% free once.

- **"Cannot convert undefined to a BigInt" (fixed):** a free provider sometimes answers a batched request with its id
  only, no result and no error (seen under load). viem passes `undefined` on as the result and reading the block number
  fails. Reproduced with a fake node: exactly this error. Now such an answer counts as a provider failure: the next
  provider is asked, the faulty one rests a minute, and the server log names it once per 10 minutes (host only).
  Two regression tests (they fail without the fix).
- **Alchemy daily budget (tiers):** ordinary reads that other providers can also answer went to Alchemy whenever it was
  fastest, and background work spent from the same budget, so by evening nothing was left for what only Alchemy does
  (full token lists, transfer history, old blocks). Now: ordinary reads use Alchemy only for the first 30% of the
  day's units; background work (alerts worker, health checks, daily token checks, the lock index at start) stops at
  50%; the rest is kept for visitors' Alchemy-only requests. Each tier falls back as before. Background is marked with
  AsyncLocalStorage (`server/background.ts`); health checks of tools run with visitors' rules, since they measure what
  a visitor gets. /admin now shows Alchemy units by background vs visitors, the tier limits and the largest methods
  today, so the next report shows exactly where the units go. 3 unit tests.
- **Wallet activity check:** when full history isn't available it now says why: "full history paused until 00:00 UTC
  (Alchemy daily budget used); recent activity only" (shown as having problems, not down), or that it didn't load.
- **Memory:** the app used 620–770 MB here under load with the worker running; with Alchemy's full token lists and
  the lock indexes it is higher on the server. 26% free on the 2 GB droplet is expected; the 5% dip most likely came
  from `update.sh` building while the site runs (the build needs about 1–1.5 GB; 2 GB swap covers it). No setting
  changed; stabilization S4 (worker split, build headroom) addresses it.
- **Alchemy limit follows the month (owner's Alchemy dashboard, 2026-11-24):** Alchemy showed 3.5M of 30M units used
  this month while CRYPY stopped at a fixed 1M a day, and every restart reset the count. Now the counters are saved
  every minute (new table `provider_usage`, migration `0005_provider_usage`) and added back after a restart, and
  today's Alchemy limit = (90% of the monthly plan − units spent earlier this month) ÷ days left, at most 2× a
  normal day (2M in a 30-day month). The 10% margin covers the same key used on the owner's PC, which the server
  can't see. `ALCHEMY_MONTHLY_CU` (default 30M) is new; `ALCHEMY_DAILY_CU`, when set, still fixes the day. The tiers
  above apply to today's limit. /admin explains the day's limit and the units spent earlier this month. For the rest
  of November the server knows only what it saves from now on, so it uses at most 2M a day: with the 3.5M already
  spent, the month stays under 18M of 30M. 5 unit tests (month lengths, spreading, cap, unknown history, save and
  reload with the real migration).
- Browser tests that counted a streaming page's hidden copy (known issue) now count visible text only, and the robots
  tag check accepts the brief repeat (same content).

**Checks (2026-11-24, final):** typecheck, lint, Prettier, i18n check: clean. Unit: 469 passed, 72 skipped (10 new
in total). Build passed. Browser: 259 passed, 12 skipped, 1 failed (the robots-tag repeat above, fixed; its file then
passed 10 of 10 three times).

## Languages wave 1 — six Beta languages (owner decision 2026-11-23)

Owner decision: instead of Urdu and Arabic first, start with the biggest crypto markets. Wave 1 = **Spanish,
Portuguese (Brazil), Chinese (Simplified), Russian, Turkish and Vietnamese**, released as **Beta** (selectable, marked
"Beta translation", hidden from search engines) until a native speaker reviews each one. Urdu and Arabic stay hidden for
later; their right-to-left support stays in place.

**Built:**

- Every website text translated in all six languages (about 2,700 strings each: tools, entity pages, transaction
  story, token security, approvals, portfolio, watchlist, status page, legal pages, errors). The admin dashboard stays
  English only (owner-facing).
- All 12 Learn guides translated in each language (`src/content/learn/<locale>/`). Section ids, link targets, list
  lengths and bold marks match English; every search title is 60 characters or less and every description 160 or less.
- Russian uses its full plural forms (one / few / many / other). Number formats follow each language in prose (for
  example 1.024 in Portuguese and Turkish, 1 024 in Russian); input fields still use a dot for decimals, and the hint
  says so.
- Legal pages: the Beta notice adds "if this translation differs from the English text, the English version applies".
- Locale status: `beta` = in the language menu and footer, `noindex`, notice under the header, not in the sitemap or
  hreflang, not auto-detected. `planned` = hidden. Missing keys fall back to English.
- Fonts: Inter's Cyrillic and Vietnamese files are self-hosted with the rest; headings switch to Inter for Russian
  (Space Grotesk has no Cyrillic). Chinese uses the system's Chinese fonts.
- Checks: `scripts/check-translations.ts` now fails if a Beta language misses any key (except `admin`), or if a
  translation changes a placeholder, plural/select shape, rich-text tag or list length.
- New browser test `tests/e2e/languages.spec.ts`: for each Beta language, the home page and a guide are translated,
  the Beta notice shows, the page is `noindex`, the language is not in the sitemap, and the footer links to it.

### Languages wave 1 checks (2026-11-23, in the cloud workspace)

| Check                                                             | Result                        |
| ----------------------------------------------------------------- | ----------------------------- |
| Translation check (`pnpm i18n:check`)                             | ✅ Passed                     |
| Type check, lint, Prettier                                        | ✅ Passed                     |
| Unit tests (`pnpm test`)                                          | ✅ 460 passed, 72 skipped     |
| Production build                                                  | ✅ Passed                     |
| Browser tests (`pnpm test:e2e`, desktop and mobile)               | ✅ 260 passed, 12 skipped     |
| Language tests (6 languages × 2 tests × 2 screen sizes)           | ✅ 26 passed (included above) |
| Visual check: home desktop and phone, a guide, for every language | ✅ Looked correct             |

**Still to do (owner):** a native speaker reviews each language; when one is approved, its status changes from `beta`
to `complete` (it then appears in search engines with hreflang and is offered automatically to matching browsers).

## M9 Part 5 — Monitoring: health checks, status page, admin dashboard (owner request 2026-11-23)

**Built (no screens yet): the health-check engine.**

- Every 5 minutes the server runs small real checks and saves each result (pass / slow / fail / skipped, time taken,
  a short private reason) in the new `health_checks` table, kept 90 days:
  - website (its own home page), each of the 5 chains (newest block, and that it keeps moving), database, the alerts
    checker and delivery jobs (heartbeats), the Telegram bot, freshness of the daily token checks, server memory and
    disk, and the origin certificate (every 6 hours);
  - real tool runs with fixed public test data (a well-known wallet, transactions and USDT): search, balances,
    transaction lookup, token security (GoPlus at background priority), approvals, activity, gas and block-at-time.
    About every 30 minutes each, at most 2 per round, alternating Ethereum and BNB Chain, to stay well inside the free
    plans.
- Rules (pure, unit-tested): one failure or a slow run = "having problems"; two failures in a row = "down"; no result
  for 3 intervals = "not checked" (nothing claimed); skipped checks (not set up on that server) are never shown as
  problems. The public summary has states and 90-day bars only, never reasons, timings or provider names.
- `CRYPY_WORKER_SKIP=health` turns it off (browser tests do). No new settings, keys or dependencies.

**Status page and admin dashboard (designs approved 2026-11-23, boards 51–54), built:**

- **`/status` (public, in the sitemap, footer link "Status"):** headline (working / some problems / major problem / not
  checked yet; "everything checked so far passed" while some parts are still waiting for their first check), last
  check time, updates written by the owner (ongoing and planned first, fixed ones for 90 days), and every component
  with its state and 90 daily bars (30 on phones): website and search, the 14 tools (linked), the 5 chains, wallet
  alerts and the daily token checks; then "Features: live and coming" and how the checks work. States, bars and the
  owner's updates only: no reasons, timings, provider names or server details.
- **`/admin` (private: `noindex`, disallowed in robots.txt, not in the sitemap):** the usual wallet sign-in, then
  only wallets listed in `ADMIN_WALLETS` on the server see anything. Others get "This wallet isn't an admin". Shows:
  right now / last 24 hours / Alchemy free plan / Telegram tiles; every check with state, time taken, when and reason
  (filters: problems, website, chains, tools, alerts, data, server); free-plan use today per provider, GoPlus calls
  sent and held back, requests refused by the rate limit; server (disk, memory, certificate, database size, uptime,
  backup schedule); failed checks of the last 24 hours grouped by reason; and the form to publish a status update and
  mark it fixed. Publishing uses `POST /api/v1/admin/status-updates` and `PATCH …/{id}` (same-site, rate-limited,
  admin only, plain text only, length limits, invisible characters removed).
- **Telegram to the owner:** when a check fails for the second time in a row, one message with the reason; one more
  when it passes again ("Fixed … after N minutes"). Sent only to the Telegram chats linked to admin wallets (link
  Telegram on the Watchlist page while signed in with that wallet). Never asks to connect or sign anything.
- **New:** table `status_updates` (migration `0004_status_updates`); `ADMIN_WALLETS` setting (public addresses,
  comma-separated; empty = nobody); daily counters for GoPlus and the rate limit.
- **Differences from the boards:** the admin page sits inside the normal site layout (header and sidebar) instead of
  its own header; Health / Providers / Status updates are jump links to sections of one page; the backup row shows
  the schedule, because the backup folder isn't readable by the app; "Recent errors" lists failed health checks
  (other server errors aren't saved).

**Checks (2026-11-23, health checks):** typecheck, lint, Prettier: clean. Unit: 376 passed (13 new). Build: passed.
Browser: 216 passed, 12 skipped, 0 failed (one earlier full run had 1 intermittent failure in an existing SEO test,
see Known issues).

**Checks (2026-11-23, status page and admin):** typecheck, lint, Prettier, i18n check: clean. Unit: 385 passed, 72
skipped (9 new: owner messages once per problem and once when fixed, escaping and key removal, admin list, update
validation, which updates show, counters, sorting and grouping). Build passed. Browser: 234 passed, 12 skipped, 0
failed (new: status page and sitemap, admin signed out, APIs refuse visitors and other sites, a non-admin wallet sees
nothing, admin dashboard and filters, a published update appears on /status and is marked fixed; accessibility on
both pages). Screenshots checked on desktop and phone with real health results. Live run on the built site: website, all 5 chains, search, balances, jobs and database passed on real data;
bot, token checks and certificate skipped as expected (not set up there).

**Owner:** add `ADMIN_WALLETS=<your wallet address>` to the server's `.env.local`, then run `update.sh`; link
Telegram on the Watchlist page with that wallet to get the messages. External uptime monitor: done by the owner.

## M8 Part 3 — Alerts: background checker, Telegram, quiet hours, history, Portfolio sync (boards 36, 39–41)

The Watchlist is live (no longer Beta).

- **Background checker** (`server/alerts/checker.ts`), inside the server process, about every minute:
  - Per chain, each round: the new blocks since last time, a few blocks behind the newest (reorganisation margin;
    after a pause at most 15 minutes back).
  - Three event searches cover every watched wallet at once: tokens sent, tokens received, new approvals. Plus one
    coin-balance read for all of them. The cost stays flat as more people watch.
  - Searches go to the free providers that allow wallet-wide searches (dRPC ≤ 100 blocks, Infura, Ankr, Chainstack,
    NodeReal, Arbitrum's own node), never Alchemy (10 blocks on its free plan). The step adapts (25–100 blocks).
  - A chain no provider can search is named on the page ("Not being checked right now") and in the server log, with
    what to add.
  - Coin transfers: a balance change is explained with the transaction from Alchemy when available, otherwise
    reported as a balance change. Without Alchemy, a drop together with a token send is treated as the fee.
  - Hourly, a few items per round: wallet value (big drop in a day, complete readings only), and token security
    and liquidity compared with last time. The first reading is a baseline, never an alert.
- **Spam and fakes** (anyone can emit events naming any wallet):
  - Received: no zero amounts, NFTs or tokens without a market price.
  - Sent: an unpriced token or an NFT counts only when the wallet sent the transaction itself.
  - Approvals: read back on-chain (allowance / operator / Permit2), for priced tokens only. Permit2 events must
    come from a real Permit2 contract. Collection-wide NFT approvals must be sent by the wallet.
- **Telegram bot** (@crypyalertsbot; `server/telegram/`):
  - Long polling (works without a public web address). `/start CODE` links the chat (code 10 minutes, single use,
    only its hash stored), `/stop` disconnects, anything else gets help.
  - "Mute this wallet / token" buttons. A blocked bot disconnects the account automatically.
  - Messages escape all labels (no HTML injection), link only to CRYPY pages, and never ask to connect a wallet or
    sign anything. On a local server the link goes in the text (Telegram only allows public links in buttons).
- **Delivery** (`server/alerts/deliver.ts`): every 10 s.
  - Each event is stored once (dedupe key). Quiet hours (default 23:00–07:00 in the person's time zone) hold
    alerts; more than 5 waiting go out as one summary.
  - About 1 message per second per chat. A failing send is retried for up to a day, then marked failed.
  - History is kept 90 days.
- **Page** (boards 39–40):
  - "Where alerts go": connect with QR code, "Open Telegram" or `/start CODE`; the page updates by itself. Then
    connected as @name, Send test, quiet hours (Change), Disconnect Telegram, "Email alerts later".
  - Recent alerts with All / Load older, and the status of each (waiting, not sent, muted).
  - "Checked about every minute". Mute / unmute per item.
- **Portfolio** (board 36, deferred from Part 1):
  - "Saved on this device only (no account). Sign in with your wallet to keep it on all your devices — optional",
    then a switch to keep the list on the account (merged across devices, checked like the browser copy).
  - "Watch for changes" → "Set up alerts" opens the Watchlist, which offers (on a click) to watch the Portfolio's
    wallets.
- **Your data:** the download now includes Telegram, quiet hours, alert history and the synced portfolio; deleting
  the account removes all of it.
- `pnpm env:check` now tests the Telegram token and says when Telegram can't be reached from the computer (for
  example where Telegram is blocked: turn on a VPN for the whole computer while testing).

Deferred (in the roadmap table): email alerts; alerts in other languages (with M9 translations); ERC-1155 transfers
and single-NFT approvals; coin transfers on chains without Alchemy details (reported as balance changes); running
the checker on several servers at once (needs a shared lock).

### M8 Part 3 checks (2026-11-22, in the cloud workspace)

- Typecheck, ESLint, Prettier, i18n check: passed. Build passed.
- Unit: 306 passed, 72 skipped (live tests), 0 failed. New: event decoding, alert rules (spam, thresholds, swaps,
  approvals, value drop, security and liquidity changes), quiet hours, message escaping and buttons, digest, Telegram
  linking and bot commands, mute, delivery (quiet hours, summary, blocked bot), portfolio merge.
- Live (`LIVE=1`): the checker read 30 real Ethereum blocks for Uniswap's router: 20 transfers → 9 priced alerts
  linking their transactions, in 0.6 s. Found while testing: the public PublicNode and BNB Chain nodes refuse
  wallet-wide searches, so a chain without a suitable provider is now named instead of failing silently.
- Browser (with a stand-in Telegram server), final build: 141 passed, 7 skipped, 2 failed (the FLOKI liquidity card
  under full load, the known free GoPlus limit; 8 of 8 when the Token Security file ran alone). An earlier run had
  the batch scanner fail once (4 of 4 alone); a free BNB Chain endpoint added in this round that answers "rate
  limit" as a normal reply was removed as a precaution. New: connect Telegram with the code (page updates by itself), Send test, quiet hours, Mute from a
  Telegram button and unmute on the page, disconnect; Portfolio "Set up alerts" offer; account sync restoring the
  list in an empty browser.
- On the owner's PC the full check first crashed the server; found and fixed (HTTP/2 in Node 26, not the alerts) —
  see "Server crash on the owner's PC" below. 2 of 2 runs since then kept the server up.
- **Owner check passed (2026-11-22):** with a VPN on (Telegram is blocked where the owner is), the owner connected the
  real bot (@crypyalertsbot), watched wallets and received the alerts in Telegram; everything worked. Still to repeat
  on staging and production at launch (the roadmap's "Done when").

## Alchemy per-second pacing (owner decision 2026-11-22)

Alchemy emailed that the account "hit its first rate limit". Its dashboard: 676.5K of 30M monthly CU used (2%), peak
275.7 of 300 CU per second, in short bursts during test runs. The monthly allowance was never at risk; the per-second
limit was. Owner decision: stay on the free plan (zero-API-cost rule) and pace requests instead of upgrading.

- **Pacer** (`server/chains/evm/alchemy-pace.ts`): one budget of 250 CU per second for all chains together (Alchemy's
  limit is per account), each request in a batch counted on its own.
  - Ordinary reads go to Alchemy only when its budget has room; otherwise straight to the next provider (other free
    providers, then public nodes), with no waiting and no penalty for Alchemy.
  - Alchemy-only calls (token list, transfer history, old-block reads) wait their turn (token list up to 2 s per page,
    history 4 s, old blocks 3 s) and go before ordinary reads. If the wait would be longer, the page says that part
    isn't available, as before.
  - If Alchemy still answers "too many requests", it is paused for 2 s (was: skipped for a whole minute, which
    turned big-wallet token lists into "well-known tokens only" for that minute).
  - One server log line per minute when pacing did anything: CU used, reads sent elsewhere, waits, refusals.
- **Tests:** 8 new (budget maths, priority of Alchemy-only calls, pause after 429, and fake-node tests showing a busy
  Alchemy hands reads to the next provider without being benched). This workspace has no Alchemy key, so the real
  Alchemy path is checked on the owner's PC (the per-minute log line).
- Checks here: typecheck, lint, Prettier, unit 282 passed, build passed, browser 139 passed, 7 skipped, 0 failed.
- **Owner's PC (full check with the real Alchemy key): 139 passed, 7 skipped, 0 failed, no crash. Alchemy answered
  "too many requests" 0 times** (log: 8,188 and 12,084 CU in the two busiest minutes; 272 and 341 reads sent to other
  providers; 11 and 14 Alchemy-only calls not sent because the wait would pass their limit). In that run 4 of 62
  token lists fell back to well-known tokens only (one wallet on 4 chains at the same moment), labelled on the page.
  More free providers reduce this further. A "socket idle timeout" network error (known since M7, server kept
  running) appeared again.
- **Free providers added by the owner (2026-11-22):** 5 extra on Ethereum and BNB Chain (dRPC, Ankr, Chainstack,
  NodeReal, Infura), 3 on Base, Arbitrum and Polygon (dRPC, Ankr, Infura); 24 of 25 answered in `pnpm env:check`.
  dRPC on BNB Chain answered "too many requests" in 2 of 3 checks (free-plan limit, not a URL problem). The check now
  asks once more after 3 s and reports a still-busy provider as BUSY instead of something to fix.
- **Owner actions:** add free providers (dRPC, Ankr, Chainstack, NodeReal, Infura) to `.env.local` to add capacity
  for free. (Usage alerts are a paid Alchemy feature, so instead: check the dashboard's usage now and then; the
  server's per-minute pacing line shows CU used.) Later steps already planned: Redis cache on the launch VPS, own nodes.

## M8 Part 2 — Wallet sign-in, database and Watchlist (design approved 2026-11-21, boards 39–41)

The Watchlist page works and is marked **Beta**: alerts are **not sent yet**. The page says so in a notice, in the
tool description and in the FAQ. Part 3 adds the background checker and Telegram delivery.

Built:

- **Database:** Drizzle ORM. PGlite (PostgreSQL inside Node, files in `.data/pglite`) when `DATABASE_URL` is not
  set; real PostgreSQL through `pg` when it is. The migration in `drizzle/` runs on first use. Tables: users,
  accounts (CAIP-10 wallet ids), sessions, sign-in codes, watch items.
- **Sign in with your wallet (SIWE, EIP-4361):** one-time code from the server; the message names this site, says
  it is a message and not a transaction, and expires in 10 minutes. The browser and the server check the same
  rules. Signatures are checked locally, and through the chain for smart-contract wallets (ERC-1271/6492). Session:
  a random code in an httpOnly cookie for 30 days; only its SHA-256 is stored.
- **Reviewed module:** `src/wallets/evm/sign-in-runner.ts` is the second module allowed to ask the wallet for
  anything, and only for `signMessage`. ESLint and a unit test enforce this.
- **Watchlist:** up to 10 items per account (addresses on every chain, or a token on a chain with Token Security).
  Each item has its own alert choices: sent / received above an amount, new approvals, big drop in value, token
  security changes, liquidity changes. Rename and remove; changes save immediately and roll back if saving fails.
- **Your data:** download everything as JSON, sign out, or delete the account and everything with it.
- **Protection:** same-site check on every change, rate limits (sign-in 20/min, account 60/min), zod validation,
  10-item limit enforced inside a database transaction, seed phrases refused in the add form.
- The wallet window closes by itself when sign-in continues after connecting, so the page stays visible while the
  wallet asks.

Not done yet (Part 3): background checker, Telegram bot and linking, quiet hours, alert history, optional Portfolio
sync to the account.

### M8 Part 2 checks (2026-11-22, in the cloud workspace)

- Typecheck ✅, ESLint ✅, Prettier ✅.
- Unit tests: 273 passed, 71 skipped (live-network tests), 0 failed. New: database, sign-in message rules, sessions
  (real signatures from a throwaway key), watchlist rules and limits.
- Build ✅.
- Browser tests: 137 passed, 7 skipped, 2 failed in the full run. The 2 failures were the FLOKI liquidity card while
  the free GoPlus limit was reached (the log shows calls held back); the Token Security file passed 8 of 8 when run
  again alone. New Watchlist tests (8 of 8, desktop and mobile): nothing signed before the click; the signed text
  names the site and says it is not a transaction; declining signs nothing; add, alert choices, rename, remove;
  seed phrase refused; download; delete account; 401 without a session; 403 from another site. The wallet test
  (no signing on connect) still passes.
- Owner's PC run (2026-11-22): 131 passed, 8 failed (all 8 Watchlist tests); sign-in failed in the owner's browser
  ("Sign-in didn't work"). See the follow-up below.

### M8 Part 2 follow-up (2026-11-22): sign-in failed on the owner's PC

- **Cause:** PGlite creates only the last folder of its path. The database folder is `.data/pglite` and `.data` didn't
  exist, so opening the database failed and every sign-in request answered 503. The cloud tests missed it because
  they ran the database in memory. Reproduced here in folder mode.
- **Fix:** the folder is created (with its parents) before PGlite opens it. A failed open is now logged in one line
  (`[crypy] database didn't open …`, connection strings removed) instead of only answering 503.
- **Tests:** new `tests/unit/db-disk.test.ts` opens the database in a folder whose parent doesn't exist; it fails
  without the fix and passes with it. Watchlist and wallet browser tests: 12 of 12 against a server using a real folder.
- `scripts/full-check.ps1` now gives its server an in-memory database, so test accounts never go into the owner's own
  `.data/pglite`. `node scripts/db-check.mjs disk` opens the database outside Next.js for diagnosis.
- The build warning about tracing the whole project (from `process.cwd()` in the database client) is gone.
- Checks here: typecheck, lint, Prettier, unit 274 passed, build passed.
- **Owner's PC after the fix (2026-11-22, `full-check.cmd`): 139 passed, 7 skipped, 0 failed; no crash; no database
  errors in the server log.** The check now also stops a CRYPY server left running on port 3000 or 3200 before it
  builds.

## M1 — what was built

- Next.js 16 + React 19 + TypeScript (strict), Tailwind CSS v4, shadcn/ui (Base UI), pnpm 12.
- Design system from the approved mockup: dark (default) and light themes, severity colours, touch-friendly sizes.
- App shell: header (logo, All tools, Portfolio/Watchlist/Gas links, compact search, language menu, theme toggle), footer with legal links and languages, skip link, mobile bottom tab bar.
- All tools dialog: searchable, grouped, opened by the header button, the mobile Tools tab or Ctrl/Cmd + K. Loaded only on first open.
- Tool registry with 13 tools (8 core + 5 utilities), all marked "Coming soon" with their milestone.
- Pages: home (hero search, trust points, 4 question tiles, all tools with category filters), all tools, 13 tool landing pages, settings (language, theme), privacy/terms/risk (marked as drafts), not found.
- Universal search: recognises EVM addresses and transaction hashes locally; nothing is sent to any server.
- Internationalisation: 10 languages registered, English complete, English fallback, right-to-left layout for Urdu and Arabic, language detection with saved choice, language-prefixed URLs, hreflang and sitemap for reviewed languages only.
- Security: Content Security Policy and security headers, no `X-Powered-By`, lint rule blocking secret environment variables in components.
- SEO: per-page titles and descriptions, canonical URLs, sitemap.xml, robots.txt.
- Performance: all pages pre-rendered as static HTML; automated budget tests. (The "≈ 120 KB gzipped" figure reported at the end of M1 was a measuring mistake: a stale server was missing some files. The correct M1 figure was ≈ 180 KB gzipped. See the M2 section for current numbers.)

## SEO Phase 3 — Gas by chain and daily token checks (design approved 2026-11-22, boards 46–50)

Owner decision: about 10 tokens per chain chosen by CRYPY (50 in total); nobody can pay to be listed.

- **Gas by chain** (`/gas/ethereum`, `/gas/bnb-chain`, `/gas/base`, `/gas/arbitrum`, `/gas/polygon`): the Gas
  Tracker's live card for that chain only (same numbers, refreshed every 12 seconds), a short explanation written for
  each chain (Ethereum's burned base fee; BNB Chain without a base fee; Base's Ethereum data fee; Arbitrum's data
  cost inside the gas and first-come ordering; Polygon's gwei vs dollars), three questions per chain with FAQ
  structured data, links to the other chains, the Gas Tracker and the gas guide. The Gas Tracker links to each
  chain's page.
- **Curated token list** (`config/seo-pages.ts`): each chain's 10 well-known tokens, the same contracts its
  `commonTokens` already lists (checked on-chain by the live tests; a unit test makes sure nothing else gets in).
- **Daily checks:** a new table `token_checks` (migration `0002_token_checks`) holds CRYPY's own security report per
  token with its time. The background worker checks the never-checked tokens first and then the oldest ones, 4
  every 10 minutes, at background priority for GoPlus, so all 50 are checked about once a day without bursts (a fresh
  server has them all within about 2 hours). Pages and the sitemap only read what is saved; a visitor or a crawler
  never starts a check.
- **Token checks list** (`/tokens`): every curated token by chain with its result, whether the test trade could sell
  it, the measured buy and sell tax and the check time; jump links per chain; a box to check any token. Linked from
  the Token Security Scanner and the footer.
- **One token's check** (`/tokens/<chain>/<token>`, e.g. `/tokens/ethereum/usdc`): name, chain, contract with copy,
  the check time and "Run a fresh check" (the live token page), then the full report exactly as on the live token
  page (the view is now shared: `TokenSecurityReportView`), "About this check" (not an audit, owners can change
  settings), three questions answered from the saved report ("Can I sell…", "…buy or sell tax", "Is … safe?" — never
  yes), learn links and other checked tokens. Before the first check is saved, the page says so, links to a live
  check and is `noindex`.
- **Sitemap:** now built per request: the 5 gas pages and `/tokens` always, and each token page only once its first
  check is saved, with that check's date.
- **404s:** unknown gas chains and tokens outside the list answer 404 (`/tokens/bsc/cake` too: links use
  `bnb-chain`).
- Differences from the boards: the gas page reuses the Gas Tracker's own card (same layout as the tracker) instead of a
  separate design; the token page shows the full report as on the live token page instead of a shorter summary; chain
  filters on the list are jump links (no browser code).
- Checked with real data here: USDC (Ethereum) "Risks found" (blacklist, mint, upgradeable proxy), CAKE (BNB Chain)
  "Some warnings", PEPE "No major risks found in these checks", each saved and shown with its time.
- Checks here: typecheck, lint, Prettier, i18n check; unit 363 passed, 72 skipped (8 new: list rules, check order,
  summaries, save and read with the real migration, a worker round with a failing token); build passed; browser 216 passed,
  12 skipped, 0 failed (new: gas page for one chain staying one chain after the refresh, Gas Tracker links, the list
  of 50, a token waiting for its first check (noindex, live-check link), 404s and the sitemap; accessibility on the
  gas and token-checks pages).

## SEO Phase 2 — Learn hub (design approved 2026-11-22, boards 42–45)

- **12 guides** (`src/content/learn/en/<slug>.json`, one structured file per guide and language; English is the
  source and the fallback): checking a token for scams, honeypots, liquidity locks, token approvals and revoking,
  unlimited approvals, address poisoning, seed phrase safety, failed transactions, reading a transaction, gas fees,
  wei/gwei/ether and checksum addresses. 300–680 words each (2–3 minutes), written to match what each CRYPY tool
  really does, including its limits; never a "safe" claim. Inline text allows only **bold** and links to CRYPY tools
  and guides, rendered as React elements (no HTML).
- **Pages:** `/learn` (title and intro, "Start here" guide, a quick-check search box, all guides with topic
  filters) and `/learn/<slug>` (topic, title, lead, byline with update date and reading time, "In short", sections,
  approvals diagram, warnings and tips, questions, a call to action for the guide's tool, related guides; "On this
  page" beside the article on desktop and folded on phones). Every guide is in the server-rendered HTML; the topic
  filter only changes what shows.
- **Structured data:** Article (dates, author and publisher CRYPY, image), BreadcrumbList and FAQPage on each guide;
  CollectionPage + ItemList on the hub. Each guide has its own preview image.
- **Links both ways:** each tool page now ends with "Learn more" (its guides) and "Related tools" (three next steps,
  `config/related-tools.ts`); guides link to their tool in the text, in the side box and at the end.
- **Navigation:** "Learn" in the desktop sidebar (under Home), the tablet header and the footer; on phones the bottom
  tabs are Home, Tools, Learn, Portfolio, Alerts (Settings moved to the footer link, as in board 44).
- **SEO:** the hub and the 12 guides are in the sitemap (guides with their real update date) and checked by the
  automated SEO test; unknown guide addresses answer 404; a guide opened in a language it isn't translated into shows
  the English text with a notice and is `noindex`.
- Differences from the boards: the side box on a guide links to the tool instead of holding an address box (one
  tool page per job, no duplicate forms); reading times are measured from the text (2–3 minutes).
- Found while testing: the hub's search box and the header's had the same accessible name; the hub's now has its own.
- Checks here: typecheck, lint, Prettier, i18n check; unit 355 passed, 72 skipped (29 new content checks: search
  title and description lengths, every link points to a real tool or guide, related guides, section anchors, no raw
  HTML, English fallback, reading time); build passed; browser 198 passed, 12 skipped, 0 failed (new: hub and
  topic filter, guide page and its "On this page" links, structured data, tool-page links, Learn in the navigation,
  404 and English fallback; accessibility on the hub and a guide in both themes; SEO checks on all 13 new pages).

## SEO Phase 1 — Technical and on-page (owner request 2026-11-22)

Owner request: "very good SEO for the whole website", first. Full plan in **SEO_ROADMAP.md** (6 phases, based on an
audit of the live site's 20 sitemap pages). Phase 1, built:

- **Search titles and descriptions** (`tools.<id>.seoTitle` / `seoDescription`, `seo.*`): each tool page, the home
  page and the all-tools page now have a title of 42–57 characters with the words people search for (for example
  "Token Approval Checker: Find & Revoke Approvals | CRYPY", "Gas Tracker: Live Gwei Prices on 5 Chains | CRYPY")
  and a description of 123–153 characters. The names on the pages are unchanged.
- **Content on the four thin tool pages:** how-to steps and 5–6 FAQ answers for the Approval Checker, Address
  Analyzer, Gas Tracker and Timestamp & Block Converter, in the existing layout (so FAQ structured data too). Every
  answer follows what the tool really does, including what may be missing.
- **All-tools page:** CollectionPage + ItemList structured data (14 tools).
- **Icons:** `favicon.ico` (16/32/48 px), Apple touch icon (180 px), web manifest with 192/512 px and maskable
  icons; the Organization structured data now uses a 512 px PNG logo.
- **Real 404s:** unknown tool addresses answered 200 (a "soft 404"); now 404. Every unknown address under a language
  also showed the framework's bare 404 page; it now shows CRYPY's own page (header, navigation, link home) with a
  404 status. `/EN/...` redirects once to `/en/...`.
- **Sitemap:** Settings removed and marked `noindex` (19 pages).
- **IndexNow:** a key file in `public/` and `scripts/server/indexnow.sh`, run by `update.sh` after each update:
  tells Bing, Yandex and other IndexNow engines about the sitemap's pages (skipped while the site is in preview).
- **Automated SEO checks** (`tests/e2e/seo.spec.ts`): every sitemap page answers 200 with a 15–60 character title,
  a 110–160 character description (legal pages 70+), exactly one H1, a canonical link to itself, no `noindex`,
  valid structured data and no duplicate titles; unknown tools answer 404; Settings is `noindex`; icons, manifest and
  the IndexNow key are served.
- **Owner steps:** Google Search Console (domain property, TXT record in Cloudflare, submit `sitemap.xml`), Bing
  Webmaster Tools (import from Google), Cloudflare Web Analytics off.
- Checks here: typecheck, lint, Prettier, i18n check; unit 326 passed, 72 skipped; build passed; browser 178
  passed, 12 skipped (desktop-only and live-key tests), 0 failed, including the 3 new SEO tests. `indexnow.sh`
  passes ShellCheck; it runs for real on the server after the next update.

## M9 Part 4 — Public beta (owner request 2026-11-22)

The owner asked to open the site to everyone and to search engines now, as a beta.

- **Search engines:** the preview switch (`CRYPY_PREVIEW=1`) is removed on the server; robots.txt then allows the site
  (result pages and the API stay blocked) and lists the sitemap: home, all tools, the 14 tool pages, settings and the
  3 legal pages, English only (Urdu and Arabic stay `noindex` until reviewed). Every page already had its own title,
  description, canonical link, preview image and structured data (checked on the live site).
- **Beta label** next to the logo ("CRYPY is in beta…" on hover). On phones narrower than 390 px it sits under the
  name, so the header stays on one row (checked at 360–1280 px).
- **English texts for five chains:** the site description and eight texts (search progress, FAQs, features, the wallet
  notice) still said "Ethereum and BNB Chain"; they now name Ethereum, BNB Chain, Base, Arbitrum and Polygon.
- **Legal pages rewritten** to describe what CRYPY really does: no seed phrases or keys; lookups go to providers from
  the server, not the visitor's browser; what stays in the browser; the three cookies (plus Cloudflare's security
  cookie); wallet connection and sign-in; what an account stores; Telegram and 90-day alert history; download and
  delete; 14-day backups; server logs about two weeks; no selling of data. Terms and risk updated for the beta. Each
  legal page now has its own description. The notice says they haven't been reviewed by a lawyer yet.
- **Still open:** lawyer review and a contact address on the legal pages; the owner adds crypy.org to Google Search
  Console and Bing Webmaster Tools and submits the sitemap.
- Checks here: typecheck, lint, Prettier, i18n check; unit 326 passed, 72 skipped; build passed; browser (layout,
  accessibility, foundation, utilities) 84 passed, 6 skipped (desktop-only tests on the phone profile).

## M9 Part 3 — Going online: friends preview (owner request 2026-11-22)

Owner decisions: DigitalOcean (account created), domain crypy.org (owned), public GitHub repository, **friends
preview** first (live and fully working, hidden from search engines until the official launch).

- **Server scripts** (`scripts/server/`, for Ubuntu 24.04):
  - `setup.sh` (run once as root): system updates and automatic security updates; firewall (SSH, HTTP, HTTPS only);
    fail2ban; 2 GB swap; Node.js 26 and pnpm 12.22.0; PostgreSQL on this server only with a random password;
    a `crypy` system user; the code in `/opt/crypy/app`; the keys pasted into the server's `.env.local` (mode 600;
    the server's own lines for site address, database and preview always win); build; a systemd service on
    127.0.0.1:3000 (restarts by itself; can write only to its own folder); nginx with the headers from §10d and a
    64 KB body limit; daily database backups kept 14 days.
  - `enable-https.sh`: checks that both names point to the server, then a free Let's Encrypt certificate with
    automatic renewal and http → https.
  - `update.sh`: pulls the latest code, installs, builds, restarts and checks that the site answers.
- **Preview mode** (`CRYPY_PREVIEW=1`, set by `setup.sh`): robots.txt disallows everything and every response
  carries `X-Robots-Tag: noindex, nofollow`. Removing it and running `update.sh` is the official launch switch.
  Unit test added; checked on a production build.
- README: "Putting it online" with the steps.
- Not tested here: the scripts on a real server (this workspace can't create one); `bash -n` and ShellCheck pass.
  The owner's first run is the test; any problem will be fixed in the scripts.

### Live server speed (owner report 2026-11-22: "pages take time to load on the live server")

The friends preview went live on crypy.org (DigitalOcean, San Francisco, 2 GB). Measured on the live site:

- Static pages answer in about 0.3–0.7 s and are compressed (home 22 KB). But nginx spoke only **HTTP/1.1**, so a
  page's ~15 script and style files queued over a few connections: slow from far away.
- **vitalik.eth's address page was 4.1 MB (560 KB compressed)**: with the Alchemy key, big wallets list thousands of
  airdropped tokens, and every one was in the page twice (as HTML and as page data) inside the collapsed "no reliable
  price" and "likely spam" groups.
- First visits to data pages take 5–11 s on the server (approvals and token security for big wallets: GoPlus and
  on-chain checks); the page shows its frame at once and fills in as data arrives. Repeat visits come from the
  cache.

Changes:

- **nginx** (`scripts/server/nginx-site.sh`, now used by setup, HTTPS and update): HTTP/2; the site's static files
  (`/_next/static`) sent by nginx straight from disk, compressed and cached for a year; kept-alive connections to the
  app; http and www redirected to https://crypy.org. A new file is swapped in only if `nginx -t` accepts it,
  otherwise the previous one stays. HTTPS now uses `certbot certonly` with a reload hook on renewal.
- **Collapsed token lists** show at most 50 rows per chain, with "N more aren't listed here, to keep the page fast";
  the counts in the headings stay complete. For vitalik.eth that is at most 500 rows instead of about 3,200 (to be measured on the live site after the update).
- **Background refresh:** balances, activity, chain checks and search keep serving the last result for up to
  30 minutes while refreshing in the background (was 5), so a repeat visit opens at once. Approvals and token
  security keep their short windows (safety data).
- Checks here: typecheck, lint, Prettier; unit 326 passed; build; browser 177 passed, 0 failed. nginx file rendered
  and reviewed here (nginx itself can't run in this workspace); the server tests it before using it.

### Fast everywhere: Cloudflare in front (owner request 2026-11-22: "fast for everyone, USA or Asia")

Plan (zero cost: Cloudflare's free plan): visitors connect to Cloudflare's nearest location (300+ cities); the site's
scripts, styles, fonts and images are cached there; pages travel to the San Francisco server over Cloudflare's
network. The owner moves crypy.org's nameservers from Namecheap to Cloudflare and keeps the server.

Server changes, so this works safely:

- **Visitor addresses:** behind Cloudflare every request comes from Cloudflare's servers, which would have put all
  visitors into one rate-limit bucket. `nginx-site.sh` now writes `/etc/nginx/conf.d/cloudflare-realip.conf`:
  the visitor's address is taken from `CF-Connecting-IP`, **only** for requests from Cloudflare's published ranges
  (downloaded each time, with a built-in fallback list), so nobody can fake it. Harmless without Cloudflare.
- **Certificates** are now obtained and renewed through files (`certbot --webroot`), served by every site block,
  so renewal also works through Cloudflare's https redirect. `enable-https.sh` checks that both names reach the
  server by reading back a test file (works with and without Cloudflare); `--renew` gets a fresh certificate once
  to switch an existing one to this method.
- Cloudflare settings for the owner: SSL "Full (strict)", Always Use HTTPS, Email Address Obfuscation off and
  Rocket Loader off (both inject scripts that the Content Security Policy blocks).
- **Abuse protection (owner question 2026-11-22):** `cloudflare-only.sh on` limits the web ports (80/443) to
  Cloudflare's published ranges, so bots can't skip Cloudflare by calling the server's address directly (it was
  public in DNS before Cloudflare); SSH unchanged; `off` reopens them. Owner's Cloudflare settings: Bot Fight Mode on,
  one free rate-limiting rule for `/api/` (per visitor, 10-second window). Free provider plans can't bill, so abuse
  can slow the site or use up a day's free quota (the site then falls back to public nodes) but can't cost money.
  First run of the script closed the web ports to everyone (a `grep` with no match stopped it under `set -e` before the
  Cloudflare rules were added, so the site showed error 522 for a few minutes). Fixed: the search can't stop the script,
  and if no Cloudflare rule ends up added it reopens the ports itself. On the server, git must run as `crypy`
  (`sudo -u crypy git -C /opt/crypy/app pull --ff-only`), as `update.sh` does. **Verified 2026-11-22:** site works
  through Cloudflare; `ufw` holds the Cloudflare rules; `http://159.89.155.81` no longer answers (owner checked);
  Bot Fight Mode and the `/api/` rate-limiting rule are on.
- **Live (2026-11-22, checked from outside):** crypy.org answers through Cloudflare over HTTP/2 with HTTP/3
  offered; static files are served from Cloudflare's cache (`cf-cache-status: HIT`, cached for a year); pages and
  the API pass through uncached (`DYNAMIC`, `no-store`); http and www redirect to https://crypy.org; the preview's
  `noindex` and disallow-all robots.txt are in place; the owner switched certificate renewal with `--renew`.

## M9 Part 2 — Accessibility and speed (2026-11-22)

**Accessibility.** axe (WCAG 2.2 AA + best practices) on 23 page/state combinations × phone and desktop, dark and
light: 4 kinds of problems found, all fixed; now 0.

- Language button: its accessible name didn't contain the visible text ("EN" / "English") → name is now
  "Language: English" with the visible text inside it.
- Light theme contrast: small severity chips (New, high, check…) were 3.5–4.2:1 → severity colours darkened
  (critical #b71f1f, high #9a4507, medium #7a5e00, low #126040) and secondary text #4e5768; all ≥ 4.5:1. Dark theme
  unchanged.
- Sideways-scrolling tables (gas costs, transaction transfers, support table) couldn't be reached by keyboard → they
  take focus now.
- The "translation not reviewed" notice sat outside any landmark → it is an `aside`.
- Keyboard walk: every stop has a visible focus indicator except bare text boxes (search, tools dialog, activity
  search, batch token box) → focus rings added. Tools dialog: focus moves in, stays in, Escape closes.
- New `tests/e2e/a11y.spec.ts` (32 tests): axe on home, all tools, a tool page, the Gas Tracker, settings, Urdu and
  the tools dialog in both themes, plus a live transaction and approvals page; and the search box's focus ring.
  New dev-only dependency `@axe-core/playwright` 4.14.0 (pinned; used only by tests).

**Speed (Lighthouse, mobile, simulated slow 4G and 4× slower CPU, median of 3 runs in the cloud workspace):**

| Page                       | Before | After | Notes                                              |
| -------------------------- | ------ | ----- | -------------------------------------------------- |
| Home                       | 85–95  | 92    | layout shift from the gas line removed             |
| All tools                  | 86     | 91    |                                                    |
| Unit Converter             | 88–93  | 90    |                                                    |
| Gas Tracker                | 68     | 90    | shift 0.21 → 0; less work per number               |
| Token Security (tool page) | 87     | 87    | measured LCP in a real browser 0.35 s              |
| Address (vitalik.eth)      | 86     | 81    | simulated; measured LCP 1.5 s with a 4× slower CPU |
| Transaction                | 56–66  | 76    | shift 0.22–0.31 → 0                                |

Accessibility, Best practices: 100 on every page measured; SEO 100 on indexable pages (result pages and preview
languages are `noindex` on purpose).

- **Layout shifts (CLS) now 0 on every page measured.** Causes fixed: the home gas line and the Gas Tracker's live
  fees arrived after the page and pushed text down (space is now kept); entity pages' loading placeholders were
  shorter than one screen, so the footer jumped (placeholders are now at least one screen tall); the transaction
  page's "your time" re-wrapped its line when it appeared (an invisible placeholder of the same length holds it).
- **Less main-thread work:** number formatters are created once and reused (`lib/format/intl.ts`); pages with
  hundreds of amounts created two per amount.
- What's left is mostly React and Next.js themselves (about 390 KB of framework JavaScript, ~120 KB compressed) and,
  on data pages, the simulated time to stream the live content. Real-world numbers come from PageSpeed Insights on
  the production server (roadmap).

Checks here: typecheck, lint, Prettier; unit 324 passed, 72 skipped; build passed; browser 175 passed, 7 skipped,
0 failed (including the 32 new accessibility tests).

Owner's PC full check (2026-11-22): 171 passed, 4 failed, server up, no crash. All 4 were page loads timing out
under the full suite on the 8 GB PC. Follow-up:

- The address and breadcrumb tests waited for the whole live stream to finish loading; they now wait for the content
  they check (same time limits).
- The tools-dialog accessibility test pressed Ctrl+K before the page's code had loaded; it now repeats the shortcut
  until the dialog opens.
- Found with it, a real bug: in the Batch Balance Scanner, a list typed or pasted before the page's code had loaded
  was in the box but not checked or scanned. The editor now takes it over when the page finishes loading (as the
  other tools' address boxes already did). New regression test with slowed page code.
- Here: browser 177 passed, 7 skipped, 0 failed.

## M9 Part 1 — Security review (2026-11-22)

Owner decisions (2026-11-22): M9 starts with the security review; hosting on **one VPS** (site, PostgreSQL, alerts
worker; about $6–12 a month); the owner reviews the **Urdu** text; Arabic stays marked as preview until a native
speaker reviews it.

Reviewed every API route, sign-in and sessions, revoke, alerts and the Telegram bot, outbound requests, logs, headers,
raw HTML, SQL, redirects and dependencies. Six findings, all fixed (details in ARCHITECTURE.md §10d):

- Rate limits could be dodged by sending a made-up `X-Forwarded-For` → the key now comes from the address our own
  proxy sets; IPv6 counted per /64.
- Request bodies had no size cap before reading → every API with a body now stops reading at 2–48 KB.
- The session cookie would have lost `Secure` behind nginx → https is detected from the proxy and the site address.
- Three account routes had no rate limit → added.
- Logged errors could contain provider URLs with keys → every logged URL keeps only its host; Telegram tokens removed.
- Unlimited link-code tries per Telegram chat → 10 per 10 minutes.

Accepted and documented: inline scripts in the CSP (static pages), two audit warnings in build-time and browser
wallet libraries, in-memory limits (one server). Launch requirements for nginx are listed in §10d.

Checks here: typecheck, lint, Prettier (generated `drizzle/meta` now ignored); unit 324 passed, 72 skipped (13 new:
client key and IPv6, body caps, Secure cookie behind a proxy, log redaction, code-try limit); build passed; browser
142 passed, 7 skipped, 1 failed (the batch scanner's first test under the full run, the known cold-start flake;
8 of 8 when that file ran alone).

## Server crash on the owner's PC: HTTP/2 in Node 26 (2026-11-22)

- **Symptom:** with M8 Part 3 on the owner's PC (Windows 11, 8 GB RAM, Node v26.13.1), the full check usually ended
  with the server aborting (0xC0000409) 1–3 minutes in. 6 of 8 runs crashed — **with and without the alerts worker**,
  so the worker was not the cause (an earlier clean run without it was luck).
- **What the new diagnostics showed:** the server's committed memory jumped from ~1 GB to ~12 GB in about 30 s (outside
  the JavaScript heap, so Node's own memory log never saw it), the main thread stopped answering for up to a minute
  (the watchdog could not pause it, so it was stuck outside JavaScript), during the heaviest address pages (a whale
  wallet, vitalik.eth overview and approvals). A V8 sample log showed HTTP/2 sessions in use for outbound requests.
- **Cause:** Node 26's built-in fetch (undici 8) switched to HTTP/2 by default for servers that offer it (Alchemy,
  dRPC, Ankr, …). Ruled out by test runs: WebAssembly trap handlers, WebAssembly memory/code limits, opening the
  database during load, the Telegram bot, the alerts delivery, oversized provider answers.
- **Fix:** outbound requests use HTTP/1.1 again (`src/server/http/agent.ts`, applied at server start; the server log
  says `outbound HTTP version: http/1.1 (…)` when the memory log is on, and always prints a line if it can't apply it).
  `CRYPY_HTTP2=on` keeps Node's default (diagnosis only). Unit-tested, including undici 8's two dispatcher slots.
- **Result on the owner's PC:** 2 of 2 full runs with the server up to the end, its memory at most ~1.1 GB:
  140 passed / 3 failed and 137 passed / 6 failed (timeouts of the heaviest live pages under the full suite on an
  8 GB PC, and the FLOKI trade test — the known live-data flakes; they pass alone).
- **Also added (kept):** provider answers over 32 MB are refused as a failed request and logged with host and method
  (third-party data is untrusted; none was seen); the built-in database opens before the first request when the
  alerts worker is on; opt-in diagnostics (`CRYPY_DEBUG_MEMORY=1`): sudden-growth lines, a main-thread watchdog that
  writes `.crash-reports/blocked-main-thread.txt` with the requests in progress, Node fatal-error reports, and the
  full check's per-process memory table (`memory-log.txt`).
- **Known, harmless:** an "unhandledRejection … getEthBalance … zero data" line can appear when a free node answers
  an empty result; the request is already handled as failed. To be traced later.
- Diagnosis launchers in `scripts/` (`full-check-no-bot`, `-delivery-only`, `-checker-only`, `-no-trap`,
  `-wasm-cap`, `-prof`) were only for this hunt and can be deleted.
- Here: typecheck, lint passed; unit 313 passed, 72 skipped; browser 143 passed, 7 skipped, 0 failed.

## Server stability under load (2026-11-21)

- **Shared request cap:** at most 32 outbound requests in flight per server; extra ones wait their turn (released as
  soon as the answer's headers arrive, so a slot can't leak). Unit-tested (never above the cap, every request
  completes, failures free their slot). The opt-in memory log now also prints requests in flight, the most at once
  and how many waited.
- Evidence on the owner's PC (Node v26.13.1, Alchemy key): before, 3 of 5 full runs ended with the server aborting
  (0xC0000409); isolation runs showed it needed the Portfolio test and the rest of the suite together. After: 2 of 2
  full runs 129 passed, 7 skipped, 0 failed, no crash; demand reached the cap and up to 263 requests waited per 30 s.
- Here: unit 258 passed; full browser run 129 passed.
- `scripts/full-check-no-portfolio.cmd` and `scripts/full-check-portfolio-only.cmd` added for isolation runs.

## Big-wallet speed (2026-11-21, measured on the owner's PC with Alchemy)

- Measured with an opt-in timing log (`CRYPY_DEBUG_TIMING=1`): for big wallets Alchemy's token list (10 pages read one
  after another) took 6–15 s per chain and prices 2–10 s, so Vitalik's address page took about 19 s with nothing else
  running and over 30 s under the test load. Normal wallets: 1 page, 1–3 s.
- **Token list time limit:** no further page is requested after 5 s (`TOKEN_LIST_BUDGET_MS`); the page then says how
  many entries were checked and that some tokens may be missing.
- **Well-known tokens are never missed:** when the list is cut off, each chain's well-known tokens (USDT, USDC, WETH…)
  are read directly from the chain (one multicall) and added; they are also priced first. Live test
  `tests/unit/balances-truncated-live.test.ts` (Vitalik's USDT found with a faked cut-off list); unit test for the time
  limit.
- Each chain is priced as soon as its own balances arrive (a slow chain no longer delays the others).
- Result on the owner's PC: full suite 3.3–3.6 min instead of 4.4; Vitalik's page 22 s under test load.
- Check scripts: `scripts/crash-check.cmd` (one big wallet three ways) and `scripts/full-check.cmd` (build, server
  with memory and timing logs, full browser suite, Windows crash records), each writing a text report.

## M8 Part 1 follow-up (2026-11-21): GoPlus shared between pages and the Portfolio

Owner's run: 126 passed, 3 failed. Causes:

- **FLOKI liquidity card (2 tests):** GoPlus didn't answer during the run (the page's Holders and Second opinion cards
  said so). FLOKI's Safe and OnlyMoons vault are found through GoPlus's LP-holder list, so that share correctly showed
  as "Holders not found" and was never counted as safe. A likely cause was found: the Portfolio's badges could send
  up to about 8 GoPlus token checks per wallet plus GoPlus approval lists for every chain, enough to use up GoPlus's
  free pace (150 compute units a minute) that the token and approval pages need.
- **Fix: one shared GoPlus pace** (`server/security/goplus-budget.ts`): at most 30 real GoPlus calls a minute per
  server (cached answers are free); token and approval pages go first; the Portfolio's checks run at "background"
  priority and may use only the first 8 slots of a minute; when GoPlus answers "too many requests", all calls pause
  for 60 s. Refused calls show as "not checked", as before. The server logs one line per minute with counts when
  anything was held back or failed (no addresses).
- **Portfolio honesty:** "Nothing flagged" now appears only for a wallet whose checks all ran; otherwise the Safety
  section says some checks didn't run and why.
- **Recently viewed (1 test, phone):** the test left the address page before the page's browser code had saved the
  visit; it now waits for the save. Not a site bug: the visit is saved as soon as the page has loaded.
- The FLOKI test now accepts any honest mix when GoPlus is down (Safe found from recent LP transfers, or "Holders not
  found"), and still requires the full holder list when GoPlus answers.

Checks: typecheck and lint clean; unit 255 passed (5 new for the pace); build passed; full browser run 129 passed,
7 skipped, 0 failed. Server log in that run: "GoPlus last minute: 30 sent, 4 failed, 4 page and 38 background calls
held back", so the free plan's limit is close to 30 calls a minute under the test load.

## M8 Part 1 — Portfolio (design approved 2026-11-21, boards 36–38)

- **Page:** `/tools/portfolio`, now live. No account and no wallet connection needed.
- **Saved only in this browser** (`localStorage`, key `crypy.portfolio`, versioned): up to 20 public addresses with
  the visitor's own labels and the last total seen. Read defensively (malformed, duplicate or extra entries dropped).
  Kept in step across open tabs; works for the visit when storage is blocked. The list is never sent as a list or
  stored on the server: each wallet is read on its own.
- **Add wallet dialog:** refuses a pasted seed phrase or private key (cleared at once, never saved, sent or logged),
  catches wrong EIP-55 checksums, junk and duplicates; labels are trimmed, capped at 40 characters and stripped of
  invisible and direction-changing characters. "Add my connected wallet" when a wallet is connected (no signing).
- **Per wallet** (`GET /api/v1/address/{address}/portfolio`, own rate limit of 60 a minute, read-only, nothing stored):
  balances on the chains the wallet uses; how many approvals need attention (CRYPY's own approval checks, 20 s
  limit); held tokens GoPlus reports as a honeypot or with a sell tax of 30% or more (the wallet's 8 most valuable
  tokens outside CRYPY's checked list; 8 s limit; labelled as GoPlus's finding). A check that doesn't finish says so.
- **Summary:** combined total across wallets and chains; "since you last looked" (kept at least an hour so a refresh
  doesn't reset it; only when every wallet and price loaded; labelled "not profit or loss"; adding a wallet starts a
  fresh comparison); tokens with value / without a price; approvals to check; flagged tokens; by-chain bar.
- **Wallets list:** value, share, chains, badges (approvals to check, flagged tokens, nothing flagged), open, rename,
  remove. **Safety** section with links to the approvals page and the token report. Never a "safe" verdict.
- **Top holdings:** merged across wallets; the same asset on several chains is merged only when CRYPY knows it's the
  same (each chain's coin, or a token on CRYPY's checked list with its address verified per chain). Any other token
  stays one row per chain and contract, so a look-alike is never merged with a real one. Spam stays hidden.
- **CSV export** of the holdings (formula-safe cells). Phone layout: stacked cards, scrollable holdings table.
- **Performance:** the portfolio code loads only when the page opens, not when a link to it is prefetched (the header
  and tab bar link to it from every page), so other pages stay within the JavaScript budget.
- **Deferred to M8 parts 2–3:** syncing the portfolio to an account, the "Watch for changes" box on board 36, and
  history beyond the last total seen.

## M8 Part 1 checks (2026-11-21, in the cloud workspace)

- `tsc --noEmit` and ESLint: clean.
- Unit tests: 250 passed, 70 skipped (live tests need keys/network flags); new `tests/unit/portfolio.test.ts` (10).
- `next build`: passed.
- Browser tests (full suite, 3 workers): 127 passed, 7 skipped, 2 failed on the first run — both were tests that used
  the Portfolio as the example of a "not live yet" tool. They now use the Watchlist; re-run: 40 of 40 passed in
  foundation + layout. New `tests/e2e/portfolio.spec.ts` (empty state, seed-phrase refusal, checksum, duplicate, two
  live wallets with total, holdings, saved snapshot, reload, remove): passed on desktop and mobile.

## M6 — Approval Checker and safe revoke (design approved 2026-11-20, boards 24–27)

- **Approvals tab** on every address (`/address/{address}/approvals`), with Overview | Approvals | Activity (soon) tabs
  on both address pages. Works for any address without connecting a wallet.
- **Finding approvals (free):** GoPlus's approval lists for tokens and NFT collections (leads only, with GoPlus's
  malicious / doubtful / trusted flags kept and labelled); every token the wallet holds × the contracts people
  commonly approve (routers, aggregators, Permit2); apps' allowances inside Permit2 for tokens approved to Permit2;
  recent Approval events of held tokens (free nodes only search events by contract address). Every allowance shown
  is read on-chain at one block; zero ones are dropped.
- **Who the spender is:** wallet, wallet with delegated code (EIP-7702) or contract, read on-chain; names only from
  CRYPY's own list; Sourcify source check for up to 8 unknown contract spenders.
- **Risks:** malicious (GoPlus) → high (a wallet spender) → check (unknown contract, source not published or
  unreadable) → known app / contract with published source. Spam tokens (hidden in balances) never need attention.
  "At risk now" = the smaller of allowance and balance at on-chain prices. Unused (nothing held), unlimited ("also
  covers tokens you receive later") and Permit2 expiry shown. Never a "safe" verdict.
- **Page:** summary with "Revoke the N flagged ones", 4 figures, filters (attention, unlimited, tokens, NFTs, chain),
  groups (needs attention / check these / looks normal / spam tokens), reasons, "How we checked", GoPlus-down and
  chain-down notices, read-only notice for another connected wallet, phone layout.
- **Revoke:** see the security review in ARCHITECTURE.md §10b. Preview shows contract, function, value 0 and the fee;
  the exact transaction is tested with `eth_call` first; account and network checked; the allowance is read again
  after the receipt. "Revoke flagged" runs one at a time (one confirmation each, stoppable). Batch revoke in one
  signature stays a paid tool for later.
- **Approval Checker tool page live** (`/tools/approval-checker`): address box and "Check my connected wallet".
- **API:** `GET /api/v1/address/{address}/approvals` (rate-limited, cached ~20 s, nothing stored).

Real results (2026-11-21): vitalik.eth — 9 approvals (Uniswap V3 Router, Permit2 and others found by CRYPY's own
checks; 3 wallet spenders on BNB Chain found through GoPlus). A BNB Chain wallet with two wallet-spender approvals
(WBNB unused, OINKY). Found while testing: public nodes refuse event searches without a contract address, so recent
events are searched per held token.

Not covered yet (tracked in the roadmap): complete approval history (indexer), contract age for spenders,
single-item NFT approvals, testnet revoke, batch revoke. **Owner checks:** compare your own wallets with Revoke.cash;
revoke one small real approval and confirm the page shows it gone.

## M7 part 4 — Base, Arbitrum and Polygon (2026-11-21)

Live on all address tools, the Gas Tracker, the transaction page, batch balances and search. Each chain was switched
on only after its live checks passed (`tests/unit/chains-live.test.ts`, 19 checks).

- **Config per chain:** CAIP-2 IDs (eip155:8453, 42161, 137), explorers (BaseScan, Arbiscan, PolygonScan), two
  public nodes each, Alchemy networks (`base-mainnet`, `arb-mainnet`, `polygon-mainnet`), 10 common tokens each,
  extra provider lists `BASE_RPC_URLS`, `ARBITRUM_RPC_URLS`, `POLYGON_RPC_URLS`, wallet connection (wagmi) and CSP.
  Chain badges follow the approved design (boards 34–35).
- **Prices:** Uniswap v3/v2 and PancakeSwap v3 (Base), Uniswap v3 and SushiSwap (Arbitrum), Uniswap v3 and QuickSwap
  (Polygon); every factory confirmed on-chain to list the WETH/WPOL–USDC pool. Live: ETH $1,633–1,636 on all three
  ETH chains (same as Ethereum), POL $0.075.
- **Names and approvals:** routers and aggregators per chain, each checked to hold code there. Found while checking:
  the Ethereum addresses of Uniswap's V3 routers hold unrelated code on Base, so they're listed only where they're
  Uniswap's; PancakeSwap's Permit2 isn't on Polygon. GoPlus approval lists answer for all three chains.
- **Activity:** Alchemy history on all three; internal transfers on Ethereum and Polygon only (Alchemy's docs
  disagree about Base, so the page says they may be missing there).
- **Rollup fees:** Base receipts' Ethereum data fee (`l1Fee`) is added to the fee and shown as its own line; on
  Arbitrum it is already part of the gas. Gas Tracker costs on Base and Arbitrum include an estimate of that data fee,
  read from the chain (Base GasPriceOracle, Arbitrum ArbGasInfo), and say so.
- **"Final" from the node:** the transaction page asks the node for its finalized block (on rollups: once the batch is
  final on Ethereum); block counts are only a fallback, and none is used for rollups.
- **Token Security:** not on these chains yet. Token pages there say so plainly; the scanner offers only Ethereum and
  BNB Chain. Tracked in the roadmap.
- Fixes found while testing: the Gas costs table scrolls sideways on phones instead of squeezing five columns; the
  price line names each chain; Arbitrum's own public node goes first (PublicNode refuses event searches over a few
  hours there); the recent-events limit is 4 s.

**Owner action:** in the Alchemy dashboard, enable Base, Arbitrum and Polygon for your app (otherwise those chains use
public nodes and the recent-only activity), then run `pnpm env:check`.

## M7 follow-up (2026-11-21): owner's run after Token Security on the new chains

- Browser suite on the owner's PC: **125 passed, 0 failed.** Live: 38 of 39.
- The one live failure was stale data, not a bug: the CAKE test expected PancakeSwap's fee collector to hold LP in the
  CAKE/BNB pool; it now holds none (checked on-chain: balance 0, fees withdrawn), and CRYPY correctly lists only
  holders with a share. The test now checks the rule (named whenever it holds LP) against the live balance.
- "socket idle timeout" still appeared once, so closing unread responses was not the cause. It doesn't happen here
  (this workspace has no Alchemy key, and it seems tied to that path). Added a monitor that only observes such escaped
  network errors and prints the full stack once, with provider keys removed (unit-tested), so the owner's next log
  shows where it comes from. Next.js keeps the server running when it happens.

## M7 part 5 — Token Security on Base, Arbitrum and Polygon (2026-11-21)

- **Exchanges:** Base: Uniswap v2 (trade-test hop), Uniswap v3, PancakeSwap v3. Arbitrum: SushiSwap (hop), Uniswap v2,
  Uniswap v3, PancakeSwap v3. Polygon: QuickSwap (hop), SushiSwap, Uniswap v2, Uniswap v3. Every router's factory()
  and WETH() and every position manager's factory() checked live. Found: Uniswap's Ethereum position-manager address
  holds unrelated code on Base (Base has its own).
- **Trade test works on all three** (live): DEGEN on Base and ARB on Arbitrum through Uniswap v3 pools called directly,
  QUICK on Polygon through the QuickSwap router, LINK on Polygon through a stablecoin pool after a POL → USD hop.
  Each bought, sent and sold with 0% tax. Test size about $10 (0.005 ETH; 100 POL).
- **Lockers:** UNCX's current Uniswap v2 locker (same code on every chain, addresses from UNCX's own repository) and
  UNCX's v3 locker on all three; the 2024 UNCX v2 lockers were also added on Ethereum and BNB Chain. Each answers its
  read method and is confirmed not upgradeable on-chain. Not listed (deferred): PinkLock (its Ethereum address holds
  different code on these chains or none), Team Finance (its address on Polygon doesn't answer the lock reads), farms.
- **Fixed while testing (all tools):** the address/hash boxes on the Token Security, Approval Checker, Balance Scanner
  and Transaction Checker pages lost text typed before the page had finished loading (seen in a phone test: the
  scanner then said "enter an address" although one was typed). They now keep it and read it when submitted.
- **Socket timeout:** responses CRYPY doesn't read (errors, 404s, too-large answers from GoPlus, Sourcify, Alchemy) are
  now closed at once instead of staying open until the socket's idle timer fired (the "socket idle timeout" uncaught
  errors in the owner's logs). Couldn't be reproduced here, so this is the likely cause, not a confirmed one.

Checks: typecheck and lint clean; unit 239 passed; live 39 passed (23 new-chain checks incl. 4 trade tests, 8 security,
8 liquidity incl. the locker registry on all five chains); build passed; full browser run 124 passed, 7 skipped,
1 failed once ("tool isn't live yet" page; passed 8 of 8 on repeat; its wait raised to 15 s).

## M7 follow-up 3 (2026-11-21): a resting node gets one more try

Owner's third run (6 failures, all on live-data pages) showed the remaining gap in the swap case: PublicNode refused
the old receipt, and the two nodes that have it (Alchemy, BNB Chain's own) were "resting" after slow answers under the
test load, so the request ended with the refusal. Now, when every awake node has failed or refused, the resting node
whose rest ends soonest gets one more try: a rest only ranks providers by speed, it never blocks an answer. Unit test
added. The browser suite now runs 3 browsers at once instead of 6: these tests read live blockchains through free
providers, and six at once made the providers themselves slow down. One test (tool page → token page) got a longer
time limit. Here: unit 239 passed; build passed; full browser run 122 passed, 7 skipped, 1 failed (that time limit,
now raised; the three affected files then passed 36 of 36).

## M7 follow-up 2 (2026-11-21): a node refusing old data stopped the transaction page

Owner's second full run: 4 failures (TATA swap page, FLOKI liquidity card, each on desktop and phone). The server log
showed the cause for the swap: PublicNode's BNB Chain node now answers receipts of older transactions with "Archive
requests require a personal token", sent as an "invalid parameters" error. CRYPY treated that error as a final answer
and never asked the next node (BNB Chain's own node has the receipt; checked). Now a refusal of old data always hands
over to the next node and is remembered for 10 minutes, as other refusals already were. A unit test covers it with a
fake node giving exactly that answer. The FLOKI card reads older lock data through the same path, so it is likely the
same cause; it passed here.

## M7 follow-up (2026-11-21): owner's full test run

5 of 130 browser tests failed on the owner's PC; causes and fixes:

- **"Too many requests" (2 tests, and the converter test):** all API calls from one visitor shared one budget of 30 a
  minute, including the Gas Tracker, which polls every 12 s from one shared cache. Now the Gas API has its own budget
  (120/min, almost free) and the Timestamp & Block Converter its own (30/min). The address APIs check their input
  first, so a bad request always gets "invalid input", never "too many requests".
- **Test setup:** each test worker now counts as its own visitor (as several people would), so the full suite no longer
  runs into the per-visitor limits that protect the site.
- **FLOKI liquidity card (2 tests):** passed here on its own and in the full run; under the owner's parallel run a
  locker read timed out. If it fails again, rerun just that test.
- A tool-page test now waits up to 60 s for the token page instead of 5 s.

Checks: typecheck and lint clean; build passed; full browser run here: 122 passed, 7 skipped, 1 failed (that slow
tool-page wait, now raised).

## M7 — Speed for big addresses (2026-11-21)

Measured in the cloud workspace (no Alchemy key; first visit, nothing cached), Approvals tab:

| Address                          | Before | After |
| -------------------------------- | ------ | ----- |
| Zero address (huge, junk tokens) | 6.9 s  | 3.9 s |
| Test wallet 0x8894…D4E3          | 5.2 s  | 3.8 s |

- **Approvals:** GoPlus (the slowest source, 2–3 s; up to 6 s for very busy wallets) now starts at once instead of
  after the balances; the block header and prices are read alongside other steps.
- **Recent Approval events** now have a 3 s limit: one public BNB Chain node took 5 s+ for the zero address. When the
  limit is hit, the page says "your approvals of the last few hours couldn't be searched" instead of staying silent.
- **Activity:** the Alchemy history no longer waits for the balances (they are only needed for the no-Alchemy fallback).
- **Balances with Alchemy:** each 100-token page's names and decimals are read while the next page is listed, 4
  batches at a time instead of one after another; token details (which never change) are remembered in memory, so
  repeat and popular tokens cost nothing. The Alchemy path itself can't be timed here (no key): **owner check** —
  open the zero address with your key and compare with the ~8.5 s from before.
- The remaining floor is GoPlus's own answer time; repeat visits within ~20 s come from the cache.

Checks: typecheck and lint clean; unit 237 passed (1 new: token details keep their order and are read once);
build passed; browser 33 passed (approvals, activity, chain picker, address).

## M7 part 3 — Chain picker on address tools (owner request; design approved 2026-11-21, boards 34–35)

- Overview, Approvals and Activity now have a **"Chains:" picker**: _chains where it's used_ (default), _all
  chains_, or _pick chains_. The choice goes into the link (`?chains=used|all|bsc,ethereum`) and a first-party cookie
  (`crypy_chains`, a list of chain names only), so it is remembered on this device; the link wins over the cookie.
  Tabs carry the choice. Panel under the button on wider screens, bottom sheet on phones; Escape and outside click
  close it without changes.
- **"Used" check:** the search lookups every page already does (contract code, sent transactions, coin balance) plus
  one multicall per remaining chain for its well-known tokens, so a wallet that only received USDT still counts.
  A chain whose check failed counts as used: a provider outage never narrows a scan.
- One line says what was scanned and what wasn't ("Scanned on … · No activity found on … · Scan these too").
- **Safety rule:** on Approvals, used chains left out of a narrowed scan get a warning with a "Check … too" button,
  so a narrowed scan never looks like a full one.
- Less work per visit: chains with no sign of use are skipped, which also speeds up large addresses on unused chains.
- APIs `/api/v1/address/{a}/approvals` and `/activity` accept optional `?chains=`; without it they scan every chain
  as before. Invalid values return 400.

Checks: typecheck and lint clean; unit 236 passed (9 new: link parsing, order, unknown chains, used/all/pick
scopes); build passed; browser 90 passed, 7 skipped (8 new chain-picker tests on desktop and phone, live data).
CSS 73.4 KB raw: the budget is being raised to 80 KB by the owner (decision 2026-11-21).

## M7 part 2 — Gas Tracker and Timestamp & Block Converter (designs approved 2026-11-21, boards 31–33)

- **Gas Tracker live** (`/tools/gas-tracker`): one `eth_feeHistory` call per chain (1,024 blocks, tips at the 25th,
  50th and 90th percentile) gives low / average / high priority (next base fee + median tip of the last 20 blocks),
  the base fee, and a trend line (base fee on Ethereum; typical tip on BNB Chain, which has no base fee). Cost of
  sending coins and tokens, approving or revoking, swapping and sending an NFT, at typical gas and on-chain prices;
  small fees keep two significant digits ("$0.00055") instead of "$0.00". Refreshes every 12 s while visible; shared
  server cache ~10 s; API `GET /api/v1/gas`. Numbers render per request (never baked in at build time).
- **Home page gas widget** ("Gas now"), loaded after the page.
- **Timestamp & Block Converter live** (`/tools/timestamp-block`): date → first block at or after it on every chain
  (interpolation then bisection over real block headers, ~1–3 s), block → date, Unix ↔ date in the browser; future
  dates give a labelled estimate. API `GET /api/v1/blocks?time=` / `?block=&chain=`.
- "Runs in your browser" note now only on tools that truly never send input (the converter reads the chain).
- Fixed: the dev-mode "params outside Suspense" error on not-yet-live tool pages.

Checks: unit 227 passed (11 new: speeds, no-base-fee chains, trend, costs, fee formatting, fee-history parsing,
date/Unix inputs); live 4 passed (both chains: ordered speeds; the block found for a date is the first at or after
it); build passed; browser 115 passed (new: Gas Tracker, home widget, converter on desktop and phone). CSS 72.3 of
72 KB rounded: kept in budget by merging near-identical classes; the budget is nearly used up.

## M7 part 1 — Activity tab (design approved 2026-11-21, boards 28–30)

- **Activity tab** on every address (`/address/{address}/activity`), third tab next to Overview and Approvals; the
  Address Analyzer tool page is live (`/tools/address-analyzer`) and opens it.
- **Full history (free):** Alchemy's Transfers API (`alchemy_getAssetTransfers`, 120 compute units per call) read
  twice per chain (sent and received), coins, tokens and NFTs, zero-value transfers included (needed for the
  poisoning check). Internal transfers on Ethereum only (Alchemy has none for BNB Chain; the page says so). Block
  times come with the data on Ethereum and are read from the chain on BNB Chain. 50 per stream per page, merged by
  block number so paging never skips or repeats a transfer (`completeAbove`). First activity: two extra calls on the
  first page.
- **Without Alchemy** (no key, error or daily budget used): the last few hours of token transfers for tokens the
  wallet holds, read from the chain; coin transfers can't be found that way. The page says so ("last few hours only").
- **Rules (pure, unit-tested):** likely spam (tokens the balance view hides, links or bait words, zero-value incoming
  tokens) hidden by default and counted; **address poisoning** (heuristic): a zero or dust transfer whose other side
  starts and ends like the wallet or like an address it paid; swaps = our reading of one transaction with something
  out and something else in ("Interpretation").
- **Page:** last activity, first activity, transfers loaded, spam hidden; filters (received/sent, coins/tokens/NFTs,
  chain), search, time range, spam switch; grouped by day; "Load older activity"; CSV export built in the browser
  (formula injection blocked); "How we got this". API: `GET /api/v1/address/{address}/activity?cursor=bsc:N,ethereum:N`.
- Tool description updated to what is built (the old text promised "total transactions" and "most-used contracts",
  which aren't part of this design).

Checks (cloud workspace, which has no Alchemy key): unit 221 passed (8 new: Alchemy parsing for every category and
junk, paging cut-off, look-alikes, poisoning, spam, swap grouping, CSV); the no-Alchemy path read live on BNB Chain;
build passed (CSS 72.5 KB of 72); browser 109 passed (new: activity tab, tool page, cursor validation).
**Not verified here:** the Alchemy history path itself. `tests/unit/activity-live.test.ts` checks it with the owner's
key (ordering, every transfer involves the wallet, page 2 continues without repeats).

## M6 follow-up (2026-11-21): owner's wallet vs revoke.cash

Owner check: CRYPY showed 0 approvals for a BNB Chain wallet where revoke.cash shows 94. Causes found and fixed:

- **GoPlus "partial data" was treated as a failure.** For busy wallets GoPlus answers with code 2 ("partial data
  obtained") and still sends the list; it also took 3–6 s, over CRYPY's 4 s limit. Now code 2 is accepted (the page
  says the list may be partial), with a 15 s limit for approval lists. Result: **94 of 94** approvals found, matching
  revoke.cash.
- **0x AllowanceHolder** (official 0x contract, docs.0x.org) is flagged as malicious by GoPlus. It is now on CRYPY's
  list, and when GoPlus flags a contract CRYPY's list names, the approval shows as **"Check — GoPlus: flagged"** with
  both views explained, instead of "Malicious".
- **PancakeSwap Permit2** (developer.pancakeswap.finance) and PancakeSwap Universal Router added; app allowances are
  read from both Permit2 deployments, and revoke supports both (guarded the same way).
- **New contracts:** an unknown spender created less than 30 days before the approval is flagged "New contract"
  (creation time from GoPlus, labelled).
- GoPlus's contract name is shown as "Named by GoPlus: …" for spenders not on CRYPY's list (a label only).
- Summary now says "N approvals to check" when nothing is flagged but unknown contracts remain.

Checks: unit 212 passed; live 14 passed (incl. the new contracts having code on their chains); build passed;
browser 102 passed + 1 recently-viewed test that timed out once on live data and passed on re-run.

## M6 checks (2026-11-21, in the cloud workspace)

- Typecheck, lint, Prettier: passed. Unit tests: 209 passed (11 new: risk rules, spam tokens, unlimited thresholds,
  GoPlus parsing, revoke calldata guard, "only the revoke runner can send" source scan).
- Live (`LIVE=1`): approvals 2 passed (known spenders are contracts on both chains; a real wallet read on-chain);
  security live tests still pass.
- Build passed. Playwright: 103 passed (new: approvals page with live data, read-only for another wallet, revoke flow
  with a recording fake wallet — tested first, nothing sent before the click, exact `approve(spender, 0)`, rejection
  handled — and the tool page; desktop and phone).
- CSS kept within the 72 KB budget (three near-identical grid classes elsewhere merged).

## Speed fix for the transaction page (owner report 2026-11-20)

Owner reported slow transaction pages on his PC. Measured cause: the reader asked the nodes 6–8 questions one after
another, so every extra bit of network distance was multiplied; old transactions also tried "past" reads that free
nodes can't answer, then retried them on a second node.

- **3 network requests per transaction** (was 6–8): transaction + receipt + latest block together; then block, contract
  code, token names, failure reason and price pools together; then pool readings. The price engine itself now needs 2
  rounds instead of 4 (native coin and tokens together; unknown decimals read in the first round).
- **Past-state reads only when they can work:** failure-reason replay and transaction-time prices are tried for recent
  transactions (last ~100 blocks) or when an archive-capable provider (Alchemy) is set; both have a 2.5 s limit, today's
  prices 4 s. Nothing optional can hold the page up.
- **Unreachable providers are skipped for 60 seconds** after a timeout, network error, HTTP 5xx or 429 (never after a
  normal node answer such as a revert). Per-request time limit lowered from 8 s to 5 s.
- **Settled transactions are cached for 5 minutes** (64+ confirmations); pending and recent ones for 15 seconds.
- Cloudflare's Ethereum node stopped answering ("Cannot fulfill request"); replaced by the free public dRPC node
  (`eth.drpc.org`), checked working.
- `pnpm env:check` now shows each provider's response time from the owner's computer (fast / ok / slow) and also tests
  the built-in public nodes.

| Measured (same 5 real transactions) | Before    | After     |
| ----------------------------------- | --------- | --------- |
| Network requests per transaction    | 6–8       | 3         |
| With 400 ms added to every request  | 2.6–2.9 s | 1.4–1.6 s |
| Fast network (this workspace)       | 0.9–1.3 s | 0.3–0.6 s |

Checks: lint, Prettier, 128 unit tests (2 new for skipping unreachable providers), 16 live tests, clean build, 81 browser
tests — all passed.

**Follow-up after the owner's `pnpm env:check` (2026-11-20):** from the owner's PC Alchemy answered in ~2.5 s per request,
public nodes in ~0.45 s. Because Alchemy was always tried first, every round waited ~2.5 s.

- **Speed-ranked rotation:** CRYPY measures every provider's real response time (moving average, forgotten after 10
  minutes) and tries the fastest working one first. Until measured, the old order applies (Alchemy, extra, public).
- **Hedging:** if a provider hasn't answered within 2.5× its expected time (0.7–2.5 s), the same read also goes to
  the next provider and the first answer wins. Reads only; the server never sends transactions.
- **Old-block reads go to Alchemy only** (archive), recent ones to any node; no archive → skipped.
- **Free-plan batch limit:** dRPC's free plan rejects more than 3 requests per batch; non-Alchemy providers now get at
  most 3 per call (larger rounds go out as parallel calls).
- Simulation (first node 2.5 s, the other 0.4 s per request): after the first page, 1.5 s per transaction with every
  request on the fast node; the first page ~4 s while speeds are learned.
- `.gitattributes` added (LF line endings everywhere) so Git on Windows stops warning about CRLF.
- **Fix (owner report: "We couldn't find this transaction"):** with speed ranking, a fast public node could answer
  "not found" for a transaction it hadn't seen yet (nodes lag or disagree), and that answer was taken as final. Now a
  null answer to a transaction or receipt lookup makes CRYPY ask every remaining provider at once; "not found" only when
  none has it (or the rest failed). 6 tests with local fake nodes cover this, hedging, reverts and errors.
- 3 new unit tests for ranking; 131 unit, 16 live and 81 browser tests passed.

## M4.1 — Transaction Intelligence (design approved 2026-11-20)

The transaction page now explains instead of listing (design boards 11–16).

- **Interpretation engine** (`src/lib/tx/interpret.ts`, pure, unit-tested): classifies send, token send, NFT send, receive,
  swap, approval, revoke, mint, burn, wrap, unwrap, contract creation, empty self-transaction, contract call and unknown
  call. Events are evidence; a decoded function name is only a clue (a "transfer" call without a Transfer event is not
  called a transfer). Each result carries an evidence level: confirmed / decoded / likely / unknown. Output is template
  keys and values, so every sentence is translatable.
- **Simple view (default):** headline ("Sent 84.74 USDC to 0xD37A…06B4"), status, network, type, time ago + the visitor's
  own time + UTC; visual flow (wallet → assets → wallet/contract, exchange both ways, dashed for permissions, failed and
  pending); progress line (sent → in a block → final after 64 blocks on Ethereum / 15 on BNB Chain); the sender's
  changes from token events (labelled, with the limit that coins moved inside contracts may be missing); cost in dollars
  first with a "What is this?" tip; "Good to know" notes; all token events and technical details on demand.
- **Failed-transaction explainer:** insufficient balance or allowance, price moved (slippage), deadline, access denied,
  paused, inner token transfer failed, math error, standard named errors (ERC20InsufficientBalance, …), "probably out of
  gas" only when ≥ 97% of the gas was used, and honest "no message" / "not available" cases. The contract's own message
  is always shown; "What usually helps" only for well-understood cases.
- **Approvals:** what the permission means, unlimited vs limited vs whole NFT collection, and "Is it still active?
  Not checked yet" (no claim either way until the Approval Checker in M6).
- **Pending:** last checked time, fee shown as a labelled maximum estimate, and "Can it still go through?" from evidence:
  if the sender already used this nonce, it can't confirm (replaced or cancelled).
- **Advanced view:** chain ID and CAIP-2, block hash, position in block, nonce, type; gas limit/used, base fee, priority
  fee (only where the chain has a base fee), effective and max prices, burnt, total; function and parameters; asset
  movements and permissions; every event in original order with raw topics and data; input data. The choice is
  remembered on the device and applied before the page draws.
- **Names for well-known contracts** (`src/config/known-contracts.ts`): 25 routers, aggregators, Permit2, wrapped coins
  and major tokens on both chains, plus burn addresses; a live test checks each is a real contract.
- **Decoder:** Universal Router `execute` (Uniswap / PancakeSwap) added; nested calls are only decoded for real multicall
  functions.
- **Prices:** today's on-chain price, or the price at the transaction's block when the node still has that state (recent
  blocks on free nodes; any block with an archive provider). Never mixed; always labelled.
- **Export:** copy plain summary, copy link, download readable report (text), details (JSON) and the node's raw
  transaction and receipt (`GET /api/v1/tx/<hash>?chain=&format=text|json|raw`, rate-limited, nothing stored).
- **Transaction Checker tool page is live** (`/tools/tx-checker`): hash box, how-to, FAQ and a per-network support table
  (supported / partial) from `src/config/tx-support.ts`.

## M4.1 checks (2026-11-20, in the cloud workspace)

| Check                                                                                                             | Result            |
| ----------------------------------------------------------------------------------------------------------------- | ----------------- |
| typecheck, lint, Prettier, i18n check                                                                             | ✅ Passed         |
| `pnpm test` — 126 unit tests (23 new for the engine: every type, evidence rules, failure categories, net changes) | ✅ Passed         |
| Live tests (`LIVE=1`) — 16, incl. all 25 known contracts having code and the 10 real transactions                 | ✅ Passed         |
| `pnpm build`                                                                                                      | ✅ Passed         |
| `pnpm test:e2e` — 81 browser tests run twice in a row (162 runs; 9 for the transaction page and tool, live data)  | ✅ Passed         |
| Visual: send, failed, unknown contract call, contract creation, Advanced view, tool page, phone, Arabic RTL       | ✅ Looked correct |

Spec test list coverage: native send, token transfer, failed with message and without, unknown contract call, many
events, no events, contract creation, not found, pending (M4, real mempool transaction), mobile, Simple/Advanced, RTL —
checked on real transactions. Covered by unit fixtures only (no clean real example captured yet): approval/revoke,
swap through a known router, mint, burn, wrap, replaced pending transaction, out of gas. **Owner check:** open an approval
and a swap of your own on CRYPY to confirm the wording.

## M4 — Transaction page (Tool 5)

- **Plain-language summary** at the top: "0xc838…ff47 called transfer on USDC (0xA0b8…eB48). It moved 1 asset."; failed, pending and contract-creation cases have their own wording.
- **Overview:** time (UTC) and how long ago, block and confirmations, from, to (wallet or contract, token name when it is a token), contract created, value sent, network fee, burnt base fee (Ethereum), gas used of limit, gas price, nonce, transaction type. Tiny amounts show "< 0.00000001" and "< $0.01" instead of a misleading 0. Fee-free BNB Chain transactions say so.
- **Failed transactions:** the contract's error message, read by replaying the call one block earlier (e.g. "ERC20: transfer amount exceeds balance"). When the node no longer keeps that state, the page says the reason isn't available; it never guesses.
- **Asset movements:** ERC-20 / BEP-20, ERC-721 and ERC-1155 transfers and WETH/WBNB wrapping from the receipt's events, with token links and USD value at today's on-chain price (labelled as such).
- **Spending permissions changed:** token approvals and NFT operator approvals, with a warning when permission was granted and "Unlimited" highlighted.
- **Function called:** decoded with the Transaction Data Decoder's 31 known functions (parameters linked, approval/ownership warnings); unknown functions show their ID only. Raw input data in a collapsed box (first 2 KB).
- **Pending:** status, sender, gas limit and max gas price; the page refreshes itself every 15 seconds (stops after 10 minutes or when the tab is hidden).
- **Not found:** explains the likely reasons and links to a search across all networks.
- Non-standard events are counted ("3 events aren't standard token events") but never interpreted.
- Cost per page: about 6–9 node requests (batched), cached 15 seconds; no paid API.

## M5.2 — Token Security: finishing parts (2026-11-20)

No new screens: the existing Trade test, Owner and Liquidity cards show the new facts.

- **Trade test v3 (new contract `CrypyTradeTestV3.sol`):** one contract for both exchange designs. Uniswap-v2-style
  pools go through their router; Uniswap-v3-style pools (Uniswap v3, PancakeSwap v3 and forks) are called directly,
  so no router is needed. Pools paired with a stablecoin are tested by first swapping the native coin to that
  stablecoin through the chain's main v2 exchange; the card says so. The test picks the deepest supported pool by
  value. When a v3 pool rejects a sale because the token takes a fee on the way in, the fee is measured and the card
  explains it (still a failed sale: it can't be sold through that pool).
- **Owner powers from verified source:** when the source is published on Sourcify (for a proxy: the implementation's
  source), CRYPY reads every power-like function by its real name, who may call it (owner, role, another named
  account, anyone, or not recognised) and the limits it checks (shown as written). Renouncing ownership lowers only
  owner-gated powers; powers held by roles or named accounts stay, and an "anyone can call" power is flagged. Without
  verified source, powers still come from the compiled code as before. Source text is never executed; names and
  limits are shown only if they look like plain Solidity.
- **Lockers:** DeepLock (BNB Chain) added, read per token from the contract. Every locker now carries whether it is
  upgradeable (checked against the proxy slots by the live test): Team Finance and PinkLock v1 are; their locks show
  "the lock is only as safe as that operator", with a low note in the report. The old DxSale locker drained in May
  2026 is not trusted (it counts as an unidentified contract).
- **Timelocks:** recognised live on real contracts (Uniswap governance Timelock, ENS DAO TimelockController: 48 h).

Real results (2026-11-20): FLOKI 0.3% fee measured as before (v2); a v3-only token traded directly on PancakeSwap v3;
a USDT-only token traded through BNB → USDT first; SafeMoon's buy still fails. CAKE's mint is owner-only (from
source); USDC's mint, blacklist and pause belong to named accounts (from the implementation's source).

Decision needed (explorer source check): Etherscan's free API plan is licensed for personal and research use only;
a commercial site, displaying its data to users, is not allowed. BscScan's API was replaced by Etherscan's. So CRYPY
keeps Sourcify (open) for source checks until the owner decides (options in the roadmap).

Not added yet: GemPad, Mudra and DXLock (newer "personal locker" contracts): their official contract addresses and
read methods couldn't be confirmed from their own documentation; holdings there show as unidentified contracts.

## M5.2 follow-up (2026-11-20): when every node is resting

On the owner's PC two live tests failed in 1–3 ms: after heavy checks every BNB Chain node was in its one-minute
rest, so requests failed without asking anyone. Now, when all of a chain's providers are resting at once, the one
whose rest ends soonest is asked again (`wakeOneIfAllResting`); providers over their daily budget stay off. Unit test
added; unit tests 198 passed; security live tests 8 of 8 passed.

## M5.2 checks (2026-11-20, in the cloud workspace)

- Typecheck, lint, Prettier: passed. Unit tests: 197 passed (new: source reading — names, access, limits, comments
  and strings ignored, unsafe names dropped; renounce rules for role-held and open powers; v3 fee rejection).
- Contract: `scripts/verify-trade-test.mjs` runs the contract in a local in-memory EVM against a 1%-fee token and a
  v3-style pool: buy fee, transfer fee and the rejected sale's fee all measured as 1% (4 of 4 passed). The bytecode
  it compiles equals the production bytecode.
- Live (`LIVE=1`): 16 passed (new: v3-only and stablecoin-only trade tests, Sourcify source reading for CAKE and the
  USDC implementation, timelocks, locker upgradeability flags, DeepLock's read method).
- Build passed. Playwright: 95 passed in total; one batch-scanner test failed once under load and passed when re-run
  (that page wasn't changed).

## M5.1 — Who holds the liquidity (design approved 2026-11-20, boards 21–23)

Replaces M5's "main pool only, PinkLock/UNCX balance = locked" check, which showed liquidity held inside other
contracts as "not locked".

- **Every pool:** all registered exchanges (now also ApeSwap, BabySwap, BakerySwap and MDEX on BNB Chain, liquidity
  only), plus pools GoPlus names, accepted only after the pool's own factory confirms it (`getPair`). Pools under
  $1,000 are listed but not counted; totals are weighted by each pool's value.
- **Finding holders (free nodes):** known addresses (burn, owner, token, pool, every registered locker and farm, each
  exchange's fee collector read from `feeTo()`), GoPlus's largest LP holders (as leads only), everyone in the pool's LP
  transfers of the last few hours, and the lockers' own lists of locked v3 positions. Every share is then read
  on-chain. Whatever isn't found is shown as **"Holders not found / Not checked"**, never as safe.
- **What each holder can do (read on-chain):** burn address; lock contracts from CRYPY's checked list with every lock's
  end date read from the locker (UNCX v2 Uniswap/SushiSwap/PancakeSwap, PinkLock v1/v2 incl. vesting, Team Finance,
  UNCX v3); OnlyMoons vaults (trusted only when the factory confirms the vault); Safe multisigs (threshold of signers;
  1-of-n counts as one person); timelocks (delay); staking farms (PancakeSwap MasterChef v1/v2/v3, SushiSwap
  MasterChef, Uniswap v3 Staker); the exchange's fee collector; the owner; the token contract; wallets; unidentified
  contracts. A contract that only calls itself a lock is unidentified.
- **v3 pools:** positions (NFTs) of the owner, the token, burn addresses, GoPlus leads and registered v3 lockers,
  valued by their liquidity at the current price; shares by value. A locked position counts only while the locker
  still holds the NFT.
- **Lock indexes:** Team Finance and UNCX v3 can't list one token's locks on-chain, so the server keeps an in-memory
  index of which locks belong to which token/pool (built at server start, gently: one 250-lock read at a time;
  topped up on each check). Lock terms are always re-read live. While the index is still building, those locks show
  "terms couldn't be read" (unknown, never protected).
- **Rules:** protected = burned or locked for more than 30 days; protected ≥ 90% → pass, else low (≥ $100k) or
  medium; owner ≥ 50% high, ≥ 10% medium, else low; unlocking within 30 days medium from 5%; ended locks count as
  removable (high from 50%, medium from 10%); unidentified contracts or unread locks a low heuristic note from 1%;
  holders not found from 5% → "not checked".
- **Card:** "Who holds the liquidity", full width: totals, a coloured bar, every pool with its holders (type, share,
  lock or control, status), small pools, empty-pool count and "How we checked".

Real results (2026-11-20): FLOKI main pool — UNCX lock until 2286 (84.2%), Safe 3-of-5 (9.4%), OnlyMoons vault with
no end date (6.5%), 100% of holders found; ApeSwap/Biswap pools' holders not found (shown as such). A PinkLock v2
token: 100% in one lock. A Team Finance token (Ethereum): its lock read through the index. A PancakeSwap v3 pool: two
UNCX v3-locked positions until Nov 2028 (99.9% found). CAKE: LP mostly staked in PancakeSwap farms; fee collector
named.

Not covered yet (tracked in the roadmap): the complete LP holder list (needs the pool's full transfer history: CRYPY's
own indexer, M5.5 Stage 2); v3 positions staked in farms or locked in Team Finance/PinkLock; lockers not yet in the
checked list (GemPad, DxLock, Mudra and others); a live example of a timelock-held pool (logic unit-tested only).

## M5.1 checks (2026-11-20, in the cloud workspace)

- Typecheck, lint, Prettier: passed. Unit tests: 192 passed (15 new: lock timing, locker splits, unread locks, 1-of-n
  multisigs, pool split, weighting and dust pools, every new rule, GoPlus lead parsing, v3 position values).
- Live (`LIVE=1`): 7 new passed (registry methods, FLOKI, PinkLock, Team Finance, UNCX v3, CAKE farms, GoPlus pool
  leads); security live tests still pass.
- Build passed. Playwright: 95 passed (new: FLOKI liquidity card on desktop and phone). CSS kept within the 72 KB
  budget by simplifying the card's classes.
- Found while testing: big bursts of lock-index reads made free nodes time out, and a timed-out node is skipped for a
  minute by every check, so the index is built one small read at a time.

## M5 — Token Security (design approved 2026-11-20, boards 19–20)

Owner requirement: designed so new exchanges and blockchains can be added without changing the page.

- **Layers:** a chain-family adapter supplies plain facts (`TokenSecurityFacts`, `lib/security/types.ts`) → one
  shared, pure rules module turns them into checks (`lib/security/evaluate.ts`) → the page and the API render the
  report. A new chain family implements `getTokenSecurity` and declares the `tokenSecurity` capability; nothing else
  changes. A missing fact becomes "not checked".
- **Exchange registry** (`server/chains/evm/security/dex-registry.ts`): Uniswap v2, SushiSwap, PancakeSwap v2 (Ethereum);
  PancakeSwap v2, Uniswap v2, Biswap (BNB Chain); Uniswap v3 and PancakeSwap v3 on both. Another Uniswap-v2-style fork
  is one line; a new exchange design adds a pool reader and a trade simulator for its protocol. Every router is
  checked on-chain by a live test (factory and wrapped coin match).
- **Trade test (CRYPY's own, free):** `contracts/security/CrypyTradeTestV2.sol` buys about $10 of the token, transfers 10%
  to a second address and sells the rest, inside a read-only `eth_call` with a state override. Never deployed; nothing
  signed or sent. Measures buy, sell and transfer tax and reports the step that failed with the contract's own error.
  Test size is capped at 0.5% of the pool. A unit test fails if the source changes without rebuilding the bytecode.
- **Contract reads:** owner (`owner()` / `getOwner()`), renounced or not, wallet or contract owner; proxies (EIP-1967,
  EIP-1822, beacon, older ZeppelinOS slots used by USDC, EIP-1167 clones, which are not upgradeable); owner powers
  found in the code (mint, fees, blacklist, pause, limits, cooldown, upgrade, SELFDESTRUCT), including the
  implementation's code for proxies.
- **Liquidity:** pools on every registered exchange against the wrapped coin and stablecoins, USD value. (Who holds the
  liquidity was replaced by M5.1 above.) Empty pools are counted, not listed.
- **Outside sources (free, cached):** Sourcify for published source code (1 day); GoPlus for holders and a second opinion
  (1 hour), always shown with its name, compared with CRYPY's own checks ("agrees on 4 of 4"), never mixed in.
  Honeypot.is is not used: its terms forbid offering its functions to others.
- **Rules:** critical only for what the trade test observed (selling or transfers blocked, a tax of 50% or more); a
  function found in the code tops out at high, one step lower when the owner is a contract, low once ownership is
  renounced; a burned proxy admin is low; unprotected LP is low in deep pools (≥ $100k), medium in small ones; empty
  pools high. There is never a "safe" verdict.
- **Pages:** the token page now opens on a Security tab (Market marked "Soon"); the Token Security Scanner tool page is
  live with an address box and chain choice; `GET /api/v1/token/{chain}/{address}/security` returns the report.

Real results (2026-11-20): CAKE and USDT "Some warnings" (a contract owner can mint), USDC "Risks found" (upgradeable
proxy and mint/blacklist powers held by a wallet), PEPE and FLOKI "No major risks found" (FLOKI's real 0.3% fee
measured), SafeMoon "Risks found" (buying fails with "Pancake: TRANSFER_FAILED"), a new four.meme token: empty pools,
fixed clone. GoPlus agreed with CRYPY on every shared check for CAKE, USDC and the four.meme token.

Not covered yet: trade test on v3-only or stablecoin-only tokens ("not checked"), holders without GoPlus, contract
age and creator, source verification on block explorers, owner powers from verified source (all tracked in the roadmap).

## M5 checks (2026-11-20, in the cloud workspace)

- Typecheck, lint, Prettier, i18n check: passed. Unit tests: 177 passed (13 new: every rule, code reading, GoPlus
  parsing from a real answer, source/bytecode guard).
- Live (`LIVE=1`): 5 new passed (routers and lockers, CAKE, FLOKI's 0.3% fee, USDC's proxy, a non-token contract).
- Build passed. Playwright: 93 passed (new: token page report, tool page form, a "not live yet" page).
- A free-plan limit seen while testing: GoPlus stopped answering after about 10 quick calls; the page then shows
  "not checked" for holders and the second opinion.

## M4.5 — Batch Balance Scanner (design approved 2026-11-20, boards 8–10)

What was built (`/tools/batch-balance`, Wallet category, "New" badge in the sidebar):

- **Address list editor:** paste, type, drag-and-drop or upload CSV/TXT (read in the browser, 1 MB cap); line numbers;
  per-line notes drawn beside each line: duplicate (merged, label kept), wrong checksum (possible typo, never "fixed"),
  invalid, several addresses on one line, over the 500 limit. Labels after a comma (or before the address) are cleaned
  of invisible and direction-changing characters and **never leave the browser**.
- **Chains:** Ethereum and BNB Chain (from the chain registry; new EVM chains appear automatically).
- **Assets:** native coin always, plus up to 5 tokens: quick picks from a list of 14 well-known tokens (per-chain
  contracts and decimals, all checked on-chain by a live test), or any pasted contract, checked on every chain
  ("not a token on Ethereum, skipped there").
- **Scan:** batches of 100 addresses per chain, chains in parallel, progress bar and Cancel; each batch retried once;
  every batch of a chain read at that chain's first block (falls back to the latest block if a node no longer keeps it).
- **Server reads per batch** (`POST /api/v1/batch-balances`): one multicall (`getEthBalance` + `balanceOf`) and one
  "deployless" `eth_call` running a 37-byte hand-written program that returns each address's code size (wallet or
  contract; EIP-7702 delegated wallets confirmed by their code). First batch also returns on-chain USD prices.
  Read-only; nothing stored or logged; 16 KB body limit; 40 requests per minute per visitor.
- **Results:** status line with each chain's block and time; total value (priced assets only), addresses with a balance,
  empty addresses (only when every check succeeded), failed checks; total per asset per chain; table with search, chain
  filter, hide empty, sorting by any column, totals row, share bars, 50 rows per page, retry per failed row; phone layout
  with cards and a bottom Copy / Export bar.
- **Export:** CSV built in the browser (UTF-8 with BOM for Excel, exact amounts, formula injection blocked); copy the
  table, the addresses with a balance, or the empty addresses.
- **Wide tool pages:** `ToolPage` has a `wide` option (full content width for tables; reading text stays narrow).

Bug found and fixed during checks: results from the second chain overwrote the first chain's rows (rows were matched by
address only). A browser test now checks that each chain shows its own block.

## M4.5 checks (2026-11-20, in the cloud workspace)

- Typecheck, lint, Prettier: passed. Unit tests: 164 passed (12 new: parsing, totals, sorting/filtering, CSV safety).
- Live (`LIVE=1`): 4 new passed: token decimals on both chains, types (wallet / contract / delegated) and balances equal
  to single reads at the same block, a full 100-address batch at a fixed block, block fallback.
- Build passed. Playwright: 87 passed (new: list checks; two-chain scan with different blocks, labels never sent, CSV).
- Values spot-checked against direct reads: Binance 8 holds 14,000,000,000.000668 USDT on Ethereum; the burn address
  holds 5,524,547,438 CAKE on BNB Chain. A 6-address × 2-chain scan took under 1 second here.

## M4.2 — Transaction Intelligence V2, Part 1 (design approved 2026-11-20, boards 17–18)

What was built:

- **Evidence levels everywhere** (`lib/tx/assets.ts`): on-chain fact · standard event · verified with the protocol ·
  reported by a contract · interpretation · not identified. A conclusion is only as strong as its weakest input.
- **Actions detected** (`lib/tx/actions.ts`): one transaction → many actions (coin and token transfers, NFT moves,
  mint, burn, wrap/unwrap, pool swaps, liquidity add/remove, permission granted/changed/set/used/removed, router
  reports, contract creation, Safe and ERC-4337 executions), each with its events and evidence, plus "X of Y events
  explained" and the list of events we don't identify (never guessed).
- **Permissions:** granted vs changed vs **used** (an Approval next to a matching Transfer out of the owner) vs removed;
  value before (read from the chain at block − 1 when the node keeps it, otherwise worked out from events and labelled
  so), after (from events) and **today** (read now, with the time and a note that it doesn't say when or why it changed).
  The old "this transaction gave spending permission" warning now appears only when a permission was actually given.
- **Pools:** Uniswap v2/v3-style Swap, Sync, Mint and Burn events (and PancakeSwap v3's variant). A pool is "verified"
  only when a known factory lists it (getPair/getPool); otherwise it shows as "not verified". Factories: Uniswap v2/v3,
  PancakeSwap v2/v3, SushiSwap (Ethereum), Uniswap v2/v3 and Biswap (BNB Chain), all checked on-chain.
- **Router reports:** KyberSwap `Swapped`/`Exchange`/`ClientData`, read only when the known KyberSwap router emitted
  them, and labelled "reported". The same event from an unknown contract is ignored.
- **Coins paid inside contracts:** measured from the sender's balance before and after the block (recent blocks, or any
  block with an archive provider). A matching router report is upgraded to an on-chain fact; otherwise it stays
  "reported". When neither is available, the page says the coin side isn't visible.
- **Route template** (`lib/tx/route.ts`): a connected chain of steps from the sender (any number of hops, wraps and
  unwraps shown on the node), side payments listed separately ("possible fee (unverified)" only for a small payment of
  the same token out of the sender), or separate relationships when movements don't connect. Vertical steps on all
  screens, so long routes fit on phones.
- **Who was involved:** sender, called contract, router, pools, intermediaries, recipients, possible fee, spenders,
  tokens; contract or wallet read from the chain.
- **Neutral wording:** "Sender wallet", never "Your wallet". A "You" badge appears only when the visitor's connected
  wallet is the sender.
- **Consistent prices:** every value uses the price at the time when available, otherwise today's price, and says
  which (the Advanced table's "Value now" column was fixed).
- **Advanced view agrees with Simple:** each event shows which action explains it, with protocol event names.
- **Providers:** a node that refuses old data ("archive requests require a token", "missing trie node") is asked last
  for that kind of request for 10 minutes. Never removed.
- **Coverage registry** (`config/tx-support.ts`): actions, permissions, pools, router reports, smart wallets and coins
  inside contracts, each with its level and note.

Works reliably (tested on real transactions): coin transfers, token transfers, failed transactions, contract creation,
unknown calls with custom events, Uniswap v2 swaps, multi-pool aggregator trades (Uniswap v3), KyberSwap router swaps
with a PancakeSwap pool (the TATA regression case), approvals and permissions being used.

Partial or not yet decoded: coins paid inside contracts on old blocks without an archive provider; routers other than
KyberSwap (read from their token events only); Uniswap v4, Curve, Balancer and other pool types; lending, bridges and
NFT marketplaces (shown as their token movements, not named actions); Safe/ERC-4337 inner calls; execution traces.

## M4.2 checks (2026-11-20, in the cloud workspace)

- `tsc --noEmit`: passed. `eslint`: passed. Prettier: clean.
- `vitest run`: 152 passed (new: 14 intelligence tests built from the real TATA receipt, 1 provider-refusal test).
- Live tests (`LIVE=1`): 12 passed, including the TATA swap, a Uniswap v2 swap and a 35-event Uniswap v3 aggregator trade.
- `next build`: passed. Playwright: 82 passed (new: router swap page test on desktop and mobile), 7 skipped as before.

## M4 checks (2026-11-20, in the cloud workspace)

| Check                                                                                                                  | Result            |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------- |
| typecheck, lint, Prettier, i18n check                                                                                  | ✅ Passed         |
| `pnpm test` — 103 unit tests (7 new for event parsing: ERC-20/721/1155, approvals, wrapping, junk, caps)               | ✅ Passed         |
| Live tests (`LIVE=1`): 8 new on 10 real transactions — plain transfer, token transfer, failed, contract creation, swap | ✅ Passed         |
| Pending case: a real waiting Ethereum transaction caught from the mempool and opened                                   | ✅ Looked correct |
| `pnpm build`                                                                                                           | ✅ Passed         |
| `pnpm test:e2e` — 73 browser tests (5 new for the transaction page, live data)                                         | ✅ Passed         |

Values were cross-checked against direct node reads (block, value, gas, fee = gas used × price, created contract address, token symbol and decimals). Explorer websites can't be opened from this workspace, so **owner check:** open two or three of the test transactions on CRYPY and on Etherscan/BscScan side by side (hashes in `tests/unit/tx-live.test.ts`).

CSS budget raised from 60 to 72 KB uncompressed (one shared file, 11 KB gzipped).

## Desktop layout and UI polish (design approved 2026-11-20)

- Desktop (1024 px and wider): a left tools sidebar grouped by category, with icons, "Soon" badges and a Home link.
  It is plain server-rendered links; the only browser code highlights the current page and runs the collapse button.
  Collapsing to icons is remembered on this device (localStorage) and restored before the page draws, so it never jumps.
- The desktop header is slimmer: logo, search, language, theme, wallet. Tablet and phone layouts are unchanged.
- Chain icons (Ethereum, BNB Chain) from the `cryptocurrency-icons` set, licence CC0-1.0, about 0.5 KB each, in
  `public/chains/`. Shown in search results, identity cards, chain filters, holdings headings, the "other chains"
  strip, token and transaction badges, and a new "Works on" row on the home page.
- Breadcrumbs on address, token and transaction pages.
- "Recently viewed on this device" on the home page (last 8 lookups). It is stored only in the visitor's browser,
  never sent to the server, and can be cleared.
- Checks: typecheck, lint, Prettier, i18n, 96 unit tests, build, 60 e2e tests passed (4 skipped: desktop-only
  sidebar tests on the phone profile and one existing skip). Screenshots checked at 1440, 1280 (collapsed), 1024,
  820 (tablet) and Arabic RTL.

## Zero-API-cost foundations (owner rule, 2026-11-20)

- **Rule written into the docs** (ARCHITECTURE D15, roadmap, CLAUDE.md): no paid APIs or data services ever; only domain and servers are paid.
- **Provider rotation with daily budgets** (`src/server/chains/evm/providers.ts`): Alchemy free plan → extra free providers (`ETH_RPC_URLS`, `BSC_RPC_URLS`) → public nodes. Each provider has a daily budget (Alchemy 1M compute units ≈ 30M/month ÷ 30; others 50,000 requests), counted per request; an exhausted provider is skipped until midnight UTC. Concurrent requests go out as one JSON-RPC batch. The health page shows today's usage per provider (names and counts only).
- **Own price engine** (`src/server/chains/evm/prices.ts`): USD prices read on-chain from PancakeSwap v2/v3 (BNB Chain) and Uniswap v2/v3 (Ethereum) pools; the deepest pool against USDT/USDC/wrapped native wins; pools with less than $5,000 on the quote side are ignored, so tiny scam pools can't set a price. Two bundled reads per chain. **DefiLlama removed.** Live check: BNB $567.74 vs DefiLlama $568.32, ETH $1,739.57 vs $1,740.52, BTCB $61,515 vs $61,561, CAKE $1.5654 vs $1.5651.
- **Tidier balances:** the main table shows the native coin and priced tokens; tokens without a reliable price fold into a collapsed group with a safety note; spam stays hidden with reasons.
- **`pnpm env:check`** also live-tests every extra provider URL (right chain, answering) and prints host names only.

Checks: typecheck, lint, Prettier, i18n, 96 unit tests (provider budgets, price maths, DEX address checksums), 7 live tests (both chains, prices), build, 53 browser tests — all passed.

## Multi-chain addresses (owner request, design approved 2026-11-20)

One address can be a different thing on every chain (the USDT contract on Ethereum is an ordinary wallet holding BNB on BNB Chain). Search and pages now show this instead of hiding it:

- **Search:** checks every chain at once. Used on one chain → opens that page (token → token page, otherwise the address page). Used on several → a panel lists each chain with what the address is there (token name, wallet balance, contract) and the right button, plus "Open overview on all chains". Chains with no activity are summarised in one line. The no-JavaScript search page shows the same list.
- **Address page = all chains:** "Found on X of Y chains" cards (identity + key fact per chain), a chain filter with values (`?chain=bsc`, shareable), a note with a link when the address is a token contract on some chain, totals for the selected view, then holdings per chain.
- **Token page:** always one chain; a "Same address on other chains" strip links to the address elsewhere.
- "In use" = contract code, sent transactions, or a coin balance (search); the address page also counts tokens. A wallet that only ever received tokens may show as unused in search (the address page still shows them).
- The "All chains ▾" search filter from the design is deferred until more chains are live.
- Design canvas: "CRYPY — Multi-chain address design" (claude.ai artifact).

Checks: typecheck, lint, Prettier, i18n check, 86 unit tests (3 new resolver rules), build, 53 browser tests (2 new, live data) — all passed.

## M3 — what was built

- **Balance Scanner on the address page** (`/address/0x…`), for Ethereum and BNB Chain at once:
  - Native coin and every token with a balance (Alchemy token index, up to 300 tokens per chain; very large wallets are told the list is cut).
  - Token name, symbol and decimals read from the contracts themselves (multicall), sanitized.
  - USD prices from DefiLlama (low-confidence prices dropped); total value, value per chain, price per token.
  - Tokens without a reliable price are shown but not counted, and the page says how many.
  - Likely spam (website in the name, bait wording without a price, contracts that don't answer) is hidden in a collapsed list with the reason and a safety note. Heuristic, never deleted.
  - Each token links to its token page; the wallet/contract type per chain stays visible.
- **Free fallback:** without an Alchemy key (or if Alchemy fails), ten well-known tokens per chain are checked through public nodes, and the page says so.
- **Resilience:** one chain failing doesn't hide the other; if prices fail, balances still show.
- **Light:** rendered on the server, cached for 60 seconds per address; no extra browser JavaScript (tested).
- **Mobile:** on phones the balance sits under the value so nothing is cut off.
- **Search fixes (owner feedback):** the header search shows its messages in a floating panel (closes with Esc, click outside or X) so the header never changes height; the loading state clears after opening a page; a checksum warning now offers "Look it up anyway" (opens the lowercase form, with a reminder never to send funds to a mistyped address).
- **Balance Scanner tool page is live:** address box (format check, works without JavaScript), how-to and FAQ with FAQ structured data. The "runs in your browser" note now appears only on browser-only utilities.

## M3 checks (2026-11-20, in the cloud workspace)

| Check                                                                                                            | Result            |
| ---------------------------------------------------------------------------------------------------------------- | ----------------- |
| typecheck, lint, Prettier, i18n check                                                                            | ✅ Passed         |
| `pnpm test` — 83 unit tests (9 new: spam rules, sorting, totals, Alchemy response parsing, token list checksums) | ✅ Passed         |
| Live tests (`LIVE=1`): real balances and USD values on both chains via public nodes and DefiLlama                | ✅ Passed         |
| `pnpm build`                                                                                                     | ✅ Passed         |
| `pnpm test:e2e` — 46 browser tests (2 new for the address page, live data)                                       | ✅ Passed         |
| Visual check: large exchange wallet, normal wallet on mobile                                                     | ✅ Looked correct |

**Not verified here:** the full token list through Alchemy (this workspace has no Alchemy key; Alchemy's demo key is blocked). The parsing is unit-tested with recorded responses. **Owner check:** open your own wallet's address page with your key set: the "Only well-known tokens were checked" warning must not appear, and balances should match BscScan/Etherscan.

## M2.5 — what was built

- **Four working tools**, running entirely in the browser (nothing typed is sent anywhere; browser tests check this):
  - **Unit Converter:** wei ↔ gwei ↔ ETH/BNB, exact BigInt maths (no rounding), scientific notation, clear errors.
  - **Hex Converter:** hex ↔ decimal up to 256 bits, 32-byte form, byte size, signed (int256) reading, and readable text when the bytes are text.
  - **Address Formatter:** EIP-55 checksum check for one address or up to 500; mistyped addresses are never "fixed" or offered for copying.
  - **Transaction Data Decoder:** 31 well-known functions (ERC-20/BEP-20, ERC-721/1155, WETH/WBNB, Permit2, multicall with nested calls, Uniswap V2/PancakeSwap router, Ownable). Heuristic warnings for unlimited approvals, NFT operator approvals and ownership changes. Unknown functions are shown as raw data, never guessed.
- **SEO:** each tool page has how-to steps, an FAQ, FAQPage structured data and its own preview image.
- **Lightweight:** each working tool has its own route, so a page downloads only its own tool. Home and "coming soon" pages: ≈ 157 KB gzipped JavaScript; tool pages 159–178 KB.
- **Health page** (`/api/v1/health`) now names the provider each chain uses and tests Alchemy, custom and public nodes separately (names only, never URLs or keys).
- **`pnpm env:check`:** checks `.env.local` (missing, empty, duplicated or commented-out keys, wrong file name) and live-tests the Alchemy key, without printing any value.
- **Header fix:** the header now fits on one row at every width (it wrapped at 768 px and 1280 px after M2 added the Connect button).

## M2.5 checks (2026-11-20, in the cloud workspace)

| Check                                                                   | Result            |
| ----------------------------------------------------------------------- | ----------------- |
| `pnpm typecheck`, `pnpm lint`, Prettier, `pnpm i18n:check`              | ✅ Passed         |
| `pnpm test` — 74 unit tests (19 new for the utilities)                  | ✅ Passed         |
| `pnpm build`                                                            | ✅ Passed         |
| `pnpm test:e2e` — 42 browser tests incl. utilities and page budgets     | ✅ Passed         |
| Visual check: all four tools, mobile, Urdu right-to-left, header widths | ✅ Looked correct |

## Owner checks on Windows (2026-11-20)

- `pnpm install` works after setting `@reown/appkit: false` in `pnpm-workspace.yaml`.
- Search, health page and MetaMask connection work locally; Alchemy and Reown keys verified with `pnpm env:check`.
- **Phone wallet via QR code tested with SafePal: works.** Trust Wallet / MetaMask app links on a phone still need testing after the first deployment.

## M2 — what was built

- **Multi-chain core:** CAIP identifiers (`src/lib/chains/caip.ts`), chain settings for Ethereum and BNB Chain (`src/config/chains.ts`), one `ChainFamilyAdapter` interface (`src/lib/chains/types.ts`) and the EVM adapter (`src/server/chains/evm/adapter.ts`). Adding another blockchain family = one adapter registered in `src/server/chains/registry.ts`.
- **Data providers (free first):** Alchemy when `ALCHEMY_API_KEY` is set, then an optional custom RPC, then free public RPCs, with automatic fallback, 8-second timeouts and batched contract reads. DefiLlama price client ready for M3 (low-confidence prices are dropped, never guessed).
- **Search resolver:** a pasted value is checked by every registered family, then looked up live on all matching chains in parallel. A token on one chain opens its token page; a token on several chains shows a chooser; wallets open the address page; transaction hashes are found on the right chain. A chain that fails is reported, not hidden. Wrong EIP-55 checksums are caught before any lookup (usually a typo). EIP-7702 delegated wallets are recognised.
- **API:** `GET /api/v1/health` (block height per chain) and `GET /api/v1/search/resolve?q=` with input validation, one response format (`{ok, data, meta}` or an error code) and per-visitor rate limits.
- **Result pages:** `/address/…`, `/token/{chain}/…` (name, symbol, decimals, total supply, link-in-name phishing warning), `/tx/…` (status, block, from, to), and `/search?q=` which also works without JavaScript. These pages are `noindex`, rate-limited and show explorer links. Their full tool sections arrive in M3–M6.
- **Untrusted token text:** names and symbols are stripped of invisible and direction-changing characters and length-capped.
- **Wallet connection (optional):** browser wallets found automatically (EIP-6963: MetaMask, Trust, Rabby, …) and WalletConnect with a QR code and Trust/MetaMask phone links when a Project ID is set. Wallet code (≈ 60 KB gzipped) downloads only when someone clicks Connect, or for returning wallet users. Connecting never asks for a signature or transaction: an ESLint rule blocks the signing hooks and a browser test fails if any signing method is called. Stays connected when the language changes.
- **SEO:** JSON-LD (WebSite with site search, Organization; WebApplication and breadcrumbs on tool pages), Open Graph preview images for the home page and every tool page (generated at build time), robots.txt now keeps crawlers away from result pages and the API.
- **Security headers:** Content Security Policy now allows only the RPC hosts and WalletConnect services the site actually uses.

## Checks run (2026-11-20, in the cloud workspace)

| Check                                                                                                 | Result     |
| ----------------------------------------------------------------------------------------------------- | ---------- |
| `pnpm typecheck`                                                                                      | ✅ Passed  |
| `pnpm lint`                                                                                           | ✅ Passed  |
| `pnpm test` — 55 unit tests (CAIP, EVM parsing, resolver incl. a fake second family, API, formatting) | ✅ Passed  |
| `LIVE=1 pnpm test tests/unit/live.test.ts` — 3 tests against real Ethereum and BNB Chain nodes        | ✅ Passed  |
| `pnpm build`                                                                                          | ✅ Passed  |
| `pnpm test:e2e` — 28 browser tests, desktop + mobile (incl. wallet connect and budget)                | ✅ Passed  |
| Live checks: USDT on Ethereum and BNB Chain, a real wallet, a real transaction, a made-up hash        | ✅ Correct |

Measured home page weight (production build): JavaScript ≈ 157 KB gzipped (523 KB uncompressed, budget 650 KB); CSS ≈ 10 KB gzipped.

Not yet run: Lighthouse score, real phones beyond the SafePal QR test.

## M1 checks (2026-11-19)

| Check                                                                             | Result            |
| --------------------------------------------------------------------------------- | ----------------- |
| `pnpm typecheck`                                                                  | ✅ Passed         |
| `pnpm lint` (incl. no hard-coded text rule)                                       | ✅ Passed         |
| `pnpm test` — 23 unit tests                                                       | ✅ Passed         |
| `pnpm build` — 220 static pages                                                   | ✅ Passed         |
| `pnpm test:e2e` — 24 browser tests, desktop + mobile                              | ✅ Passed         |
| Visual check: home dark/light, mobile, Urdu RTL, tool page, dialog, language menu | ✅ Looked correct |

Not yet run: Lighthouse score, testing on real phones, checks on the owner's Windows PC.

## Status labels

- ✅ Complete: everything in the milestone's scope is implemented and tested.
- 🟡 Built, not complete: works and is tested, but named parts are deferred; each is listed in DEVELOPMENT_ROADMAP.md
  under "Deferred parts" with the milestone it belongs to. Never called complete until that list is empty.

## Moved to later milestones

- **M2 (done):** connect button, search routing, checksum validation, providers and API.
- **M3:** balances and USD values on the address page (the price client is ready).
- **M9:** reviewed Urdu and Arabic fonts and translations.

## Known issues

- **Intermittent (seen once, 2026-11-23):** on the phone-size browser test, a pending token-check page once had its
  `noindex, follow` robots tag twice (same content, harmless for search engines); 6 repeat runs and a second full
  run passed. Cause found while building the status page: while a page streams, Next.js keeps a hidden copy of the incoming part
  for a moment before moving it into place; a test that counts elements at that instant sees two. Visitors and
  search engines see one. Tests now look inside the visible main area.

- **Fixed (2026-11-21): server crash on the owner's Windows PC.** Under the full browser suite the app server sometimes
  exited with Windows code 0xC0000409 (a native abort inside Node v26.13.1, no JavaScript error, normal memory): 3 of
  5 full runs. Isolated on the owner's PC: the suite without the two-wallet Portfolio test passed with no crash, and
  the Portfolio test alone (6 times, 3 at once) passed with no crash; only both together crashed, i.e. too many
  outbound requests at once. Fix: one server-wide cap of 32 outbound requests in flight (`server/http/limit.ts`, used
  by every provider, Alchemy, GoPlus and Sourcify call). Then 2 of 2 full runs: 129 passed, no crash. Not seen on
  Linux; production runs on Linux.
- **Fixed (2026-11-22, M9 security review):** per-visitor limits used the first `X-Forwarded-For` address, which a
  visitor can fake. They now use the address our proxy sets (`X-Real-IP`, else the last `X-Forwarded-For` entry); on
  the VPS, nginx must set `X-Real-IP` (launch requirements in ARCHITECTURE.md §10d).
- After pulling new files, if the site's styles look out of date, delete the `.next` folder and build again (the build cache once kept an old stylesheet here).
- Transaction page: execution traces need our own node (later). Coins moved inside contracts are measured from balances only for recent blocks or with an archive provider. "First seen" time for pending transactions needs a mempool watcher (later).
- TATA and other small tokens can show no USD price: the price engine only reads the main pools against stablecoins and the wrapped coin, above a liquidity floor.

- Transaction page USD values use today's price (historical prices need archive data; planned with the M5.5 indexer).
- Revert reasons need recent state; for older failed transactions public nodes usually can't replay them, and the page says so.

- Prices come from on-chain pools only: tokens that trade on other DEXes, or only against other quote tokens, show "No reliable price" until more DEXes are added (M5.5 decoders).
- Alchemy's token list includes tokens a wallet held in the past (now zero). We read up to 1,000 entries per chain (10 pages × 20 compute units, cached) and drop the zeros; wallets that touched more than 1,000 tokens are told some may be missing. (Fixed 2026-11-20: the first version stopped at 300 entries and its warning wrongly said "holds" 300 tokens.)
- Rate limits are kept in memory per server. Fine for one server; a shared store (Upstash Redis free tier) is needed if the site runs on several servers.
- Open Graph images use English for every language until reviewed Urdu/Arabic fonts ship (M9).
- On Urdu/Arabic pages, untranslated English text shows full stops on the wrong side; fixed by the M9 translations.

- Unknown tool URLs show the not-found page with `noindex` but HTTP status 200 (Next.js Cache Components limitation). Not harmful for SEO.
- Browsers without CSS anchor positioning show the language menu centred instead of under its button.
- Legal pages are short drafts and must be reviewed by a lawyer before launch.

## Decisions log

- 2026-11-22: M9 order: security review first. Hosting: one VPS (site, PostgreSQL, alerts worker). The owner reviews
  Urdu; Arabic stays a preview language until a native speaker reviews it.
- 2026-11-21: M6 revoke transactions are built in the browser by one reviewed module and checked by decoding them again; only `revoke-runner.ts` may ask the wallet to send (ESLint + source-scan test).
- 2026-11-20: **Zero API cost (owner rule):** no paid APIs or data services ever; only domain and servers are paid. Free providers rotate with daily budgets; own price engine from DEX pools replaces DefiLlama; self-hosted database/cache/indexer on a VPS at launch; own nodes later.

- 2026-11-20: Addresses are multi-chain: search never hides another chain's identity; the address page is the all-chains view; token pages are per chain with links to the others.

- 2026-11-20: Token Market & Charts approved as M5.5: candles and trade history built from our own on-chain reads, starting at $0 (no data API, no extra server); long history and more DEX designs later (ARCHITECTURE.md §12b).

- 2026-11-20: Working tools get their own route folder (`app/[locale]/tools/<id>/`) so each page loads only its own code; `[toolId]` serves the "coming soon" pages.
- 2026-11-20: The decoder never guesses unknown functions (no 4byte lookups) to avoid showing a wrong meaning.

- 2026-11-20: wagmi 3 with `ssr: true`; wallet code is lazy-loaded; signing hooks blocked by ESLint until a feature needs them with explicit user approval (M6 revoke).
- 2026-11-20: Result pages (address, tx, token, search) are `noindex` and blocked in robots.txt; curated token pages for SEO come later.

- 2026-11-19: Performance rule — pages must stay light (D10 in ARCHITECTURE.md).
- 2026-11-19: next-intl 4.15.1 pinned (4.15.2/4.15.3 published the same day were refused by pnpm's one-day safety window).
- 2026-11-19: Translations kept server-side; client components get strings as props.
