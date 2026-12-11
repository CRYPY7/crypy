# CRYPY — V1 Technical Architecture

Status: **Approved; M1–M3 implemented** — Nov 2026 (rev. 6: performance rule, M1 implementation notes)
Scope: V1 = 8 tools delivered through a search-first, entity-centric product on BNB Smart Chain and Ethereum. The core is designed so **any blockchain family** (EVM, Tron, Solana, Bitcoin, TON, Cosmos, Sui, Aptos …) can be added through an adapter without changing tools, pages or the database schema.

---

## 0. Product decisions

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Positioning:** "The wallet safety & research toolkit for BNB Chain and Ethereum users — in your language."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| D2  | **Structure:** universal search + shared entity pages (`/address`, `/token`, `/tx`) with tool tabs. Tools remain registry entries with landing pages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D3  | **Order:** Token Security and Approvals before Activity, Gas, Portfolio, Watchlist.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D4  | **Design first:** visual mockup approved before M1 code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D5  | **All-chains-ready core (2026-11-19):** chain-family adapter architecture with CAIP identifiers from day one. V1 implements only the EVM family (ETH, BSC). Additional EVM chains = config; non-EVM chains = one family adapter each, added post-V1 in order of user demand (proposed: Tron → Solana → Bitcoin → TON).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D6  | **Brand (2026-11-19):** product name **CRYPY**, production domain **crypy.org**. Package/repo identifier `crypy`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| D7  | **Usability:** every tool reachable in one click from any page ("All tools" menu in header, Ctrl+K tool search, mobile bottom tab bar); goal-based entry points phrased as user questions; every tool states what input it needs; example links for first-time users.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D8  | **Revenue (2026-11-19, approved):** after V1, three sources — pay-per-use tools (Phase A: batch revoke, holder snapshot, bulk scan; Phase B: multisender, airdrop claim pages, liquidity/token lock and vesting, wallet migration, safe-template token creator — audited contracts), CRYPY Pro subscription, business products (Phase C: API, widgets, project dashboard, contract monitoring, due-diligence reports), plus hardware-wallet affiliate links. Basic safety is always free, within daily limits (2026-12-05: free plans have a daily allowance and shorter views; serious warnings and single revokes are never limited). Two ways to pay: **pay as you go** (on-chain fee in native coin/stablecoin added on top, shown before signing, sent to a multi-sig treasury in the same tx; prepaid credits for off-chain tools) or **monthly/yearly plan** (short-lived server-signed discount pass verified by contracts, fair-use allowances). Multisender is marketed for real distributions only, with token scanning and anti-dusting rules. Never: paid badges or paid changes to risk results, token promotions, holder-inflation or volume tools, unrestricted token creators, key / wallet / batch-wallet generation, stealth or anonymous transfer (mixing) services, selling data, hidden fees. Full proposal: "CRYPY — Revenue Features Proposal" doc. |
| D10 | **Lightweight always (2026-11-19):** pages must load fast on slow mobile connections. Static rendering by default; translations applied on the server (no i18n runtime in the browser); no UI library loaded on every page; heavy UI (dialogs, wallet SDKs, charts) loaded only when used; fonts self-hosted and subset; automated performance budget tests (see §13).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D11 | **SEO from day one (2026-11-19):** static, fast, multilingual pages; structured data; indexable tool pages, guides and curated token pages; infinite result pages (`/address`, `/tx`, uncurated tokens) are `noindex` and rate-limited for bots. See roadmap SEO track.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| D12 | **Low cost first (2026-11-19):** free-tier providers during V1; paid APIs only when free sources can't do the job or revenue covers them; caching and bot limits protect quotas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D13 | **Own smart contracts (2026-11-19):** Foundry + OpenZeppelin v5 in `contracts/`; shared fee module, multisender, Merkle airdrop claims, token/liquidity lock + vesting, safe token factory; immutable, CREATE2-deployed, fully tested and externally audited before mainnet; owner deploys with own hardware wallet/Safe. See roadmap contract track.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D15 | **Zero API cost (owner rule, 2026-11-20):** no paid APIs or data services, ever; only domain and servers are paid. Free node providers rotate with daily budgets, then public nodes; prices come from our own DEX-pool engine; database, cache and indexer run on our own VPS; own nodes later. Every external source needs a free fallback. Supersedes D12.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| D14 | **Own DEX market data (2026-11-20):** token charts and trade history are built by CRYPY from on-chain `Swap` events, not bought from data APIs. Stage 1 (M5.5) reads recent history on demand with a shared cache ($0); Stage 2 adds a persistent indexer; DEX support grows through decoders. See §12b.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D9  | **Free utilities (M2.5, moved up from M7):** client-side Utilities category — unit converter (wei/gwei/ETH), hex/decimal, address checksum, timestamp/block converter, transaction data decoder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| —   | **Payment-ready V1:** accounts, plans/entitlements, credit balance and per-chain fee settings are modelled in the V1 data design (switched off), so revenue phases need no rebuild.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| —   | Security data from specialist providers, aggregated and attributed; never a "safe" verdict.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| —   | Portfolio without account; alerts via user-initiated wallet sign-in; Telegram first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| —   | No "workspace modes" in V1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

---

## 1. Architecture principles

1. **Non-custodial, read-first.** Research works on public identifiers; connection optional; never auto-signs.
2. **Backend-for-Frontend.** Provider keys server-only.
3. **Entity-centric.** Address, Token, Transaction are the core entities; tools are views on them.
4. **Chain-family adapters.** Nothing outside `src/server/chains/<family>/` may assume a chain's address format, hash format, account model, token standard or fee model. Shared code talks only to the adapter interface and capability flags.
5. **Universal identifiers.** Chains, accounts and assets are identified with CAIP standards (CAIP-2 chain IDs, CAIP-10 account IDs, CAIP-19 asset IDs) in all internal types, APIs and storage.
6. **Capability-driven UI.** Tabs, filters and features appear only where the chain's adapter declares the capability (e.g. no "Approvals" tab on Bitcoin).
7. **Provider abstraction** with fallbacks.
8. **Untrusted in, validated out** (zod).
9. **Honest, attributed results** (`verified | heuristic | unsupported`).
10. **Language-neutral APIs; no hardcoded UI text.**
11. **Lightweight pages.** Server Components and static HTML first; client JavaScript only for interaction; anything heavy is lazy-loaded on first use.

---

## 2. Technology stack

| Layer              | Choice                                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework          | Next.js 16 (App Router, `cacheComponents`, `proxy.ts` instead of middleware, `next/root-params` for the locale), React 19, TypeScript strict                                                              |
| UI                 | Tailwind CSS v4, shadcn/ui (Base UI primitives, `cn`), next-themes, lucide icons. Header controls use plain elements with shared `buttonVariants`; the language menu uses the native `popover` attribute. |
| i18n               | next-intl                                                                                                                                                                                                 |
| Chain identifiers  | CAIP-2 / CAIP-10 / CAIP-19 (small internal helper, no heavy dependency)                                                                                                                                   |
| EVM family         | viem v2 (server + client), wagmi 3 for EVM wallet connection (lazy-loaded)                                                                                                                                |
| Future families    | Added with their adapter only: e.g. TronWeb (Tron), @solana/kit + Wallet Standard (Solana), bitcoinjs-lib / indexer APIs (Bitcoin), @ton/ton (TON) — evaluated at that time                               |
| Validation         | zod                                                                                                                                                                                                       |
| Cache / rate limit | Upstash Redis + @upstash/ratelimit                                                                                                                                                                        |
| Database           | PostgreSQL + Drizzle (M8)                                                                                                                                                                                 |
| Auth (M8)          | Wallet sign-in, user-initiated only: SIWE (EIP-4361) for EVM; per-family equivalents (e.g. Sign-In With Solana) when those families ship                                                                  |
| Notifications (M8) | Telegram Bot API                                                                                                                                                                                          |
| Testing            | Vitest, Testing Library, Playwright, MSW (tests only)                                                                                                                                                     |
| Package manager    | pnpm 12 (pinned via `packageManager`). Supply-chain protection kept on: packages newer than ~1 day are refused, install scripts are off unless listed in `pnpm-workspace.yaml`.                           |
| Hosting            | Vercel (Pro once commercial), domain crypy.org                                                                                                                                                            |

---

## 3. Multi-chain architecture

### 3.1 Identifiers

```ts
type ChainId = `${string}:${string}`; // CAIP-2: 'eip155:1', 'eip155:56', 'solana:5eykt4Us…', 'bip122:000000000019d6689c085ae165831e93', 'tron:728126428'
type AccountId = `${ChainId}:${string}`; // CAIP-10: 'eip155:56:0xabc…'
type AssetId = `${ChainId}/${string}:${string}`; // CAIP-19: 'eip155:1/erc20:0xa0b8…', 'eip155:1/slip44:60' (native)
type ChainKey = "ethereum" | "bsc" | string; // human slug used in URLs
```

- URLs use slugs (`/token/bsc/0x…`); APIs, cache keys, DB rows and logs use CAIP IDs.
- Amounts are always `{ raw: string /* bigint as string */, decimals: number }` — works for 6, 8, 9, 18 or any decimals.

### 3.2 Family adapter interface

```ts
interface ChainFamilyAdapter {
  family: "evm" | "tron" | "solana" | "bitcoin" | "ton" | "cosmos" | string;

  // identity & parsing
  parseAddress(input: string): { normalized: string } | null; // checksum/format validation
  parseTxId(input: string): { normalized: string } | null;
  explorerUrl(chain: ChainConfig, kind: "address" | "tx" | "token", id: string): string;

  // capabilities (per chain, see ChainConfig.capabilities)
  getNativeBalance?(chain, address): Promise<Amount>;
  getTokenBalances?(chain, address, opts): Promise<TokenBalance[]>; // ERC-20 / BEP-20 / TRC-20 / SPL / Jettons…
  getTransaction?(chain, txId): Promise<NormalizedTx | null>;
  classifyAddress?(chain, address): Promise<"account" | "token" | "contract" | "unknown">;
  getApprovals?(chain, address): Promise<Approval[]>; // EVM/Tron allowances, Solana delegates
  buildRevoke?(chain, approval): UnsignedAction; // signed by user's wallet, never server
  getActivity?(chain, address, cursor): Promise<Page<NormalizedTx>>;
  getFeeEstimates?(chain): Promise<FeeEstimate>; // EIP-1559, legacy, sat/vB, lamports…
}
```

Normalized models (`NormalizedTx`, `TokenBalance`, `Approval`, `FeeEstimate`) are family-neutral; family-specific details go in an optional typed `extra` field rendered by family-specific UI sections when needed (e.g. Bitcoin inputs/outputs, Solana instructions).

### 3.3 Chain configuration

```ts
interface ChainConfig {
  key: ChainKey; // 'bsc'
  caip2: ChainId; // 'eip155:56'
  family: ChainFamilyAdapter["family"];
  name: string;
  nativeAsset: { symbol: string; decimals: number; assetId: AssetId; priceId: string };
  explorer: { name: string; url: string };
  providers: { rpc: string[]; tokens?: string; prices?: string; security?: string; activity?: string };
  familyConfig?: unknown; // e.g. viem Chain for EVM
  capabilities: {
    nativeBalance: boolean;
    tokenBalances: boolean;
    tokenSecurity: boolean;
    approvals: boolean;
    revoke: boolean;
    activity: boolean;
    fees: boolean;
    webhooks: boolean;
  };
  status: "live" | "beta" | "planned";
}
```

Adding an EVM chain = one config file. Adding a non-EVM chain = adapter (once per family) + config.

**First non-EVM family: Tron (step 1, 2026-12-08, read-only; `docs/TRON-STEP-1-PLAN.md`).** `ChainConfig`, `ChainKey`
and `liveChains` stay EVM-only, so EVM tools and pickers never see Tron. `TronChainConfig` (config/tron.ts) and the
union `Network` / `NetworkKey` (config/networks.ts) cover both families; `BaseFamilyAdapter` and the lookup types are
generic over the chain key. The search resolver runs over `server/chains/families.ts` (every family, live networks only);
EVM tools keep `server/chains/registry.ts`. Tron reads: contract calls over Tron's JSON-RPC with the 20-byte hex form of
an address, accounts and transactions over Tron's HTTP API, lists over TronGrid's free index. Tron pages: address
(Overview and Approvals tabs), transaction (`?chain=tron`), token (`/token/tron/T…`, no Market tab).

### 3.4 Universal search resolver (family-aware)

1. Every registered family adapter's `parseAddress` / `parseTxId` runs on the input (format + checksum/decoded-length checks, e.g. `0x`+40 hex → EVM; `T…` base58check 25 bytes → Tron; base58 32-byte key → Solana; `bc1…`/base58check → Bitcoin).
2. Matches are narrowed with live lookups (`classifyAddress`, tx existence) on the relevant chains in parallel.
3. One match → redirect; several → chooser ("Found on BNB Chain and Ethereum"); none → "not found on supported chains" plus tool search.
   EVM addresses are valid on every EVM chain, so `/address/0x…` shows an aggregated multi-chain view by default.

### 3.4a Resolver rules (implemented 2026-11-20)

- Lookups include code, nonce and native balance per chain; `isActiveLookup` = code, nonce > 0 or balance > 0.
- One active chain → target (token page for tokens, else `/address/<a>`); several → `target: null` + `choices` (each with its lookup) + `overview`; none → overview. `inactive` lists chains with no activity.
- Address page: `?chain=<key>` focuses one chain; identity cards, filter, token note, totals and holdings are derived from the resolver lookups plus the balance overview.

### 3.5 Wallet connection layer

```
src/wallets/
├─ types.ts               # WalletState, strings, WALLET_FLAG_KEY
├─ wallet-root.tsx        # tiny always-loaded context; lazy-loads the family runtime
├─ connect-button.tsx     # header button + "Use my wallet" link
├─ evm/{config.ts, runtime.tsx, wallet-dialog.tsx}   # wagmi 3 (ssr: true), EIP-6963 + WalletConnect (QR)
└─ (tron/ solana/ …)      # added with their family
```

Wallet connection remains optional and never auto-signs, in every family. The runtime loads only on the first click on Connect, or at idle time for returning wallet users (`crypy.wallet.used` in localStorage). ESLint blocks wagmi's signing and sending hooks; `tests/e2e/wallet.spec.ts` fails if any signing method is requested.

### 3.6 Data providers by family (planning reference, verified before use)

| Family                                                                                                                                                                | Candidate providers                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| EVM                                                                                                                                                                   | Alchemy (RPC, tokens), DefiLlama (prices), GoPlus, Honeypot.is, Etherscan V2 / BSCTrace / Blockscout |
| Tron                                                                                                                                                                  | TronGrid, Tronscan API, GoPlus (Tron token security)                                                 |
| Solana                                                                                                                                                                | Alchemy/Helius RPC & DAS API, GoPlus (Solana), Jupiter price API                                     |
| Bitcoin                                                                                                                                                               | mempool.space API, Blockstream Esplora                                                               |
| TON                                                                                                                                                                   | TON Center / tonapi.io                                                                               |
| Multi-chain aggregators (e.g. Moralis, GoldRush, Zerion API) are an option to cover many chains with one integration — evaluated per milestone for cost and accuracy. |

---

## 4. External providers (V1, EVM)

| Capability                 | Primary                 | Fallback / notes              |
| -------------------------- | ----------------------- | ----------------------------- |
| RPC (eip155:1, eip155:56)  | Alchemy                 | Public RPCs via viem fallback |
| Token discovery & metadata | Alchemy Token API       | Multicall over curated list   |
| Prices                     | DefiLlama Coins API     | CoinGecko Demo                |
| Token security             | GoPlus Security API     | On-chain reads as heuristics  |
| Honeypot                   | Honeypot.is             | GoPlus flag                   |
| Approvals                  | Decision in M6          |                               |
| Activity & ABIs            | Explorer decision in M7 |                               |
| Notifications              | Alchemy webhooks (M8)   | Polling worker                |

---

## 5. Product surfaces & routes

```
/[locale]                          Home: universal search + goal shortcuts + all tools + gas widget
/[locale]/address/[address]        family detected from format; ?chains=bsc,ethereum
                                   tabs (capability-driven): overview | activity | approvals
/[locale]/token/[chain]/[address]  security | contract | holders | liquidity
/[locale]/tx/[hash]                ?chain=<slug>  (auto-detect when omitted)
/[locale]/portfolio · watchlist · gas · tools · tools/[toolId] · settings · docs · legal/*
```

Global navigation: header "All tools" menu (grouped, searchable, recent tools), Ctrl+K tool palette, mobile bottom tab bar (Home, Tools, Learn, Portfolio, Alerts; Settings is in the footer).

Desktop (lg, 1024 px and wider) adds a left tools sidebar (`src/components/layout/sidebar.tsx`): server-rendered
links grouped by category, plus two tiny client pieces (current-page marker, collapse button). The collapsed state
is stored in localStorage (`crypy.sidebar`) and applied to `<html data-sidebar>` by an inline head script before
first paint. At lg the header drops its nav links (the sidebar replaces them) and shows the search. Entity pages
carry breadcrumbs. The home page lists "Recently viewed on this device" (`crypy.recent`, max 8, validated on read,
never sent to the server). Chain logos live in `public/chains/<chainKey>.svg` (cryptocurrency-icons, CC0-1.0) and
are rendered by `ChainIcon`; a new chain adds its SVG there.

### 5.1 Tool registry

```ts
interface ToolDef {
  id: string;
  entity: "address" | "token" | "tx" | "standalone";
  surface: { route: string; tab?: string };
  icon: string;
  category: "security" | "wallet" | "network" | "monitoring";
  question: string; // i18n key, e.g. "Is this token safe to buy?"
  input: string; // i18n key, e.g. "Token contract address"
  requires: (keyof ChainConfig["capabilities"])[]; // tool shows on chains that have these
  status: "live" | "beta" | "soon";
  requiresAccount?: boolean;
}
```

Supported chains per tool are **derived** from capabilities. The header menu, tool palette, home grid, goal tiles and landing pages are all rendered from the registry.

---

## 6. Layered design

```
UI (entity page → tab) ─ hook ─► /api/v1/...  (zod · rate limit · cache)
                                    ▼
                         server/services/<domain>.service.ts   (family-neutral)
                                    ▼
                         lib/chains/registry → ChainFamilyAdapter (evm | tron | …)
                                    ▼
                         providers (Alchemy, GoPlus, …)  → zod-parsed
```

```ts
type ApiResult<T> =
  | {
      ok: true;
      data: T;
      meta: {
        chain?: ChainId;
        sources: string[];
        fetchedAt: string;
        cached: boolean;
        warnings: { code: WarningCode; params?: Record<string, string> }[];
      };
    }
  | { ok: false; error: { code: ErrorCode; retryable: boolean } };

interface Finding {
  id: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  class: "verified" | "heuristic" | "unsupported";
  source: string;
  evidence?: Record<string, string>;
  fetchedAt: string;
}
```

---

## 7. Folder structure

```
crypy/
├─ src/
│  ├─ app/[locale]/{page.tsx, address/[address]/…, token/[chain]/[address]/…, tx/[hash]/, portfolio/, watchlist/, gas/, tools/, settings/, docs/, legal/}
│  ├─ app/api/v1/{health, search/resolve, address/[address]/{balances,activity,approvals}, token/[chain]/[address]/{security,info}, tx/[hash], gas}
│  ├─ components/{ui, layout, shared}
│  ├─ config/{chains/{ethereum.ts, bsc.ts, index.ts}, tools.ts, site.ts}
│  ├─ entities/{address, token, tx}
│  ├─ modules/tools/<toolId>/
│  ├─ lib/
│  │  ├─ chains/{caip.ts, types.ts, sanitize.ts}   # browser-safe: identifiers, adapter interface, models
│  │  └─ format/amount.ts                          # BigInt amount formatting
│  ├─ server/                                      # server-only
│  │  ├─ env.ts · page-guard.ts · rate-limit.ts · http/response.ts
│  │  ├─ chains/{registry.ts, families.ts, evm/, tron/}  # tron/: step 1 read-only (TRON-STEP-1-PLAN.md); later: solana/ …
│  │  ├─ prices/defillama.ts
│  │  └─ services/{resolve.ts, lookups.ts}         # resolver is pure (registry injected) → unit-testable
│  ├─ components/{entity, seo, search, layout, tools, ui}   # tools/tool-page.tsx: shared tool page
│  ├─ modules/tools/<toolId>/{logic.ts, widget.tsx, workspace.tsx}   # browser tools: pure logic + client widget + server wrapper
│  ├─ wallets/{types.ts, wallet-root.tsx, connect-button.tsx, evm/}
│  ├─ i18n/
│  └─ proxy.ts
├─ messages/<locale>.json
├─ tests/{unit, e2e}   # unit/resolve.test.ts includes a fake second family; unit/live.test.ts runs with LIVE=1
└─ docs + .env.example
```

**Adapter contract tests:** one shared test suite (address parsing, balances shape, tx normalization, capability honesty) that every family adapter must pass before its chains can be marked `live`.

---

## 8. Internationalization

- The site offers 7 languages: en (default) and wave 1 `es`, `pt-BR`, `zh-CN`, `ru`, `tr`, `vi` (owner decision
  2026-11-23). Owner decision 2026-12-06: no further languages for now; `ur`, `ar` (RTL), `hi`, `fr`, `de` stay
  registered as hidden (`planned`) so the RTL support keeps working. Each has a status in `src/i18n/locales.ts`:
  - `complete`: indexed (sitemap, hreflang) and offered by language detection;
  - `beta`: fully translated, in the language menu and footer, `noindex`, not in the sitemap or hreflang, never
    auto-detected. No label or notice is shown to visitors (owner rule 2026-12-06);
  - `planned`: hidden (reachable by URL for testing only, with a "still being translated" notice).
- Localized routes, `hreflang`, cookie → Accept-Language → en.
- One dictionary per locale (`messages/<locale>.json`), deep-merged over English so missing keys fall back; ESLint `i18next/no-literal-string` blocks hard-coded UI text.
- `pnpm i18n:check` (`scripts/check-translations.ts`, `messageShape()`): no unknown or wrongly typed keys anywhere; a
  `beta` or `complete` locale must have every key except `admin.*` (the admin dashboard stays English); each
  translation must keep English's placeholders, plural/select arguments, rich-text tags and list lengths (a locale may
  add plural categories its grammar needs, such as Russian few/many, inside plural arguments).
- Learn guides: one JSON file per guide and locale in `src/content/learn/<locale>/`, bundled by that folder's
  `index.ts` and registered in `src/content/learn/index.ts` (`texts`). A translation must keep English's section ids,
  block types, list lengths, link targets and bold marks; search title ≤ 60 characters ending "| CRYPY", description
  ≤ 160 (unit-tested). A missing translation shows the English guide with a notice. Reading time counts each Chinese
  character as half a word.
- Translations are resolved on the server (`next-intl/server` with `next/root-params`); client components receive ready-made strings as props, so no i18n code ships to the browser.
- Pages are built in advance only for `builtLocales` (complete + Beta); hidden (planned) locales render on request.
- `src/proxy.ts` redirects un-prefixed URLs using the saved `NEXT_LOCALE` cookie, then `Accept-Language`, choosing only `complete` locales. Other locales are reachable by URL and are `noindex`.
- RTL via logical utilities; `TechnicalText` for addresses/hashes of every family.
- bigint-safe amounts with per-asset decimals; `Intl` formatting.
- Fonts: Inter (all subsets self-hosted, incl. Cyrillic and Vietnamese) for text; Space Grotesk headings, switched to Inter for Russian (`:root:lang(ru)`, no Cyrillic in Space Grotesk); Chinese uses system fonts. Later: Urdu Nastaliq for text, Naskh for tables.
- Finding explanations and per-family terms (gas, energy/bandwidth on Tron, rent on Solana, sat/vB on Bitcoin) in dictionaries + glossary.
- Locale switch preserves URL and wallet session.

---

## 9. Feature designs (V1 on EVM; other families via capabilities)

- **Address · Overview (Tool 1):** native + token balances per chain in parallel; spam hidden; per-chain and combined totals; links to `/token`.
- **Transaction (Tool 5):** auto chain detect across families that match the hash format; status, fees, confirmations, decoded transfers.
- **Token · Security (Tool 4):** GoPlus + Honeypot.is + on-chain reads; findings by severity; checks run / not available.
- **Address · Approvals (Tool 3):** allowances, NFT operator approvals, Permit2 where discoverable; explicit wallet-confirmed revoke built by the adapter, signed only in the user's wallet. Only on chains with `approvals` capability.
- **Activity (Tool 2), Gas (Tool 6):** explorer/indexer per family; fee models normalized (`FeeEstimate`).
- **Portfolio (Tool 7) & Watchlist (Tool 8):** addresses stored as CAIP-10 account IDs, so one portfolio can mix EVM, Tron, Solana, Bitcoin addresses later without schema changes.

---

## 10. Security design

- No seed phrase / private key fields; no auto signing. The only transaction CRYPY ever prepares is a revoke (M6),
  built in the browser by `src/wallets/evm/revoke.ts` and signed only in the user's wallet (see §10b). The only
  message CRYPY ever asks to sign is the sign-in message (M8, see §10c). The only other wallet requests are Add
  Network / Add Token (X-03, §12y): `wallet_switchEthereumChain`, `wallet_addEthereumChain` (details from
  `config/chains.ts` only) and `wallet_watchAsset`, each after a click and confirmed in the wallet; none can sign,
  send or approve.
- Secrets server-only (`src/server/*` imports `server-only`); only `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` public (domain-restricted to crypy.org + localhost in Reown).
- CSP `connect-src` lists only the RPC hosts and WalletConnect/Reown services in use; add a host there when adding a provider the browser talks to.
- Result pages that call providers are rate-limited per visitor (`page-guard.ts`), `noindex` and disallowed in robots.txt.
  `pageAccess()` returns `ok | limited | crawler | unmarked` (no `crypy_js` cookie yet: `BrowserCheck` sets it and
  refreshes once, so programs that never run scripts start no lookups): known crawlers and scripted clients (`lib/crawler.ts`, by user
  agent; empty counts as scripted) get a notice and no lookups at all, so a bot that ignores robots.txt costs nothing.
- zod validation; family-specific format/checksum validation in adapters.
- Rate limiting, security headers, plain-text rendering of third-party strings, allow-listed explorer links.
- Each new family gets a security review before going live.
- Brand protection: publish the official domain prominently; consider registering common look-alike domains to reduce phishing impersonation.

### 10b. Revoke security review (M6, 2026-11-21)

| Check                                                                                                                                        | How it is enforced                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only three transaction shapes: `approve(spender, 0)`, `setApprovalForAll(operator, false)`, Permit2 `approve(token, spender, 0, 0)`; value 0 | `buildRevoke` + `assertRevoke` decode the final calldata again and re-encode it; anything else throws (unit-tested, incl. `transfer` with the same shape, non-zero amounts, other spender, extra bytes, value)    |
| Only one module may ask the wallet to send or sign                                                                                           | ESLint `no-restricted-imports` on wagmi hooks and on `wagmi/actions` / `@wagmi/core` signing actions, allowed only in `revoke-runner.ts`; a unit test scans `src/` for any signing call or method name outside it |
| Connected account must be the wallet that gave the approval                                                                                  | `runRevoke` stops with "Switch to the right account" otherwise; the page is read-only for other wallets                                                                                                           |
| Right network                                                                                                                                | wallet asked to switch (no signature); refused → nothing sent                                                                                                                                                     |
| The exact transaction is tested before the wallet opens                                                                                      | `eth_call` from the owner; failure → the wallet is not opened                                                                                                                                                     |
| The user sees what the wallet will show                                                                                                      | contract, function with arguments, value 0, estimated fee                                                                                                                                                         |
| Result verified                                                                                                                              | after the receipt, the allowance is read again at the receipt's block                                                                                                                                             |
| Several revokes                                                                                                                              | one at a time, one wallet confirmation each, stoppable; one-signature batch revoke is a paid tool later                                                                                                           |
| Checking never needs a wallet; nothing is signed on page load                                                                                | browser tests with a recording fake wallet: no signing method on load, `eth_sendTransaction` only after the click, with the zeroing call                                                                          |

Approval data: GoPlus approval lists are leads only; CRYPY also checks every held token against known spenders
(routers, aggregators, Permit2), apps' allowances inside Permit2, and recent Approval events of held tokens. Every
allowance shown is read on-chain at one block. Spender type (wallet / delegated wallet / contract) is read on-chain;
names come only from CRYPY's own list; source status from Sourcify.

### 10c. Sign-in security review (M8 Part 2, 2026-11-22)

| Check                                                                | How it is enforced                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Only a plain-text message, never a transaction, typed data or permit | `sign-in-runner.ts` is the only module besides `revoke-runner.ts` allowed wallet actions, and ESLint allows it only `signMessage`; a unit test scans `src/` and checks it has exactly one `signMessage(` call            |
| Nothing is signed without a click                                    | browser test with a recording fake wallet: no `personal_sign` on load or connect; one after the click                                                                                                                    |
| The text names this site and says it isn't a transaction             | `buildSignInMessage` / `checkSignInMessage` (shared): domain and origin must match the page (browser) and the request host (server); fixed statement; no extra resources, request id or not-before; rebuilt and compared |
| Replay                                                               | one-time code stored on the server, deleted before the signature is checked; message valid 10 minutes                                                                                                                    |
| Smart-contract wallets                                               | `verifyMessage` locally, then ERC-1271/6492 through the chain's client                                                                                                                                                   |
| Session                                                              | 32 random bytes in an httpOnly, SameSite=Lax cookie (Secure on https), 30 days; the database holds only its SHA-256; sign-out and account deletion remove it                                                             |
| Cross-site requests                                                  | every changing request needs `Origin` host = `Host`; tested (403)                                                                                                                                                        |
| Abuse                                                                | `authLimiter` 20/min, `accountLimiter` 60/min per visitor; 10-item limit checked with a row lock                                                                                                                         |
| Data kept                                                            | wallet address (CAIP-10), watchlist, session dates; no email, no IP; download and delete at any time                                                                                                                     |

Payments (X-26, 2026-12-03): `pay-runner.ts` is the third module allowed a wallet action, and ESLint allows it only
`sendTransaction`; the unit scan checks it has exactly one `sendTransaction(` call and builds the transaction only with
`buildPayment`, which refuses any receiver but the `TREASURY_ADDRESS` constant and any token but the configured
USDT/USDC. Nothing is sent without the click on "Pay from my wallet", and the wallet shows the payment for approval.
The server credits only what the chain shows: a successful transaction from the signed-in wallet to the treasury, each
hash once.

Batch revoke (X-27, 2026-12-03): `batch-revoke-runner.ts` is the fourth module allowed a wallet action, and ESLint
allows it only `sendCalls` (EIP-5792 `wallet_sendCalls`, `forceAtomic: true`: all calls or none). The unit scan checks
exactly one `sendCalls(` call, built only with `buildBatchRevoke`. `batch-revoke.ts` allows only two kinds of call: the
zeroing revokes of `revoke.ts` (each re-checked with `assertRevoke`) and at most one fee call, the network's own coin to
the `TREASURY_ADDRESS` constant for the quoted amount with no call data, paid by the revoking wallet; `assertBatch`
re-checks the final list (count, order, receiver, amount). Each revoke is tested with `eth_call` before the wallet
opens; wallets without atomic batching are never asked and get the one-at-a-time flow, which stays free.

### 10d. Security review before launch (M9, 2026-11-22)

Reviewed: every API route (24), sign-in and sessions, revoke (§10b), alerts and the Telegram bot, outbound requests,
logs, headers, raw HTML, SQL, redirects and dependencies.

| Finding                                                                                                                              | Fix                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rate limits used the **first** `X-Forwarded-For` entry, which the visitor chooses: a script could get a fresh limit on every request | `clientKey`: `X-Real-IP` (set by nginx / Vercel), else the **last** `X-Forwarded-For` entry; IPv6 counted per /64. nginx must set `X-Real-IP $remote_addr`                                  |
| Request bodies were read whole (`request.json()`) before any size check; the Origin check doesn't stop scripts                       | `server/http/body.ts` `readBodyText` / `readBodyJson` stream the body and stop at a cap (2–48 KB per route; batch 16 KB). All 7 routes with a body use it. nginx `client_max_body_size 64k` |
| Behind nginx the app sees `http`, so the session cookie would have lost `Secure` in production                                       | `isHttps`: request protocol, `X-Forwarded-Proto: https`, or an https `NEXT_PUBLIC_SITE_URL`                                                                                                 |
| `GET /auth/session`, `POST /auth/sign-out`, `DELETE /account` had no rate limit                                                      | `sessionLimiter` (120/min), `authLimiter`, `accountLimiter`                                                                                                                                 |
| Error messages logged by the alerts worker and bot could include provider URLs with keys (viem errors print the request URL)         | `server/redact.ts`: every URL keeps only scheme and host; Telegram tokens removed; used by the worker, bot, start-up and network-error logs                                                 |
| A Telegram chat could try link codes without limit (8 characters, 10 minutes: not guessable in practice)                             | at most 10 `/start CODE` tries per chat per 10 minutes                                                                                                                                      |

Checked and fine: zod or strict parsing on every input; same-origin check on every changing request; SameSite=Lax,
httpOnly cookie with only its hash stored; Drizzle parameters only (no raw SQL); `dangerouslySetInnerHTML` only for
our own static scripts and JSON-LD with `<` escaped; redirects only to paths we build; Telegram mute buttons scoped
to the chat's own account; `TELEGRAM_API_URL` limited to Telegram or this machine; no CORS headers (API readable by
our pages only); `Cache-Control: no-store` on every API answer; provider answers capped at 32 MB; secrets only in
`src/server` (`server-only`).

Accepted (documented):

- `script-src 'unsafe-inline'`: needed for static pages without nonces (Next.js inlines its page data). React escapes
  all text, and no third-party text is ever put into raw HTML.
- `pnpm audit --prod`: zod 3 inside WalletConnect's browser code (our own validation uses zod 4.6.7, patched) and
  minimatch inside the shadcn CLI (used at build time only). Neither handles visitor input on our server.
- Rate limits and the Alchemy/GoPlus pacing are kept in memory: right for one server; a shared store is needed with
  several.

Background worker service (S4, 2026-12-03): `crypy-worker` (unit written by `app-unit.sh`; `CRYPY_ROLE=worker`,
`next start` on 127.0.0.1:3100, build folder from `.crypy-worker.env`) runs every worker job; website instances run
with `CRYPY_ROLE=web`. `server/worker-owner.ts` `processName()` is "worker" or the website's port, and `.crypy-worker`
names the owner (update.sh names `worker` once it answers on 3100, else the live website port). Per-second limits are
split by `CRYPY_RATE_SHARE` (`server/role.ts`: website 0.7, worker 0.3; `alchemy-pace.ts`, `goplus-budget.ts`); daily
provider budgets are shared through `provider_usage` (`usage-store.ts`: each process adds its delta, then takes the
day's totals back, `providers.ts` `usageToSave` / `syncUsage`). Reports the website shows come from `worker_status`
(`server/worker-status.ts`, migration 0013). At start the worker releases saved lists marked as running.

Updates without a gap (B-023): the app runs as `crypy@<port>` (template from `app-unit.sh`, ports 3000 / 3001, build
folder per instance in `.crypy-instance-<port>.env`); `update.sh` starts the new build on the other port, switches the
nginx upstream (`.crypy-port`) with a graceful reload once it answers and has been warmed up (each page type opened
with no user agent, i.e. as a crawler with no lookups, and each API with invalid input), then stops the old one. Only the process named
in `.crypy-worker` runs the background worker (`server/worker-owner.ts`).

Builds (B-019): `.github/workflows/server-build.yml` builds `.next-a` and `.next-b` in `/opt/crypy/app` on GitHub and
publishes them as pre-release `build-<commit>` with SHA-256 files and `crypy-build-env` (commit and `NEXT_PUBLIC_`
values); `update.sh` downloads and checks them, and builds on the server only as a fallback (`CRYPY_BUILD_HERE=1`).

Implemented by `scripts/server/setup.sh` and `nginx-site.sh` (M9 Part 3: HTTP/2, `/_next/static` served by nginx from
disk with year-long immutable caching, upstream keep-alive, https and apex redirects; behind Cloudflare the visitor
address comes from `CF-Connecting-IP` only for Cloudflare's ranges; certificates by webroot); `CRYPY_PREVIEW=1` adds `X-Robots-Tag: noindex, nofollow` and a
disallow-all robots.txt until the official launch. Launch requirements for the VPS (nginx in front of `next start`): TLS; `proxy_set_header Host $host`,
`X-Real-IP $remote_addr`, `X-Forwarded-For $proxy_add_x_forwarded_for`, `X-Forwarded-Proto $scheme`;
`client_max_body_size 64k` (1 MB on `/api/v1/batch-scans` only, for wallet lists up to 10,000); the app listening on 127.0.0.1 only; `.env` readable by the app user only; PostgreSQL
not exposed to the internet.

---

## 11. Environment variables

```
ALCHEMY_API_KEY=
ETH_RPC_URL_FALLBACK=
BSC_RPC_URL_FALLBACK=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
COINGECKO_API_KEY=            # optional
GOPLUS_APP_KEY=               # M5 (if required)
GOPLUS_APP_SECRET=
ETHERSCAN_API_KEY=            # M7
BSCTRACE_API_KEY=             # M7
DATABASE_URL=                 # M8: real PostgreSQL (production); empty = PGlite in .data/pglite
PGLITE_DIR=                   # M8: PGlite folder, or "memory" (browser tests)
CRYPY_FAULT_CHAINS=           # S2 outage drill, staging only: chains treated as down
CRYPY_FAULT_FILE=             # S2 outage drill for browser tests (chain or chain:address per line)
TELEGRAM_BOT_TOKEN=           # M8 Part 3: alerts bot (server-only)
CRYPY_WORKER=                 # M8 Part 3: "off" stops the checker and the bot
ALCHEMY_WEBHOOK_SIGNING_KEY=  # M8
# Future families add their keys here (e.g. TRONGRID_API_KEY)
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=
NEXT_PUBLIC_SITE_URL=http://localhost:3000   # production: https://crypy.org
```

---

## 12. Known limitations

- Only the EVM family is implemented: Ethereum, BNB Chain, Base, Arbitrum, Polygon, Optimism, Avalanche and Linea
  (`config/chains.ts`; which tools run on each follows its capabilities). Other families are shown only after their
  adapter passes the shared adapter tests and verification.
- Feature parity across families is not possible (e.g. Bitcoin has no token approvals); unsupported features are hidden or labelled per chain.
- Provider coverage limits token discovery, prices and security findings; gaps are shown, never estimated.
- Unknown addresses answer 404 (SEO Phase 1): `/<locale>/tools/<unknown>` and `/<locale>/learn/<unknown>` are
  rewritten to the not-found page with status 404 in `proxy.ts` (the streamed route itself would already have sent
  200), and `app/[locale]/[...missing]` shows CRYPY's own not-found page for every other unknown address.
- The browser's native popover with CSS anchor positioning is used for the language menu; browsers without anchor positioning show it centred.

---

## 10a. Blockchain providers and prices (zero API cost)

- `server/chains/evm/ankr-index.ts`: the backup of Alchemy's token index and transfer history on every EVM chain (Ankr Advanced API, free plan), used when Alchemy's day is used up or it fails; `explorer-history.ts` orders the history backups (Etherscan, Blockscout, Ankr, public Blockscout).
- `server/chains/evm/providers.ts`: provider list per chain (Alchemy, `<CHAIN>_RPC_URLS` free plans, public nodes) behind a ranked fallback. Since 2026-12-05 (U5) ordinary reads go cheapest first: public nodes, then the keyed free plans, then Alchemy, fastest first within each tier; a provider with a quota is only hedged to after 3.5 s of silence. Every transport is metered against a daily budget in the provider's own units: Alchemy compute units, and for dRPC, Ankr, Chainstack, NodeReal and Infura their published free plans (`provider-plans.ts`: monthly plans spread over the days left, per-second limits kept by `provider-pace.ts`); unknown providers get `RPC_DAILY_REQUESTS` requests. A provider that answers "quota used up" (HTTP 402 or such a message) is skipped until midnight UTC. Background work may use 50% of Alchemy's day and 30% of each extra plan. Counts are shared between processes through the database every minute (`usage-store.ts`); `server/usage/work.ts` attributes node requests to tools for the Site health page.
- `server/chains/evm/providers.ts` also skips a provider for 60 s after a timeout, network error, HTTP 5xx or 429 (never after an RPC answer such as a revert); per-request limit 5 s.
- Provider order is not fixed: `rankedFallback` orders providers per request by measured response time (moving average,
  10-minute memory, starting estimates Alchemy 300 ms / extra 350 ms / public 450 ms) and hedges a slow provider by also
  asking the next one after 2.5× its expected time (0.7–2.5 s). Reverts are thrown at once (viem `shouldThrow`).
  Batches: up to 20 per call for Alchemy, 3 for others (free-plan limits). `archiveClient(chain)` (Alchemy only) serves
  reads at old blocks.
- `server/chains/evm/prices.ts` + `dex.ts`: on-chain USD prices. Round 1 finds pools (v2 `getPair`, v3 `getPool` per fee tier) against stablecoins and the wrapped native coin; round 2 reads quote-side balances and v2 balances / v3 `slot0`. Stablecoins = $1; wrapped native priced from stablecoin pools first; deepest pool ≥ $5,000 quote side wins.
- Alchemy per-second budget (`server/chains/evm/alchemy-pace.ts`): one token bucket of 250 CU/s per server process
  for every chain (the free plan allows 300 CU/s per account). `meteredHttp(provider, timeout, pace)`: "skip" inside
  a rotation with other providers (no budget → `AlchemyBusyError`, next provider at once, no cool-down), "wait"
  where Alchemy is the only source (archive client, health checks; up to 3 s). Alchemy-only HTTP calls (token list,
  transfers) use `waitForAlchemy`; reservations may put the bucket into debt, so they go before ordinary reads.
  An Alchemy 429 pauses it for 2 s instead of the 60 s outage cool-down. Outage rest is per method (S3,
  `restAfterFailure`): a timeout, malformed answer or 5xx rests only that provider+method for 60 s; a connection
  failure, a 429 from a free node, or a second method failing within the minute rests the whole provider. GoPlus
  answers are saved in `saved_results` (`goplus-token` reused < 1 h, `goplus-approvals` < 5 min; 24 h fallback).
  `scripts/providers/map.mjs` (`pnpm providers:map`) measures each provider's capabilities (batch size, old blocks,
  event ranges, wallet-wide searches); host names only. With several server processes, each has its
  own bucket: lower `ALCHEMY_CU_PER_SECOND` accordingly or move it to the shared Redis store.
- Provider health (`server/chains/evm/provider-health.ts`, S3): `meteredHttp` records each sent request's outcome
  (ok incl. a node's own error answer, failed, limited, refused) per provider URL in 5-minute buckets (one hour,
  in memory); `providerHealthTable` (`server/health/admin.ts`) adds `restingNow` and feeds the /admin table.
- Heavy checks (`server/heavy/queue.ts`, S3): `runHeavy(task, priority)` wraps the adapter's `getTokenSecurity` (in
  `tokenSecurityReport`) and `getApprovals` (per chain, in `cachedApprovals`): `HEAVY_MAX_RUNNING` (6) at once, at
  most `HEAVY_MAX_PORTFOLIO` (3) Portfolio safety checks and `HEAVY_MAX_BACKGROUND` (2) background (default inside
  `runInBackground`), pages started first, then Portfolio,
  `HeavyBusyError` past `HEAVY_MAX_QUEUED` (60) waiting or after 2 minutes for background. In memory per process.
- Alchemy daily limit (`alchemy-budget.ts`, pure): (90% of `ALCHEMY_MONTHLY_CU` − units spent earlier this month)
  ÷ days left, at most 2× a normal day; `ALCHEMY_DAILY_CU` fixes it instead. Tiers inside the day: ordinary
  reads in a rotation use Alchemy up to 30%, background work (`server/background.ts`, AsyncLocalStorage: worker
  jobs, lock index at start) up to 50%, visitors' Alchemy-only calls up to 100%; health checks of tools run as
  visitors. Counters are saved every minute in `provider_usage` and added back after a restart (`usage-store.ts`).
- A JSON-RPC answer without a result or an error (`MalformedAnswerError`) counts as an unreachable provider: next
  provider, one-minute rest, one log line per 10 minutes.
- Adapter methods: `getUsdPrices` (keys `native` and lower-case token addresses), `checkProviders`.

## 11a. Balances (M3)

- `ChainFamilyAdapter.getBalances(chain, address)` → `ChainBalances { native, tokens[], coverage }`. EVM: `server/chains/evm/balances.ts` lists tokens with Alchemy `alchemy_getTokenBalances` (100 per page, max 3 pages) and reads metadata by multicall; without Alchemy it checks `ChainConfig.commonTokens` and reports `coverage: "common-only"`.
- B-035 (2026-11-26, removed in R5 on 2026-11-28): an all-chains token list from Alchemy's Portfolio API
  (`wallet-tokens.ts`) was tried first; it cost 360–920 units per page and was switched off on the server
  (`CRYPY_WALLET_TOKENS=off`) on 2026-11-27, then removed with its setting. Token lists come from the per-chain
  `alchemy_getTokenBalances` list (first view after 2 s, below); which chains hold tokens comes from R2 discovery.
- **Approvals and Activity scans (R4 part 1, 2026-11-28):** approvals read each chain's held tokens from
  `overviewForChecks(owner, [chain])` (its own chain only), token details from the registry (`evmTokenDetails`) and
  prices through `pricesFor` (stored first); `ApprovalsFacts.steps` (ms since the start when each step finished) is
  passed on as `ChainApprovals.readMs`. Activity stores a wallet's first transfer per chain (saved kind
  `first-activity`, kept like the activity map) and skips the two first-activity calls when it is known.
- **Pending chains (R3, 2026-11-28):** `pageOverview(address, only, giveUpMs = PENDING_MS)` uses
  `freshSavedOrPending`: with no saved reading, a chain not read within `PENDING_MS` (3 s) is returned in
  `overview.pending` (not in `chains`); its read continues and is kept for the reload; the answer is cached 1 s. Page:
  `CheckingNotice` per pending chain (`entity.freshness.pendingTitle/Body`), card fact "Still reading…", `TotalValue`
  line `totalPending`. Portfolio: `stillReading` follows pending wallets; no snapshot while any chain is pending.
  `overviewForChecks` (Approvals, Activity) passes `Infinity`: they need every chain's holdings. GoPlus token answers
  are reused up to 6 h for priority "portfolio" (`GOPLUS_PORTFOLIO_REUSE_MS`), 1 h otherwise.
- **Token list first view (R2 part 2, 2026-11-28):** the per-chain `alchemy_getTokenBalances` list runs once per
  wallet and chain (`sharedTokenList`, kept `LISTING_KEEP_MS` 2 minutes after it ends; failures not kept), up to
  `MAX_TOKEN_PAGES` (10) or `TOKEN_LIST_BUDGET_MS` (15 s). Page reads wait `FIRST_VIEW_MS` (2 s), then show the
  tokens listed so far plus the well-known tokens with `coverage: "truncated"` and `completing: true`; the page's
  reload gets the finished list. `pageOverview` passes `keep: (h) => !h.completing` to `freshOrSaved`. Background
  reads (`isBackground()`) wait for the whole list.
- **Token registry (R1, 2026-11-27):** table `tokens` (migration `0008_tokens`; chain, lower-case address, name,
  symbol, decimals, `unreadable`, source, spam and price columns for later steps, `used_at`). `server/tokens/registry.ts`
  `tokenDetails(chain, addresses, reader, given?)`: memory (50,000 entries) → database (0.8 s limit) → the chain
  reader for what neither knows; Alchemy's metadata (`given`) is stored as it is; unreadable contracts are asked
  again after 24 h; readable details are never overwritten by "unreadable"; `used_at` written at most daily;
  `pruneTokens` (hourly) deletes tokens unused for 90 days. EVM tools go through
  `server/chains/evm/token-details.ts` `evmTokenDetails` (batched multicalls, 4 at once): balances, transaction
  page, activity (recent-only fallback) and the alerts checker. Not through it: the token page's "is this a token"
  check (needs total supply live), the batch scanner's per-chain token check, the price engine's decimals (moves with
  the price job). Backups leave out the table's data (it refills itself).
- **Stored prices (R1 part 2, 2026-11-27):** `server/tokens/prices.ts` `pricesFor(chain, tokens, livePricer,
{keepTokens})` used by `readChainHoldings`: a stored price under 3 minutes old is used; "no reliable price" (price
  null with a time on the token's row) is remembered 6 hours, never for the chain's well-known tokens; the rest is
  priced live by the DEX engine and stored; if live pricing fails, stored prices up to 1 hour old are used; the native
  coin's price is shared in memory for 1 minute. `server/tokens/price-job.ts` (worker job `prices`, every 3 minutes,
  health check `job:prices`): re-prices up to 300 tokens per chain looked at in the last 7 days whose price is over 2
  minutes old; a token the engine can't price that round keeps its older price. Each fresh chain reading carries
  `readMs` (balances `{balances, prices}`, approvals and activity per chain), shown by `pnpm perf:server`.
- `lib/portfolio/holdings.ts` (pure): values holdings, sorts them, hides likely spam (`link-in-name`, `bait-words` without price, `unreadable`) and excludes unpriced and spam tokens from totals.
- `server/services/overview.ts`: all chains in parallel (`allSettled`), on-chain prices per chain (up to 300 tokens), cached 60 s per address.
- Address page renders it on the server; no client JavaScript.

## 12a. Tool pages

- Not-yet-live tools: `app/[locale]/tools/[toolId]/` (landing page only).
- Working tools: their own folder `app/[locale]/tools/<id>/` (listed in `modules/tools/own-route.ts`), rendering the shared `ToolPage` with the tool's server `workspace.tsx` as children. Separate routes give each tool its own JavaScript chunk; a shared dynamic route would bundle all tools together.
- Browser-only tools keep their logic in pure, unit-tested modules; widgets receive translated strings as props.
- `GET /api/v1/health` reports, per chain, the provider live requests use and a separate test of each configured provider (names only).

## 12c. Transaction page (M4)

- `ChainFamilyAdapter.getTransactionDetails(chain, hash)` → `TxDetails` (serializable, cached 15 s via `cachedTxDetails`).
- EVM: `server/chains/evm/tx.ts` reads transaction, receipt, block, head and the called contract's code in parallel; then token info (multicall), revert reason (replay at block − 1, best effort) and current on-chain prices.
- `server/chains/evm/tx-logs.ts` (pure, unit-tested) interprets only standard events: ERC-20/721 `Transfer`, ERC-1155 `TransferSingle/Batch`, `Approval`, `ApprovalForAll`, and `Deposit/Withdrawal` from the chain's own wrapped coin. Caps: 400 logs, 200 rows.
- Call data is decoded with the browser-safe Transaction Data Decoder module (`modules/tools/tx-decoder/decode.ts`), shared by the tool and the page.
- **Interpretation (M4.1):** `lib/tx/interpret.ts` turns `TxDetails` into `Interpretation` (kind, evidence, template
  values, flow, sender's changes, failure category). Deterministic and chain-family-neutral: it only reads normalized
  fields (status, transfers, approvals, call). A new family supplies `TxDetails` through its adapter and gets the same
  explanations; family-specific detail stays in its own fields.
- **Known names:** `config/known-contracts.ts` (per chain, live-tested). **Support table:** `config/tx-support.ts`.
- **Views:** both Simple (`components/entity/tx-story.tsx`) and Advanced are server-rendered; `html[data-txview]`, set by
  an inline script from localStorage before paint, shows one. Browser code: view switch, local time, copy buttons,
  `AutoRefresh` for pending.
- **API:** `GET /api/v1/tx/<hash>?chain=&format=json|text|raw[&download=1]` (rate-limited, read-only, nothing stored).
- **Speed:** the EVM reader makes 3 batched network requests per transaction (round 1: tx, receipt, head; round 2: block,
  code, token info, failure replay, price pools + decimals; round 3: pool readings). Past-state reads (failure replay,
  block-time prices) run only for recent blocks or with an archive-capable provider, with 2.5 s limits. Settled
  transactions are cached 5 minutes.
- `TxDetails` also carries `pricesAtTx` (block-time prices when the node has the state), `technical` (chain ID, block
  hash, index, base/priority fee, max fees), `events` (raw, capped 400), `nonceUsed` (pending) and `checkedAt`.

### Transaction Intelligence V2 (M4.2)

- **Data (EVM adapter):** `tx-logs.ts` also decodes protocol events by exact signature into `TxProtocolEvent`
  (pool swap/sync/mint/burn, router reports, Safe, ERC-4337) with log indexes. `tx-reads.ts` adds optional reads in the
  existing rounds: pool tokens/factory then factory verification, allowances (now, and at block − 1 with past state),
  the sender's native balance across the block, and code checks for event parties. Each read has a time limit and
  failing reads leave the field empty.
- **Engine (`lib/tx/`, pure, family-neutral):** `assets.ts` (assets, evidence levels, `weakest`), `actions.ts`
  (actions, permission groups, coverage, parties), `route.ts` (route edges and path search), `interpret.ts` (headline,
  changes, failure). Trust depends on who emitted an event: a pool a known factory lists → protocol; a known router
  marked `reports` in `known-contracts.ts` → reported; anything else → only its standard shape.
- **Other chain families** supply the same normalized fields (transfers, approvals, protocol events, balances) through
  their adapter; their own decoders add protocol events. The UI reads only the engine's output.
- **UI:** `components/entity/tx-intel.tsx` (route, actions, permissions, parties) next to `tx-story.tsx`.

## 12d. Batch Balance Scanner (M4.5; scan jobs since S2 Part A, BATCH_SCANNER_DESIGN.md)

- Browser: `modules/tools/batch-balance/`:
  - `parse.ts` (list parsing, pure) and `results.ts` (values, totals, sorting, CSV, pure);
  - `editor.tsx`;
  - `widget.tsx`: starts a scan job, follows it about once a second (`?since=` returns only new rows), keeps the job id and the list in sessionStorage so a refresh finds it again (labels never leave the browser);
  - `progress.tsx` (boards 56/58) and `results-view.tsx`.

  Picker tokens: `config/batch-assets.ts`.

- **Scan engine** (`lib/batch-scan/engine.ts`, no server code, so the browser mode of Part A.2 reuses it): `scanChain` reads one chain's list through a set of readers.
  - It picks the healthiest reader; "slow down" rests that reader; timeouts and "too big" split the chunk; failures rest the reader with a growing pause.
  - Unread cells are read again elsewhere (3 times).
  - It waits, then "stalled" after 10 minutes, and gives up after 1 hour.
  - It cross-checks a 2% sample (at least 5) with a different reader at the same block, and a third reading settles disagreements.
- **Server readers** (`server/batch-scan/readers.ts`):
  - One per provider from `providersFor`, Alchemy excluded.
  - At most 2 scan requests in flight per provider (`SCAN_IN_FLIGHT`); extra providers stop at 40% of their daily request budget (`SCAN_DAILY_SHARE`).
  - Each reader calls `readBatchBalances` with one multicall request per chunk (`MULTICALL_BYTES`).
- **Jobs** (`server/batch-scan/jobs.ts`, one `ScanManager` per process in `service.ts`):
  - `SCAN_MAX_RUNNING` at once, `SCAN_MAX_QUEUED` in line, one active job per visitor (`clientKey`).
  - `SCAN_MAX_WALLETS` per scan and `SCAN_DAILY_WALLETS` per visitor per UTC day.
  - Tokens are checked first (`decimals()`; a clear failure means "not on this chain"). Prices are read with 3 tries.
  - Results are kept 1 hour after the end; a place in line nobody asks about for 30 minutes is dropped.
  - Lists stay in memory only.
  - Each finished job records a visitor outcome.
  - Runs in the website process for now; moves to the worker service in S4.
- API (`app/api/v1/batch-scans`):
  - `POST /` (same-site, `scanStartLimiter` 10/min; refusals are answers, not errors: `active`, `busy`, `too-many`, `daily-limit`);
  - `GET /{id}?since=N` and `POST /{id}` with `{action}` (`scanPollLimiter` 300/min). An answer carries at most
    `MAX_VIEW_ROWS` (5,000) rows and `more: true` when others wait; the page asks again at once. The page's requests
    time out after 20 s, and after 15 s without an answer it shows why (`run.silent`).

  The older `POST /api/v1/batch-balances` (one batch of 100) stays for retrying single rows and for the S1 audit. A multicall whose calls all failed now throws, so callers try another node.

- **Browser mode** (S2 Part A.2): `modules/tools/batch-balance/browser-scan.ts`, loaded on demand.
  - It runs the same engine with one reader per keyless public node of each chain (`publicRpcUrls`), sharing `lib/batch-scan/read.ts` with the server.
  - The engine gives up after 10 minutes there, and unread rows can be finished by a server job.
  - Prices come from `GET /api/v1/batch-prices` (token contracts only, cached 60 s).
  - The CSP `connect-src` lists every public node (checked by `tests/unit/csp.test.ts`).
  - Lists up to `BROWSER_MAX_ADDRESSES` (10,000); the page merges rows into the table at most every 0.75 s.
- Other chain families plug in by adding a reader for their adapter; the page lists every live chain with the `tokenBalances` capability.
- **Extras (Part B, 2026-12-04):** `modules/tools/batch-balance/extras.ts` (pure): `gasNeeds` (per chain:
  `TYPICAL_GAS.sendToken` × average gwei + `l1Fees.sendToken`, from `GET /api/v1/gas`), `gasState`, `holdsTokens`;
  discovery maths (`addChunk`, `toPrice`, `withPrices`, `ranked`, `assetFor`, `inScan`, `sampleWallets`).
  `results.ts` `viewRows` takes `names` (searched) and `only` (extra filter); `exportTable` / `toJson` take extra
  columns (ENS name, enough gas). ENS: `server/batch-scan/ens.ts` `ensNames` (viem `getEnsName` per address, batched
  into multicalls by the client, memo 1 h, normalized names only) → `POST /api/v1/batch-ens` (≤ 200, outcome
  `batch-ens`); the page asks for at most `MAX_ENS` (2,000). Discovery: `server/batch-scan/discover.ts` (runs in memory,
  30 min, `wallets × chains` look-ups; `discoverChunk` = Alchemy `alchemy_getTokenBalances` first page per wallet,
  5 at a time, + `evmTokenDetails` + `spamReason`; `discoveredPrices` = `getOnchainPrices`) → `POST
/api/v1/batch-discover` (start: daily use `token-discovery`, plan `discoverWallets` / `discoveriesPerDay`) and
  `POST /api/v1/batch-discover/{id}` (`list` ≤ 20 wallets, `prices` ≤ 30 tokens; outcome `batch-discover`).
  `bulkLookupLimiter` 240/min. UI: `discovery.tsx` under the results; "Add to scan" changes the widget's tokens.
- **Past date or block (Pro, 2026-12-04):** `POST /api/v1/batch-scans` takes `at: {time}` (Unix seconds, all chains)
  or `at: {block}` (one chain); `LIMITS.pastScans`. The route resolves a block per chain before charging
  (`evmBlockAtTime`, last block at or before the time; future → `past-future`; 20 s limit → 503) and passes
  `ScanRequest.at`. `ScanManager.run` gives the engine `block` (initial pinned block) and asks
  `readersFor(chain, past)`; `scanReaders(chain, true)` includes Alchemy and calls `readBatchBalances(…, strict)`,
  which throws `NoStateError` instead of reading the latest block; `toReadError` turns it into a rest (capped at 2
  minutes by the engine). Prices stay today's (labelled). Answer carries `at` (blocks) for the page's note.

## 12p. Page-change feedback (B-029)

`components/layout/navigation-progress.tsx`, mounted once in the locale layout:

- A capturing click listener marks the clicked sidebar item or bottom tab with `data-nav-pending` (spinner).
- After 150 ms it sets `html[data-navigating]` (the main area fades) and shows the top bar. It ends on the next pathname, or when the address matches (query-only changes), or after 20 s.
- Pointer-over, focus or touch on `a[data-sidebar-href]` or `a[data-intent-prefetch]` calls `router.prefetch` once per page. Result pages are never prefetched.
- Styles are in `globals.css` (`.nav-progress`).

## 12e. Token security (M5)

```
UI (token page Security tab, API)  ← SecurityReport        lib/security/types.ts
lib/security/evaluate.ts (pure)    ← TokenSecurityFacts    one rule set for every chain family
ChainFamilyAdapter.getTokenSecurity                        EVM: server/chains/evm/security/
   token-security.ts  orchestrator, 3 node rounds + cached outside sources
   dex-registry.ts    exchanges per chain (protocol, factory, router, fee tiers, v3 position manager), test size
   pools.ts           pool discovery and reading per protocol (uniswap-v2, uniswap-v3); GoPlus pool leads verified
                      with the pool's own factory
   lockers.ts         lock contracts, vault factories and farms CRYPY recognises, and per-locker lock readers
   locker-index.ts    in-memory index for lockers without a per-token list (Team Finance, UNCX v3); terms re-read live
   lp-holders.ts      holder discovery, classification (Safe, timelock, vault, farm, fee collector…), v3 values
   warm.ts            builds the lock indexes at server start (src/instrumentation.ts)
   trade.ts           trade test via eth_call + state override: v2 pools through their router, v3 pools called
                      directly, stablecoin pools after a native → stablecoin hop (contract CrypyTradeTestV3)
   trade-test.ts      the contract's runtime bytecode, ABI and source hash
   source.ts          owner powers from verified Solidity source (names, who may call, written limits)
   bytecode.ts        selectors, owner-power dictionary, proxy slots, EIP-1167
server/security/external.ts        GoPlus (second opinion, plus pool/holder leads) and Sourcify, cached, fail soft
lib/security/liquidity.ts (pure)   holders → parts (burned, locked, soon, ended, controlled, owner, removable,
                                   unknown, not found); totals weighted by pool value
```

- Evidence classes: verified, simulated, heuristic, external, unsupported. Severity: critical (observed in the trade
  test only), high, medium, low. Headline levels: serious, risks, warnings, none-found — never "safe".
- Trade-test contract: `contracts/security/CrypyTradeTestV3.sol`, built with `scripts/build-trade-test.mjs`
  (solc 0.8.28 via IR, not a project dependency); bytecode in `trade-test.ts` with the source's SHA-256.
  `scripts/verify-trade-test.mjs` runs it against a fee-taking token and a v3-style pool in a local in-memory EVM.
- Adding a chain family: implement `getTokenSecurity` returning the same facts and set the `tokenSecurity` capability.
  Adding an exchange design: a pool reader in `pools.ts`, a branch in the trade-test contract and its `KIND` entry.
- Liquidity holders (M5.1): facts carry each pool's holders (`PoolHolders`: kind, share, locks with end dates,
  multisig threshold, timelock delay, v3 position id) and the share found. Leads from outside providers are only
  addresses to check; every share and date is read on-chain. Adding a locker: a registry entry plus its reader,
  verified by the live test. Free nodes can't serve a pool's full transfer history, so the complete holder list waits
  for CRYPY's own indexer (M5.5 Stage 2); until then the rest is shown as "not found".

## 12b. DEX market data (M5.5)

Three layers; only the bottom one depends on the chain or DEX:

```
UI: chart · pools · trades · safety panel            (shared)
Candle builder: trades → OHLCV per timeframe         (shared, pure, unit-tested)
DEX decoders, per chain family:                      (one per DEX design)
  evm/uniswap-v2-style   PancakeSwap v2, Uniswap v2, SushiSwap, QuickSwap…  (factory addresses per chain in config)
  evm/uniswap-v3-style   PancakeSwap v3, Uniswap v3 and forks
  later: evm/uniswap-v4, evm/curve, evm/balancer, evm/solidly, tron/sunswap, solana/*, ton/*
```

- New capability flag `dexMarket` in `ChainConfig.capabilities`; the Market tab shows only where a chain has it.
- Normalized models: `DexPool { chain, address, dex, protocol, token0, token1, createdBlock }`, `DexTrade { pool, txHash, logIndex, blockTime, side, amountBase, amountQuote, priceQuote, priceUsd?, trader }`, `Candle { time, open, high, low, close, volume }`.
- USD prices come from on-chain reference pools (e.g. WBNB/USDT, WETH/USDC); when no reference path exists, prices are shown in the quote token only.
- Stage 1: server reads logs on demand for a bounded block window, caches per pool (~15 s) and serves everyone from the same cache; only new blocks are read on refresh. Hard caps on blocks and log count per request protect the RPC quota.
- Stage 2: a background indexer writes trades and candles to Postgres (raw trades kept for a limited period, candles long-term); the API and UI do not change.
- Chart: TradingView Lightweight Charts, dynamically imported on the Market tab only, attribution logo kept on.
- Never shown: guessed prices, unsupported pool types as if complete, buy/swap buttons, promoted tokens.

## 12f. Chain selection on address tools (M7)

- `src/lib/chains/selection.ts`: `ChainSelection` = used | all | pick; `parseSelection` keeps only chains the tool
  supports, in config order (stable links and cache keys); `resolveScope` returns the chains to scan plus the used
  and unused chains left out.
- `src/server/services/chain-scope.ts`: `cachedChainUse` (fresh search lookups — code, sent transactions, coin
  balance — plus the wallet's stored activity map for tokens, R2 below; chains whose check failed or couldn't be
  confirmed count as used) and
  `chainScopeFor(address, capability, ?chains)` — link first, then the `crypy_chains` cookie, then "used".
  `apiChains` does the same for the APIs (no value = all chains, unchanged behaviour).
- Services take an optional chain list: `cachedAddressOverview(address, only)`, `cachedApprovals(owner, only)`,
  `cachedActivity(owner, cursor, only)`.
- UI: `ChainPicker` (client; writes only the link and the cookie) and `ChainScopeBar` (server; scanned line, and
  on safety pages a warning naming used chains that were not checked).

- **Activity map (R2, 2026-11-27):** `server/wallet/activity-map.ts` `walletChains(address)` — the chains where a
  wallet holds tokens. One discovery request for every Alchemy chain (`server/chains/evm/wallet-discovery.ts`,
  Portfolio "Token Balances By Wallet", balances only, at most 2 pages, stops once every chain has a token; counted
  at 1,000 units as `portfolio_balancesByAddress` until measured). Chains it couldn't confirm are checked with the
  well-known-token multicall; if Alchemy fails, every chain is. A failed or unconfirmed check is `unknown` (scanned).
  Stored as saved result kind `wallet-chains` (chain `*`), memory in front; fresh 6 h, then used at once and
  refreshed in the background; a first discovery waits at most 2 s; kept 30 days after the last lookup. Coins, sent
  transactions and code are never taken from the map (always fresh from the lookups), so safety pages see a chain
  the moment the wallet sends a transaction there.

## 12g. More EVM chains (M7)

- Adding an EVM chain: an entry in `config/chains.ts` (CAIP-2, explorer, public nodes, Alchemy network, common
  tokens, capabilities), its viem/wagmi chain, `<CHAIN>_RPC_URLS`, DEX quotes and factories in `server/chains/evm/dex.ts`,
  known contracts, recent-block windows, a badge in `public/chains/`, CSP hosts, and `tests/unit/chains-live.test.ts`.
- Capabilities decide where each tool appears: Base, Arbitrum, Polygon, Optimism, Avalanche and Linea have every
  capability, including `tokenSecurity`, except `simulate` (Transaction Preview, `eth_simulateV1`), which Avalanche's
  free nodes don't answer.
- Exchange designs (`server/chains/evm/pool-lookup.ts`): v2, solidly (volatile pairs only; `getPool` or `getPair`
  lookup), v3 (fee tiers), cl (tick spacings) and algebra (`poolByPair`). `poolQueries` gives the factory calls,
  `priceCall` the sqrtPriceX96 read (first value of `slot0()` / `globalState()` only, since forks differ after it).
  The price engine (`dex.ts` `design`) and token security (`dex-registry.ts` `protocol`: uniswap-v2, uniswap-v3,
  solidly, cl, algebra; `designOf`, `isPairProtocol`) share it. Trade test kinds: v2 router 0, any concentrated pool
  1 (callbacks uniswapV3 / pancakeV3 / algebra / ramsesV2), Solidly pair 2. Positions are read only for pools whose
  registry entry has a `positionManager` (Uniswap-style NPMs); transactions verify v2/v3 pools only (`poolFactories`).
- `nativePriceFrom`: a chain whose coin is another chain's coin (Linea's ETH) and whose own pools are too thin takes
  the coin's latest price from that chain (cached a minute, labelled with the source chain).
- Old block headers: some free nodes answer "no such block" for history they don't keep (Optimism before Bedrock,
  early Avalanche on publicnode); `block-time.ts` then asks each provider in turn.
- Rollup fees: `TxDetails.l1Fee` (OP-stack receipts) is included in `fee`; `GasFacts.l1Fees` holds the estimated
  Ethereum data fee per action (Base GasPriceOracle `getL1FeeUpperBound`, Arbitrum `ArbGasInfo.getPricesInWei`).
- Finality: `TxDetails.finalized` from the node's `finalized` block; block-count fallbacks only for non-rollups.

## 12i. Outbound requests: cap, size limit, HTTP/1.1

- `server/http/limit.ts` `limitedFetch`: every outbound request (viem transports via `fetchFn`, Alchemy token and
  transfer lists, GoPlus, Sourcify) shares one cap, `MAX_IN_FLIGHT` = 32 per server process. Added after a native Node
  abort on Windows under heavy parallel load. With several server processes, each has its own cap.
- Answers over `MAX_RESPONSE_BYTES` (32 MB) are cut off as a failed request and logged once per host and JSON-RPC
  method (a body parsed as JSON in one piece can't be interrupted; provider data is untrusted).
- `server/http/agent.ts` `preferHttp1()` (run from `instrumentation.ts` at start): Node 26's fetch (undici 8) would use
  HTTP/2 with providers that offer it; under load on Windows that crashed the server (memory +11 GB in seconds, main
  thread stuck in native code, 0xC0000409). The global dispatcher(s) (`Symbol.for("undici.globalDispatcher.N")`; in
  undici 8, slot 2 holds the agent and slot 1 a wrapper around it) are replaced with the same classes and
  `allowH2: false`. `CRYPY_HTTP2=on` keeps the default for diagnosis.
- Opt-in diagnostics (`CRYPY_DEBUG_MEMORY=1`, `server/diagnostics.ts`): memory every 30 s and on sudden growth, the
  computer's free memory falling fast, and a watchdog worker thread that, when the main thread stops answering for
  3 s, writes the requests in progress and (if it can pause it) the JavaScript stack to
  `.crash-reports/blocked-main-thread.txt`.
- `TOKEN_LIST_BUDGET_MS` (5 s) bounds Alchemy's sequential token-list paging; a cut-off list still reads each chain's
  well-known tokens directly and prices them first.

## 12h. Portfolio (M8 Part 1)

- Client-only state: `lib/portfolio/storage.ts` (versioned `localStorage` record, defensive parser, 20-wallet cap,
  "since you last looked" snapshot kept ≥ 1 hour), read through `useSyncExternalStore` so tabs stay in step.
- Input safety: `lib/portfolio/input.ts` refuses seed phrases and private keys before anything is stored or sent;
  strict EIP-55 check for mixed-case addresses; label cleaning.
- Maths: `lib/portfolio/combine.ts` (pure, unit-tested). Cross-chain merging only for each chain's coin and tokens in
  `config/batch-assets.ts`; everything else is keyed by chain + contract.
- Server: `server/services/portfolio.ts` → `GET /api/v1/address/{address}/portfolio` = cached overview on the
  wallet's used chains; `?part=safety` (B-034, its own request) = approvals summary (timeout 45 s) + GoPlus flags on
  the top 8 non-listed tokens (timeout 35 s), both at GoPlus and heavy-line priority "portfolio". Counted as
  `portfolio` and `portfolio-safety` in visitor outcomes. `portfolioLimiter` 60/min. The browser reads balances 4
  wallets at a time and safety 2 at a time, after each wallet's balances; an older answer never replaces a newer one.
  Complete safety results are kept in the browser for 6 hours (`lib/portfolio/safety-cache.ts`, key
  `crypy.portfolio.safety`, owner decision 2026-11-26), with "Checked … · Check again" per wallet.
- GoPlus pace (`server/security/goplus-budget.ts`, S3): a token bucket of 30 calls a minute, burst 10;
  `waitForGoPlusSlot(priority)` waits in a line (pages first up to 4 s; "portfolio" next up to 30 s, never the last
  2 slots, ≤ 15 a minute; "background" behind them up to 20 s, never the last 4 slots, ≤ 8 a minute); 60 s pause on a limit answer refuses waits that can't outlast it; one log line
  per minute with counts. `goPlusToken`, `goPlusApprovals`, `cachedApprovals` and the adapter's `getApprovals` take
  the priority. In memory per process (a shared store is needed with several servers).
- `modules/tools/portfolio/widget.tsx` is a thin client shell that lazy-loads `tracker.tsx`, so route prefetches
  from the header and tab bar don't add the portfolio code to other pages.

## 12j. Accounts and Watchlist (M8 Part 2)

- Database: `server/db/schema.ts` (Drizzle), `server/db/client.ts` → `getDb()` opens `pg` when `DATABASE_URL` is set,
  else PGlite; runs `drizzle/` migrations on first use. New migrations: edit the schema, `pnpm db:generate`.
- Auth: `lib/auth/sign-in-message.ts` (shared rules), `server/auth/session.ts` (codes, sign-in, sessions),
  `server/auth/request.ts` (same-site check, cookie). Routes under `/api/v1/auth/*` and `/api/v1/account*`.
- Watchlist: `lib/watchlist/rules.ts` (zod rules and defaults, 10 items), `server/services/watchlist.ts`,
  `/api/v1/watchlist` and `/api/v1/watchlist/{id}`. Watch items keep `chain` empty for addresses (every chain).
- UI: `modules/tools/watchlist/widget.tsx` lazy-loads `panel.tsx`; the personal part loads only in the browser after
  the session check. Tool status `beta` = working page with a named missing part (no label for visitors since
  2026-12-06; only `soon` tools carry a sidebar label).
- Single-server for now: the background checker (Part 3) runs in the always-on server process.

## 12k. Alerts (M8 Part 3)

- **Worker** (`server/alerts/worker.ts`, started from `instrumentation.ts`; `CRYPY_WORKER=off` stops it): checker
  every 60 s, delivery every 10 s, housekeeping hourly, Telegram bot. One server process per database and bot token.
- **Checker** (`server/alerts/checker.ts`):
  - Per chain: cursor in `checker_cursors`, confirmations per chain, at most 15 min of catch-up.
  - `eth_getLogs` with topic lists (≤ 100 wallets per query): Transfer from / to, and Approval / ApprovalForAll /
    Permit2 Approval by owner. Through `logsClient` (every provider except Alchemy); step 25–100 blocks, adaptive.
  - Coin balances via Multicall3 `getEthBalance`, remembered in memory. Changes explained by
    `coinTransfersInRange` (Alchemy).
  - Token details and prices (`getOnchainPrices`); `getTransaction` only where the sender matters; approvals
    confirmed on-chain.
  - Hourly: `addressOverview` (uncached) for value drop; `tokenSecurityReport(…, "background")` for security and
    liquidity snapshots in `watch_items.state`.
  - `checkerStatus()` per chain is shown on the page.
- **Rules and text** (pure, `lib/alerts/`): `events.ts` (decoding), `build.ts` (who gets what; spam rules; hourly
  comparisons), `format.ts` (Telegram HTML with escaping, buttons, summary), `quiet.ts`.
- **Delivery** (`server/alerts/deliver.ts`): `alerts` table (dedupe key per user; statuses queued / sent / muted /
  no-channel / failed), quiet hours per user, summary above 5, about 1 message per second per chat, 403 →
  Telegram unlinked.
- **Telegram** (`server/telegram/api.ts`, `bot.ts`, `server/services/telegram.ts`): token server-only
  (`TELEGRAM_BOT_TOKEN`); long polling; link codes hashed, 10 minutes; `/start`, `/stop`, mute callbacks scoped to
  the chat's own account. `TELEGRAM_API_URL` may only point to Telegram or to this machine (tests).
- **APIs:** `GET /api/v1/alerts` (settings, history, bot, checker), `POST|DELETE /api/v1/alerts/telegram`,
  `POST /api/v1/alerts/telegram/test`, `PATCH /api/v1/alerts/settings`, `GET|PUT|DELETE /api/v1/portfolio`,
  `PATCH /api/v1/watchlist/{id}` with `muted`.
- **Tests:** browser tests use a stand-in Telegram server (`tests/e2e/fake-telegram.ts`, `CRYPY_FAKE_TELEGRAM=1`).

## 12l. Learn guides and SEO (SEO_ROADMAP.md)

- **Content:** one JSON file per guide and language, `src/content/learn/<locale>/<slug>.json` (types in
  `src/content/learn/types.ts`); the index (`src/content/learn/index.ts`, server-only) holds each guide's topic,
  tool, related guides and dates, and falls back to English for a missing translation. `slugs.ts` lists the slugs
  alone for the request proxy (404 for unknown guides) without loading any text.
- **Safe rendering:** guide text is plain text with two marks (`**bold**`, `[label](tool:<id>)` / `(guide:<slug>)`),
  turned into React elements by `components/learn/inline-text.tsx`; no HTML is ever injected, and links can only point
  inside CRYPY. A unit test checks every link target, lengths of search titles and descriptions, and the structure.
- **Pages:** `/learn` and `/learn/<slug>`, static; Article, BreadcrumbList and FAQPage structured data; in the
  sitemap with each guide's real update date. Tool pages link to their guides and to related tools
  (`config/related-tools.ts`).
- **SEO guards:** `tests/e2e/seo.spec.ts` checks every sitemap page (title 15–60, description 110–160, one H1,
  canonical, structured data, no duplicate titles). Search titles and descriptions are separate from on-page names
  (`tools.<id>.seoTitle` / `seoDescription`, `seo.*`, `learn.seo*`). IndexNow runs after each server update.

## 12m. Indexable data pages (SEO Phase 3)

- `config/seo-pages.ts`: readable chain names for links (`bsc` → `bnb-chain`) and the curated token list (each chain's
  `commonTokens`, 10 per chain).
- Gas by chain: `app/[locale]/gas/[chain]` renders `GasTrackerWorkspace` with `only` (the client filters the shared
  12-second refresh to that chain) plus per-chain text from `gasChain.chains.<key>`.
- Token checks: table `token_checks` (id `<chain>:<lower-case address>`, report JSON, `checked_at`);
  `server/services/token-checks.ts` (`dueTokens` pure order, `runDueTokenChecks` 4 per round, `savedCheck`,
  `allSavedChecks`); the alerts worker runs a round every 10 minutes (`CRYPY_WORKER_SKIP=token-checks` turns it off;
  browser tests do). Reports come from `tokenSecurityReport(…, "background")`; pages only read the table.
- `components/entity/token-security.tsx` exports `TokenSecurityReportView` (any report) next to
  `TokenSecuritySection` (fetches the live one), so saved and live checks render the same.
- `app/sitemap.ts` is built per request (`connection()`), listing token pages only once a check is saved.

## 12n. Health checks, status page and admin dashboard (M9 Part 5)

- `lib/health/checks.ts`: every check (`id`, `group`, `everyMs`, `slowMs`) and every public status component, which
  lists the checks it needs (`checks`: worst of them) or alternatives (`someOf`, one per chain: down only when all are
  down). Shared by server and pages; no secrets or provider names.
- `lib/health/status.ts` (pure): check state from its newest results, component state, UTC daily bars, uptime share.
- `server/health/probes.ts`: one function per check; returns normally (passed; `"slow:<reason>"` marks it slow),
  throws (failed) or throws `Skip` (not set up here). Tool checks call the same adapters and services as the pages,
  uncached, with fixed public test data. `server/health/jobs.ts`: worker job heartbeats (the worker's `every` records
  each run), so job checks cost nothing.
- `server/health/runner.ts`: `dueChecks` (pure; tool checks capped at 2 per round, longest-waiting first),
  `runProbe` (25 s limit, keys removed from reasons), `runHealthRound` (worker, every 5 minutes; saves one row per
  check to `health_checks`), `pruneHealthChecks` (hourly housekeeping, 90 days), `publicStatus` (states and bars
  only) and `recentResults` (the admin dashboard will show reasons from it).
- Pages read saved rows only; opening them never calls a provider. A status page on the same server can't report
  the server being down: an external free uptime monitor covers that.
- **Status page** `app/[locale]/status` (`publicStatus` + `publicUpdates`; dynamic part behind `connection()`).
  Components whose own checks aren't set up on a server show "not checked", never "working" on the strength of the
  shared website and database checks.
- **Admin** `app/[locale]/admin` (`noindex`, robots-disallowed): `server/admin/auth.ts` (`adminAccessFromCookies`,
  `adminAccessFromRequest`: SIWE session + `ADMIN_WALLETS`), `server/health/admin.ts` (`adminHealth`: checks with
  reasons, 24-hour pass rate, provider usage, `server/health/counters.ts` daily counts, database size, uptime),
  `components/admin/admin-client.tsx` (sign-in through the existing wallet sign-in, sign-out, update form). Status
  updates: table `status_updates`, `lib/health/updates.ts` (zod, plain-text cleaning), `server/services/status-updates.ts`,
  `/api/v1/admin/status-updates[/id]`.
- **Owner messages** `server/health/notify.ts`: `transitions` (pure: second failure in a row → problem; pass after a
  failing streak → fixed) and `notifyAdmins` (Telegram chats linked to admin wallets; errors logged with keys removed).

## 12o. Visitor outcomes (stabilization S0)

- `lib/outcomes/classify.ts` (pure): per tool, what a visitor got (`full` / `partial` / `error`) and short reason codes,
  cleaned of addresses, hashes, URLs and long numbers (`cleanReason`); `toolForRoute` for Next.js route patterns.
- `server/outcomes/record.ts`: `observe(tool, run, classify)` wraps the service call on a page or API route, passes the
  result or error through unchanged and counts it in memory per 5-minute bucket; a timer saves every minute (any
  process that counts). Background work calls the services directly, so it is never counted.
- `server/outcomes/store.ts`: `visitor_outcomes` (bucket, tool, counts, total ms, reasons jsonb); upserts add counts and
  merge reasons in SQL; `outcomesSince` for /admin; `outcomeTransitions` (pure) for the owner's Telegram messages,
  run by the worker each minute (`server/outcomes/watch.ts`).
- `instrumentation.ts` `onRequestError`: every error Next.js reports while serving a visitor, counted as "pages".
- `scripts/audit/run.mjs`: the S1 audit against any CRYPY address (read-only).

## 12q. Saved results (stabilization S2, boards 60–61)

- `server/saved/store.ts`: table `saved_results` (migration `0007_saved_results`): kind, subject (address, token or
  "all" for gas), chain, data (jsonb), quality (2 complete, 1 usable but incomplete), saved_at, used_at. `saveResults`
  upserts and never replaces a complete reading with an incomplete one unless it is over a day old; results over
  512 KB aren't saved. `readSaved` returns readings young enough to show (`MAX_AGE_MS`: balances and activity 7 days,
  approvals and token security 6 hours, gas 10 minutes), gives up after 1.5 s, and marks them as looked up.
  `pruneSaved` (hourly housekeeping) deletes rows not looked up for 7 days. No IP or visitor id is stored (owner
  decision 2026-11-24; privacy page says so). Saving and reading never throw.
- Services (page paths only; the health checks and alerts checker use the uncached functions and always see chains as
  they are): `cachedAddressOverview` → `withSavedChains` (readings with prices saved; failed chains filled, `saved`
  map), `cachedApprovals` (complete checks only: GoPlus "ok" and recent events searched), `cachedActivity` (first page
  only; history quality 2, recent-only 1), `cachedTokenSecurity` (saved when GoPlus answered; a thrown check returns
  the saved report with `savedAt`), `cachedGas` (saved at most once a minute per chain; `saved: true`). An answer with
  a missing or saved chain is cached for 1 second only (`cacheLife`), so "Try again" reads again; full answers keep
  their usual lifetimes.
- UI: `components/entity/freshness.tsx` (client): `FreshLine`, `SavedNotice` (amber, per chain), `NotCheckedNotice`
  (grey dashed), `SavedTag`; ages are worked out in the browser (`useSyncExternalStore`, server render shows a neutral
  text). Strings in `entity.freshness`. Used on the address overview (cards, notices, total), approvals, activity,
  token security; gas shows "From N min ago" on the chain card; the Portfolio lists saved chains and skips "since you
  last looked" while any chain is missing or saved.
- Fresh or saved (`server/saved/fresh-or-saved.ts`, 2026-11-25): per key (tool, subject, chain) one fresh read at a
  time, shared; not back within `WAIT_MS` (0.25 s since R2, was 2.5 s) and a saved reading exists → the saved one with `refreshing: true`
  (UI `CheckingNotice`, page reloads after 5 s); the fresh result is kept 60 s only when a page was shown a saved
  reading; failures are never kept. Used by `pageOverview` (per chain), `cachedApprovals`, `cachedActivity` (first
  page) and `cachedTokenSecurity` (CRYPY's saved report or the curated daily check ≤ 6 h). Since R2 (2026-11-28): the
  saved reading is requested before the fresh read starts and whichever arrives first after `WAIT_MS` is used.
  Rule: a "use cache" function must not start, without awaiting it, another "use cache" function or work that calls
  one — Next.js stores the outer result only when every cached function started inside it has finished, so the next
  visitor would wait for the whole background read. Hence GoPlus (token, approvals) and Sourcify use `server/memo.ts`
  (in-memory, lifetime per answer, keyed by priority) instead of "use cache", and Approvals and Activity read holdings
  through `overviewForChecks` (plain, shared one minute). `readChainHoldings` is the
  shared one-chain read; `addressOverview` (health checks, alerts) never uses saved readings.
- Transactions: kind `transaction`, saved only when final or 64+ confirmations; shown with `savedAt` when the read
  throws. `resolveAddressPage`: when no chain answers the lookup, a valid address still opens its page (header search
  and `/search` route there too).
- Outage drill (`server/fault.ts`): `CRYPY_FAULT_CHAINS` (staging: chains down for everyone) and `CRYPY_FAULT_FILE`
  (browser tests: lines `chain` or `chain:address` = down, `slow:chain:address` = 4 s late), both operator-only
  settings; never set in production. A balance reading kept in memory for a page's reload (`fresh-or-saved.ts`,
  60 s) that finished before the drill file changed is dropped for a drilled chain and address
  (`chainDrilledSince`, `forgetKeptReading`), so a drill set right after a visit is seen at once.
- Date → block (`server/chains/evm/block-time.ts`, B-014): header reads in parallel rounds (newest; block 1 and
  decades back; then the interpolated block ±1, ±8, ±64 steps of 1/256 of the bracket) until two neighbouring
  blocks remain; about 5 rounds.
- Prefetch policy (B-027): links on every page (logo, header, bottom tabs, footer) and related-link lists use
  `prefetch={false}` plus `data-intent-prefetch`: `NavigationProgress` prefetches them on touch, hover or focus.

## 12r. Browser-only utilities U1 (FEATURE_REGISTRY.md)

- `lib/math/decimal.ts`: exact decimals (`Dec` = BigInt units + scale), parse what people type (thousands commas,
  exponents), add/sub/mul, rounded div, pow, Newton root, display with grouping and significant digits for tiny values.
- Calculators: `modules/tools/token-valuation/valuation.ts` and `modules/tools/apy-calculator/compound.ts` (pure,
  unit-tested), own routes, category `calculators`; `tools.<id>.shortName` gives the sidebar a short name.
- Gas: `modules/tools/gas-tracker/manual-fee.ts` + `manual-fee-widget.tsx` under the live tracker (no requests).
- Token decimals: `parseDecimals` and the existing exact `parseAmount` / `formatExact` (`unit-converter/units.ts`).
- QR: `components/entity/address-qr.tsx` (native `<dialog>`, `qrcode` imported on opening, drawn as a React SVG path,
  PNG via canvas); `EntityHeader` takes `idActions`; `address-qr-props.ts` gives strings and EVM networks.
- i18n: `messages/pending-translation.json` lists key prefixes of a batch in progress that may be missing in Beta
  languages (English shows); `scripts/check-translations.ts` counts them. Translations are `DeepPartial` in types.

## 12s. Browser-only utilities U2

- Calculators: `modules/tools/loan-to-value/ltv.ts`, `impermanent-loss/il.ts`, `slippage-calculator/slippage.ts` (pure,
  `lib/math/decimal.ts`), shared field reading in `modules/tools/shared/read-dec.ts`, `NumberField` and `Figure` in
  `shared/ui.tsx`.
- Address formats: `lib/address/other-formats.ts` (`@scure/base` base58 / base58check with viem's sha256, bech32 /
  bech32m), used by the Address Formatter (`status` "other" / "other-invalid").
- Signature decoder: `modules/tools/signature-decoder/decode.ts` (pure; viem `hashTypedData`; names from
  `config/known-contracts.ts`; findings as translated keys, sorted by severity).
- Sidebar: categories in `folded` render as a native `<details>` group; `SidebarActiveMarker` opens the group that
  holds the current page.

## 12t. Browser-only utilities U3 (developer tools)

- Category `developer` (folded in the sidebar; `folded` in `sidebar.tsx` maps a category to its summary icon).
- Hashes: `modules/tools/keccak-hash/hash.ts` (`hashes`, `signatureInfo`; viem `keccak256`, `sha256`, `parseAbiItem`,
  `toFunctionSelector`, `toEventSelector`).
- ABI: `modules/tools/abi-encoder/abi.ts` (`readAbi` with type validation, `coerce`, `encodeCall`, `decodeCall`,
  `decodeLog`; viem `encodeFunctionData` / `decodeFunctionData` / `decodeEventLog`). Prefill from the URL fragment
  `#data=` only (never the query string, so typed data doesn't reach the server or its logs).
- Encodings: `modules/tools/encoding-converter/encoding.ts` (`@scure/base` base58 / base64 / base64url).
- JSON/CSV: `modules/tools/json-csv/json-csv.ts` (formula-safe CSV cells; RFC 4180 reader).
- Shared: `Choice` (radio row) in `modules/tools/shared/ui.tsx`.

## 12u. Browser-only utilities U4

- `modules/tools/signature-verifier/verify.ts` (viem `recoverMessageAddress`, `recoverTypedDataAddress`, `hashMessage`,
  `hashTypedData`); `raw-tx-decoder/raw-tx.ts` (`parseTransaction`, `recoverTransactionAddress`, `fromRlp`);
  `file-hash/checksum.ts` (Web Crypto `crypto.subtle.digest`, published-checksum parser); `bitcoin-fee/fee.ts` (vbyte
  table, exact BigInt sats); `address-book/book.ts` (localStorage `crypy.addressBook`, look-alike rule: same first and
  last 4 characters of the address body, different middle; EVM via `checkWalletInput`, Bitcoin/Solana via
  `checkOtherAddress`).
- Shared `Notice` in `modules/tools/shared/ui.tsx`. Sidebar: `utilities` joins the folded categories.

## 12v. Browser-only utilities U5

- `modules/tools/profit-calculator/profit.ts` (exact `Dec` maths: average cost, profit, break-even after the selling
  fee); `bytecode-compare/bytecode.ts` (a small CBOR reader for the Solidity metadata tail, viem `keccak256`, EIP-1167
  and EIP-7702 patterns, run-length of differing bytes); `nft-uri-decoder/nft-uri.ts` (`data:` URI decoding with
  `@scure/base`, ERC-1155 `{id}` fill, gateway addresses that are never fetched, findings with tones; image previews
  only from `data:image/*` in an `<img>`, allowed by the existing `img-src data:`); `calldata-gas/calldata.ts` (EIP-2028 byte costs, EIP-3860 init-code words, EIP-7623 floor; BigInt only).
- The calldata tool links to the Transaction Data Decoder with `#data=` (fragment, never the query string).

## 12w. Backups (S4)

- `scripts/server/backup.sh` → `/usr/local/sbin/crypy-backup` (root-owned, installed from git HEAD by
  `install-backup.sh`, which `update.sh` and `setup.sh` run; cron in `/etc/cron.d/crypy-backup`).
- Nightly `pg_dump -Fc` (data of `saved_results`, `tokens`, `security_lists`, `sign_in_nonces`, `telegram_link_codes` excluded) to
  `/var/backups/crypy` (14 days); then `age` (X25519 public key; the identity is only in the owner's password manager)
  and `rclone` to R2 (remote defined by `RCLONE_CONFIG_R2_*` environment variables from `/etc/crypy/backup.env`, root
  only; `no_check_bucket` so a bucket-scoped token works); upload size checked; R2 copies older than 14 days deleted.
- Weekly restore test into `<db>_restore_test` (`pg_restore --no-owner --exit-on-error`), row counts of the people's
  tables compared with live, then dropped; newest R2 copy listed.
- Status files `/var/lib/crypy-backup/{backup,restore}.json` (world-readable, no secrets), validated with zod and
  judged by `lib/health/backup.ts`; probe `server:backup` (hourly, `CRYPY_BACKUP_STATUS_DIR` overrides the folder)
  feeds /admin and the owner's Telegram messages through the usual health-check transitions.
- Restore: `pg_restore --clean --if-exists --no-owner --role=crypy` (README "Backups").

## 12x. Wallet-safety batch 1 (2026-12-02)

- **Public safety lists:** `server/security/lists.ts`. Sources (credited on every page that uses them):
  MetaMask eth-phishing-detect `src/config.json` (DBAD licence) and ScamSniffer scam-database
  `blacklist/domains.json` and `blacklist/address.json` (GPL-3.0 data, "free for commercial use"; open copy 7 days
  late). Worker job `security-lists` (hourly check, daily download, `CRYPY_WORKER_SKIP=security-lists` to stop) →
  table `security_lists` (one row per list: `payload`, `count`, SHA-256 `version`, `fetched_at`; migration 0009).
  Domains stored as sorted 64-bit hashes (first 8 bytes of SHA-256, base64), binary-searched in memory; MetaMask's
  list of real sites and its famous-site list kept as text; addresses as a JSON array. Read into memory at most
  hourly per process; no stored copy → "no copy yet", never a guess. Path entries (one page on a shared host) are
  dropped: CRYPY only receives host names. Data left out of backups (downloaded again).
- **Website Safety Check:** `lib/site-check/domain.ts` (pure: host parsing in the browser, parents, edit distance,
  MetaMask's look-alike rule, heuristic signals, verdict order blocked > known > lookalike > caution > unknown) and
  `GET /api/v1/site-check?host=` (a bare host only, anything else is INVALID_INPUT; search limiter; outcome
  `site-check`, partial while a list has no copy). Tool `site-checker` (Security).
- **Drainer addresses:** `addressFlags()` = ScamSniffer's list ∪ the drainer entries of `config/known-delegates.ts`.
  `GET /api/v1/address-flags?addresses=` (≤ 20; outcome `address-flags`) for the Signature Safety Checker's opt-in
  button. Approvals: `services/approvals.ts` re-rates each served chain with `withDrainerFlags` (sets
  `spender.drainerList`; `lib/approvals/evaluate.ts` → risk `malicious`, reason `drainerList`, or `disputed` when
  CRYPY's own list names an official contract).
- **EIP-7702:** `AddressLookup.delegate` (from the `0xef0100` code); `server/security/delegation.ts` →
  `drainer | wallet | unknown` from `config/known-delegates.ts` (each address with its confirming source) and the
  address lists, plus Sourcify status (2.5 s at most); `components/entity/delegation.tsx` on the address page and the
  Approvals tab (inside Suspense, nothing for wallets that never delegated).
- **Signature Safety Checker:** `modules/tools/signature-decoder/decode.ts` adds `transaction` and `authorization`
  kinds, `safe-tx` typed data, SIWE domain vs the site entered, `verdictOf` (never "safe") and `addressesIn`
  (for the opt-in list check; only addresses are sent).

## 12y. Free-tools batch 2 (2026-12-02)

- **Labels (F-014):** `modules/tools/address-book/store.ts` (the localStorage store, shared), `book.ts` `labelOf` /
  `setLabel`; `components/entity/own-label.tsx` (`OwnLabel` with look-alike warning, `SavedLabel` chip) used by
  `components/entity/address-identity.tsx` in the headers of the three address pages and by `AddressLink`
  (transaction pages). Nothing leaves the browser.
- **ENS (F-247, F-248):** `server/services/ens.ts`: `ensAddressOf(name)` / `ensNameOf(address)` through viem's ENS
  actions on Ethereum (`getEvmClient`, Universal Resolver `0xeeee…eeee`; the reverse answer is forward-verified by
  the resolver, and a returned name must equal its ENSIP-15 normalized form). `lib/search/classify.ts` adds
  `ens-name`; `services/lookups.ts` `resolveInput()` turns a name into its address before `cachedResolve` (new result
  `ens-not-found`), used by `/api/v1/search/resolve` and `/search`.
- **Add Network / Add Token (X-03):** `wallets/evm/wallet-add.ts` (pure: EIP-3085 parameters from `config/chains.ts`,
  switch → 4902 → add, then EIP-747 `wallet_watchAsset`), `wallets/evm/wallet-add-runner.ts` (connected wallet's
  provider), `wallets/add-to-wallet.tsx` (button: connected wallet, else the injected one, else the connect dialog).
  None of these requests can sign or move funds (see §10). Tool `add-network` (server-rendered list + buttons).
- **Contract Reader / verified ABI (F-186, F-024):** `lib/contracts/abi.ts` (pure: `cleanFunctions` keeps only
  well-formed function entries — names, types and nesting checked, ≤ 400 functions, ≤ 32 params; canonical
  signatures incl. tuples; `decodeWithAbi`; `parseArg` strict typed inputs; `outputFields` JSON-safe values).
  `server/contracts/abi.ts` `contractAbi(chain, address)`: Sourcify v2 `fields=abi,proxyResolution,compilation.name`
  (in-memory memo, 1 day / 1 h for not found, ≤ 4 MB answers) + EIP-1967 implementation slot read on-chain.
  `GET /api/v1/contract/abi` (adds `no-code` via `getCode`) and `POST /api/v1/contract/read` (≤ 40 calls, ≤ 100 KB
  body; only view/pure functions of the verified ABI, arguments parsed by type; `readContract` through the
  provider rotation; revert ≠ outage). Both use the search limiter and record outcomes `contract-abi` /
  `contract-read`. Tool `contract-reader` (Developer); `modules/tools/tx-decoder/verified-abi.tsx` in the
  Transaction Decoder (sends only the contract address).
- **Excel / JSON export (X-07):** `lib/export/xlsx.ts` (dependency-free one-sheet .xlsx: stored ZIP with CRC-32,
  inline strings, bold frozen header, Normal style); `modules/tools/batch-balance/results.ts` `exportTable` (shared by
  `toCsv`), `toXlsxRows`, `toJson`.

## 12z. Plans, limits and payments (paid features Part 1, X-26, 2026-12-03)

- **Plans:** `lib/plans/plans.ts` — `LIMITS` per tier (visitor / free / pro), `PRODUCTS` (cents, Pro days, scan
  credits), `tierOf(user)` (Pro only while `users.plan_until` is in the future), `limitsJson`. Client hook
  `lib/plans/use-plan.ts` (`GET /api/v1/plan`, read once per page load, visitor limits meanwhile; `refreshPlan`).
- **Who is asking:** `server/plans/access.ts` — `requestAccess(request)` (a database error counts as visitor, never
  Pro); daily counts in `usage_counts` (subject, feature, day): `takeUse` is one INSERT … ON CONFLICT DO UPDATE …
  WHERE count < max, so two requests can't both take the last use; `returnUse`; `pruneUsage` (7 days, worker
  housekeeping). Visitor subject = sha256(`crypy-usage:<UTC day>:<IP key>`), new every day.
  `server/plans/credits.ts` — `takeScanCredits` / `returnScanCredits` (atomic, never below zero).
- **Where limits are enforced:** `POST /api/v1/batch-scans` (wallets per scan → `refused: plan-limit` unless credits
  cover the extra; scans per day → `refused: daily-scans`; use and credits given back if the scan can't start;
  `SCAN_MAX_WALLETS` / `SCAN_DAILY_WALLETS` stay as hard server caps above every plan), `addWatchItem` (limit read
  under the row lock). Browser-side work (portfolio size, browser scans, Excel/JSON export, Activity CSV and older
  pages) reads `usePlan()`; these are not security limits.
- **Payments:** `config/payments.ts` — `TREASURY_ADDRESS` (constant used by server and browser, so a changed server
  answer can't redirect a payment), `payOptions` (each live chain's coin + USDT/USDC from `batch-assets`),
  `PAY_CONFIRMATIONS`, `QUOTE_MINUTES` 15, `NATIVE_TOLERANCE` 2%. `lib/plans/payment-math.ts` — exact BigInt amounts
  (`stableAmount`, `nativeAmount` rounded up to 6 significant digits), `creditFor` (full when on time and enough,
  otherwise by value, never more than the product), `extendPlan`. `server/payments/service.ts` — `createQuote` (≤ 5
  open), `reportTransaction` (quoted, expired or same-hash submitted; unique hash), `readPayment` (receipt status,
  confirmations, `tx.from`, native `tx.to`/value or Transfer logs of the configured token `from=payer to=treasury`),
  `settlePayment` (status change and account credit in one transaction, guarded by `status = submitted`),
  `paymentRound` (worker job `payments`, every 60 s: expire quotes, re-check submitted). Notes are codes
  (`not-found`, `reverted`, `wrong-sender`, `no-payment`, `short`, `late`) translated by the page.
- **Tables (migration 0010):** `users.plan_until`, `users.scan_credits`; `payments` (user id ON DELETE SET NULL,
  product, chain, coin, token, treasury, payer, amount_raw, decimals, cents, status, tx_hash unique, received_raw,
  credited_days, credited_scans, note, created/expires/paid at); `usage_counts`.
- **API:** `GET /api/v1/plan`; `POST /api/v1/payments` (session + same origin; quote), `GET /api/v1/payments` (recent:
  submitted, paid, failed); `GET /api/v1/payments/{id}` (re-checks a submitted one), `POST /api/v1/payments/{id}`
  `{txHash}`.
- **Billing foundation (2026-12-03):** `scanCost()` and `nextUtcMidnight()` in `lib/plans/plans.ts` (shared by the
  Batch Scanner's meter and `POST /api/v1/batch-scans`); `server/plans/usage.ts` (`recordUsage`, `usageHistory`,
  `pruneUsageEvents`; table `usage_events`, migration 0011); `GET /api/v1/usage`; `/api/v1/plan` adds
  `today.serverScans` and `today.resetsAt`. `lib/plans/use-plan.ts` is one shared store per page
  (`useSyncExternalStore`; `refreshPlan()` updates every reader); `lib/plans/use-time-left.ts`. Page
  `app/[locale]/account` (`components/account/plan-usage.tsx`, receipts built in the browser as escaped HTML). Pro
  reminders: `server/plans/reminders.ts` (`reminderDue` pure, `runProReminders`, worker job `pro-reminders`,
  `users.pro_reminder`), `components/pro/pro-ending-banner.tsx` in the layout (only where `crypy.wallet.used` is set).
  Admin earnings: `server/payments/admin.ts` (`earnedCents` = credited share of the price).
- **Browser:** `wallets/evm/payment.ts` `buildPayment` (pure: refuses another receiver, another token or a malformed
  amount); `wallets/evm/pay-runner.ts` (connected account must be the payer; switch network; `sendTransaction`);
  `components/pro/checkout.tsx`; page `app/[locale]/pro`. Since the redesign (2026-12-03) the price cards
  (`components/pro/plan-cards.tsx`, Monthly / Yearly switch) pre-select a product in the checkout with the window event
  `crypy:pro-product`; coin logos in `public/coins/`.
- **Batch revoke (X-27, paid features Part 2, 2026-12-03):** several approvals on one network revoked in one wallet
  confirmation. Browser: `wallets/evm/batch-revoke.ts` (`buildBatchRevoke`, `assertBatch`, `MAX_BATCH_REVOKES` 20),
  `wallets/evm/batch-revoke-runner.ts` (`batchSupport` via `getCapabilities` → `atomic` supported/ready;
  `runBatchRevoke`: build, account, network, capability, `eth_call` test of each revoke, `sendCalls`,
  `waitForCallsStatus`, then `allowanceCleared` for each, shared with `revoke-runner.ts`), wired as
  `actions.batchSupport` / `actions.batchRevoke`; `components/entity/batch-revoke-dialog.tsx` (list, fee, tests, one
  confirmation, result per approval; falls back to the one-at-a-time `RevokeDialog`). Buttons on the approvals page:
  "Revoke N on <chain> in one confirmation" under the flagged summary and on each group (largest same-network set,
  2–20; the chain filter picks another network). Fee: $1 in the network's coin, added as the last call of the same
  batch; none when `LIMITS[tier].freeBatchRevoke` (Pro). Server: `createBatchFeeQuote` (no account needed, ≤ 5 open
  per paying wallet), `batchFeeFor`; `POST /api/v1/batch-fee` `{chain, payer}`, `POST /api/v1/batch-fee/{id}`
  `{txHash, revokes}` (records a `batch-revoke` usage line when the quote has an account), `GET /api/v1/batch-fee/{id}`;
  `POST /api/v1/usage` `{kind: "batch-revoke", revokes}` records a Pro member's fee-free batch. `readPayment`: inside a
  batch the coin moves in an internal call, so for `batch-revoke` fees only, when the sender is the payer and the
  transaction isn't addressed to the treasury, the treasury's balance change across that block is what it received
  (read soon after the report; free nodes keep recent state only, so an unreadable result is retried and given up
  after 6 h with note `unreadable`, never credited unseen). The fee is not an entitlement: anyone can always revoke one
  at a time for free, so skipping it for Pro in the browser is acceptable. Known limit: a wallet that bundles calls
  through ERC-4337 sends from another address, so its fee shows as `wrong-sender` (revokes are unaffected).
- **Two kinds of purchase, never mixed** (owner, 2026-12-10): the Pro plan and the one-time purchases have their own
  sections on `/pro` and their own side of the checkout switch (`KINDS` in `checkout.tsx`). A `?product=` link or a card's
  button selects the right side. A new product goes into exactly one kind.
- **Numbers in texts:** `tests/unit/plan-claims.test.ts` compares the free and Pro numbers on tool pages with `LIMITS` in all
  languages. Change the texts together with a limit.

## 12za. Bulk scan Pro: saved lists (X-28, 2026-12-03)

- **Rules (pure):** `lib/scan-lists/rules.ts` — `MAX_LISTS` (= `LIMITS.pro.savedLists`, 20), `MAX_LIST_WALLETS`
  10,000, `DAILY_MAX_WALLETS` 2,000, `KEEP_RESULTS` 5, `RUN_NOW_GAP_MS` 10 min; `newListInput` / `listUpdate` (zod;
  names cleaned of control characters and `<>`), `cleanAddresses`, `nextRunAt`, `scheduleAllowed`; snapshots
  (`snapshotChain`: sparse rows index → [native, ...tokens], only non-zero or unreadable, plus `unread`) and
  `compareSnapshots` (changes per wallet/chain/asset, ≤ 2,000 listed; summary wallets/up/down/emptied/funded/unknown).
  Addresses, chains and tokens are fixed once saved, so positions stay comparable.
- **Tables (migration 0012):** `scan_lists` (user, name, addresses jsonb, wallets, chains, tokens, `assets` for display,
  schedule, alerts, `next_run_at`, `running_since`, `last_run_at`), `scan_results` (list, trigger, complete, snapshot,
  changes, started/finished). Both cascade with the account; included in the account download.
- **Service:** `server/scan-lists/service.ts` — `listsFor`, `createList` (Pro, row lock for the 20-list count, live
  EVM chains with balances only), `listFor`, `updateList`, `deleteList`, `requestRun`, `resultsFor`, `resultFor`;
  `runDueList` (worker job `scan-lists`, every 2 minutes): the oldest due list of a Pro member, claimed with
  `running_since` (stale after 3 h), scanned by `engineScanner` (the website's `scanManager()` with owner
  `list:<id>`, rows collected with `more` paging), snapshot stored, older results beyond 5 deleted, next run set,
  usage `saved-scan` recorded, Telegram `changesMessage` when something changed and alerts are on. A full scan line
  ("busy") or an error releases the list for the next round.
- **API:** `GET|POST /api/v1/scan-lists` (POST ≤ 600 KB; nginx 1 MB), `GET|PATCH|DELETE /api/v1/scan-lists/{id}`,
  `POST /api/v1/scan-lists/{id}/run`, `GET /api/v1/scan-lists/{id}/results/{resultId}`; session + same origin,
  `accountLimiter`; business refusals are answers (`{refused}`).
- **UI:** `components/scan-lists/` — `save-bar.tsx` (in the scanner: save, load, `?list=` from "Load in scanner"),
  `lists-manager.tsx` (/account/lists), `list-detail.tsx` (/account/lists/{id}: history, changes, balances, CSV).

## 12zb. Hardware wallets page (X-30, 2026-12-03)

`app/[locale]/hardware-wallets/page.tsx` (static, indexable) reads `config/hardware-wallets.ts` (`HARDWARE_WALLETS`:
brand, models, store `url`, `affiliateUrl`, feature keys; `walletLink` uses the affiliate link only when it is https).
Texts in `hardwareWallets.*`; footer link `nav.hardwareWallets`; sitemap entry.

## 12zc. Transaction Preview (2026-12-03)

- **Input (browser, pure):** `lib/tx-preview/request.ts` `parsePreviewInput` reads a request object, eth_sendTransaction
  params or a JSON-RPC call, or a signed raw transaction (`parseTransaction`; `senderOfRaw` recovers the signer). A
  32-byte hash is refused (Transaction Checker). `authorizationList` sets `delegation`.
- **Simulation (server):** `server/tx-preview/service.ts` → `eth_simulateV1` with one call, `traceTransfers: true`,
  `validation: false`, block `latest`, through `getEvmClient` (ranked fallback; any provider error tries the next).
  Native movements come back as Transfer logs from `0xeeee…eeee`; `parseTxLogs` (with the chain's wrapped native)
  reads them with the token events. An RPC failure is `SimulationUnavailable` → 503; a revert is a result.
- **Interpretation (pure):** `lib/tx-preview/interpret.ts` `netChanges` (per asset, NFTs per id, cancelled
  movements dropped), `senderApprovals` (owner = sender only), `findingsFor` → `verdictOf` (danger / warning / check /
  noSigns; never "safe"). Look-ups around it run in parallel with 8 s caps and fall back to nothing: token details,
  on-chain USD prices (erc20 and the coin), `getCode` of `to` and spenders (EIP-7702 `0xef0100` = delegated), Sourcify
  verification and ABI function name, drainer lists (`addressFlags`; `listsMissing` when unread).
- **API:** `POST /api/v1/tx-preview` (zod: chain, from, to, value ≤ 78 digits, data ≤ 100,000 hex chars, gas, delegation),
  `previewLimiter` 15/min, outcome tool `tx-preview` (partial when the lists were missing). No storage, no logging.
- **Hand-over:** the Signature Safety Checker writes the pasted request to `sessionStorage["crypy:tx-preview"]` and links
  to the tool, which reads and removes it after the first render.
- Not covered: contract deployments (no `to`), EIP-7702 authorizations (simulation can't apply them), signatures
  (Signature Safety Checker), multi-transaction bundles.

## 12zd. Holder Snapshot (2026-12-04)

- **Replay (pure, browser-safe):** `lib/holder-snapshot/replay.ts`: `applyTransfers` (mints from and burns to the zero
  address aren't holders), `rankHolders` (largest first, ties by address), `shareOf`, `summarize`, `unlockCredits`
  (1 per 100 holders, at least 1), `PREVIEW_ROWS` 50.
- **Jobs (server):** `server/holder-snapshot/service.ts`, in memory (`globalThis.__crypyHolderSnapshots`), run as visitor work (not
  `runInBackground`, which would limit it to the background share of the Alchemy allowance); 2 running, 10 queued,
  kept 1 h; "now" jobs of the same token shared for 10 min. Steps: token
  details and `totalSupply` (latest node when the block is ≤ 100 behind the head, else `archiveClient`) → transfer
  pages from `alchemy_getAssetTransfers` up to the block (`parseTransfer` keeps only the token's well-formed rows;
  over 150 pages = `too-many`) → `balanceOf` multicall at the block for the 5,000 largest (corrections marked) →
  labels (`findPools`, lockers, burn and known contracts) and `accountTypes` for the 1,000 largest. Outcome tool
  `holder-snapshot` (`classifySnapshot`).
- **API:** `POST /api/v1/holder-snapshots` {chain, token, at?: {time} | {block}} → id, or a refusal (`budget`,
  `unavailable`, `active`, `future`, `daily`, `busy`); `takeUse(…, "holder-snapshot", snapshotsPerDay)`.
  `GET /api/v1/holder-snapshots/{id}?offset&limit` → progress, failure (the day's use returned once) or the result:
  rows paged ≤ 2,000 when unlocked (Pro `fullHolderLists` or unlocked by this person), else the top 50.
  `POST /api/v1/holder-snapshots/{id}` {action: "unlock"} → `takeScanCredits` + `recordUsage` kind `holder-snapshot`.
- **Page:** `modules/tools/holder-snapshot/widget.tsx` (form, polling, summary, locked banner, table with "wallets
  only" and address filter, exports built in the browser with `buildXlsx` and `safeCell`).

## 12ze. Token Market, Stage 1 (M5.5, 2026-12-04)

- **Pure (`lib/market/trades.ts`):** `PoolFlow` (one transfer into or out of a pool), `readFlows` (per transaction:
  net token and paired-token change → buy / sell / liquidity add / remove; repeats by id and blocks at or before a
  cut-off dropped), `buildCandles` (open = previous close, empty periods skipped), `statsFor` (24h last, change,
  volume, buys, sells; change only with a price from before the period or a complete history), `TIMEFRAMES`, `units`.
  `lib/market/answer.ts`: the API's answer type.
- **Server (`server/market/service.ts`):** pools = `findPools` + `readPools` + `poolUsd` (top 8 by value, empty
  pools dropped; cached 60 s); history per pool from `alchemy_getAssetTransfers` (`contractAddresses` = token and paired
  token, `toAddress` / `fromAddress` = pool, `withMetadata`, desc, ≤ 3 pages each way or 7 days); when a direction was
  cut short, its oldest block is the cut-off (that block may be half read). Kept in memory per pool (≤ 60 pools, 10
  min idle, ≤ 12,000 flows), topped up after 15 s with one asc page per direction from the newest block (more than a
  page → read again); one read at a time per pool; a failed refresh serves the older copy (`stale`). `parsePoolTransfer`
  validates every field of Alchemy's answer. No Alchemy → `no-provider`; allowance used up → `budget`.
- **API:** `GET /api/v1/token/{chain}/{address}/market?pool=&tf=` (`sharedCacheLimiter`, outcome tool `token-market`,
  `classifyMarket`): pools, chosen pool, `quoteUsd`, candles for `tf`, 100 trades, 20 liquidity changes, 24h stats,
  coverage, warnings.
- **Page:** `components/entity/token-page.tsx` (shared header; tabs are links), routes `/token/[chain]/[address]` and
  `/token/[chain]/[address]/market`; `token-market-section.tsx` (strings) → `token-market.tsx` (client, polls 15 s while
  visible) → `token-market-chart.tsx` (dynamic import of `lightweight-charts`, colours from the theme's CSS variables,
  follows theme switches).

## 12zf. Portfolio activity (2026-12-04)

- **Pure (`lib/portfolio/activity.ts`):** `mergeFeeds(feeds)` rates each wallet's transfers with `rateTransfers`
  (spam, poisoning), marks `between` when the counterparty is another portfolio wallet and keys such moves by what they
  moved (chain, hash, asset, amount, from, to) so both sides become one row, kept from the sender's side; the cut-off is
  the newest "oldest time read" among (wallet, network) pairs with a cursor, and only rows strictly newer are returned
  (`heldBack` counts the rest; `more` lists the cursors). `addOlderPage` appends a page once and updates the read
  networks' cursors.
- **UI (`modules/tools/portfolio/activity.tsx`):** below the holdings in the tracker; reads
  `GET /api/v1/address/{a}/activity` per wallet (3 at a time) only on request; "Load older" sends each wallet its
  networks' cursors (`chain:next,…`); filters, CSV (`csvCell`), plan limits `activityOlderPages` / `activityExport`.
  Strings `utilities.portfolioActivity` (passed from `workspace.tsx` with `txPrefix`).

## 12zi. Suspicious transfer warnings (F-051, 2026-12-04)

- **Rules (`lib/activity/suspicious.ts`, pure, browser-safe):** `findSuspicious(owner, transfers, { ownWallets, book })`
  gives one `Suspicion` per transfer: `sent-to-lookalike` (a real payment to a poisoning address, or to a newer address
  that imitates an older contact, a book entry or an own wallet; never hidden), `lookalike` (zero, dust or fake-token
  transfer with an address matching the first and last 4 hex characters of an own wallet, a book entry or a real
  contact), `fake-token` (`imitatedSymbol`: symbol normalized for look-alike letters, `$`, `₮`; protected symbols and
  real contracts per network from `config/batch-assets.ts` and the known-contracts list, plus the network's coin
  symbol; a symbol without a known real contract on that network is never called fake), `zero-value` and `dust`
  (< `DUST_USD`). Legit cases skipped: moves between own wallets, zero or dust parts of a transaction in which the
  wallet really moved value, known contracts, dust from real contacts. `rateTransfers` adds `suspicion` (and keeps
  `poisoning` = the imitated address); `hideableSuspicion` = attempts only.
- **UI:** `components/entity/suspicious-parts.tsx` (badge, explanation with 12+10 characters so the two addresses
  differ visibly, summary card, the remembered "hide poisoning attempts" choice `crypy.hideSuspicious`) used by the
  Activity tab and Portfolio activity; both pass the visitor's address book (EVM entries) from `useBook()`.
  Transaction pages: `lib/tx/suspicious.ts` (`suspiciousTx`: zero-value-only transactions, flagged as third-party
  when tokens left a wallet that didn't send it; dust batches to 3+ addresses; fake tokens; look-alike pairs) rendered
  by `components/entity/tx-suspicious.tsx`, plus `tx-book-check.tsx` (browser only) for look-alikes of book entries.
  Strings `entity.suspicious`.
- **Alerts:** `rules.poisoning` (optional; `poisoningOn` falls back to the approvals choice for items saved before);
  `rememberPeers` / `poisoningAlerts` in `lib/alerts/build.ts`, called by `scanChain` after the transfer alerts; the
  checker also looks up who sent zero-value transfers out of watched wallets. Kind `poisoning`, one alert per wallet,
  network and UTC day (`dedupeKey`), delivered through the usual quiet hours, mute and digest rules. Real contacts are
  remembered per network in the worker's memory (30 days, 200 per wallet).

## 12zg. Approval history (2026-12-04)

- **Pure (`lib/approvals/history.ts`):** `TOPICS`; `readApprovalLogs(logs, owner, base, permit2)` (ERC-20 Approval with 3
  topics, ERC-721 single-item Approval with 4, ApprovalForAll, Permit2 Approval / Permit with the token in topic 2 and
  amount + expiration in data, Permit2 Lockdown with token and spender in data; only the owner's; malformed skipped);
  `buildHistories` (per chain + kind + token + spender, oldest first: granted / raised / lowered / revoked / permit; a
  lower allowance in a transaction the wallet didn't send counts as a spend, not a step); `statusOf` (active, used-up,
  revoked, expired for Permit2, unknown). Answer types `ChainHistory`, `HistoryRow`.
  `lib/approvals/history-state.ts`: `nothingRead` (every network failed, paused or unavailable), used by the page
  (each network's reason and `nothingRead` instead of an empty history) and the server (refund, not shared).
- **Server (`server/approval-history/service.ts`):** jobs in memory, run as visitor work like Holder Snapshot
  (`MAX_RUNNING` 2, `MAX_QUEUED` 10, `KEEP_MS` 1 h, shared 10 min per wallet + networks unless nothing was read). The
  page sends its scanned networks (`chains`). Per network, one after another: `alchemy_getAssetTransfers` (`external`,
  `excludeZeroValue: false`, 3 pages; and `erc20/erc721/erc1155` from the wallet, 2 pages) → transaction refs (`txRefs`,
  own transactions win) → `eth_getTransactionReceipt` through `getEvmClient` (8 at a time, newest 3,000) → decode →
  histories → one multicall of today's allowances (`allowance`, `isApprovedForAll`, `getApproved(id)`, Permit2
  `allowance`) → token details, known names, `addressFlags`. States per network: ok, partial (older not read or some
  receipts failed), unavailable (no Alchemy), budget, failed. Outcome tool `approval-history`.
- **API:** `POST /api/v1/approval-history {address, chains?}` (same origin, `scanStartLimiter`, `takeUse` with
  `approvalHistoriesPerDay`; refusals `unavailable`, `active`, `daily`, `busy`), `GET /api/v1/approval-history/{id}`
  (`scanPollLimiter`; gives the day's use back once when no network could be read).
- **Page:** `components/entity/approval-history.tsx` on `/address/[address]/approvals` with `listed` = the report's
  (chain, kind, token, spender) keys, to mark active permissions the list doesn't show; it calls `router.refresh()`
  once per finished job that found such permissions.
- **Leads for the list:** after each network, `leadsOf(rows)` (not revoked, not single-NFT, newest 300) is saved as
  saved kind `approval-leads` (`{ leads: ApprovalLead[] }`). `cachedApprovals` reads it per chain and passes it to
  `getApprovals(…, leads)` (adapter interface, optional); `getEvmApprovals` adds token / nft-all leads as candidates
  (`foundBy: "history"`, ≤ `MAX_HISTORY_LEADS` 300) and Permit2 leads to the Permit2 pairs for tokens approved to
  Permit2. `cachedApprovals` is tagged `approvalsTag(owner)`; the status route calls `revalidateTag(tag, { expire: 0 })`
  once when the job is done.

## 12zy. Scam-clone detector (F-193, 2026-12-05)

- `codeFingerprint(code)` (`lib/security/code-fingerprint.ts`): strip the CBOR metadata (length in the last 2 bytes,
  map 0xa1–0xa5), zero PUSH20–PUSH32 data, keccak256; null under 1,000 bytes. Adapter `getCodeFingerprint` →
  `cachedScamClone` (1 day) → `matchTemplate` against `config/scam-templates.json` (generated by
  `scripts/build-scam-templates.mjs`: Honeypot.is + GoPlus evidence per token, merged on every run).
  `ScamCloneCard` on the Security tab, heuristic label, statuses match / no-match / small / no-code.

## 12zx. Token watchlist in the browser (F-221, 2026-12-05)

- localStorage `crypy:token-watch` (`lib/token-watch/list.ts`, at most 20, parsed defensively). `TokenStarButton` in
  the token header; `TokenWatchList` on the Watchlist tool. `POST /api/v1/token-watch` (same-origin, rate-limited):
  `cachedTokenQuotes` per chain (`getTokenQuotes`: `getOnchainPrices` now and at `evmBlockAtTime(now − 24 h)` through
  `oldStateClient`), `cachedTokenLookup` for names, `savedTokenLevel` (saved report ≤ 6 h; no new check).

## 12zw. Shareable safety cards (F-237, 2026-12-05)

- `GET /api/v1/token/{chain}/{address}/card` and `GET /api/v1/address/{address}/card` return PNGs (`ImageResponse`,
  `lib/share/card-image.tsx`) from `tokenCardText`/`addressCardText` (`lib/share/card-text.ts`), fed by the cached
  token report and approvals check. Public cache 10 / 5 minutes. Token and Approvals pages set them as og:image and
  show `ShareBar` (plain X/Telegram intent links; nothing is posted by CRYPY).

## 12zv. Gas cost for common actions (F-078, 2026-12-05)

- `TYPICAL_GAS` / `TYPICAL_BYTES` (lib/gas/compute.ts) now have `swapV2` (120,000 gas, 360 bytes) and `swapV3`
  (180,000, 400) instead of `swap`. The Gas Tracker table shows USD and the coin amount per chain; rollup data fees are
  read per action as before (saved readings from before the change lack the two swap keys and add no data fee until
  they refresh).

## 12zu. Safe multisig viewer (F-166, 2026-12-05)

- `getSafe` (EVM adapter, server/chains/evm/safe.ts): multicall `VERSION`/`getThreshold`/`getOwners`/`nonce`/
  `getModulesPaginated(SENTINEL, 10)` plus `getStorageAt` for the guard and fallback-handler slots (`lib/safe/types.ts`).
  null unless the answers have Safe's shape. `cachedSafe` (5 min). `SafeCards` on the address Overview, for chains
  where the lookup says `contract`.

## 12zt. Top holders (F-065, 2026-12-05)

- `TopHoldersCard` (components/entity/token-top-holders.tsx, Security tab, after the deployer card) renders a client
  part that, on a click, calls the existing `POST /api/v1/holder-snapshots` (a "now" snapshot: shared for 10 minutes,
  otherwise one of the plan's `snapshotsPerDay`) and polls `GET …/{id}?limit=50` (the free preview). It shows the 20
  largest rows and `concentration()` (lib/holder-snapshot/top-holders.ts): the 10 largest holders' share, skipping
  `pool`, `burn` and `locker` labels. Networks without Alchemy's transfer history show a plain notice.
- New holder label `exchange` from `config/exchange-wallets.ts` (Binance's own proof-of-reserves wallets, Ethereum
  and BNB Chain, cited), set in the snapshot's `labelsFor` before known contracts; also shown in Holder Snapshot.

## 12zs. Token deployer (F-069, 2026-12-05)

- `getDeployer` (server/chains/evm/deployer.ts): the creation block by halving with `eth_getCode` at past blocks
  (`firstBlockWith`, ~27 reads, `oldStateClient`), then `eth_getBlockReceipts` for that block: `creationReceipt`
  takes the receipt whose `contractAddress` is the token, else the one whose logs the token emitted (factory = that
  transaction's `to`). Other contracts: Alchemy Transfers (`external`, from the creator, first 100) with no recipient,
  then each one's receipt (≤ 10). Status `no-archive` / `not-contract` shown as such. Cached 1 day.

## 12zr. New tokens minted (F-064, 2026-12-05)

- `getMints` (EVM adapter, server/chains/evm/mints.ts): Alchemy's Transfers API with `fromAddress` = zero address
  for the token (one page, ≤ 100, newest first; `assetTransfersPage` in alchemy-transfers.ts, metered); without
  Alchemy, the last 5,000 blocks' Transfer(0x0, …) events. `summarizeMints` (lib/security/mints.ts) finds the launch
  (oldest mint, only when the whole list was read), mints more than a day after it, and the last 30 days' mints.
  `MintsCard` adds who can mint from the `power.mint` check (heuristic).
- Watchlist: token rule `mint` (optional; missing = off). The hourly token check keeps the total supply in the item's
  state and sends a `mint` alert when it grew (`supplyIncrease`, `mintAlert`); no extra reads.

## 12zq. Contract owner and upgrade history (F-063, 2026-12-04)

- Free nodes refuse wide event searches, so history is read from state at past blocks: `changePoints(read, head,
current)` (lib/security/control-history.ts, pure) halves the range between block 0 and the head and returns each
  change (block, from, to), newest first; limits: 5 changes and 150 reads per value, 25 s per check (then "partial").
  Values: `owner()` / `getOwner()` and the EIP-1967 (or ZeppelinOS) implementation and admin slots. A revert counts
  as "no value"; node errors stop the check.
- The event and transaction of each change are read from that one block (OwnershipTransferred, Upgraded,
  AdminChanged; indexed or in the data). Block times from the same node.
- Old-block reads use `oldStateClient(chain)` (providers.ts): Alchemy when configured, else the free providers that
  answered a probe (the first common token's code a million blocks back, re-probed every 6 h). Without one, only the
  last 5,000 blocks' events are searched (coverage "recent"). Adapter method `getControlHistory`; cached 6 hours
  (`cachedControlHistory`); shown on the Security tab in Suspense after the owner card.

## 12zp. Portfolio concentration note (F-099, 2026-12-04)

- `lib/portfolio/concentration.ts` (pure, browser-safe): from the combined holdings, the largest priced holding's share
  of the priced total; shown when the share is ≥ 50% and the total ≥ $100. Level "note" for a chain's coin or a
  well-known asset (keys `native:` / `asset:`), "warning" otherwise, with a link to the token's security page.
  Information only, never advice. No extra reads.

## 12zo. Liquidity add/remove history on the Market tab (F-115, 2026-12-04)

- `lib/market/liquidity-history.ts` (pure): `liquidityHistory(changes, quoteReserve, now, coverage)` → counts, last add /
  removal, paired-token amounts added and removed in the last 7 days, the removed share (removed ÷ (reserve now +
  removed − added), an estimate) and a warning (≥ 50% "large-removal", ≥ 20% "removal").
- `server/market/service.ts` keeps each pool's paired-token reserve from `readPools` (already read) and adds
  `liquidityHistory` to `MarketAnswer` from the full list of changes `readFlows` found. The Market tab's
  `LiquiditySummary` shows it above the list, labelled as an estimate. No extra reads.

## 12zn. F-051 follow-ups: saved contacts, Overview card (2026-12-04)

- Saved kind `peer-contacts` (subject = watched wallet, chain = network, data `{ peers: [address, lastSeenMs][] }`,
  kept 30 days, pruned with the long-kept kinds). The checker (`server/alerts/checker.ts`) loads them once per wallet
  and network per worker run (`loadPeers`, one query via `readSavedForSubjects`); a wallet with none is seeded from its
  saved `activity` reading with `peersFromActivity` (lib/alerts/build.ts: real, non-spam, non-suspicious transfers of
  the last 30 days). `rememberPeers` returns wallets that gained a contact; `savePeers` saves those at once and the rest
  at most every 6 hours.
- Overview tab: `SavedSuspiciousCard` (components/entity/saved-suspicious.tsx, server, in Suspense) rates the saved
  first-page activity of the scanned networks with `rateTransfers` and shows counts, the reading's time and a link to
  the Activity tab. Nothing saved or nothing found renders nothing.

## 12zm. Single-NFT approvals (F-041, 2026-12-04)

- `ApprovalKind` gains `nft-one` (ERC-721 `approve(spender, id)`; `ApprovalFact.tokenId`). Leads: GoPlus's
  nft721 list (`approved_token_id`, parsed by `parseGoPlusApprovals`) and the approval history (`leadsOf` keeps active
  single items with their id). `getEvmApprovals` reads up to 100 items per chain with `ownerOf` + `getApproved` at the
  check's block and keeps an item only when both match (`itemStillApproved`); GoPlus also lists cleared ones.
- Revoke: `approve(0x0, id)` to the collection, the fourth shape `assertRevoke` accepts (zero address, same id,
  value 0, no extra bytes); `allowanceCleared` reads `getApproved(id)` after the receipt. Batch revoke keys include the
  id. UI: "Item #id only", counted with NFTs.

## 12zl. Transfer restrictions in Token Security (F-053, 2026-12-04)

- `lib/security/restrictions.ts` (pure): `transferRestrictions(report)` → one row per kind (`sell`, `blacklist`,
  `whitelist`, `limits`, `cooldown`, `tradingSwitch`, `pause`) with its evidence and a state: `observed` (the trade
  test was refused), `possible` (a function or an outside "yes"), `not-found` or `not-checked`. Never a pass.
- Evidence classes: trade test = simulated; functions in Sourcify-verified source = verified (with who may call them);
  functions found by selector in compiled code = heuristic; GoPlus fields (`is_whitelisted`, `transfer_pausable`,
  `trading_cooldown`, `is_anti_whale`, `anti_whale_modifiable`, `cannot_sell_all`, `cannot_buy`, plus honeypot and
  blacklist) = external, parsed into the optional `ExternalFacts.restrictions` (older saved answers lack it).
- New owner power `whitelist` (bytecode signatures + source name rule, severity medium); the trading switch is split
  from `pause` by function name. The card `RestrictionsCard` sits under the trade test. No extra network reads.
- Current max-transaction and max-wallet values (2026-12-07): `limit-values.ts` reads well-known public getters
  (`_maxTxAmount`, `maxWalletSize`…) when their selector is in the code; shown under the limits row (heuristic: the
  meaning comes from the name). Cooldown values and limits kept in private storage are still not read.

## 12zk. Risky contacts on the Activity tab (F-049, 2026-12-04)

- `lib/activity/risky.ts` (pure): `contactsToCheck(owner, transfers)` (counterparties and token contracts, unique,
  max 500) and `riskyContacts(owner, transfers, flagged)` → `RiskyContact[]` of kind `sent-to` (the wallet paid a
  listed address), `token` (a listed token contract) or `received-from`, per network, with count and newest transfer.
- The Activity page (`app/[locale]/address/[address]/activity/page.tsx`) calls `addressFlags` (§ wallet-safety lists:
  ScamSniffer addresses + CRYPY's drainer contracts, in memory, no network) on the first page of transfers and renders
  `RiskyContacts` above the list. Heuristic label; no match is stated as "not on the lists we check", never "safe".
- Not covered: unverified or very new contracts among contacts (needs per-contact reads; approvals already rate
  spenders this way) and exploited-protocol lists (no free list with checked addresses).

## 12zj. Transaction explainer part 2: protocol names and batch calls (F-034, F-033, 2026-12-04)

- **Protocol registry (`config/protocols.ts`):** per network, address → `{ protocol, name, category }` with category
  `dex | aggregator | bridge | lending | nft-market | batch`, plus how a contract is read (`lending`: `aave-v3`,
  `aave-v3-gateway`, `compound-v3`, `venus`; `underlying` for Compound v3 base tokens and Venus markets; `seaport`;
  `multisend`). Exchanges and aggregators already in `known-contracts.ts` are named from there (one list per fact).
  Every address was checked on its network on 2026-12-04 (code present; `ADDRESSES_PROVIDER()`, `baseToken()`,
  `underlying()` from the Venus Comptroller's `getAllMarkets()`, Stargate `token()`, Seaport `name()`; names from
  Sourcify). Unlisted contracts are never named.
- **Events (`server/chains/evm/tx-logs.ts`):** new `TxProtocolEvent` types `lending` (Aave v3 Supply / Withdraw /
  Borrow / Repay; Compound v3 Supply / Withdraw / SupplyCollateral / WithdrawCollateral, with `account` = whose
  position and `actor` = who paid or received) and `nft-order` (Seaport `OrderFulfilled`: offerer, recipient, offer
  and consideration items, max 50 per side). Emitters are checked against the registry before use.
- **Named actions (`lib/tx/protocol.ts`, pure):** `namedActions(tx, input, nativeSymbol)` → `NamedAction[]`, run by
  `interpret()` (new field `Interpretation.named`; logs it explains leave the "unexplained" list). Order: Seaport
  trades (buyer/seller from the order's sides; price = the payments in the order, fees included), lending events
  (sender's own position, or through the listed Aave ETH gateway, where the coin is shown), Venus (call selector to a
  listed market + the matching token movement), other NFT markets (listed market called + NFT and payment movements),
  bridges (listed bridge called + assets left; destination not claimed), swaps (aggregator called → its name; else a
  factory-verified pool's exchange; else the listed router's app). Evidence `event` (app's own event / verified pool)
  or `contract` (listed contract + real movements). Compound v3 base-token events are ambiguous by design and are
  shown as "put into" / "took out of".
- **Batch decoder (`server/chains/evm/tx-batch.ts`, pure):** `decodeBatch(chain, to, input)` → `TxBatch | null` from
  the full call data (new optional `TxDetails.batch`): Multicall3 (`aggregate`, `tryAggregate`, block variants,
  `aggregate3`, `aggregate3Value`), `multicall(bytes[])` and its deadline / previous-blockhash variants (target = the
  called contract), Universal Router `execute` (command byte & 0x3f, 0x80 = may fail; names only for listed Universal
  Routers: the shared 0x00–0x0e set, then the v1 or v4 set for Uniswap's; inputs read for swaps, Permit2, sweep,
  transfer, pay-portion, wrap/unwrap and balance check), Safe `execTransaction` (MultiSend packed lists unpacked;
  otherwise one call). Inner calls use the known-function decoder; risks: approvals, unlimited approvals,
  setApprovalForAll, permit, Permit2, ownership changes (also inside nested multicalls) and delegate calls to
  contracts other than a listed MultiSend. At most 50 calls are listed (the total is kept).
- **Verified ABI fallback (`server/chains/evm/tx.ts`):** inner calls still unknown are matched by selector against the
  target's Sourcify ABI (`server/contracts/abi.ts`, free, cached 1 h) for at most 4 targets per transaction, in
  parallel with round 2 and within the optional 2.5 s limit; only the function's name and signature are shown.
- **UI (`components/entity/tx-explain.tsx`):** "Apps in this transaction" (each named action with its evidence chip)
  and "N calls inside this transaction" (target, function or command, plain explanation, value, "may fail" and risk
  chips, a warning line when any call changes permissions). The headline uses the first named action
  (`entity.tx.story.named.*`); batch texts are `entity.tx.story.batch.*`, in en, es, pt-BR, ru, tr, vi, zh-CN.
- **Tests:** `tests/unit/tx-explainer.test.ts` on real mainnet fixtures in `tests/fixtures/tx/` (saved with
  `scripts/tx-fixture.mjs <chain> <hash> <name>`): Uniswap v3 (SwapRouter02 multicall), Universal Router ETH swap,
  1inch v6 swap, Aave v3 supply and ETH gateway deposit, three Seaport trades, a Multicall3 `aggregate3Value` batch
  and a Safe MultiSend; e2e in `tests/e2e/tx.spec.ts` (Aave supply headline, Safe multi-send calls).

## 12zz. Token Creator and Token Lock (branch `token-creator`, 2026-12-05/06; not deployed)

- **Contracts** (`contracts/token-creator/`, Foundry, solc 0.8.39): fixed templates (standard and tax token, no hidden
  mint, blacklist, pause or tax switch), the factories that deploy them, and the Token/LP Lock. A shared fee base sends
  the exact fee to the treasury in the same transaction; an EIP-712 Pro pass can lower it; a guardian can pause new
  creations; fee changes wait 48 hours (timelock); `ABSOLUTE_MAX_FEE` is 1 coin. Deploy script:
  `script/DeployCrypyFactories.s.sol` (per-chain fees, Safe owner check on mainnets, chains whose fees aren't approved
  are refused). Launch steps: `MAINNET-LAUNCH.md`.
- **Config** (`config/token-creator.ts`): deployments per network (empty until the owner deploys), fees for display,
  test networks (`TOKEN_CREATOR_TESTNETS=on` only), `tcChainVisible`: Base and Arbitrum stay hidden until a factory or
  lock address is set; Polygon is blocked by the 1-coin fee cap.
- **Server** (`server/token-creator/`): `networks.ts` (mainnets through the provider rotation; testnets through their
  public RPCs, never reaching other tools), `factories.ts` (fee, pause, pass support; 60 s), `reader.ts` (TokenCreated
  events from CRYPY's factories only, never a browser's word), `store.ts`, `verify.ts` (Sourcify always; explorers only
  when enabled), `facts.ts`, `made-with.ts` (scanner line only when the event and the template's code both match),
  `transparency.ts` (Sourcify ticks; no tick without Sourcify's answer), `pass.ts` (server-signed Pro pass, key held by
  the server only), `worker.ts` (one round a minute in the worker).
- **Pages:** `/token-creator` (landing, `new`, `done`, `mine`, `guide`) and `/token-lock` (landing, `new`, `mine`,
  `[chain]`), with APIs under `/api/v1/token-creator/*` and `/api/v1/token-lock/*`. The wallet signs every creation
  and lock itself; the site never sends a transaction. After creating, `lib/token-creator/onchain.ts` lists the
  exchanges per network (v2 pools can be locked; v3/v4 shown as not lockable; tax tokens only on exchanges that handle
  them).

- **Add Liquidity (TC-3 part 1, 2026-12-07):** `lib/liquidity/v2.ts` (pure v2 math: quote, minimums, first-deposit
  LP, share, BigInt prices, locale-aware amount parsing); `DexOption.router` and `liquidityDexes()` /
  `STABLE_PAIR_COINS` in `lib/token-creator/onchain.ts`; `wallets/evm/add-liquidity.ts` (reviewed builders +
  asserts) and `add-liquidity-runner.ts` (state read in one multicall, preview, approve → test → send);
  `modules/tools/add-liquidity/panel.tsx` (lazy, used by the result page and `/tools/add-liquidity`). Fork tests:
  `pnpm test:fork` (`vitest.fork.config.ts`, `tests/fork/`), anvil on ports 8611/8612.
- **Liquidity Manager (TC-3 part 2, 2026-12-07):** `/tools/add-liquidity` has three tabs (`?tab=add|remove|pools`,
  plus `chain`, `token`, `dex`, `pair`): one tool, one route, one set of network rules.
  - Remove: `withdrawal()` in `lib/liquidity/v2.ts`; `wallets/evm/remove-liquidity.ts` (reviewed builders + asserts:
    exact LP approval, `removeLiquidity`, `removeLiquidityETH`, or `removeLiquidityETHSupportingFeeOnTransferTokens`);
    `remove-liquidity-runner.ts` (pool, LP balance, allowance and the wallet's locked LP, preview, approve → test → send);
    `modules/tools/add-liquidity/remove-panel.tsx`. The pool choice is shared with Add (`pool-picker.tsx`).
  - My pools: `server/liquidity/positions.ts` + `GET /api/v1/liquidity/positions`. No index: tokens the address
    created with CRYPY (at most 10) plus one looked-up token or LP address; pools by CREATE2, then multicalls.
- **Token Creator and Lock launch polish (2026-12-07):**
  - Share cards (F-237 `lib/share/card-image.tsx`): `createdTokenCardText` / `lockCardText` in `lib/share/card-text.ts`,
    served by `GET /api/v1/token-creator/card?chain&tx` and `GET /api/v1/token-lock/card?chain&id` (PNG, 5-minute
    cache, `sharedCacheLimiter`). The result page and the lock page use them as `og:image` / `twitter:image`.
  - One launch switch (`tcToolStatus`, a main-network address in `tokenCreatorDeployments`) drives: the tools' status,
    their landings' indexing and sitemap entries (`toolMetadata`: tools with status "testnet" are noindex), the
    beginner guide's indexing, and the prepared Learn guides (`launchGuides` in `content/learn/slugs.ts`, merged into
    `guideMetas` and the texts). `LearnGuideMeta.alsoTools` lists a guide on more tool pages.
  - Structured data: `WebApplication` of the Token Creator and Token Lock carries their fees as `offers` (from
    `TOKEN_CREATOR_FEES`); other tools stay `isAccessibleForFree`.

## 12zza. Next features (branch `next-features`, 2026-12-07; local, not deployed)

- **Portfolio extra networks (2026-12-11: every plan reads every network since 2026-12-11; `extraChains` keeps the code for fewer):** `portfolioChains(limits, extra)` (lib/plans/plans.ts) → the portfolio service's
  `scope()`; `GET /api/v1/address/{address}/portfolio?extra=base,polygon` reads only as many as the plan's `extraChains`. The choice lives in
  localStorage `crypy.portfolioExtraChain` (read through `useSyncExternalStore`).
- **Safe transactions (Pro):** `server/safe/tx-service.ts` reads Safe's Transaction Service (checksummed address,
  2-minute cache, daily budget 150 / 2,000 with `SAFE_API_KEY`, pause when its own remaining count is low);
  `lib/safe/transactions.ts` checks every field; `SafeTransactions` inside `SafeCards`, locked for other plans.
- **Replaced or dropped (F-031):** a pending read saves sender and nonce (saved kind `pending-tx`, 7 days); a later
  "not found" reads the sender's nonce (adapter `getNonce`) → `vanishedVerdict` (`lib/tx/vanished.ts`).
- **Vesting calculator (X-06):** `modules/tools/vesting-calculator/vesting.ts`, exact decimals, browser only; the
  straight-line rule matches CrypyLock's gradual unlock.
- **Pool lookup (F-104):** `lib/pools/v2-exchanges.ts` reads the Token Creator's `DEXES` (v2 entries only);
  `server/chains/evm/v2-pairs.ts` computes each CREATE2 pool address and reads tokens + pools in one multicall (a pool
  counts only when `token0` matches); `server/pool-lookup/service.ts` (1-minute cache) → `GET /api/v1/pool-lookup`.
- **Browser notifications (F-225):** `push_subscriptions` (migration 0016); `server/push/webpush.ts` (RFC 8291
  aes128gcm + RFC 8292 VAPID with node:crypto), `store.ts` (max 10 browsers, endpoint allowlist from
  `lib/push/endpoint.ts`), `deliver.ts` (`pushToUser`). `deliverQueued` sends to browsers and Telegram; an alert is
  sent when one channel took it. APIs: `POST/DELETE /api/v1/alerts/push`, `POST /api/v1/alerts/push/test`.
  `public/push-sw.js` is registered only on "Turn on"; it shows notifications and opens same-site paths only.
  Keys: `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (`node scripts/vapid-keys.mjs`); without them the option is hidden.

## 12zzb. Approved gaps, round 2 (branch `next-features`, 2026-12-07; local, not deployed)

- **Contract age** (`server/chains/evm/contract-age.ts`): creation block by halving the range with eth_getCode on
  `oldStateClient` (25–30 reads), then the block's time; memo cache, a week when found, 10 minutes when unknown. Used
  by approvals (`MAX_AGE_CHECKS` 3 spenders without a GoPlus date, in parallel with Sourcify), contact contracts and
  the deployer card's age line (`deployer-age`, heuristic note under 7 days, `deployer-new`).
- **Contact contracts** (F-049 follow-up): `lib/activity/contact-contracts.ts` (pure: `contactCandidates`,
  `contactFindings`, `NEW_CONTACT_DAYS` 30, `MAX_CONTACT_CONTRACTS` 5) → adapter `getContactContracts`
  (`server/chains/evm/contact-contracts.ts`: account types, known-factory pools skipped by `factory()`, Sourcify,
  age for unpublished ones) → `cachedContactContracts` (1 day) → `ContactContracts` card streamed on the Activity tab.
- **Bridge destinations**: `tx-logs.ts` decodes `bridge-deposit` events (Across `FundsDeposited`, OP Stack
  `ETHBridgeInitiated` / `ERC20BridgeInitiated`); `config/protocols.ts` marks `bridgeEvents` and single
  `destination`s; `lib/tx/protocol.ts` adds `NamedAction.bridge` (chain, chain id, recipient, source) only for an
  event the called, listed bridge emitted for the sender.
- **Alert language**: `users.locale` (migration 0017) saved by `server/alerts/locale.ts` from the Watchlist page's
  requests (Referer path). `lib/alerts/texts.ts` (`alertTexts`, `englishAlerts`) and `server/alerts/texts.ts`
  (`textsFor`, English fallback) give each watcher's texts to `lib/alerts/build.ts`; `format.ts`, `deliver.ts`, the
  test routes and `telegram/bot.ts` (`telegramLocale` for unlinked chats) use the same. Texts live in
  `alertMessages` of each messages file.

## 12zzc. Roadmap batches 2A and 2B (branch `next-features`, 2026-12-07; local, not deployed)

- **Approval notes** (X-15, F-158): `approvalNoteKey` in `components/entity/approvals-shared.ts` (Permit2 itself,
  allowances under Permit2, NFT "all") → note under the spender in `approvals-view.tsx`.
- **Timelock inspector** (F-174): `lib/timelock/types.ts` (pure: event topics, `parseTimelockLogs`,
  `operationStatus`, `SENSITIVE_SELECTORS`, `MAX_OPERATIONS` 20) → `server/chains/evm/timelock.ts` (`getEvmTimelock`:
  detect by multicall, up to `MAX_STEPS` 5 ranges of 10,000 blocks newest first, each tried on every non-Alchemy
  provider with `clientFor`, stop at the first range none serves; states by multicall) → adapter `getTimelock` →
  `cachedTimelock` (10 minutes) → `TimelockCards` on the address page.
- **Contract code facts** (F-073): `server/contracts/code.ts` (`contractCodeFacts`) behind
  `/api/v1/contract/code` (rate-limited, outcomes counted under `contract-abi`); used by the Bytecode Comparer.
- **Balances CSV** (F-235): `lib/portfolio/holdings-csv.ts` + `components/entity/holdings-export.tsx`, gated by
  `plan.limits.richExports` (else `ProLockedLink`).
- **Address predictor** (X-04): `modules/tools/address-predictor/` (viem `getContractAddress`), own route.
- **Browser-only stores**: `components/recent/tool-prefs.ts` (`crypy.tools`: favourites and recent tools),
  `lib/portfolio/backup.ts` (file kind `crypy-portfolio`), `lib/portfolio/manual.ts` (`crypy.portfolio.manual`).
- **QR reader** (F-213): `lib/search/qr-address.ts` (pure) + `components/search/qr-scanner.tsx` (BarcodeDetector,
  next/dynamic from `universal-search.tsx`).

## 12zzd. Phase 3 data features (branch `next-features`, 2026-12-07; local, not deployed)

- **Daily closing prices** (foundation A): tables `daily_prices` (chain, token or `native`, day, usd or null,
  source, block) and `day_blocks` (chain, day, last block), migration `0018_daily_prices` (two new tables, applied on
  connect like the others). `server/services/daily-prices.ts` (`dailyPrices`, `dayCloseBlock`, at most `maxReads` new
  days per call, the rest `pending`) → adapter `getDayCloseBlock` / `getPricesAtBlock`
  (`server/chains/evm/daily-prices.ts`, the live price method at an old block on `oldStateClient`). Shared by
  everyone; prices are always read with decimals from the chain, never with decimals a visitor sent.
- **Portfolio history** (F-095) and **realized profit and loss** (F-097): `POST /api/v1/address/{address}/history`
  and `/realized` → `server/services/portfolio-history.ts` / `realized-pnl.ts` (15-minute in-memory caches, run on
  `runHeavy("portfolio")`). Same-origin only, zod-checked bodies, `planChains` for the network, the plan's
  `portfolioHistoryDays` / `realizedPnlDays` checked on the server (`locked` otherwise). `archiveLimiter`: 60 a
  minute and 2,000 a day per visitor. Wallet addresses are never saved.
- **CSV buy prices** (F-102, F-240): `lib/portfolio/buy-import.ts`, browser only (the file never leaves the
  browser): 1 MB, 5,000 rows, 50 assets; files that look like they hold a recovery phrase or name a private key are
  refused.
- **Large transfers** (F-125) and their alert (F-126): `server/chains/evm/large-transfers.ts` → `cachedLargeTransfers`
  → `LargeTransfersCard` (Market tab, rows and pages by plan); the alert is Pro only, checked when saving
  (`server/services/watchlist.ts`) and again by the checker each round (`largeAllowed`).
- **Uniswap v4** (F-105): `server/chains/evm/uniswap-v4.ts` (deployments, pool ids, ABIs), `v4-prices.ts` (round 3 of
  the price engine for tokens still unpriced; hook-free standard pools only; depth from V4Quoter probes in small
  batches), `v4-pools.ts` (a token's pools) → `cachedV4Pools` (10 minutes) → `V4PoolsCard`. Pools with hooks are
  labelled and never priced. Plan limit `v4Pools`.

## 12zze. Wallet Statement (branch `wallet-statement`, 2026-12-10)

One wallet, one coin or token, whole closed UTC days. `lib/statement/compute.ts` (pure, shared with the later browser
mode) adds up the rows and compares them with the closing balance read from the chain; what doesn't add up is shown, never
hidden. The adapter's `getStatementData` reads everything: movements from Alchemy's transfer index (coins moved by
contracts included), balances at both ends from an old-state node, fees from receipts or, for busy wallets, Ankr's list
(1,000 transactions a call). The wallet's own transaction count proves that no sent transaction is missing: what is left
over is found by halving the range over past counts (at most 50 a statement). Classic wrapped coins (WETH, WBNB) have no
transfer event for wrapping, so those rows come from the coin sent to or received from the contract. A new network is added
to `STATEMENT_CHAINS` only after the live test passes there; L2s need receipts for fees (L1 data fee).

- **Jobs** (`server/wallet-statement/jobs.ts`): POST `/api/v1/wallet-statements` starts one, GET `/{id}` follows it, DELETE
  cancels it. Two run at once, ten wait, one per person. Results live in memory only, for 24 hours (a restart drops them);
  the random id is the only key to a result. The wallet address is never logged or saved.
- **Limits** (`lib/plans/plans.ts`): visitor 2 a day, free account 5, Pro 20; 31 or 366 days; 50, 200 or 10,000 rows shown.
  Totals and the check always cover the whole period. A statement that wasn't made gives its use back, once. All
  statements together may use at most 10% of the day's Alchemy units (`ALCHEMY_STATEMENT_SHARE`).
- **Single statement** (product `statement`, $2.99): a credit on `users.statement_credits`, spent only when a statement was
  really made. `statement_passes` then keeps a SHA-256 fingerprint for 24 hours so the same one can be made again free.
- **Page** (`modules/tools/wallet-statement/`): form, progress and result. `lib/statement/view.ts` is what the server sends;
  `present.ts` and `check-text.ts` word it, so the page and the PDF always say the same.
- **Files** are made in the browser and load only when asked for. `pdf-writer.ts` is our own small writer (no dependency):
  it embeds `public/fonts/geist-regular.ttf` (OFL) and uses the reader's own Chinese font for Chinese text.
- **Pause switch** (`server/switches.ts`, admin dashboard): stops new statements without a deployment.
- **Times** (`lib/statement/clock.ts`): the period is whole UTC days, so two people get the same statement; every time shown
  is in the reader's own zone, with the offset named (two when the clocks changed). JSON stays UTC only.
- **Link in the PDF:** a QR code with `#chain=…&wallet=…`, which fills in the form. It is a fragment on purpose: a browser
  never sends it to a server, so the wallet stays out of every log.
- **Fees on token statements** come from receipts. A receipt the free nodes no longer have is asked from the old-state
  node; if nobody has it, the fee is "unknown", never zero.
- **Kept for statements:** 10% of Alchemy's day and 5% of Ankr's can't be used by anything else (`budgetExhausted`). On
  2026-12-10 the other pages had used both up by 20:45 UTC and no statement could be made.
- **When Alchemy doesn't answer:** each page of its transfer index is asked up to three times (`withRetries`); then a token's
  transfers come from Ankr's free index (`ankrTokenRows`) and old balances from free nodes that keep them. The balance
  check is the same, so a gap would show. Coins (BNB, ETH) and the wrapped coin have no such backup: only Alchemy lists
  coins moved by contracts. `problemOf` tells the person why; the dashboard keeps the technical reason.
- **Plan card** (`wallet-statement/plan-card.tsx`): what the person's plan gives, a free sign-in and Pro, all from `LIMITS`;
  Pro sees only its own use. When the day is used up, the next steps replace the Create button; the server still decides.

## 13. Performance budget

Rules added in M9 (accessibility and speed):

- **No layout shift:** content that arrives after the page (live data, browser-only values) gets its space up front:
  loading placeholders for streamed sections are at least one screen tall (`min-h-[100svh]`), the home gas line has a
  reserved height per breakpoint, and browser-only text (local time) renders an invisible same-length placeholder.
- **Formatters:** use `numberFormat()` / `decimalSeparator()` from `lib/format/intl.ts` in anything that runs per
  item; never `new Intl.NumberFormat` in a loop.
- **Accessibility:** `tests/e2e/a11y.spec.ts` runs axe (WCAG 2.2 AA + best practices) on the main pages in both
  themes and fails on any violation. Text boxes without their own outline get a `focus-within` ring on their frame;
  sideways-scrolling regions are focusable (`tabIndex={0}`, `role="group"`, labelled). Light-theme severity colours
  are dark enough for 4.5:1 on their own 14–15% tints.

Checked automatically in `tests/e2e/foundation.spec.ts` on `/en`, `/en/tools`, a tool page and settings:

- JavaScript ≤ 650 KB uncompressed per page (M2.5: home ≈ 510 KB uncompressed / 157 KB gzipped, heaviest tool page ≈ 580 KB / 178 KB; most of it is the React/Next.js runtime. An earlier "≈ 120 KB gzipped" M1 figure was a measuring error).
- CSS ≤ 82 KB uncompressed, one shared cached file (M1: ≈ 9 KB gzipped; M4: 62 KB raw ≈ 11 KB gzipped; raised from 60 KB at M4, to 80 KB at M7 and to 82 KB on 2026-11-25).
  Rules: no new always-loaded client library without a measured reason; wallet SDKs load only when the user opens the connect dialog (verified by `tests/e2e/wallet.spec.ts`); charts and heavy widgets are lazy-loaded.
