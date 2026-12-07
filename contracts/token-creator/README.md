# CRYPY Token Creator and Token/LP Lock — smart contracts

Contracts for CRYPY's Token Creator — two token templates (Standard and Tax) and one factory per
template — and the Token and LP Lock (roadmap C4), all sharing one fee base, so they can be audited in
one round. Built with Foundry on OpenZeppelin Contracts.

**Status: built and tested locally only.** Nothing has been deployed to any chain, testnet included.
Not audited yet.

## Pinned versions

| Item | Version |
|---|---|
| Solidity | 0.8.39 (exact pragma) |
| EVM version | `cancun` (supported by BNB Smart Chain and Ethereum) |
| Optimizer | on, 200 runs, `via_ir = false`, `bytecode_hash = "ipfs"` |
| OpenZeppelin Contracts | v5.7.0 (git submodule, commit `cab19933c33c2ad1d4c7a84864a3601dddfd16f3`) |
| forge-std | v1.17.0 (git submodule, commit `f3dae6e6ee381f25eb6a246f7da9b85c91a68219`) |
| Foundry used for the results below | forge 1.10.1 (`7c15a1d`) |

All settings are in [foundry.toml](foundry.toml).

## Build and test

Install [Foundry](https://getfoundry.sh), then from this folder:

```bash
git submodule update --init --recursive   # first time only (run from the repository root)
forge build --sizes                        # build and show contract sizes
forge test                                 # unit, fuzz and invariant tests
FOUNDRY_PROFILE=deep forge test            # longer fuzz (20,000 runs) and invariant runs
forge coverage --no-match-coverage "(test|script)/"
forge test --match-path "test/gas/*" -vv   # gas per template
forge fmt --check src test script
```

## Layout

| Path | What it is |
|---|---|
| `src/tokens/CrypyTokenBase.sol` | Shared base: ERC20 + ERC20Permit + ERC20Burnable + Ownable2Step, capped mint, decimals, supply rules |
| `src/tokens/CrypyStandardToken.sol` | Standard template (the base, nothing added) |
| `src/tokens/CrypyTaxToken.sol` | Tax template: taxes, tax wallets, pools, limits, cooldown, trading start, exempt list, rescue |
| `src/fees/CrypyFeeBase.sol` | Shared fee base (factories and lock): exact fee, treasury, Pro pass (EIP-712), guardian pause, daily limit |
| `src/factory/CrypyFactoryBase.sol` | Factory base: template code store and CREATE2 deploy, `TokenCreated` event |
| `src/factory/CrypyStandardTokenFactory.sol` | Factory for the Standard template |
| `src/factory/CrypyTaxTokenFactory.sol` | Factory for the Tax template |
| `src/libraries/CrypyNameRules.sol` | Name and symbol checks used by both factories |
| `src/lock/CrypyLock.sol` | Token and LP Lock: time locks and linear vesting for any ERC-20 |
| `script/DeployCrypyFactories.s.sol` | Deploy script (timelock, both factories, lock). **Not run.** |
| `test/` | `unit/`, `fuzz/`, `invariant/`, `gas/`, shared `utils/Fixtures.sol` |

## Design summary

### Token rules (both templates)

| Setting | Rule in the contract |
|---|---|
| Name | 1–40 characters: letters, digits, single spaces and `. , - _ & ( ) ! ' + :`; no leading/trailing space; ASCII only (no look-alike Unicode). Checked by the factory. |
| Symbol | 1–11 characters, `A–Z` and `0–9` only. Checked by the factory. |
| Decimals | 6–18 (the page defaults to 18). |
| Supply | 1 to 10^15 whole tokens, minted to `recipient` (never the zero address). |
| Owner | The creator, or none. With no owner the token is born renounced. Handover is two-step (`transferOwnership` + `acceptOwnership`). Through the factory the owner can only be the caller or nobody. |
| Mint | Off (fixed supply) or capped: the cap is set at deploy, above the supply and at most 2x the supply, never raised. The cap counts every token ever minted, so burnt tokens can not be minted again. Mint needs an owner and ends forever on renounce. |
| Burn | On or off at deploy (immutable). Holders burn only their own tokens, or tokens they are approved to spend. |
| Permit | EIP-2612, OpenZeppelin code. |
| Upgrades | None. No proxy, no delegatecall. |

### Tax template extras

| Setting | Hard limit |
|---|---|
| Buy tax / sell tax | 0–10% each (basis points, max 1000) |
| Transfer tax | 0–5% (max 500) |
| Tax wallets | 0–3 wallets, shares sum to exactly 100%; at least one wallet while any tax is above 0; never the zero address or the token. Can be changed (every change emits `TaxWalletsUpdated`). |
| Pools | At most 5. A transfer **to** a pool is a sell, **from** a pool is a buy, anything else is a wallet send. |
| Max transaction | Applies to buys and sells. At least 0.5% of the starting supply; 0 = no limit. |
| Max wallet | Checked on buys. At least 1% of the starting supply; 0 = no limit. |
| Cooldown | 0–60 s between a wallet's buys/sells. |
| Trading start | Closed until the owner opens it once (`openTrading`); opens by itself 30 days after deploy; can never close. Renouncing opens it if still closed. With no owner it is open from birth. While closed, only transfers with an exempt side work (so the owner can add liquidity). |
| Exempt list | At most 10 (the owner is added automatically). Exempt wallets pay no tax and skip limits. A pool can never be exempt. |
| Rescue | Owner can return OTHER tokens and forced BNB/ETH; never the token itself. The token has no `receive` function, so plain coin sends fail. |

**One-way rule (stricter than the plan asked; approved by the owner 2026-12-05).** From deploy on — not only after trading opens —
every setting can only move in buyers' favour: taxes only go down, max transaction and max wallet
only go up (or are removed), the cooldown only gets shorter (or is removed). A removed feature can
never come back. After trading opens the pool and exempt lists can only grow (removals would let the
owner put limits or a different tax on someone). Renouncing freezes everything.

**Tax handling.** Tax is computed as `amount * bps / 10000`, split by share, and the **last wallet gets
the remainder**, so the tax wallets plus the receiver always get exactly the amount sent. Tax is sent
straight to the tax wallets inside the same transfer; the token never holds tax and never calls a DEX
router, so a sale can not fail because of a swap.

**Selling can not be blocked by the token.** Once trading is open, any holder can sell up to the
max-transaction amount after their cooldown (at most 60 s). Max wallet is checked on buys only, so a
pool the owner forgot to mark is just a wallet send (transfer tax, no limits) — never a trap.

Not in the code, on purpose: blacklist, pause after launch, tax increase, uncapped or hidden mint,
whitelist-only trading, balance changes, proxy/upgrade.

### Factories and fee base

* `createToken(params[, config], salt, pass)` is `payable` and `nonReentrant`. It checks name and
  symbol, requires `params.owner` to be the caller or `address(0)`, works out the fee (standard fee
  or a Pro pass fee), **requires `msg.value == fee` exactly**, deploys a full copy of the template with
  CREATE2, emits `TokenCreated(token, creator, template, chainId, feePaid, passUsed)` and then sends
  the fee straight to the treasury. If that send fails, everything reverts.
* The CREATE2 salt is `keccak256(abi.encode(creator, salt))`, so nobody can front-run a creator's
  address. `predictAddress(...)` returns the address in advance.
* The factory keeps no balance (no `receive`), no list of tokens, and no role on any token: it is
  not the owner, not pending owner, not exempt, and holds no tokens (tested).
* **Fee settings.** `ABSOLUTE_MAX_FEE = 1 ether` (1 BNB or 1 ETH) is a constant; each factory also
  has its own `maxFee`, fixed at deploy and at most that constant. `setFee`, `setTreasury` and
  `setGuardian` are `onlyOwner`; the owner will be a `TimelockController` with a 48-hour delay whose
  only proposer and executor is the CRYPY Safe. Renouncing the factory is disabled.
* **Guardian (the Safe) acts at once** — the plan's "Safe can stop new creations at once / replace the
  signer at once": `setCreationPaused` (new creations only; existing tokens are never affected),
  `setPassSigner` and `setDailyLimit` (owner decision: 20 tokens a day per chain for the first 2 weeks;
  the limit is per factory, 0 = none).
* **Pro discount pass**: EIP-712 `DiscountPass(address wallet,uint256 fee,uint256 nonce,uint256 expiry)`;
  the domain binds chain id and factory address. Rules: signer must be the current `passSigner`;
  `wallet` must be `msg.sender`; `fee` at most the current fee; expiry not passed and at most 10 minutes
  ahead; nonce single use (nonces are per factory, not per wallet, so the server must use random
  256-bit nonces). Replacing the signer kills all its open passes at once. The worst case of a stolen
  signer key is free tokens, never lost funds.
* **Why a code store.** The Tax template's creation code (about 20 KB) plus the factory would exceed
  the 24 KB contract limit, so each factory's constructor writes the template's creation code once into
  a code-only contract (`tokenCode`, SSTORE2 layout: a `0x00` STOP byte + the exact
  `type(Token).creationCode`). Tokens are then deployed with CREATE2 from those bytes plus the
  ABI-encoded constructor arguments — exactly the same init code as `new Token(...)`, so explorers and
  Sourcify verify every token against the same source. A test checks the stored bytes equal the
  compiled creation code. `tokenCode` is immutable.

### Token and LP Lock (`CrypyLock`)

* Locks any ERC-20, including Uniswap v2 / PancakeSwap v2 LP tokens (they are ERC-20). One contract
  holds all locks; accounting is per token, so one token can never touch another token's balance.
* Two shapes: a **time lock** (`startTime == endTime`: everything unlocks at that time) or **linear
  vesting** (nothing until `startTime`, then evenly until `endTime`, rounding down). `startTime` can not
  be in the past, `endTime` must be in the future, and unlock times fit in `uint48`.
* **Nobody can withdraw before unlock.** Only the lock owner can withdraw, and only what has unlocked.
  The contract's owner (timelock) and guardian (Safe) only control the creation fee: there is no
  function for them, or anyone, to move locked tokens, and no rescue function.
* The lock owner can only `extendLock` (both start and end may only move later, so no part of the lock
  can ever unlock sooner) or `transferLock` to another wallet. A lock can be extended after it unlocked
  (re-lock). After an extension, tokens already withdrawn are never asked back; the next withdrawal
  waits until the new schedule passes the amount already taken.
* **Fee-on-transfer tokens:** the lock records the balance increase it actually received (a CRYPY Tax
  token whose exempt list does not include the lock pays its transfer tax on the way in, too).
* **Readable on-chain:** `getLock(id)`, `lockCount()`, `locksByToken(token, offset, limit)` (oldest
  first, closed locks kept as history), `locksByOwner(owner, offset, limit)`, `unlockedAmount(id)`,
  `withdrawable(id)`, `totalLocked(token)`, plus `LockCreated`, `LockExtended`, `LockTransferred` and
  `Withdrawn` events.
* **Fee:** optional fee in the native coin through the same `CrypyFeeBase` as the factories (exact fee,
  48-hour timelock owner, guardian, Pro pass, `ABSOLUTE_MAX_FEE`). Pausing stops new locks only;
  withdrawals, extensions and transfers can never be paused. No daily limit is set for the lock.
* Not upgradeable; every state-changing function is `nonReentrant` (tested with a token that re-enters).
* **Out of scope for now:** Uniswap v3 / PancakeSwap v3 LP positions (NFTs, ERC-721), native coins,
  and rebasing / elastic-supply tokens (a negative rebase could leave the last lock of that token
  short). Tokens sent to the lock directly (not through `createLock`) are not tracked and stay there.

### Contract sizes (forge build --sizes)

| Contract | Runtime (B) | Init code (B) |
|---|---|---|
| CrypyStandardToken | 5,207 | 7,988 |
| CrypyTaxToken | 12,479 | 20,026 |
| CrypyStandardTokenFactory | 7,849 | 17,845 |
| CrypyTaxTokenFactory | 8,453 | 30,487 |
| CrypyLock | 10,305 | 11,889 |

All under the 24,576-byte runtime limit and the 49,152-byte init code limit.

## Test results (run 2026-12-05, forge 1.10.1)

`forge test`: **193 tests passed, 0 failed** in 14 suites (2026-12-06: +2 deploy-script tests for the TC-2 fee gate).

| Suite | Tests |
|---|---|
| `unit/CrypyStandardToken.t.sol` | 27 |
| `unit/CrypyTaxToken.t.sol` | 57 |
| `unit/CrypyFactories.t.sol` | 44 (includes the 48-hour timelock flow) |
| `unit/CrypyNameRules.t.sol` | 6 (2 fuzz) |
| `unit/CrypyLock.t.sol` | 32 |
| `unit/DeployScript.t.sol` | 7 (script run inside the local test EVM only) |
| `fuzz/CrypyFuzz.t.sol` | 9 fuzz tests × 1,000 runs |
| `fuzz/CrypyLockFuzz.t.sol` | 5 fuzz tests × 1,000 runs |
| `invariant/CrypyTaxTokenInvariant.t.sol` | 6 invariants, 256 runs × depth 64 |
| `invariant/CrypyStandardTokenInvariant.t.sol` | 3 invariants, 256 runs × depth 64 |
| `invariant/CrypyFactoryInvariant.t.sol` | 4 invariants, 256 runs × depth 64 |
| `invariant/CrypyLockInvariant.t.sol` | 5 invariants, 256 runs × depth 64 |
| `gas/CrypyGas.t.sol`, `gas/CrypyLockGas.t.sol` | 1 + 1 |

Invariants proved under random call sequences: total supply never above the cap; sum of balances
equals total supply; tax wallets + receiver always equal the amount sent; a holder can always sell the
max-transaction amount; no setting tightens after launch (taxes, limits, cooldown, pool/exempt
removals, trading stays open); the token never holds tax; factories never hold coins; every fee reaches
the treasury; fees never exceed the hard max; factories never own or hold created tokens. Lock: the
held balance of every token always covers all its open locks (and `totalLocked` equals the sum); no lock
ever paid out more than its ORIGINAL schedule allowed at that time (extensions only delay); only lock
owners withdraw; every lock is listed under exactly its current owner and its token; no coins held.

Coverage (`forge coverage --no-match-coverage "(test|script)/"`): **100% lines (427/427), 100%
statements (583/583), 100% branches (121/121), 100% functions (84/84)** on all CRYPY code in `src/`.

### Fork tests (run 2026-12-06, mainnet forks of BNB Chain and Ethereum)

`FOUNDRY_PROFILE=fork forge test` (kept out of the default `forge test`; needs internet access to public
RPCs): **24 passed, 0 failed, 3 skipped** in `test/fork/CrypyFork.t.sol` (re-run 2026-12-06 with Base and Arbitrum). Each run deploys the real
`DeployCrypyFactories` script on a fork (stand-in Safe contracts) and trades through the real exchanges:
PancakeSwap v2 on BNB Chain, Uniswap v2 and SushiSwap v2 on Ethereum, Uniswap v2 and Aerodrome on Base, Uniswap v2
and Camelot v2 on Arbitrum. The skipped tests are "second exchange" runs on networks where the second exchange has its
own test (Aerodrome) or none exists (BNB Chain). On Base and Arbitrum the script runs with the PROPOSED fees through a
test-only subclass (`ForkDeployScript`), because the real script refuses those mainnets until the owner approves them.

| Test | What it proves on real exchange code |
|---|---|
| `test_fork_deployWiring` | owners, guardian, treasury, fees and the 48-hour timelock as intended |
| `test_fork_taxTokenFullLifecycle` | liquidity → pool marked → trading closed → opened → buy with 3% tax, cooldown and max-tx limits → sell with 5% tax through the fee-on-transfer router call → 1% wallet tax → renounce → LP vesting lock (withdraw, extend, transfer) |
| `test_fork_standardTokenTradesAndTimeLock` | standard token buys and sells; the LP time lock pays out nothing before the date, everything after; renounce |
| `test_fork_secondExchangePoolAndLock` | a pool on SushiSwap is created and its real LP tokens locked (skipped on BNB Chain: no second v2 exchange there) |
| `test_fork_aerodromePoolAndLock` (Base) | Aerodrome's volatile pool sits at the address the website computes; its LP is locked and withdrawn |
| `test_fork_aerodromeTaxesTheFeeTransfer` (Base) | why tax tokens are off on Aerodrome: the pool's fee transfer to its fee contract is taxed, so the fee contract gets less than it credits |
| `test_fork_guardianPausesNewCreations` | the guardian pauses new tokens (both factories) and new locks at once, existing tokens keep working, and resuming works |

The testnet run (owner deploy on BSC testnet and Sepolia) is recorded under "Testnet deployments".

## Gas (test EVM, execution gas of the call)

| Action | Gas |
|---|---|
| Deploy CrypyStandardTokenFactory (incl. its code store) | 3,684,717 |
| Deploy CrypyTaxTokenFactory (incl. its code store) | 6,426,037 |
| Deploy CrypyLock | 2,451,552 |
| `createToken` Standard, fixed supply, owner | 1,312,818 |
| `createToken` Standard, capped mint | 1,288,184 |
| `createToken` Tax, no taxes or limits | 2,888,771 |
| `createToken` Tax, 3 wallets, pool, limits, cooldown | 3,117,074 |
| Standard token transfer | 51,566 |
| Tax token buy (3% tax, 3 wallets, cooldown) | 178,752 |
| Tax token sell (5% tax, 3 wallets, cooldown) | 107,851 |
| Tax token wallet send (1% tax) | 100,247 |
| `createLock` time lock (first lock of that token and owner) | 299,791 |
| `createLock` linear vesting (later lock) | 229,103 |
| `extendLock` | 39,115 |
| `transferLock` | 127,433 |
| `withdraw` vesting, part | 81,949 |
| `withdraw` time lock, all | 98,493 |

Add 21,000 base gas plus calldata for the full transaction cost. The first buy of a wallet is the most
expensive case because it creates new storage (cooldown record and tax wallet balances).

## Static analysis

**Slither 0.11.6** (`slither . --filter-paths "lib/|test/|script/"`): 23 results, all reviewed; none is a
bug. Two earlier results were fixed (unindexed event addresses; an uninitialised local).

| Detector | Where | Assessment |
|---|---|---|
| arbitrary-send-eth, low-level-calls | `CrypyFeeBase._payTreasury` | False positive: the destination is the treasury, set only by the timelocked owner. The call is the last step, behind `nonReentrant`; a failed send reverts everything (tested, including a re-entering treasury). |
| divide-before-multiply | `CrypyTaxToken._update` | Intended: the tax is split by share and the last wallet takes the remainder, so nothing is lost (fuzz + invariant tested). |
| unused-return | `CrypyFeeBase._takeOrder` (`ECDSA.tryRecover`) | Intended: the third value (error argument) is not needed; the error code and the recovered address are both checked. |
| timestamp (9) | pass expiry, daily limit, trading auto-open, cooldown, lock unlock and vesting | Intended. Validator drift of a few seconds does not matter for 10-minute passes, a 30-day auto-open, a ≤60 s cooldown or lock schedules. |
| unused-return (3) | `CrypyLock.createLock` / `transferLock` (`EnumerableSet.add` / `remove`) | Intended: the id is always new for `add` and always present for `remove`; the list invariant checks this under random sequences. |
| incorrect-equality (2) | `CrypyLock.createLock` (`received == 0`), `withdraw` (`amount == 0`) | Intended zero checks, not balance-equality assumptions. |
| assembly | `CrypyFactoryBase._initCode` | Reviewed: `extcodecopy` + `mcopy` into a freshly allocated `bytes`; marked memory-safe; covered by tests that compare deployed addresses and stored bytecode. |
| cyclomatic-complexity (2) | `CrypyFeeBase._takeOrder`, `CrypyTaxToken._update` | Informational. Both are 100% branch-covered. |
| too-many-digits (2) | factory constructors | False positive: it is the `type(Token).creationCode` literal. |

**forge lint** (built into Foundry 1.10.1) on `src/`: remaining notes are `require-revert-in-loop`
(input checks, intended), `block-timestamp` (as above), `divide-before-multiply` and
`arbitrary-send-eth` (as above) and one `reentrancy-events` on `TokenCreated` (emitted after the
CREATE2 deploy, which it must follow to know the address; the call is `nonReentrant`). Five safe casts
are annotated.

Slither was re-run on 2026-12-06 after the last contract change: the same 23 results and detectors as
above, nothing new.

**Aderyn: not run.** Aderyn 0.6.8 ships no Windows build (its npm package is gone too), and this machine
has no WSL distribution, Docker or Rust toolchain to run or build it. Run it on Linux/macOS or in CI:
`aderyn .` from this folder.

**Mythril: not run.** `pip install mythril` fails on this Windows machine: two native parts (`pyethash`,
`ckzg`) need a C compiler that isn't installed. Run it on Linux/macOS or in its Docker image if wanted.

## Deploying (later, by the owner — never by CRYPY's server or Claude)

For mainnet, follow [MAINNET-LAUNCH.md](MAINNET-LAUNCH.md) step by step.

The script deploys a `TimelockController` (48 h, the Safe as only proposer and executor, no admin)
and both factories and the lock owned by it, with the Safe as guardian. It reads only addresses and amounts from
environment variables, and the signer comes from a hardware wallet flag — no private key is ever
read from a file or variable. See the comment at the top of
[script/DeployCrypyFactories.s.sol](script/DeployCrypyFactories.s.sol) for the variables.

On mainnet the script requires the admin and the treasury to be deployed contracts (a Safe). The owner's mainnet
choice (2026-12-07) is one plain wallet for every role; the script accepts that only with `ALLOW_EOA_TREASURY=1` and
prints a warning. The roles can move to a Safe later through the timelock (MAINNET-LAUNCH.md, section 10).

Approved values (owner decisions 2026-12-05), written into the script's `feesFor` per chain (the
contracts themselves hard-code no fee):

| Chain | Standard fee (hard max) | Tax fee (hard max) | Lock fee (hard max) |
|---|---|---|---|
| BNB Smart Chain (56) and BSC testnet (97) | 0.1 BNB (0.2) | 0.15 BNB (0.3) | 0.05 BNB (0.1) |
| Ethereum (1) and Sepolia (11155111) | 0.03 ETH (0.06) | 0.05 ETH (0.1) | 0.015 ETH (0.03) |

Pro is 50% off for tokens and locks: the server signs passes for half the fee. The daily limit defaults to 20 tokens per
factory per UTC day (`CRYPY_DAILY_LIMIT` to change it). The factory addresses are different on each
chain because the fees are constructor arguments; the owner decided identical addresses are not
needed, so there is no initializer.

The lock has no daily limit at deploy (the guardian can set one).

### Testnet deployment checklist (BSC testnet and Sepolia) — run 2026-12-05 (see "Testnet deployments")

The owner does this from their own wallet. CRYPY's server and Claude never deploy and never see a key.
No private key, seed phrase or keystore password goes into any file, variable or command line.

1. **Tools.** Install Foundry, then from the repository root `git submodule update --init --recursive`.
   In `contracts/token-creator/` run `forge build` and `forge test` — all tests must pass.
2. **Deployer wallet.** A hardware wallet (Ledger or Trezor) account used only for testnets. On Ledger,
   open the Ethereum app and allow blind signing (contract deployment needs it); the same app signs
   for BSC testnet.

   **Testnet only, without a hardware wallet:** a test-only wallet can sign from Foundry's encrypted
   keystore instead. The script takes its signer from the command line (`vm.startBroadcast()` with no
   key), so `--account <name>` works the same as `--ledger`. Import once, typing the key only into the
   hidden prompt in your own terminal (never into a file, a variable, a chat or a command line):
   `cast wallet import crypy-testnet --interactive`. Foundry stores it encrypted in
   `%USERPROFILE%\.foundry\keystores` and asks for its password on each broadcast. Never use this for a
   mainnet wallet.
3. **Admin and treasury.**
   * Sepolia: create a test Safe in the Safe app (the same 2-of-3 shape as mainnet is a good rehearsal).
   * BSC testnet: use a test Safe if the Safe app supports the network at the time; otherwise a plain
     test wallet you control. (The script only insists on deployed Safe contracts on mainnets, unless
     `ALLOW_EOA_TREASURY=1`.)
   * Treasury: the test Safe, or a separate test wallet.
   * Pass signer: the **address** of a new test-only server key (never the mainnet key; passes can be
     switched off by leaving it `0x0000000000000000000000000000000000000000`).
4. **Test coins.** Get tBNB from the official BNB Chain testnet faucet and Sepolia ETH from a Sepolia
   faucet. Deployment uses about 15 million gas in total on BSC testnet and about 99 million on Sepolia
   (timelock, two factories with their code stores, lock; see the dry-run results in step 7); about
   0.05 tBNB / 0.05 Sepolia ETH is plenty at normal testnet gas prices.
5. **Settings** (addresses only, no secrets), in the same terminal:
   ```bash
   export CRYPY_SAFE=0x...          # test Safe or test wallet (guardian + timelock proposer/executor)
   export CRYPY_TREASURY=0x...      # receives fees
   export CRYPY_PASS_SIGNER=0x...   # test pass-signer address, or the zero address
   export CRYPY_DAILY_LIMIT=0       # optional; 0 = no limit on testnet (default 20)
   ```
   Fees come from the script itself for chain 97 and 11155111 (table above).
6. **Dry run first (simulation only, nothing is sent):**
   ```bash
   forge script script/DeployCrypyFactories.s.sol      --rpc-url https://data-seed-prebsc-1-s1.bnbchain.org:8545      --ledger --sender <your hardware wallet address>
   ```
   For Sepolia use a Sepolia RPC URL, for example `https://ethereum-sepolia-rpc.publicnode.com`.
   Read the printed addresses and the estimated cost. For Trezor use `--trezor` instead of `--ledger`;
   for another account index add `--mnemonic-indexes <n>` (or `--hd-paths "m/44'/60'/0'/0/<n>"`).
7. **Deploy:** the same command plus `--broadcast`, then confirm each transaction on the hardware
   wallet screen (4 transactions: timelock, standard factory, tax factory, lock). Add
   `--verify --verifier sourcify` to verify the source on Sourcify where the chain is supported.
   On BSC testnet also add `--legacy --with-gas-price 1gwei`: Foundry's own estimate there is a 1-wei
   tip, which validators may leave pending.

   **Windows (PowerShell).** Foundry is in `%USERPROFILE%\.foundry\bin`. If `forge --version` isn't
   found in a new PowerShell window, add it for your user once, then open a new window:
   `[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";$env:USERPROFILE\.foundry\bin", "User")`.
   Set the addresses with `$env:CRYPY_SAFE = "0x..."` (and so on) in the same window as the `forge` command.

   **Dry-run results (2026-12-05, Foundry 1.10.1, simulation only):** both testnets succeed.
   BSC testnet: about 14.2 million gas for the 4 transactions (node estimates: timelock 1.6M,
   standard factory 3.7M, tax factory 6.5M, lock 2.5M), about 0.018 tBNB at 1 gwei. Sepolia charges
   about 7 times more gas for contract creation (node estimates: 11.0M, 25.7M, 45.4M, 16.9M, about
   99M in all, block limit 200M), still only about 0.0005 ETH at its gas price that day; keep at least
   0.01 Sepolia ETH in case the price rises.
8. **Check what was deployed** (read-only calls):
   ```bash
   cast call <standardFactory> "owner()(address)" --rpc-url <rpc>      # = timelock
   cast call <standardFactory> "guardian()(address)" --rpc-url <rpc>   # = CRYPY_SAFE
   cast call <standardFactory> "fee()(uint256)" --rpc-url <rpc>        # 0.1 tBNB / 0.03 ETH in wei
   cast call <lock> "fee()(uint256)" --rpc-url <rpc>                   # 0.05 tBNB / 0.015 ETH in wei
   cast call <timelock> "getMinDelay()(uint256)" --rpc-url <rpc>       # 172800 (48 h)
   ```
9. **Record** the four addresses per chain in the project docs (the website reads factory addresses
   from config only). The `broadcast/` folder Foundry writes is git-ignored; do not commit it.
10. **Then** the plan's testnet run: at least 20 tokens of each template through the site in testnet
    mode, locks created and withdrawn, swaps on the testnet DEXes, scans by CRYPY — before the audit.

### Testnet deployments (run 2026-12-05 by the owner)

The owner ran `script/Deploy.s.sol` with `--broadcast` from the owner's own keystore (`--account crypy-testnet`)
on both test networks. Claude only prepared the dry runs and checked the results afterwards with
read-only calls. Foundry's `broadcast/` and `cache/` folders stay out of git (`.gitignore`): `cache/`
must never be committed, and `broadcast/` holds the run logs only on the owner's PC. The addresses
and transaction hashes below are the permanent record.

The deployer nonces matched on both networks, so every contract has the **same address** on BSC
testnet and Sepolia:

| Contract | Address |
|---|---|
| TimelockController (owner of the three contracts below) | `0x725034baD3a164A731BDe252a6344eE56fe104f1` |
| CrypyStandardTokenFactory | `0x641fAE188fAA69F0Ab396F75ed15ee65A551C78F` |
| CrypyTaxTokenFactory | `0x87675B087b30171042A7259D766578b0f6674241` |
| CrypyLock | `0x86609dE460cF494Edc5728d14141E89F4Ddb29c9` |
| Standard template code store | `0xC1e5000080F73C77Cf94bC32b27Eb9029FcD1cEF` |
| Tax template code store | `0x455f3Ef0c051a05a0137551230c3dB10a9869E52` |

**BSC testnet (chain 97)**: deployed in blocks 146766275 (timelock and factories) and 146766276 (lock),
`--legacy --with-gas-price 1gwei`, 0.014111726 tBNB in total.

| Contract | Transaction | Gas used |
|---|---|---|
| Timelock | `0xdd1804ad93da8ccefa342c2fbe17a8bfcd45fcbcaf44e60b1a34131933f36c26` | 1,609,840 |
| Standard factory | `0x8acf3e923e0bd75c82ce11bfcb6dbbec32fa03e8f471c10ef63d46a63c19372d` | 3,664,577 |
| Tax factory | `0xb58eebdc7428470d06093fa08909e197745006be7d2084ba0f7466d474038916` | 6,405,897 |
| Lock | `0x6a1fe55013626880cf54376ad47e9858ff0c028d6c6579ac4690a31c9ee9063d` | 2,431,412 |

Fees: standard 0.1, tax 0.15, lock 0.05 tBNB (max 0.2 / 0.3 / 0.1), the same as the planned mainnet fees.

**Sepolia (chain 11155111)**: all four in block 12278011.

| Contract | Transaction | Gas used |
|---|---|---|
| Timelock | `0xd2f2f5485463ad7d3056249ee349e164df523ef2eda723676762e24ed314973e` | 10,922,490 |
| Standard factory | `0x0a862cefd312c6afa4fd3b882d327ffeca9dd3216142b3be60254da4b8af7c74` | 25,490,069 |
| Tax factory | `0x21a3ac699585705a2100e3c3cfba2b18c483f9d1e7366ec3f6b19bcb97d81699` | 45,047,631 |
| Lock | `0x0207ec40dd53a155331d5f148ad90e8bd78dfa6579df1bda3aea8e765db85371` | 16,733,400 |

Fees: standard 0.03, tax 0.05, lock 0.015 ETH (max 0.06 / 0.1 / 0.03).

Checked after the deploy, read-only, on both networks (all as intended):

* All six addresses hold code. All four receipts have status 1.
* Timelock delay 172800 s (48 hours). The owner's wallet `0x1380C83bF2979969Ee825A7b437Bf0f111A388D8`
  is proposer and executor. The deployer holds no admin role on the timelock.
* Both factories and the lock: `owner()` is the timelock; guardian and treasury are the owner's wallet;
  `passSigner` is zero (Pro passes off); creation not paused; daily limit 0 (off).
* Sourcify: `exact_match` for the timelock, both factories and the lock. The two code stores aren't
  verified, as expected: they hold raw template bytes, not a compiled contract.

The website reads these addresses from `src/config/token-creator.ts` (`fromBlock` 146766275 and
12278011). It offers the test networks only when the server sets `TOKEN_CREATOR_TESTNETS=on`.

## Notes for the UI and the scanner

* A token with no owner has trading open from birth and nobody is exempt, so adding liquidity from
  the recipient is a normal sell (tax and max transaction apply). The page should suggest putting the
  recipient in the exempt list in that case.
* The exempt list keeps the first owner after a handover; the new owner is not added automatically.
* Use the `TokenCreated` event of the official factory addresses to mark "Made with CRYPY"; never trust
  a token's own claims.
