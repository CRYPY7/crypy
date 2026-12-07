# CRYPY — Phase 3 plan: the bigger data features

Written 2026-12-07 on branch `next-features`. **Status (2026-12-07, evening):** foundation A (CRYPY's own archive reads, no DefiLlama), steps 1, 3, 4, 5, 6 and 7 are built on `next-features` (local, not deployed; see PROGRESS.md). opBNB, .bnb names and the indexer (B) were skipped by the owner's choice. The text below is the original plan. It updates Phase 3 of
the doc "CRYPY — Full roadmap: now, next and later" (2026-12-05) and the "Stage L — later" list in
DEVELOPMENT_ROADMAP.md. It also takes into account what has been built since then. Every feature still needs a short
usefulness check and the owner's approval before it is built, as the standing rule says.

## How to read this

- **Level** follows the standing rule "API cost decides Free or Pro" (DEVELOPMENT_ROADMAP.md, 2026-12-05):
  - **Free:** about 5 cached provider calls or fewer per use.
  - **Free, limited:** about 5 to 100 calls per use, or a provider with a small daily allowance.
  - **Pro only:** more than about 100 calls per use, history or archive scans, large lists, or background watching.
    Free users get a short preview.
  - Serious safety warnings and single revokes are never limited.
- **Cost** is counted in provider calls and Alchemy compute units (CU).
  - The Alchemy free plan is 30M CU a month. CRYPY spends about 1/30 of it a day, so roughly 1M CU a day.
  - `alchemy_getAssetTransfers` costs 120 CU per page (up to 1,000 transfers). `eth_call` costs 26 CU and `eth_getLogs` 60 CU.
  - The free public nodes cost nothing, but they allow only small log ranges and a few requests a second.
- **Effort** is in working days at the speed of the recent batches. It includes tests, 7 languages and documents.
  These are estimates, not promises.
- **No paid API.** Every source below is free and has a free fallback (CLAUDE.md, "Zero API cost").

## Already done since the 2026-12-05 list

| Item in the old Phase 3 list                       | Status                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| More EVM chains: Optimism, Avalanche, Linea (X-18) | ✅ Built 2026-12-04 (prices, gas pages, payments, lockers)                                                                                                                             |
| Aerodrome prices on Base (X-14)                    | ✅ Built 2026-12-04 (Solidly-style pairs and Slipstream pools)                                                                                                                         |
| All pools of a token (F-105)                       | 🟡 Mostly built: the Market tab finds up to 8 pools on the exchanges CRYPY reads, and Pool lookup reads any v2 or v3 pool. Still missing: Uniswap v4, Curve and Balancer pools (see 7) |
| Top holders (F-065)                                | ✅ Built 2026-12-05. It provides the data the whale list (4) needs                                                                                                                     |
| More lockers (X-13: GemPad, Mudra, DXLock)         | ⛔ Still blocked: no official contract addresses are published (see 10)                                                                                                                |

## Two shared foundations (decide these first)

Several features need the same two pieces. Building each piece once keeps the cost down.

### A. A daily price history (needed by 5 and 6, and by "USD at the time of the trade" in 8)

- **What:** each token's daily closing price in USD, saved in CRYPY's own database.
  - Each token and day is worked out once and shared by everyone, so it is never read twice.
- **Source, first choice:** DefiLlama's coins API (historical prices, no key).
  - It is free today, but its terms for commercial use must be checked before it is used. If the terms don't allow
    it, it is not used.
- **Free fallback:** CRYPY's own price method, run at the last block of each day.
  - This is the same reference pools the live prices use, read as `eth_call` at an old block. Reading old blocks
    needs an archive node; the server's free Alchemy key has one.
  - Cost: about 2 to 4 calls (50 to 100 CU) per token per day, paid once and saved.
- **Effort:** 2 days.
- **Risk:** thin or new tokens have no reliable price. They are shown as "no price", never guessed.

### B. A small indexer (needed only by 8 and the full pool list, so it can wait)

- **What:** an always-on job that saves events as new blocks arrive, so history builds up day by day instead of
  being read again for every visitor.
  - This is the "Stage 2 indexer" that DEVELOPMENT_ROADMAP.md already names for M5.5.
- **Cost:** one more always-on process on the existing server, plus database storage.
  - To keep it bounded, it follows only pools and tokens that people actually opened in the last N days, not the
    whole chain.
- **Effort:** 4 to 6 days for the base: reorg handling, restarts, backfill and storage limits.
- **Risk:** this is the hardest piece to run.
  - It must survive restarts and chain reorganisations.
  - It uses free-node log reads all day long, and the database keeps growing.
  - Recommendation: build it last, only when traffic or revenue justifies it, as the roadmap already says.

## The features

### 1. Holder charts (F-066 distribution, F-067 holder growth)

- **What it does:**
  - Shows how a token's supply is split (how many wallets hold tiny, small, medium and large amounts).
  - Shows how the number of holders changed over time.
  - Both appear next to Holder Snapshot.
- **Usefulness:** High for buyers and token teams. A token where 3 wallets hold 90% of the supply, or where the
  holder count jumped in one day, is an important warning sign.
- **Data source and cost:** none extra.
  - Holder Snapshot already reads the token's whole transfer history (up to 150 pages × 120 CU) and replays it.
  - The buckets and the day-by-day holder count come from that same replay.
- **Level:**
  - Free: the headline numbers (holder count and top-10 share, as today).
  - Charts: Pro, or included in a snapshot unlocked with a credit.
- **Effort:** 2 days.
- **Risks:**
  - Tokens over 150,000 transfers are refused today, so they get no charts.
  - Rebasing tokens: growth counts wallets, not balances, which is fine, but it has to be said on the page.

### 2. .bnb names (F-251, SPACE ID)

- **What it does:** resolves `name.bnb` in the search box and shows a wallet's `.bnb` name on its address page,
  like ENS today.
- **Usefulness:** Medium-high for CRYPY's BNB Chain audience. It is the BNB Chain counterpart of ENS.
- **Data source and cost:**
  - SPACE ID's own registry and resolver contracts on BNB Chain, read with 2 or 3 `eth_call`, cached.
  - Before building, the official addresses are taken from SPACE ID's documentation and checked on-chain.
- **Level:** Free.
- **Effort:** 1 day.
- **Risks:**
  - Look-alike names (homoglyphs): the full address is always shown next to the name.
  - A name can change owner: names are re-read, never stored for good.

### 3. Wallet counterparties and contract usage (F-013, F-012)

- **What it does:** on the address page, shows who a wallet deals with most (people, exchanges, contracts) and which
  apps and contracts it uses, with labels and counts.
- **Usefulness:** High for research and for spotting scams. "Most of this wallet's money came from a known drainer"
  or "it only ever trades on one honeypot" are strong signals.
- **Data source and cost:**
  - The Activity tab's own transfer pages (Alchemy transfers API; the free nodes as a fallback where Alchemy isn't
    available), grouped by address.
  - Labels come from the lists CRYPY already has: known contracts, scam lists and exchanges.
  - Free view: the first page only (about 120 to 240 CU, already read for the Activity tab).
  - Full history: up to 20 pages (2,400 CU), saved for 10 minutes.
- **Level:**
  - Free, limited: the top 3, from the recent activity.
  - Pro: the full list from the whole history.
- **Effort:** 2 to 3 days.
- **Risks:**
  - Labels are heuristics: they are marked as such, never as verdicts.
  - Internal transfers on BNB Chain are not in Alchemy's data, so this must say so, as Activity already does.

### 4. Large transfers, alerts and a whale list (F-125, F-126, F-127)

- **What it does:**
  - **F-125:** on the token page, the largest recent transfers, as a share of supply and in USD, with who sent and
    received them (exchange, pool, lock, unknown wallet).
  - **F-126:** a Watchlist alert, "a transfer above X of this token".
  - **F-127:** the token's largest holders marked as whales, from Holder Snapshot and the top-holders card. Exchanges,
    pools, locks and burn addresses are labelled, so they aren't counted as whales.
- **Usefulness:** High. Big holders moving tokens to an exchange often come before a price drop, and people ask for
  this often.
- **Data source and cost:**
  - F-125: the token's newest transfers (Alchemy transfers API, 1 to 3 pages, 120 to 360 CU), with today's price.
  - F-126: background watching. Each watched token is checked every few minutes with a small log read on the free
    nodes (one `eth_getLogs` per check). This is the costliest part.
  - F-127: no new calls (reuses Holder Snapshot).
- **Level:**
  - F-125: Free, limited.
  - F-126: Pro only (background watching).
  - F-127: Free (labels on data already shown).
- **Effort:** 3 to 4 days in all (the alert reuses the Watchlist checker).
- **Risks:**
  - Exchange hot wallets and bridges look like whales if they aren't labelled. Unknown big wallets are shown as
    "unknown", never named.
  - The alert must keep within free-node limits: a cap on watched tokens per Pro account.

### 5. Portfolio history (F-095)

- **What it does:** a chart of the total value of the saved Portfolio wallets over time (7 days, 30 days, 1 year),
  with each network and token's part.
- **Usefulness:** Very high. It is the first thing people expect from a portfolio tracker, and it brings people back
  to the site.
- **Data source and cost:**
  - Each wallet's transfer history per network (Alchemy transfers API, about 1 to 5 pages per wallet and network,
    120 to 600 CU), replayed into daily balances.
  - These are checked against today's real balances; where they differ, the chart says "approximate".
  - Prices from foundation A.
  - A typical wallet on 2 networks costs about 500 to 1,500 CU once. After that, only new days are added.
- **Level:** Pro only. Free preview: the last 7 days.
- **Effort:** 4 to 5 days, plus foundation A (2 days).
- **Risks:**
  - Spam tokens: they are hidden with the Activity tab's spam rules.
  - Tokens with no price: left out, with a note.
  - Missing internal transfers (BNB Chain, Base, Arbitrum) can make old balances drift. The check against today's
    balances shows this, and the chart is marked "approximate" when it does.
  - Wallet addresses stay in the browser as today; only the per-wallet reads go to the server.

### 6. Realized profit and loss (F-097), and importing buy prices (F-102, F-240)

- **What it does:**
  - **F-097:** for each token, what was bought and sold, the average cost, and the profit or loss already taken.
  - **F-102 and F-240:** import buy prices from a CSV file (an exchange export) into the existing Profit Calculator
    and Portfolio. This part runs in the browser only.
- **Usefulness:**
  - High for active traders.
  - The CSV import is useful on its own, because exchange buys aren't visible on-chain.
- **Data source and cost:**
  - F-097: the wallet's swaps (from its transfers, grouped by transaction as the Market tab already does) and the
    price on each trade's day (foundation A).
  - Same reading cost as Portfolio history, plus one price per token per trade day (saved and shared).
  - CSV import: no calls at all.
- **Level:**
  - F-097: Pro only.
  - CSV import: Free (in the browser).
- **Effort:**
  - CSV import: 1 day (it can be done at any time, even early).
  - F-097: 4 to 5 days after 5, which it reuses.
- **Risks:**
  - The biggest risk is accuracy: transfers between your own wallets, bridges, airdrops, rewards and tokens with a
    transfer fee.
  - The page must say it is an estimate (average cost, daily prices), not tax advice, and show how each figure was
    made.

### 7. More pool designs (the rest of F-105)

- **What it does:** finds and prices pools that CRYPY can't read yet: Uniswap v4 first, then Curve and Balancer.
- **Usefulness:** Medium. New tokens on Ethereum and Base often start on Uniswap v4, and today they show no pools,
  no price and no Market tab.
- **Data source and cost:** each design's own contracts (Uniswap v4's PoolManager and StateView), read with a few
  `eth_call`, cached like today's pools.
- **Level:** Free, limited (the same as the Market tab).
- **Effort:** 2 to 3 days for v4; 1 to 2 days for each other design.
- **Risks:**
  - v4 pools can carry "hooks" (custom code): such pools must be labelled, not priced blindly.
  - Trades through v4's single shared contract need the indexer (foundation B) for history.

### 8. Token Market Stage 2: long history (F-109, F-111, F-123), and the full pool list

- **What it does:**
  - Candles and trades going back weeks and months instead of the last 1 to 7 days.
  - USD at the time of each trade.
  - Pool alerts.
  - The same indexer also gives My pools in the Liquidity Manager a complete list of every pool a wallet holds.
    Today that list covers only tokens made with CRYPY plus one lookup.
- **Usefulness:** High for traders, but they already have long charts elsewhere. For CRYPY it is a nice-to-have
  next to the safety features.
- **Data source and cost:**
  - Foundation B. It follows only the pools viewed in the last N days.
  - Its cost grows with traffic, not with each visit.
  - Older history before the indexer started is not available (no paid backfill).
- **Level:**
  - Pro only for long history.
  - The Stage 1 view (recent days) stays free, limited, as today.
- **Effort:** 1 to 2 weeks, including foundation B.
- **Risks:**
  - The biggest running risk of this plan: reorgs, restarts, disk growth and free-node limits.
  - It needs monitoring in Site health before it is opened to everyone.

### 9. opBNB network

- **What it does:** adds opBNB, BNB Chain's layer 2, as a supported network: balances, tokens, transactions, gas and
  prices.
- **Usefulness:** Low to medium today, because there is little activity on opBNB compared with BNB Chain. It fits
  the BNB Chain focus, though.
- **Data source and cost:**
  - Free public opBNB nodes.
  - Alchemy if its free plan covers opBNB when this is built (to be checked then).
  - It is added through configuration, like Optimism, Avalanche and Linea.
- **Level:** following the plan rules, free users keep Ethereum and BNB Chain, so opBNB is a Pro network (or the
  free account's one extra Portfolio network).
- **Effort:** 1 to 2 days.
- **Risks:**
  - Few known exchanges and lockers, so price coverage is thin.
  - Each check must state what is not supported there.

### 10. More lockers (X-13: GemPad, Mudra, DXLock): blocked

- **What it does:** counts liquidity locked in these lockers as locked in Token Security.
- **Usefulness:** Medium. Tokens that use them now show "not locked" for that liquidity.
- **Data source and cost:** each locker's own contract (a few `eth_call`, cached). Free.
- **Effort:** about half a day per locker, once its addresses are known.
- **Blocked:** none of them publishes contract addresses that can be checked (PROGRESS.md, 2026-12-04). This needs
  official addresses from their support or a verified explorer page. Nothing is guessed.

## Summary table

| #   | Feature                                                         | Level                               | Main source                                  | Cost per use                 | Effort (days)     |
| --- | --------------------------------------------------------------- | ----------------------------------- | -------------------------------------------- | ---------------------------- | ----------------- |
| 1   | Holder charts (F-066, F-067)                                    | Free headline, charts Pro or credit | Holder Snapshot replay                       | none extra                   | 2                 |
| 2   | .bnb names (F-251)                                              | Free                                | SPACE ID contracts                           | 2–3 calls, cached            | 1                 |
| 3   | Counterparties and contract usage (F-013, F-012)                | Free top 3, full list Pro           | Activity transfer pages                      | 120–2,400 CU                 | 2–3               |
| 4   | Large transfers, alerts, whales (F-125, F-126, F-127)           | Free limited, alerts Pro            | Token transfers, Watchlist checker           | 120–360 CU; alerts ongoing   | 3–4               |
| A   | Daily price history (foundation)                                | —                                   | DefiLlama (terms check) or own archive reads | once per token and day       | 2                 |
| 5   | Portfolio history (F-095)                                       | Pro, 7-day free preview             | Wallet transfers + A                         | 500–1,500 CU per wallet once | 4–5               |
| 6   | Realized profit and loss (F-097); CSV buy prices (F-102, F-240) | Pro; CSV Free                       | Wallet swaps + A; browser                    | like 5; CSV none             | 4–5; CSV 1        |
| 7   | More pool designs (Uniswap v4, Curve, Balancer)                 | Free limited                        | Each design's contracts                      | a few calls, cached          | 2–3 for v4        |
| B   | Indexer (foundation)                                            | —                                   | Free nodes, own database                     | grows with traffic           | 4–6               |
| 8   | Token Market Stage 2; full My pools list                        | Pro for long history                | B                                            | grows with traffic           | 1–2 weeks incl. B |
| 9   | opBNB                                                           | Pro network                         | Free public nodes                            | like other networks          | 1–2               |
| 10  | More lockers (X-13)                                             | Free                                | Locker contracts                             | a few calls                  | ½ each, blocked   |

## Recommended order

1. **Holder charts (1)**: the cheapest. It reuses data CRYPY already reads, and it is a safety signal.
2. **.bnb names (2)**: one day, free to run, and right for the BNB Chain audience.
3. **Counterparties and contract usage (3)**: a strong research and scam signal from data the Activity tab already
   reads.
4. **Large transfers and the whale list (4)**, then the large-transfer alert (Pro). It reuses the Watchlist checker.
5. **Foundation A (daily prices)**, then **Portfolio history (5)**, then **Realized profit and loss (6)**.
   - These are the strongest reasons to buy Pro in this phase.
   - The CSV buy-price import (part of 6) can be done earlier, at any point, because it needs nothing else.
6. **Uniswap v4 pools (7)**, when new tokens without a price become a common complaint.
7. **opBNB (9)**, only if the owner wants it for the BNB Chain story.
8. **Foundation B and Token Market Stage 2 (8)** last, only when traffic or revenue justifies an always-on indexer.
9. **More lockers (10)**: whenever official addresses arrive.

The first four steps (about 8 to 10 days) use only data and providers CRYPY already uses. Steps 5 and 6 add the one
new free source (daily prices). Only step 8 adds a new always-on process.

## What the owner needs to decide

1. Approve this order, or move items (for example Portfolio history first, if Pro sales matter most).
2. Choose the price source for foundation A:
   - DefiLlama, if its terms allow commercial use (I check them and report back before using it); or
   - CRYPY's own archive reads only (slower to build up, but no third party).
3. Confirm the levels above, especially that the large-transfer alerts and Portfolio history are Pro only.
4. opBNB: yes or no.
5. Lockers: send official GemPad, Mudra or DXLock addresses if any can be obtained.
