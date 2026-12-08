# Token Creator and Token Lock: mainnet launch steps

For the owner. These are exact steps for **BNB Chain (56)**, in order. Ethereum uses the same steps later (see section 8 on its gas).

**Who does what:**

- You sign and send every transaction yourself, from your own wallet.
- CRYPY's server and Claude never deploy, never sign and never see a key.
- Never type a private key, seed phrase or keystore password into a file, a variable, a command line or a chat.

**Your choices (2026-12-07):**

- One plain wallet controls everything on mainnet: **`0xEa59C9588E41ab0A654AA26d6849388fB597e7bb`**. This is the wallet that already receives Pro payments (`TREASURY_ADDRESS` in `src/config/payments.ts`).
- That wallet has four roles:
  - It receives every fee (treasury).
  - It is the guardian: it can pause new creations, set the daily limit and set the pass signer at once.
  - It is the timelock's only proposer and executor: fee, treasury and guardian changes go through it and wait 48 hours.
- Checked 2026-12-07:
  - The EIP-55 checksum is valid.
  - There is no contract code at this address on BNB Chain or on Ethereum, so it is a plain wallet.
- The deploy script normally requires a Safe. It accepts this wallet only because you set `ALLOW_EOA_TREASURY=1`, and it prints a warning when you do.
- You can move every role to a Safe later (section 10).
- Pro passes are off at launch (`CRYPY_PASS_SIGNER` = zero address). Everyone pays the standard fee.
- The audit report comes later. Until its link is in `TOKEN_CREATOR_AUDITS`, the site shows no "Audited" badge, and nothing may call the contracts audited.

**What one plain wallet means:** if its key is lost or stolen, whoever holds it controls:

- pauses and the daily limit, at once;
- fee and treasury changes, after 48 hours.

Even then:

- No fee can ever go above its fixed maximum.
- Tokens already created keep working.
- Locked tokens always stay withdrawable by their owners on time.

Keep this wallet on a hardware device if you can.

---

## 0. Before you start (5 minutes)

- [ ] Open PowerShell in the project folder. Write down the exact commit you deploy:
      `powershell
    git status
    git log -1 --format=%H
    `
      `git status` must show no changes under `contracts/token-creator/`.
- [ ] Run the contract tests. They must show **196 passed, 0 failed**:
      `powershell
    cd contracts/token-creator
    forge build
    forge test
    `
- [ ] **Create a fresh, single-use deployer wallet.**
  - The deployer only pays the gas. Afterwards it owns nothing and controls nothing: every role goes to the timelock and to `0xEa59…7bb`.
  - You have no hardware wallet, so Foundry creates this wallet directly inside an encrypted file (a keystore) on your PC.
  - Its key is never shown, typed, pasted or exported, and it never comes from MetaMask.
  - Use a name different from `crypy-testnet`:
    ```powershell
    cast wallet new crypy-bsc-deployer --eoa
    ```
  - Foundry asks for a password twice, in a hidden prompt.
    - Choose a **strong** password you have not used anywhere else.
    - Type it only into that prompt, never into a file, a variable or a chat.
  - It prints only the new **address** and the keystore file path (in `~\.foundry\keystores\`).
    If a private key is ever printed, stop: don't use that wallet, and ask.
  - Check the name and the address (the second line asks for the password):
    ```powershell
    cast wallet list
    cast wallet address --account crypy-bsc-deployer
    ```
- [ ] **Fund it from `0xEa59…7bb` with 0.01 BNB** on BNB Chain (not BNB Beacon Chain or opBNB), from MetaMask or Trust Wallet as a normal send.
  - The deploy needs about 0.001 BNB at today's price (section 3). The rest comes back in section 5.
  - `0xEa59…7bb` held about 0.0132 BNB on 2026-12-07.
  - Check that it arrived:
    ```powershell
    cast balance <deployer address> --ether --rpc-url https://bsc-dataseed.bnbchain.org
    ```
- [ ] Alternative, only if you later have a Ledger or Trezor: use `--ledger` (or `--trezor`) in place of `--account crypy-bsc-deployer` in sections 2 and 4.

## 1. Set the values (same PowerShell window)

```powershell
$env:CRYPY_SAFE = "0xEa59C9588E41ab0A654AA26d6849388fB597e7bb"        # guardian + timelock proposer/executor
$env:CRYPY_TREASURY = "0xEa59C9588E41ab0A654AA26d6849388fB597e7bb"    # receives every fee
$env:CRYPY_PASS_SIGNER = "0x0000000000000000000000000000000000000000" # Pro passes off at launch
$env:CRYPY_DAILY_LIMIT = "20"                                         # 20 new tokens per factory per UTC day
$env:ALLOW_EOA_TREASURY = "1"                                         # your choice: a plain wallet, not a Safe
$env:DEPLOYER = "0x..."                                               # the NEW deployer address from section 0 (not 0xEa59…)
```

Only the exact value `1` turns the plain-wallet mode on. Without it, the script stops with "CRYPY_SAFE must be a deployed Safe".

What the script sets (4 transactions: timelock, standard factory, tax factory, lock):

| Setting                              | Value                                                                                          |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Timelock delay                       | 48 hours, fixed                                                                                |
| Timelock proposer and executor       | `0xEa59…7bb` only. There is no admin, so the timelock's own rules change only through itself.  |
| Owner of both factories and the lock | the timelock. Fee, treasury and guardian changes therefore always wait 48 hours.               |
| Guardian                             | `0xEa59…7bb`. It can pause new creations, set the pass signer and set the daily limit at once. |
| Treasury                             | `0xEa59…7bb`                                                                                   |
| Daily limit                          | 20 per factory per UTC day. Keep it for the first 2 weeks. The lock has no limit.              |

| BNB Chain fee                       | Standard token | Tax token | Lock     |
| ----------------------------------- | -------------- | --------- | -------- |
| Fee                                 | 0.1 BNB        | 0.15 BNB  | 0.05 BNB |
| Fixed maximum (can never be raised) | 0.2 BNB        | 0.3 BNB   | 0.1 BNB  |

Pro users pay half, through a pass. Passes are off at launch.

## 2. Dry run (simulation only, nothing is sent)

```powershell
forge script script/DeployCrypyFactories.s.sol --rpc-url https://bsc-dataseed.bnbchain.org --account crypy-bsc-deployer --sender $env:DEPLOYER
```

It asks for the keystore password (hidden prompt). Nothing is sent without `--broadcast`.

- [ ] It ends with `SIMULATION COMPLETE` and no error.
- [ ] It prints five `WARNING:` lines naming `0xEa59C9588E41ab0A654AA26d6849388fB597e7bb` as guardian, proposer, executor and fee receiver.
      Read them, and check every character of the address.
- [ ] It prints `Chain id : 56` and four contract addresses.
      These are the real addresses only if the deployer's nonce does not change before you deploy, so send nothing else from the deployer in between.

## 3. Gas cost (estimated 2026-12-07, simulation only)

Claude ran the dry run above against BNB Chain with `0xEa59…7bb` as the sender. Nothing was sent.

|                                                           |                       |
| --------------------------------------------------------- | --------------------- |
| Gas, forge estimate (includes its +30% margin)            | 18,397,013            |
| Gas price that evening                                    | 0.05 gwei             |
| Cost at 0.05 gwei                                         | **about 0.00092 BNB** |
| Cost at 1 gwei (if the network gets busy)                 | about 0.0184 BNB      |
| Real use on BNB Chain testnet for the same 4 transactions | 14.1 million gas      |

Per transaction (estimate, with margin):

| Transaction                         | Gas          |
| ----------------------------------- | ------------ |
| Timelock                            | 2.09 million |
| Standard factory (+ its code store) | 4.79 million |
| Tax factory (+ its code store)      | 8.35 million |
| Lock                                | 3.16 million |

0.01 BNB in the deployer covers the deploy up to about 0.5 gwei.

## 4. Deploy

```powershell
forge script script/DeployCrypyFactories.s.sol --rpc-url https://bsc-dataseed.bnbchain.org --account crypy-bsc-deployer --sender $env:DEPLOYER --broadcast --verify --verifier sourcify
```

- [ ] Type the keystore password when asked. Forge then sends the 4 transactions one after another.
- [ ] If the run hangs on a tiny tip, stop it (Ctrl+C) and run the same command with `--resume --legacy --with-gas-price 0.1gwei` added.
      `--resume` continues the same run and does not deploy twice.
- [ ] The run prints the 4 addresses at the end. Copy them, together with the 4 transaction hashes, from
      `broadcast/DeployCrypyFactories.s.sol/56/run-latest.json`.
      Keep the `broadcast/` folder on your PC. It is the run log, and git ignores it.
- [ ] Get the deploy block (the first transaction's block):
      `powershell
    cast receipt <timelock deploy tx hash> blockNumber --rpc-url https://bsc-dataseed.bnbchain.org
    `

## 5. Checks after the deploy (read-only, free)

Set the addresses once, then run each line and compare it with the expected value after `#`:

```powershell
$rpc = "https://bsc-dataseed.bnbchain.org"
$w = "0xEa59C9588E41ab0A654AA26d6849388fB597e7bb"
$tl = "0x..."; $sf = "0x..."; $tf = "0x..."; $lk = "0x..."   # timelock, standard factory, tax factory, lock

foreach ($c in $sf, $tf, $lk) {
  cast call $c "owner()(address)" --rpc-url $rpc        # = $tl (the timelock)
  cast call $c "guardian()(address)" --rpc-url $rpc     # = $w
  cast call $c "treasury()(address)" --rpc-url $rpc     # = $w
  cast call $c "passSigner()(address)" --rpc-url $rpc   # = 0x0000000000000000000000000000000000000000
}
cast call $sf "fee()(uint256)" --rpc-url $rpc           # 100000000000000000 (0.1 BNB)
cast call $tf "fee()(uint256)" --rpc-url $rpc           # 150000000000000000 (0.15 BNB)
cast call $lk "fee()(uint256)" --rpc-url $rpc           # 50000000000000000  (0.05 BNB)
cast call $sf "maxFee()(uint256)" --rpc-url $rpc        # 200000000000000000 (0.2 BNB)
cast call $tf "maxFee()(uint256)" --rpc-url $rpc        # 300000000000000000 (0.3 BNB)
cast call $lk "maxFee()(uint256)" --rpc-url $rpc        # 100000000000000000 (0.1 BNB)
cast call $sf "dailyLimit()(uint256)" --rpc-url $rpc    # 20
cast call $tf "dailyLimit()(uint256)" --rpc-url $rpc    # 20
cast call $tl "getMinDelay()(uint256)" --rpc-url $rpc   # 172800 (48 hours)
cast call $tl "hasRole(bytes32,address)(bool)" 0xb09aa5aeb3702cfd50b6b62bc4532604938f21248a27a1d5ca736082b6819cc1 $w --rpc-url $rpc   # PROPOSER: true
cast call $tl "hasRole(bytes32,address)(bool)" 0xd8aa0f3194971a2a116679f7c2090f6939c8d4e01a2a8d7e41d55e5351469e63 $w --rpc-url $rpc   # EXECUTOR: true
cast call $tl "hasRole(bytes32,address)(bool)" 0x0000000000000000000000000000000000000000000000000000000000000000 $env:DEPLOYER --rpc-url $rpc   # ADMIN for the deployer: false
cast call $tl "hasRole(bytes32,address)(bool)" 0xb09aa5aeb3702cfd50b6b62bc4532604938f21248a27a1d5ca736082b6819cc1 $env:DEPLOYER --rpc-url $rpc   # PROPOSER for the deployer: false
cast call $tl "hasRole(bytes32,address)(bool)" 0xd8aa0f3194971a2a116679f7c2090f6939c8d4e01a2a8d7e41d55e5351469e63 $env:DEPLOYER --rpc-url $rpc   # EXECUTOR for the deployer: false
```

- [ ] Every value matches. The deployer appears nowhere: it is not the owner, guardian, treasury or a timelock role.
- [ ] All 4 receipts show status 1.
- [ ] On sourcify.dev, the timelock, both factories and the lock show **exact match**.
      The two template code stores can't be verified there. That is expected, because they hold raw template bytes, not a compiled contract.
- [ ] Etherscan / BscScan verification stays off until you have confirmed that Etherscan's terms allow it for CRYPY.
- [ ] Rehearse a pause from `0xEa59…7bb`:
  1. Call `setCreationPaused(true)` on the standard factory (on BscScan's "Write Contract" page, or with your wallet).
  2. Check that the create page says new tokens are paused.
  3. Set it back to `false`.

### Send the deployer's leftover BNB back, then abandon it

Do this only after every check above passes. The deployer controls nothing, so once it is empty it can be forgotten.

```powershell
$bal = [bigint](cast balance $env:DEPLOYER --rpc-url $rpc)
$value = $bal - [bigint]21000 * [bigint]100000000   # balance minus the gas for one plain send at 0.1 gwei
cast send $w --value $value --gas-limit 21000 --gas-price 0.1gwei --legacy --account crypy-bsc-deployer --rpc-url $rpc
cast balance $env:DEPLOYER --ether --rpc-url $rpc   # 0.000000000000000000 (or a few wei)
```

- [ ] The leftover arrived at `0xEa59…7bb`.
- [ ] Optional: delete `~\.foundry\keystores\crypy-bsc-deployer`. Never reuse this deployer for Ethereum: make a new one for each chain's launch.

## 6. Switch the site on (a normal release)

Send the 4 addresses, the 4 transaction hashes and the deploy block to Claude, or make these changes yourself:

1. **`src/config/token-creator.ts`:** fill the `bsc` row of `tokenCreatorDeployments`:
   ```ts
   { chain: "bsc", standardFactory: "0x…", taxFactory: "0x…", lock: "0x…", timelock: "0x…", fromBlock: <deploy block> },
   ```
   That is the only switch:
   - Token Creator, Token Lock and Add Liquidity become **live** on their own (`tcToolStatus`), and BNB Chain becomes selectable.
   - No change to `src/config/tools.ts` is needed.
   - The same switch publishes the launch content: the Learn guide "How to create a token" (7 languages, listed on the
     Token Creator, Token Lock and Liquidity Manager pages and in the sitemap), and search indexing of the three tool
     pages and the beginner guide `/token-creator/guide` (all noindex while only test networks are open).
2. **`contracts/token-creator/README.md`:** add a "Mainnet deployments" section with the addresses, the transaction hashes, the commit you deployed and the date.
3. Run all checks: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm test:e2e`.
4. Commit, push to `main`, and update the server:
   ```bash
   sudo bash /opt/crypy/app/scripts/server/update.sh
   ```

Server environment, in **`/opt/crypy/app/.env.local`** (not `.env`):

| Variable                        | Value at launch                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `TOKEN_CREATOR_TESTNETS`        | `on` keeps BNB Chain Testnet and Sepolia selectable next to mainnet, with their "test network" notes. Set `off` to hide them. |
| `TOKEN_CREATOR_PASS_SIGNER_KEY` | leave it unset (passes are off)                                                                                               |
| `TOKEN_CREATOR_EXPLORER_VERIFY` | leave it off. Sourcify always runs.                                                                                           |
| `ETHERSCAN_API_KEY`             | not needed                                                                                                                    |

The audit badge: when the report link is ready, add it to `TOKEN_CREATOR_AUDITS` in `src/config/token-creator.ts`. Never add it before.

## 7. First real use (after the release)

- [ ] On crypy.org, on BNB Chain:
  - Create one standard token and one tax token yourself.
  - Lock a small amount of one of them.
- [ ] Check the result pages, the token scan and Sourcify for each.
- [ ] Check that the fees arrived at `0xEa59…7bb`.
- [ ] Watch the first day. If anything looks wrong, use the pause in section 9.

## 7a. BscScan verification (optional; after you confirm Etherscan's terms)

Sourcify already shows all four contracts as an exact match, and the site says "Verified on Sourcify" only. BscScan
is shown separately, and CRYPY claims "Verified on BscScan" only after Etherscan's API (getsourcecode) shows the source.

You need a free Etherscan API key (etherscan.io → API Keys). One key covers every network through API V2. First check
that the key works for BNB Chain: Etherscan's free plan no longer covers BNB Chain for most endpoints, while its
verification and source-code endpoints are documented as free on all chains. The dry run below shows the answer.

**Your four contracts (the factories, the lock and the timelock), in one command.** Run it from the repository root,
on the machine where you deployed (Foundry and `contracts/token-creator/lib` are needed). It sends no transaction and
needs no private key:

```powershell
$env:ETHERSCAN_API_KEY = "<your key>"     # this window only; never commit it
node scripts/verify-explorer-contracts.mjs --dry-run   # looks everything up, runs nothing
node scripts/verify-explorer-contracts.mjs             # runs forge verify-contract for each contract not yet verified
Remove-Item Env:ETHERSCAN_API_KEY
```

The script reads the addresses from `src/config/token-creator.ts`. It reads each contract's compiler, contract name
and constructor arguments from Sourcify, so nothing is typed by hand. It skips contracts that BscScan already shows.
Use `--chain ethereum` (or another network) after a deploy there.

**Tokens your users create.** On the server, in `/opt/crypy/app/.env.local`:

| Variable                        | Value    |
| ------------------------------- | -------- |
| `ETHERSCAN_API_KEY`             | your key |
| `TOKEN_CREATOR_EXPLORER_VERIFY` | `on`     |

Then restart the app (`sudo bash /opt/crypy/app/scripts/server/update.sh`). The background worker submits every new
token. Within a minute it also queues the tokens created before the setting was on. Each token is retried with
growing waits, and the admin page lists a token only after at least 24 hours and 12 failed attempts. Without the key,
or with the setting off, the result page says "Not checked by CRYPY" for BscScan and links its Code tab.

## 8. Ethereum and Glamsterdam (gas)

Ethereum's next upgrade, **Glamsterdam** (EIP-8037), makes creating new contract code and storage several times more expensive in gas.

- **Status on 2026-12-06:** live on Sepolia since 2026-10-06, and planned on Hoodi from 2026-12-15. There is **no mainnet date yet**. The earliest likely date is mid-January 2027.
- **Measured on Sepolia,** which already runs the new rules:
  - The CRYPY deploy used about **98 million gas**, versus about 14 million on BNB Chain testnet.
  - Creating a token is the same: standard about 9.1M gas instead of 1.3M, tax about 21.6M instead of 3.1M.
- **What it means:**
  1. Deploying the 4 contracts on Ethereum **before** Glamsterdam is about 7 times cheaper in gas.
  2. After Glamsterdam, every user's token creation on Ethereum costs about 7 times more gas (the CRYPY fee itself does not change).
     At low gas prices that is still small. At 5 gwei, a tax token would cost about 0.1 ETH in gas.
  3. Recheck the Ethereum cost on the day: at the live gas price, multiply by the gas numbers above.
- BNB Chain is not affected.

## 9. Rollback and emergencies

A deployed contract can't be undone. These are the safety levers ("the wallet" is `0xEa59…7bb`, the guardian and timelock proposer):

- **Stop new creations at once:** from the wallet, call `setCreationPaused(true)` on the standard factory, the tax factory and the lock.
  - On the lock, this pauses new locks only.
  - The guardian can do this immediately, with no timelock.
  - Tokens and locks that already exist keep working. Withdrawals from the lock are never blocked.
- **Hide BNB Chain on the site:** empty the `bsc` row in `tokenCreatorDeployments` and release.
- **Slow things down:** call `setDailyLimit(n)` from the wallet.
- **Change a fee, the treasury or the guardian:** schedule it in the timelock from the wallet, then execute it after 48 hours.
  A fee can never go above its fixed maximum.
- **If you think the wallet's key is exposed:**
  1. Pause all three contracts at once.
  2. Schedule the move to a Safe (section 10) from the same wallet, before anyone else can.
  3. Note that a thief could also schedule changes. Every change is public in the timelock for 48 hours before it can run, and the site shows the timelock address.
- **If a serious bug is found:**
  1. Pause.
  2. Tell users on the site.
  3. Fix it, and get the fix reviewed.
  4. Deploy new contracts through these same steps.

  Tokens created by the old factories stay as they are, and the scanner keeps recognising them.

## 10. Later: move the controls to a Safe

You can move every role from the plain wallet to a Safe at any time. Nothing needs to be redeployed.

1. Create a Safe on BNB Chain (app.safe.global), for example 2-of-3, with three different devices.
   Send one small test transaction, so you know two owners can really sign.
2. From the wallet, schedule **one batch** in the timelock (`scheduleBatch`, delay 172800) with these calls:
   - On the standard factory, the tax factory and the lock: `setTreasury(<Safe>)` and `setGuardian(<Safe>)`.
   - On the timelock itself:
     - `grantRole` to the Safe for `PROPOSER_ROLE`, `EXECUTOR_ROLE` and `CANCELLER_ROLE`;
     - then `revokeRole` from the wallet for the same three roles.
3. After 48 hours, call `executeBatch` with the same calls, from the wallet.
4. Check with the `cast call` lines in section 5, with the Safe's address in place of `$w`.
5. Change `TOKEN_CREATOR_MAINNET_CONTROLLER` in `src/config/token-creator.ts` to the Safe's address.

Ask Claude to prepare the exact batch: the call data, and a fork test that proves it before you sign. Nothing is sent for you.

---

## 11. More networks (TC-2): Base and Arbitrum — prepared, not deployed

Everything is ready on the website side. Each network appears on the site only once its addresses are in the config,
so nothing changes for visitors until you deploy there. The contracts are the same files that were audited.

**Fees: yours to confirm first.** The deploy script refuses Base (8453) and Arbitrum (42161) until you approve their
fees. Proposed: the same as Ethereum, paid in ETH:

| Network                     | Standard token      | Tax token          | Lock                 |
| --------------------------- | ------------------- | ------------------ | -------------------- |
| Base / Base Sepolia         | 0.03 ETH (max 0.06) | 0.05 ETH (max 0.1) | 0.015 ETH (max 0.03) |
| Arbitrum / Arbitrum Sepolia | 0.03 ETH (max 0.06) | 0.05 ETH (max 0.1) | 0.015 ETH (max 0.03) |

To approve them, change `tc2FeesApproved` to `true` in `script/DeployCrypyFactories.s.sol`. If you want other fees,
say which before you deploy, because the maximums are fixed forever.

**Polygon is not possible with these contracts.** Every fee is capped at 1 coin (`ABSOLUTE_MAX_FEE`), and 1 POL was
about $0.06 on 2026-12-06. A fee like the other networks' (about $45) would need a contract change and a new audit.
The script refuses Polygon and Amoy with that reason. The website already knows Polygon's exchanges (QuickSwap v2,
Uniswap v2), in case you decide to change the contracts later.

**Order:**

1. **Test networks first.** Deploy on Base Sepolia and Arbitrum Sepolia, the same way you did on BSC testnet and Sepolia
   (keystore is fine for testnets). Their fees are the proposed ones, paid in test coins.
   - RPCs: `https://base-sepolia-rpc.publicnode.com`, `https://arbitrum-sepolia-rpc.publicnode.com`.
   - Faucets:
     - Base Sepolia: Coinbase (portal.cdp.coinbase.com), Alchemy, QuickNode.
     - Arbitrum Sepolia: Alchemy, QuickNode.
   - No official Uniswap v2-style exchange is listed on these two test networks, so test creating and locking tokens
     there. Liquidity can be tested on BSC testnet or Sepolia.
2. Put the addresses and deploy blocks in `tokenCreatorDeployments` (`src/config/token-creator.ts`). The rows for
   `base-sepolia` and `arbitrum-sepolia` are already there, empty.
3. **Mainnet:** 2-of-3 Safes on Base and Arbitrum. Approve the fees. Dry run, then deploy from a fresh single-use deployer (section 0).
   Read-only checks and Sourcify, as in sections 2–5.
   - RPCs: `https://base-rpc.publicnode.com`, `https://arbitrum-one-rpc.publicnode.com`.
4. Fill the `base` and `arbitrum` rows in `tokenCreatorDeployments`. The networks then appear in the Token Creator and
   the Token Lock.

**Cost (measured 2026-12-06 with each network's own gas estimate; nothing sent):**

- Deploying the 4 contracts takes 14.27 million gas on Base and Arbitrum, the same as BNB Chain.
- At that day's prices:
  - Base: about 0.00009 ETH (0.006 gwei, plus a tiny L1 data fee).
  - Arbitrum: about 0.0003 ETH (0.02 gwei).
- Keep 0.005 ETH in the deployer wallet on each.
- Base Sepolia and Arbitrum Sepolia charge exactly the same gas. Neither these L2s nor their test networks run a
  Glamsterdam-style repricing today, and none has a date announced (checked 2026-12-06). Ethereum's repricing does not
  change them.

**Exchanges the result page offers** (addresses from each exchange's own docs, each checked on-chain):

| Network  | Exchange                   | Lockable LP                                                         | Tax tokens                                                       |
| -------- | -------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Base     | Uniswap v2 (recommended)   | yes                                                                 | yes                                                              |
| Base     | Aerodrome (volatile pools) | yes; locked LP can't claim Aerodrome's trading fees until withdrawn | no: the pool's fee transfer gets taxed (proven in the fork test) |
| Base     | Uniswap v3/v4              | no (NFT positions)                                                  | no                                                               |
| Arbitrum | Uniswap v2 (recommended)   | yes                                                                 | yes                                                              |
| Arbitrum | Camelot v2                 | yes                                                                 | yes                                                              |
| Arbitrum | Uniswap v3/v4              | no                                                                  | no                                                               |

Fork tests (`FOUNDRY_PROFILE=fork forge test`) now also run on copies of Base (Uniswap v2, Aerodrome) and Arbitrum
(Uniswap v2, Camelot v2).
