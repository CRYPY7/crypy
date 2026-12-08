# Tron support, step 1 (X-22): plan

Written 2026-12-08 on branch `tron-step1` (from `next-features` at 738aae0). Local only, nothing pushed.

## Status: built 2026-12-08 (local commits on `tron-step1`, not pushed)

| Part   | Commit  | What                                                                                         |
| ------ | ------- | -------------------------------------------------------------------------------------------- |
| A      | 1fb4180 | Chain-family core: Tron address codec, config, adapter, providers                            |
| B1     | 27e10cc | Address page: TRX, staking, energy and bandwidth, TRC-20 balances                            |
| B2     | d626746 | TRX and TRC-20 prices from SunSwap v2 (deepest pool, at least $5,000)                        |
| C      | 922aa5d | Transaction page: kind, result, cost, TRC-20 transfers and approvals                         |
| D      | 5a3fbea | Basic token page: name, symbol, decimals, supply, price; says security checks aren't on Tron |
| E      | 294bbeb | Approvals, read-only, with stated coverage (free 200 transactions, Pro 1,000)                |
| Search | 3512d39 | Tron set live: the search box finds Tron addresses, tokens and transactions                  |

Changes from the plan, decided while building:

- `ChainConfig`, `ChainKey` and `liveChains` stay EVM-only, so every EVM tool and picker is unchanged. Tron has its own
  `TronChainConfig`; `Network` and `NetworkKey` (config/networks.ts) cover both families, and the shared lookup types
  are generic over the chain key. Tron is not in `server/chains/registry.ts`; family-wide work uses
  `server/chains/families.ts`.
- In search, Tron is asked about a transaction only in its own form (64 hex characters without 0x). A 0x hash is an
  EVM hash, so EVM searches cost and wait exactly as before. The transaction page with `?chain=tron` accepts both forms.
- The address page shows Overview and Approvals tabs only (no Activity tab on Tron yet); the token page has no Market
  tab on Tron.
- Not shown yet, and said so on the pages: TRX moved inside contracts (internal transfers), NFT (TRC-721) transfers
  and permissions.

Security review (2026-12-08), no open findings:

- Every route parameter is checked before a provider is asked: base58check for addresses (a typo gets its own note), 64
  hex for transaction ids. TronGrid paths contain only checked addresses; its paging fingerprint goes back through
  `URLSearchParams`.
- All answers are parsed with zod; token text goes through `sanitizeTokenText`; Tron's transaction type and failure
  reason are sanitized; TRC-10 ids must be digits; log data must be 32-byte hex. Amounts stay BigInt strings.
- Caps: 2 MB per answer, 200 logs per transaction, 60 tokens per wallet, 5 TronGrid pages and 100 allowance reads per
  approvals page; every page read goes through the heavy-work queue and the daily deep-check limits.
- Approvals count only transactions the wallet signed itself, and each one is checked live. A partial search never
  says "no approvals"; nothing says "safe". No signing anywhere: removing a permission is explained (TronLink or
  Tronscan), CRYPY's own Tron revoke is step 2.
- `TRONGRID_API_KEY` is read only on the server and sent only to TronGrid.
- Same as on EVM token pages: the token page's title reads the token (cached) before the page's own access check.

## Goal

A Tron address, transaction or TRC-20 token pasted into CRYPY's search opens real pages with real data. This step is
read-only: no wallet connection, no signing. Nothing is shown as supported on Tron until it is built and checked live.

## What was checked live today (2026-12-08)

| Source                                 | Key                                                          | What answered                                                                                                                                                                                | Limits found                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PublicNode (`tron-rpc.publicnode.com`) | none                                                         | Ethereum-style JSON-RPC (`/jsonrpc`: eth_call, eth_getBalance, eth_getLogs, batches) and Tron's own HTTP API (`/wallet/getnowblock`, so `/wallet/getaccount`, `/wallet/gettransactionbyid`…) | eth_getLogs at most 5,000 blocks (about 4 hours)                                                                                                             |
| Alchemy (`tron-mainnet.g.alchemy.com`) | the existing `ALCHEMY_API_KEY`                               | JSON-RPC only (eth_call, eth_getBalance, batches). Chain id 0x2b6653dc                                                                                                                       | Tron's own HTTP API refused. Free plan: eth_getLogs only 10 blocks                                                                                           |
| TronGrid (`api.trongrid.io`)           | optional `TRON-PRO-API-KEY` header (free key at trongrid.io) | Tron's HTTP API, JSON-RPC, and the v1 index: `/v1/accounts/{address}` (TRX and every TRC-20 balance), `/v1/accounts/{address}/transactions` (paged, up to 200 a page)                        | Docs: without a key "strict rate limiting or rejection"; with a key, limits are shown in the TronGrid console (not published). Answered without a key today. |
| Tronscan API                           | required since 2025                                          | not used                                                                                                                                                                                     | key needed, quotas not published; not needed for step 1                                                                                                      |
| GoPlus token security                  | none for single tokens                                       | lists chain id `tron`                                                                                                                                                                        | used in step 2 (Token Security), not step 1                                                                                                                  |

SunSwap v2 (Tron's Uniswap v2 copy): the factory at TKWJdrQkqHisa1X8HUdHEfREvTzw4pMAaY answered `allPairsLength` (5,451
pairs) and `getPair(WTRX, USDT)`. The address must still be checked against SunSwap's own documentation before it is
used for prices.

Zero API cost holds: every source above is free, and each has a free fallback (PublicNode ↔ TronGrid ↔ Alchemy).

## 1. Chain-family adapter design

- **Config:** `ChainFamily` becomes `"evm" | "tron"`, `ChainKey` gains `"tron"`. `ChainConfig` becomes a union of
  `EvmChainConfig` (with `evmChainId`, Alchemy network, public RPCs) and `TronChainConfig` (native HTTP endpoints,
  JSON-RPC endpoints). Code that needs an EVM chain id then fails to compile when handed a Tron chain, so every
  EVM-only place (wallets, gas, portfolio, simulation…) is found by the type checker, not by luck. A helper
  `evmChains` replaces `liveChains` in EVM-only code.
- **CAIP-2:** `tron:728126428`. This is the form in the ChainAgnostic Tron namespace draft (decimal of eth_chainId
  0x2b6653dc), and the chain id Alchemy reports. ARCHITECTURE.md's old example (`tron:0x2b6653dc`) is corrected.
  CAIP-10 accounts use the base58 form (`tron:728126428:T…`); CAIP-19 tokens `tron:728126428/trc20:T…`.
- **Addresses:** base58check, 25 bytes (0x41 prefix + 20 bytes + 4-byte double-SHA-256 checksum), always starting
  with T. Written in-house in `src/lib/chains/tron-address.ts` (base58 is about 30 lines; SHA-256 comes from
  viem, already a dependency). No new npm package. Also accepted on input: the 42-hex form
  `41…`. A bad checksum is refused like a bad EIP-55 checksum. Inside the adapter, contract calls use the 20-byte
  hex form (Tron's JSON-RPC takes `0x` + 20 bytes). Pages and links always show and use the base58 form.
- **Adapter:** `src/server/chains/tron/` with `adapter.ts` (implements `ChainFamilyAdapter`), `providers.ts` (the
  rotation: PublicNode, TronGrid, Alchemy JSON-RPC; metered through the same usage store as EVM), `account.ts`,
  `tx.ts`, `token.ts`, `approvals.ts`. Registered in `server/chains/registry.ts`. Contract reads reuse viem's
  client over Tron's JSON-RPC (eth_call with JSON-RPC batching, since Tron has no Multicall3 at the usual address).
- **Capabilities gate the tools.** Tron in step 1: `lookup`, `nativeBalance`, `tokenBalances`, `approvals` on;
  `tokenSecurity`, `activity`, `fees`, `simulate` off. A new capability `revoke` (on for EVM, off for Tron) makes the
  approvals list read-only. Tools whose capability is off don't appear on Tron pages, and Tron doesn't appear in
  their network lists (Portfolio, Watchlist, Gas, Activity, Token Security, Simulator).

## 2. Scope of step 1

| Part | What                                                                                                                                                                                                                                                                                                                                                              | Level         | API cost (per uncached page)                                                                                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| A    | Core: types, address codec, CAIP, adapter skeleton, providers, registry, shared adapter tests                                                                                                                                                                                                                                                                     | —             | none                                                                                                                                      |
| B    | Search and address page: TRX balance, staked TRX, energy and bandwidth, "not activated" accounts, TRC-20 balances (USDT first, then by USD value), TRX price from SunSwap v2's WTRX–USDT pool, token prices from their SunSwap v2 TRX or USDT pools (same 5% / $5,000 depth rule as EVM; no price otherwise)                                                      | Free          | 1 account read, 1 TronGrid account read (fallback: balanceOf for 10 common tokens in one batch), 1–2 price batches; cached 60 s           |
| C    | Transaction page: type (TRX transfer, TRC-10 transfer, contract call, staking, vote…), result, from/to, TRX amount, fee with energy and bandwidth used, TRC-20 transfers and approvals from the logs, token names                                                                                                                                                 | Free          | 2 native reads + 1 token-info batch; cached                                                                                               |
| D    | Token page (basic): name, symbol, decimals, total supply, price when a SunSwap v2 pool is deep enough. Token Security stays off on Tron (step 2) and the page says so                                                                                                                                                                                             | Free          | 1 batch of 4 calls + price batch; cached 10 min                                                                                           |
| E    | Approvals, read-only: found from the wallet's own recent transactions (approve / increaseAllowance calls), each checked with a live `allowance()` read; unlimited approvals marked. Revoke is not offered yet: the card explains how to revoke in TronLink and says CRYPY's own revoke comes later. The coverage is stated ("searched the newest N transactions") | Free, limited | Free: 1 page (200 transactions); Pro: up to 5 pages (1,000). Then one allowance batch (at most 100 pairs). Serious warnings never limited |

**Why read-only approvals first:** revoking needs a second wallet stack (TronLink's injected provider), its own
transaction building, its own security review and e2e tests with a wallet. Doing it inside step 1 would double the
size and risk of a step that already changes the chain core. Read-only is useful at once (seeing unlimited USDT
approvals is the main Tron safety need) and carries no signing risk. Revoke via TronLink is step 2, with its own plan.

**Not in step 1:** Token Security on Tron (GoPlus `tron`), activity history, Portfolio and Watchlist, Telegram
alerts, gas/energy tracker, SunSwap v3 and other DEXes, TRC-10 token pages, TRC-721 NFTs, Tron testnets.

## 3. Search resolver

- `classify.ts`: new kinds `tron-address` (T + 33 base58 characters, or `41` + 40 hex) and tx ids: a bare 64-hex
  string becomes `tx` too (Tronscan shows ids without 0x).
- `resolve.ts` already asks every registered family's `parseAddress` / `parseTxId`, so the Tron adapter plugs in.
  T-addresses are looked up only on Tron. A transaction hash (with or without 0x) is looked up on the EVM networks and
  on Tron at once; the existing choice page handles a hash found on several networks.
- The address overview page (`/address/T…`) and entity routes (`/address/tron/T…`, `/token/tron/T…`, `/tx/tron/…`)
  validate the base58 checksum server-side before any provider call.

## 4. Security review points

- Base58check checked on every input; malformed or bad-checksum addresses never reach a provider. Unit tests with
  known vectors (USDT TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t ↔ 41a614f803b6fd780986a42c78ec9c7f77e6ded13c).
- Fixed provider hosts only (no user-supplied URLs). Optional `TRONGRID_API_KEY` stays on the server, sent only as the
  `TRON-PRO-API-KEY` header to api.trongrid.io; documented in `.env.example`.
- All provider answers checked with zod; amounts kept as BigInt strings; token names and symbols through
  `sanitizeTokenText`. A token can claim any name: the page shows the full address next to it, as on EVM.
- Approvals found from transaction data are labelled as found from the wallet's own transactions; the allowance shown
  is the live on-chain value. Never a "safe" verdict, never "no approvals" when the search was limited.
- No wallet connection, signing or transaction building in step 1. No browser calls to Tron providers (no CSP change).
- Pages that call providers keep `pageAccess()` (crawler and rate-limit gate) and `noindex`.
- The EVM wallet layer (wagmi) never sees a Tron chain: the config union makes that a compile error.

## 5. Tests

- **Shared adapter tests** (`tests/unit/adapter-contract.test.ts`): the same checks run against every registered
  adapter: `parseAddress` round-trips and refuses bad checksums, `parseTxId`, `explorerUrl` shapes, CAIP-2/10/19 ids
  valid, `capabilities` consistent with the optional methods the adapter implements.
- Unit tests with fixed answers: the address codec, account parsing (activated or not, resources), TRC-20 list
  parsing from TronGrid and the balanceOf fallback, transaction parsing (TRX transfer, contract call with USDT
  transfer, failed call with OUT_OF_ENERGY), approve-call detection, SunSwap price and depth.
- Live tests (LIVE=1): USDT token info; a known exchange wallet's TRX and USDT; a known transaction; the TRX price
  from SunSwap v2 close to the price from a second SunSwap pool; each provider answering on its own.
- e2e on port 3200: search a T-address → address page with TRX and USDT; USDT token page; a transaction page; a bad
  checksum refused; Tron absent from Gas, Portfolio and Token Security network lists; languages spot check.

## 6. Effort and risks

- **Effort:** about 6 local commits (A–E plus docs), each with typecheck, lint, unit tests, build and the relevant e2e.
  Part A is the biggest: about 39 files use `liveChains` and 33 use `evmChainId`; each gets `evmChains` or a family
  check.
- **Risks:**
  - The config union touches many EVM files; the type checker finds them, the full e2e catches the rest.
  - TronGrid without a key is "strict": the TRC-20 list falls back to balanceOf for common tokens and says so. A
    free TronGrid key (the owner's sign-up) is recommended before launch, not required.
  - Free Alchemy and PublicNode give only short log ranges, so log-based history (transfers, approval events) isn't
    possible without the TronGrid index; step 1 avoids log scans.
  - SunSwap's factory address must be confirmed from SunSwap's own docs before prices go live; without it, Tron
    shows balances without USD values.
  - Tron tx ids look like EVM hashes: a hash search costs one extra Tron read.
  - CSS budget: reuse existing classes only.
- **Done when:** a T-address, a Tron tx id and a TRC-20 token open working pages in all 7 languages with real data,
  Tron appears only where its capabilities are on, and every check passes. Tron is then listed as "live" for those
  tools only.
