# CRYPY — Feature registry

The full registry is the Sheet **"CRYPY — Feature registry"** (https://claude.ai/artifact/C3afuuDuXpCkVVvFsTYADW):
the 291 tools of the owner's "Web3 Tool Decision Catalog" (2026-11-24), each with where it runs, its status in
CRYPY, what already covers it, priority and the owner's decision. The catalog is the long-term backlog, not
permission to build everything: only rows marked **Approved for development** are built, one batch at a time.

## Statuses (2026-12-02, after free-tools batch 2)

| Status                       | Count | Meaning                                                                                             |
| ---------------------------- | ----- | --------------------------------------------------------------------------------------------------- |
| Existing / Verified          | 105   | Live in CRYPY and covered by automated tests                                                        |
| Existing / Needs improvement | 32    | Partly there (e.g. EVM only, known ABIs only, no standalone tool)                                   |
| Approved for development     | 0     | U1–U5 all built; the next batch waits for the owner's choice                                        |
| Planned                      | 29    | Worth doing; not scheduled                                                                          |
| Deferred                     | 119   | Needs the indexer (M5.5 Stage 2), always-on workers or a new chain family                           |
| Rejected                     | 6     | Tax classification, address risk context, wallet clusters, cross-chain flows, NFT floors, JSON diff |

## Utilities track (owner decision 2026-11-24)

Browser-only tools may be built during stabilization, alternating with S3–S5 work, because they run on the
visitor's device and touch no provider, server or stored data. Anything that needs RPC or the server waits for S6.

- **U1 (Batch 1), built 2026-11-24:** token decimals mode in the Unit Converter; manual fee calculator on the Gas Tracker; Token
  Supply & Valuation calculator; APR/APY & compound interest calculator; address QR code (Address Formatter and
  every address page). New sidebar group "Calculators" for the new pages.
- **U2 (Batch 2), built 2026-11-24:** loan-to-value, impermanent loss and slippage calculators; Bitcoin and Solana address format
  validators; EIP-712 / Permit signature decoder (added by owner decision 2026-11-24).
- **U3 (Batch 3), built 2026-11-25:** Keccak-256, function selector and event topic; ABI JSON validator and ABI
  encoder/decoder (linked from the Transaction Data Decoder); Base58/Base64; JSON/CSV formatter. New sidebar group
  "Developer" (Hex Converter and Transaction Data Decoder moved into it).
- **U4 (Batch 4), built 2026-11-25:** signature verifier (who signed a message or EIP-712 request); raw transaction &
  RLP decoder; file hash checker (wallet downloads); Bitcoin fee calculator; local address book with a look-alike
  (address poisoning) check.
- **U5 (Batch 5), built 2026-11-25:** profit & average cost calculator (covers manual cost basis, F-096); contract
  bytecode comparer (F-060); NFT token URI & metadata decoder with traits (F-155, F-161); JSON diff (F-212, removed
  2026-11-26 by owner decision: generic, many free alternatives, little to do with wallet safety); calldata
  gas calculator (data-size and gas units, F-209).

Rules for each batch: built directly without design approval first (owner decision 2026-11-24); English first; the batch's new texts are translated into the
Beta languages in one pass before it is deployed (missing ones show in English meanwhile and the check counts them);
Learn guides only where they really help, English first, translated later; every result is computed in the browser and
a browser test checks that nothing typed is sent anywhere; exact BigInt maths for on-chain amounts, and estimates say so.

## Owner's feature checklist (2026-12-02)

Every catalog row not yet built (187) plus 42 roadmap items outside the catalog (X-01 … X-42) are rated in the Sheet
**"CRYPY — Feature priority checklist"** (https://claude.ai/artifact/Vwt7WLAXXdv6ydvZq83QNe): usefulness in
November 2026, effort, status and the owner's choice (Claude's picks accepted: 15 make first, 156 later, 58 don't
make). The checklist decides the order; this registry keeps the catalog statuses.

- **Wallet-safety batch 1, built 2026-12-02 (checklist #1–#4):** Signature Safety Checker (X-01, the signature
  decoder upgraded: verdict, transactions, EIP-7702 authorizations, Safe transactions, sign-in site check, opt-in
  drainer-list check), Website Safety Check (X-02, new tool `site-checker`), EIP-7702 delegation check on address
  pages (F-046 → Existing / Verified), known drainer spenders in Approvals (F-054 → Existing / Verified). Lists:
  MetaMask eth-phishing-detect and ScamSniffer scam-database (see ARCHITECTURE.md §12x).
- **Free-tools batch 2, built 2026-12-02 (checklist #5–#9):** address labels on address and transaction pages
  (F-014 → Existing / Verified; free-form notes not included), Add Network / Add Token (X-03, new tool
  `add-network`, token pages), ENS lookup in search and primary names on address pages (F-247, F-248 → Existing /
  Verified), Contract Reader (F-186 → Existing / Verified, new tool `contract-reader`) and decoding with any verified
  contract's ABI in the Transaction Decoder (F-024 → Existing / Verified), Batch Scanner Excel and JSON export (X-07).
  See ARCHITECTURE.md §12y.
- **Paid features Part 1, built 2026-12-03 (checklist #10):** plan limits (visitor / free account / Pro), crypto
  payments to the owner's wallet and CRYPY Pro at /pro (X-26 → Built). Excel/JSON export (X-07) is now Pro; CSV stays
  free. See ARCHITECTURE.md §12z.
- **Paid features Part 2, built 2026-12-03 (checklist #11):** batch revoke (X-27 → Built): several approvals on one
  network revoked in one wallet confirmation (EIP-5792, all or nothing), $1 per batch in the network's coin, free with
  Pro; single revokes stay free. See ARCHITECTURE.md §12z.
- **Paid features Part 3, built 2026-12-03 (checklist #12):** Bulk scan Pro (X-28 → Built): saved lists (20 × up to
  10,000 wallets), re-scans on request, weekly (any size) or daily (≤ 2,000), what changed between scans, Telegram
  alerts, last 5 scans kept. See ARCHITECTURE.md §12za.
- **Paid features Part 4, built 2026-12-03 (checklist #13):** hardware wallets page (X-30 → Built): /hardware-wallets
  with five makers, safety steps and affiliate links the owner adds in `src/config/hardware-wallets.ts`. All 13 "make
  first" items of the checklist are built.
- **Transaction Preview, built 2026-12-03 (owner's "go", "transaction simulation" from the Later list):** new tool
  `tx-preview`: simulates a pasted transaction request or signed raw transaction with `eth_simulateV1` on free public
  nodes (5 chains) and shows assets out and in, permissions granted, the contract called and danger signs. Linked
  from the Signature Safety Checker. See ARCHITECTURE.md §12zc.
- **Approval history, built 2026-12-04 (owner's choice; the M6 deferred part "complete approval history"):** every
  permission a wallet gave, from its transactions' receipts, with timelines and today's status, on the Approvals tab.
  No new feature ID. See ARCHITECTURE.md §12zg. What it finds feeds the main Approvals list (leads re-read on-chain).
- **Portfolio activity, built 2026-12-04 (owner's choice):** one activity feed for all saved Portfolio wallets on every
  network, moves between own wallets shown once, complete rows only, filters and CSV. No new feature ID. See
  ARCHITECTURE.md §12zf.
- **Token Market & Charts Stage 1, built 2026-12-04 (M5.5, owner's choice):** Market tab on token pages: pools,
  price and 24h figures, candlestick chart, recent trades and liquidity changes from each pool's token movements. No
  new feature ID. See ARCHITECTURE.md §12ze.
- **Holder Snapshot, built 2026-12-04 (owner's choice from the Later list; paid: preview free, full list Pro or
  credits):** new tool `holder-snapshot`: every holder of a token at a block or date from its full transfer history,
  checked with `balanceOf`, labelled, exportable. No new feature ID was assigned. See ARCHITECTURE.md §12zd.
- **More networks, built 2026-12-04 (owner's choice "More networks"):** Optimism, Avalanche (C-Chain) and Linea
  added to every tool (no new feature ID: chain support of existing tools). Transaction Preview isn't offered on
  Avalanche (free nodes don't simulate); payments stay on the earlier 5 chains. See PROGRESS.md.
- **New networks finished, 2026-12-04:** payments on Optimism, Avalanche and Linea; lockers on Optimism and Avalanche;
  Velodrome, Aerodrome, Etherex, Nile and Lynex pools for prices and the trade test (no new feature ID).
- **Batch Scanner extras, built 2026-12-04 (owner's choice, Batch Scanner Part B):** wallets that can't pay gas, ENS
  names for the scanned wallets, and "find other tokens these wallets hold" with "Add to scan" (plan limits per search
  and per day). See ARCHITECTURE.md §12d.
- **Next features, built 2026-12-07 (branch `next-features`, local; coordinator's queue for the owner):**
  Portfolio's extra network for free accounts (no new ID); Safe multisig transactions for Pro (F-166 follow-up);
  replaced or dropped pending transactions (F-031 → Existing); vesting calculator (X-06 → Existing); pool lookup for
  v2 pools (F-104 → Existing / Needs improvement: v3/v4 pools are on the token Market tab only); browser notifications
  for watchlist alerts (F-225 → Existing; needs the server's VAPID keys). See ARCHITECTURE.md §12zza.
- **Safe multisig viewer, built 2026-12-05 (F-166 → Existing, owner's morning list):** an address that is a Safe
  shows its signers, threshold, version, nonce, modules, guard and fallback handler, read on-chain. See ARCHITECTURE.md
  §12zu.
- **Gas cost for common actions, built 2026-12-05 (F-078 → Existing, owner's morning list):** the Gas Tracker's
  table now splits v2 and v3 swaps and shows each cost in the chain's coin and in USD. See ARCHITECTURE.md §12zv.
- **Shareable safety card, built 2026-12-05 (F-237 → Existing, owner's morning list):** token checks and wallet
  approvals can be shared as a PNG card with real results and the check's date (never a "safe" verdict), with X and
  Telegram share links. See ARCHITECTURE.md §12zw.
- **Token watchlist (local), built 2026-12-05 (F-221 → Existing, owner's morning list):** a star on token pages
  follows the token in this browser; the Watchlist tool lists them with price, 24 h change and the last check's
  headline. See ARCHITECTURE.md §12zx.
- **Scam-clone detector, built 2026-12-05 (F-193 → Existing, owner's morning list):** the token's code fingerprint
  compared with a cited list of honeypot templates; a match shows the flagged tokens and each provider's answer.
  See ARCHITECTURE.md §12zy.
- **Top holders, built 2026-12-05 (F-065 → Existing, owner's morning list):** the token Security tab lists the 20
  largest holders from CRYPY's own Holder Snapshot (on a click, within the plan's daily snapshots), labelled (pool,
  lock contract, burn, exchange wallet, contract) with the top-10 share without pools, burns and lockers. See
  ARCHITECTURE.md §12zt.
- **Token deployer, built 2026-12-05 (F-069 → Existing, owner's morning list):** the token Security tab shows who
  created the token, when, through which factory, and other contracts the same wallet created. See ARCHITECTURE.md
  §12zs.
- **New-mint alert, built 2026-12-05 (F-064 → Existing, owner's morning list):** the token Security tab lists mints
  (transfers from the zero address) with launch, later and recent mints and who can mint; watched tokens can alert
  when the total supply grows. See ARCHITECTURE.md §12zr.
- **Contract owner and upgrade history, built 2026-12-04 (F-063 → Existing, owner's overnight list):** the token
  Security tab lists ownership transfers, renouncements, upgrades and proxy admin changes with block, date and
  transaction, traced on-chain at no paid cost; says how far back it read. See ARCHITECTURE.md §12zq.
- **Portfolio concentration warning, built 2026-12-04 (F-099 → Existing, owner's overnight list):** the Portfolio page
  notes when one holding is half or more of the priced value, with a warning and a security-check link when it's a
  token CRYPY doesn't know. Information, not advice. See ARCHITECTURE.md §12zp.
- **Liquidity add/remove history, built 2026-12-04 (F-115 → Existing, owner's overnight list):** the Market tab
  summarises liquidity added and removed in the chosen pool's history and warns when much of the paired side left in
  the last 7 days (estimate, heuristic). See ARCHITECTURE.md §12zo.
- **F-051 follow-ups, built 2026-12-04 (owner's overnight list):** the Watchlist poisoning check keeps watched wallets'
  real contacts in the database (survives restarts; seeded from saved activity), and the address Overview shows the
  suspicious-transfer card from the saved Activity reading. See ARCHITECTURE.md §12zn.
- **NFT approval discovery, built 2026-12-04 (F-041 → Existing, owner's overnight list):** single-item ERC-721
  approvals in the Approvals tab (GoPlus and approval-history leads, confirmed with `ownerOf` + `getApproved`), with
  revoke. See ARCHITECTURE.md §12zm.
- **Transfer restrictions check, built 2026-12-04 (F-053 → Existing / Verified, owner's overnight list):** Token
  Security lists what could stop selling or sending (sell block, blacklist, whitelist, max tx / wallet, cooldown,
  trading switch, pause) with trade-test, verified-source, code (heuristic) and GoPlus evidence. See ARCHITECTURE.md
  §12zl.
- **Risky contracts check, built 2026-12-04 (F-049 → Existing / Verified for list matches, owner's overnight list):**
  the Activity tab flags addresses and token contracts in the wallet's history that ScamSniffer's or CRYPY's drainer
  list names (heuristic). Unverified / new contacts and exploited protocols not yet covered. See ARCHITECTURE.md §12zk.
- **Transaction explainer part 2, built 2026-12-04 (F-034 Protocol action names, F-033 Multicall decoder → Existing /
  Verified, owner's choice):** `/tx` pages name swaps (Uniswap, PancakeSwap, 1inch, 0x, ParaSwap, KyberSwap and the
  other listed exchanges), lending (Aave v3, Compound v3, Venus), bridges (Across, Stargate, the official Arbitrum,
  Optimism, Base, Polygon and Linea bridges) and NFT trades (Seaport/OpenSea, Blur) from a checked contract registry
  and real movements, and list the calls inside Multicall3, multicall, Universal Router and Safe batches with risky
  calls flagged. See ARCHITECTURE.md §12zj.
- **Suspicious transfer warnings, built 2026-12-04 (F-051 → Existing / Verified, owner approved):** address
  poisoning (look-alike addresses), zero-value, dust and fake-token transfers flagged as heuristics in the Activity
  tab, Portfolio activity and on transaction pages, with "hide attempts" and a Watchlist alert type. See
  ARCHITECTURE.md §12zi.
- **Balances at a past date or block, built 2026-12-04 (Batch Scanner Part B, Pro):** server scans read every row at
  the last block before a chosen UTC time (each network) or at a given block (one network), from archive nodes.
