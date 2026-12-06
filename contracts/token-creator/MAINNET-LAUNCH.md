# Token Creator and Token Lock — mainnet launch checklist

For the owner. Plain steps, in order, for BNB Chain (56) and Ethereum (1).

**Who does what.** You sign and send every transaction yourself, from a hardware wallet or the Safe.
CRYPY's server and Claude never deploy, never sign and never see a key. Never type a private key, seed
phrase or keystore password into a file, a variable, a command line or a chat.

Tick each box as you go. Do BNB Chain first. It is cheap, and the same steps then work on Ethereum.

---

## 0. Before you start

- [ ] The audit report is final, and you have its public link. You will add it to the site in step 9.
- [ ] `git status` is clean on the commit you deploy. Write down that commit hash, because you will deploy exactly this code.
- [ ] In `contracts/token-creator/`, `forge build` and `forge test` show 191 tests passing.
- [ ] Optional: run the fork tests, which use real PancakeSwap / Uniswap / SushiSwap state and need internet access.
      `FOUNDRY_PROFILE=fork forge test` should show 9 passed and 1 skipped. The skipped test is the second exchange on BNB Chain, which doesn't exist there.
- [ ] Check the **Glamsterdam** status (section 8). It decides when Ethereum is cheapest.

## 1. Create the Safes (2-of-3), one on each chain

You need one Safe per chain at app.safe.global: one on BNB Chain and one on Ethereum.

- [ ] Use **3 owners** with a **threshold of 2**. Use three different devices, ideally two hardware wallets and one more. Store the recovery for each device separately.
- [ ] Send a small test transaction from each Safe, so you know two owners can really sign.
- [ ] Write down both Safe addresses. The site shows the guardian and the treasury publicly, so double-check every character.
- [ ] Treasury choice: by default the same Safe receives the fees. A second Safe works too, but it must be a deployed contract. The script refuses a plain wallet on mainnet.

## 2. The deployer wallet

- [ ] Use a **hardware wallet** account (Ledger or Trezor) that holds only the gas money.
      On Ledger, open the Ethereum app and allow blind signing, which contract deployment needs. The same app signs for BNB Chain.
- [ ] This account owns nothing after the deploy. Everything goes to the timelock and the Safe (step 6 checks this).
- [ ] Do **not** use the keystore (`--account`) on mainnet. It is for testnet only.

## 3. The Pro pass signer (optional, can wait)

Passes give Pro users half price. The server signs them with a key that holds no money.

- [ ] To launch without Pro passes: set `CRYPY_PASS_SIGNER=0x0000000000000000000000000000000000000000`.
      Everyone then pays the standard fee. You can switch passes on later from the Safe, with no redeploy.
- [ ] To use passes: create a **new** key used for nothing else, and only on the server (never the testnet key).
      Put the key in the server's `TOKEN_CREATOR_PASS_SIGNER_KEY`. Put only its public **address** in `CRYPY_PASS_SIGNER`.
- [ ] Later, from the Safe, call `setPassSigner(<address>)` on both factories and on the lock.
      The guardian can do this at once. No 48-hour wait.

## 4. What the script sets (constructor values)

`script/DeployCrypyFactories.s.sol` sends 4 transactions: timelock, standard factory, tax factory, lock.

| Setting | Value |
|---|---|
| Timelock delay | 48 hours (fixed) |
| Timelock proposer and executor | the Safe only. There is no admin, so the timelock's rules change only through itself. |
| Owner of both factories and the lock | the timelock. Fee and treasury changes therefore always wait 48 hours. |
| Guardian | the Safe. It can pause new creations, set the pass signer and set the daily limit at once. |
| Treasury | `CRYPY_TREASURY` (a Safe) |
| Daily limit | 20 new tokens per factory per UTC day (`CRYPY_DAILY_LIMIT`, default 20). Keep it for the first 2 weeks. The lock starts with no limit. |

Fees are written in the script per chain. The **hard maximum can never be raised**. The fee itself can change later only through the 48-hour timelock.

| Chain | Standard token (max) | Tax token (max) | Lock (max) |
|---|---|---|---|
| BNB Chain | 0.1 BNB (0.2) | 0.15 BNB (0.3) | 0.05 BNB (0.1) |
| Ethereum | 0.03 ETH (0.06) | 0.05 ETH (0.1) | 0.015 ETH (0.03) |

Pro pays half of the fee, through a pass.

## 5. Dry run, then deploy

In the same terminal (PowerShell shown; with bash use `export NAME=value`):

```powershell
$env:CRYPY_SAFE = "0x..."         # the Safe on THIS chain
$env:CRYPY_TREASURY = "0x..."     # the Safe that receives fees
$env:CRYPY_PASS_SIGNER = "0x0000000000000000000000000000000000000000"   # or the pass-signer address
$env:CRYPY_DAILY_LIMIT = "20"
```

- [ ] **Dry run** (simulation only, nothing is sent):
      ```powershell
      forge script script/DeployCrypyFactories.s.sol --rpc-url https://bsc-dataseed.bnbchain.org --ledger --sender <hardware wallet address>
      ```
      For Ethereum, use an Ethereum RPC, for example `https://ethereum-rpc.publicnode.com`.
      Read the printed addresses and the estimated cost. The run must end without an error.
      If it says "CRYPY_SAFE must be a deployed Safe", the address is wrong or belongs to another chain.
- [ ] **Deploy:** run the same command plus `--broadcast --verify --verifier sourcify`.
      Confirm each of the 4 transactions on the hardware wallet screen.
      If the BNB Chain run hangs on a 1-wei tip, add `--legacy --with-gas-price 0.1gwei`, or use the price the network currently asks.
- [ ] Keep Foundry's `broadcast/` folder on your PC. It is the run log and must not go into git.
      Copy the 4 contract addresses, the 4 transaction hashes and the block number into this repository (step 7).

**Dry run done for you on mainnet forks (2026-12-06, Foundry 1.10.1; simulation only, nothing sent):**
the script ran successfully on BNB Chain and Ethereum, with a real Safe contract standing in for yours.

| Transaction | Gas (forge estimate, includes its +30% margin) |
|---|---|
| Timelock | 2,092,792 |
| Standard factory (+ code store) | 4,789,835 |
| Tax factory (+ code store) | 8,353,551 |
| Lock | 3,160,835 |
| **Total** | **about 18.4 million** |

Real use is about 30% lower. The BNB Chain testnet deploy used 14.1M gas for the same 4 transactions.

| Chain | Cost at that day's gas price | Keep in the deployer wallet |
|---|---|---|
| BNB Chain | about 0.0009 BNB at 0.05 gwei | 0.01 BNB |
| Ethereum (before Glamsterdam) | about 0.0047 ETH at 0.25 gwei | 0.05 ETH. Gas prices jump: at 5 gwei it is about 0.09 ETH. |

The addresses depend on the deployer address and its nonce, so the dry run prints the real ones only with your own `--sender`.

## 6. Check what was deployed (read-only)

For each chain, with `<rpc>` set to that chain's RPC:

```powershell
cast call <standardFactory> "owner()(address)" --rpc-url <rpc>        # = timelock
cast call <standardFactory> "guardian()(address)" --rpc-url <rpc>     # = your Safe
cast call <standardFactory> "treasury()(address)" --rpc-url <rpc>     # = CRYPY_TREASURY
cast call <standardFactory> "fee()(uint256)" --rpc-url <rpc>          # 0.1 BNB / 0.03 ETH, in wei
cast call <taxFactory> "fee()(uint256)" --rpc-url <rpc>               # 0.15 BNB / 0.05 ETH, in wei
cast call <lock> "fee()(uint256)" --rpc-url <rpc>                     # 0.05 BNB / 0.015 ETH, in wei
cast call <standardFactory> "dailyLimit()(uint256)" --rpc-url <rpc>   # 20
cast call <timelock> "getMinDelay()(uint256)" --rpc-url <rpc>         # 172800 (48 h)
```

- [ ] Repeat `owner`, `guardian` and `treasury` for the tax factory and the lock.
- [ ] All 4 receipts show status 1, and all 6 addresses hold code (the 4 contracts plus the 2 template code stores).
- [ ] On Sourcify, the timelock, both factories and the lock show **exact match**.
      The two code stores can't be verified there. That is expected: they hold raw template bytes, not a compiled contract.
- [ ] Etherscan / BscScan verification is optional. Do it only after you have confirmed that Etherscan's terms allow it for CRYPY.
      One Etherscan API V2 key covers both sites. Run `forge verify-contract` per contract, or use the site's form.
- [ ] Rehearse a pause: from the Safe, call `setCreationPaused(true)` on one factory. Check the pause in the browser, then set it back to `false`.

## 7. Website configuration

Each step is a small code change and a normal site release.

- [ ] In `src/config/token-creator.ts`, fill the `bsc` and `ethereum` rows of `tokenCreatorDeployments` with
      `standardFactory`, `taxFactory`, `lock`, `timelock` and `fromBlock` (the deploy block).
- [ ] Server environment:
      - `TOKEN_CREATOR_PASS_SIGNER_KEY`: only if you set a pass signer.
      - `TOKEN_CREATOR_TESTNETS`: leave it unset (off) in production.
      - `TOKEN_CREATOR_EXPLORER_VERIFY`: leave it off until Etherscan's terms are confirmed. Sourcify always runs.
      - `ETHERSCAN_API_KEY`: only if explorer verification is on.
- [ ] Record the addresses and transaction hashes in `contracts/token-creator/README.md`, under a new "Mainnet deployments" section.
- [ ] When the audit link is ready, add it to `TOKEN_CREATOR_AUDITS` in `src/config/token-creator.ts`.
      Only then does the "Audited" badge appear. Never add it before.
- [ ] **Switch the tools on:** in `src/config/tools.ts`, change `token-creator` and `token-lock` from `status: "soon"` to live.
      Then run all checks (`pnpm typecheck`, `lint`, `test`, `build`, `test:e2e`).
- [ ] After the release, create one cheap token of each template and one lock yourself on BNB Chain.
      Check the result page, its scan and Sourcify. Then do the same on Ethereum.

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

There is no "undo" for a deployed contract. These are the safety levers:

- **Stop new creations at once:** from the Safe, call `setCreationPaused(true)` on the standard factory, the tax factory and the lock (the lock pauses new locks only).
  The guardian can do this immediately; no timelock. Tokens and locks that already exist keep working. Withdrawals from the lock are never blocked.
- **Hide the tools on the site:** set `token-creator` and `token-lock` back to `status: "soon"` and release.
- **Slow things down:** call `setDailyLimit(n)` from the Safe.
- **Change a fee or the treasury:** propose it through the timelock from the Safe. It runs after 48 hours. A fee can never go above its hard maximum.
- **A pass-signer key leaks:** call `setPassSigner(0x000…000)` from the Safe at once. Passes stop working, and everyone pays the standard fee. Then create a new key.
- **A Safe owner device is lost:** use the other two owners to replace it in the Safe app. Nothing changes on the CRYPY contracts.
- If a serious bug is found: pause, tell users on the site, fix it, get the fix reviewed, and deploy new factories through these same steps.
  Tokens created by the old factories stay as they are. The scanner keeps recognising them.

---

## 10. More networks (TC-2): Base and Arbitrum — prepared, not deployed

Everything is ready on the website side. Each network appears on the site only once its addresses are in the config,
so nothing changes for visitors until you deploy there. The contracts are the same files that were audited.

**Fees: yours to confirm first.** The deploy script refuses Base (8453) and Arbitrum (42161) until you approve their
fees. Proposed: the same as Ethereum, paid in ETH:

| Network | Standard token | Tax token | Lock |
|---|---|---|---|
| Base / Base Sepolia | 0.03 ETH (max 0.06) | 0.05 ETH (max 0.1) | 0.015 ETH (max 0.03) |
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
3. **Mainnet:** 2-of-3 Safes on Base and Arbitrum. Approve the fees. Dry run, then deploy from the hardware wallet.
   Read-only checks and Sourcify, as in sections 5–6.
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

| Network | Exchange | Lockable LP | Tax tokens |
|---|---|---|---|
| Base | Uniswap v2 (recommended) | yes | yes |
| Base | Aerodrome (volatile pools) | yes; locked LP can't claim Aerodrome's trading fees until withdrawn | no: the pool's fee transfer gets taxed (proven in the fork test) |
| Base | Uniswap v3/v4 | no (NFT positions) | no |
| Arbitrum | Uniswap v2 (recommended) | yes | yes |
| Arbitrum | Camelot v2 | yes | yes |
| Arbitrum | Uniswap v3/v4 | no | no |

Fork tests (`FOUNDRY_PROFILE=fork forge test`) now also run on copies of Base (Uniswap v2, Aerodrome) and Arbitrum
(Uniswap v2, Camelot v2).
