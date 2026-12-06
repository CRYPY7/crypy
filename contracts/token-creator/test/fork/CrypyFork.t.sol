// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {DeployCrypyFactories} from "../../script/DeployCrypyFactories.s.sol";
import {TokenParams} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {CrypyTaxToken, TaxConfig} from "../../src/tokens/CrypyTaxToken.sol";
import {DiscountPass} from "../../src/fees/CrypyFeeBase.sol";
import {CrypyLock} from "../../src/lock/CrypyLock.sol";

interface IV2Router {
    function factory() external view returns (address);
    function WETH() external view returns (address);

    function addLiquidityETH(
        address token,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        address to,
        uint256 deadline
    ) external payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity);

    function swapExactETHForTokensSupportingFeeOnTransferTokens(
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable;

    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;

    function swapExactETHForTokens(
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable returns (uint256[] memory amounts);

    function swapExactTokensForETH(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external returns (uint256[] memory amounts);
}

interface IV2Factory {
    function getPair(address a, address b) external view returns (address);
}

/// @dev Fork tests only: the TC-2 fees are still "proposed", so the real script refuses those mainnets. On a local
///      fork (nothing is sent) the same script runs with the proposed fees, to measure and test them.
contract ForkDeployScript is DeployCrypyFactories {
    function feesApproved(uint256) public pure override returns (bool) {
        return true;
    }
}

/// @dev Fork tests against the REAL exchanges on BNB Chain and Ethereum mainnet. Nothing is sent to any chain:
///      the fork is a local copy (read from a public RPC); every transaction runs only in the test EVM.
///      The contracts are deployed on the fork with the real deploy script (Safe and treasury are stand-ins
///      with code, as the script requires on mainnet). Run:
///
///        FOUNDRY_PROFILE=fork forge test
///
///      RPCs: BSC_RPC_URL / ETH_RPC_URL / BASE_RPC_URL / ARB_RPC_URL, else free public nodes. Without a reachable
///      RPC the tests are skipped.
abstract contract CrypyForkBase is Test {
    struct Dex {
        string name;
        IV2Router router;
        bytes32 initCodeHash;
    }

    uint256 internal constant SUPPLY = 1_000_000; // whole tokens
    uint256 internal constant UNIT = 1e18;

    address internal safe = makeAddr("safe");
    address payable internal treasury = payable(makeAddr("treasury"));
    address internal creator = makeAddr("crypy-fork-creator");
    address internal alice = makeAddr("crypy-fork-alice");
    address internal bob = makeAddr("crypy-fork-bob");
    address internal marketing = makeAddr("crypy-fork-marketing");
    address internal team = makeAddr("crypy-fork-team");

    DeployCrypyFactories.Deployed internal d;
    bool internal forked;

    function rpcEnv() internal pure virtual returns (string memory);
    function defaultRpc() internal pure virtual returns (string memory);
    function chainId() internal pure virtual returns (uint256);
    function mainDex() internal pure virtual returns (Dex memory);
    /// @dev Optional second v2 exchange (empty name: none).
    function otherDex() internal pure virtual returns (Dex memory);
    /// @dev The coin's amount used for liquidity and trades (sized to the chain's price).
    function liquidityCoin() internal pure virtual returns (uint256);

    function setUp() public {
        string memory url = vm.envOr(rpcEnv(), defaultRpc());
        try vm.createSelectFork(url) {
            forked = true;
        } catch {
            forked = false;
            return;
        }
        assertEq(block.chainid, chainId(), "wrong chain");

        // Stand-ins for the 2-of-3 Safes: the script refuses plain wallets on mainnet. "STOP" code accepts coins.
        vm.etch(safe, hex"00");
        vm.etch(treasury, hex"00");
        vm.setEnv("CRYPY_SAFE", vm.toString(safe));
        vm.setEnv("CRYPY_TREASURY", vm.toString(address(treasury)));
        vm.setEnv("CRYPY_PASS_SIGNER", vm.toString(address(0)));
        DeployCrypyFactories script = new ForkDeployScript();
        d = script.run();

        // Plain wallets: on a real chain a well-known test address can hold code (it once forwarded coins here).
        address[5] memory people = [creator, alice, bob, marketing, team];
        for (uint256 i; i < people.length; ++i) vm.etch(people[i], "");

        vm.deal(creator, 100 ether);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    modifier onFork() {
        if (!forked) vm.skip(true);
        _;
    }

    // ----------------------------------------------------------------------------------------- helpers

    function noPass() internal pure returns (DiscountPass memory p) {
        p.signature = "";
    }

    function params(string memory name, string memory symbol) internal view returns (TokenParams memory) {
        return TokenParams({
            name: name,
            symbol: symbol,
            decimals: 18,
            supply: SUPPLY,
            mintCap: 0,
            recipient: creator,
            owner: creator,
            burnable: true
        });
    }

    /// @dev 3% buy, 5% sell, 1% transfer; two wallets 60/40; 1% max tx; 2% max wallet; 30 s cooldown; no pool yet.
    function taxConfig() internal view returns (TaxConfig memory c) {
        c.buyTaxBps = 300;
        c.sellTaxBps = 500;
        c.transferTaxBps = 100;
        c.taxWallets = new address[](2);
        c.taxWallets[0] = marketing;
        c.taxWallets[1] = team;
        c.taxShares = new uint16[](2);
        c.taxShares[0] = 6000;
        c.taxShares[1] = 4000;
        c.pools = new address[](0);
        c.maxTx = (SUPPLY * UNIT) / 100;
        c.maxWallet = (SUPPLY * UNIT) / 50;
        c.cooldown = 30;
        c.exempt = new address[](0);
    }

    function path(IV2Router r, address token, bool buy) internal view returns (address[] memory p) {
        p = new address[](2);
        (p[0], p[1]) = buy ? (r.WETH(), token) : (token, r.WETH());
    }

    /// @dev The pool address the website computes (CREATE2 from the factory and its pool code hash).
    function computedPair(Dex memory dex, address token) internal view returns (address) {
        address weth = dex.router.WETH();
        (address t0, address t1) = token < weth ? (token, weth) : (weth, token);
        return address(
            uint160(
                uint256(
                    keccak256(
                        abi.encodePacked(
                            hex"ff",
                            dex.router.factory(),
                            keccak256(abi.encodePacked(t0, t1)),
                            dex.initCodeHash
                        )
                    )
                )
            )
        );
    }

    function addLiquidity(Dex memory dex, address token, uint256 tokens)
        internal
        returns (address pair, uint256 lp)
    {
        vm.startPrank(creator);
        IERC20(token).approve(address(dex.router), tokens);
        (,, lp) = dex.router.addLiquidityETH{value: liquidityCoin()}(
            token, tokens, tokens, liquidityCoin(), creator, block.timestamp
        );
        vm.stopPrank();
        pair = IV2Factory(dex.router.factory()).getPair(token, dex.router.WETH());
        assertEq(pair, computedPair(dex, token), "pool address differs from the website's CREATE2 math");
        assertEq(IERC20(pair).balanceOf(creator), lp);
    }

    // ------------------------------------------------------------------------------------------- tests

    function test_fork_deployWiring() public onFork {
        assertEq(d.standardFactory.owner(), address(d.timelock));
        assertEq(d.taxFactory.owner(), address(d.timelock));
        assertEq(d.lock.owner(), address(d.timelock));
        assertEq(d.standardFactory.guardian(), safe);
        assertEq(d.standardFactory.treasury(), treasury);
        assertEq(d.timelock.getMinDelay(), 48 hours);
        assertEq(d.taxFactory.dailyLimit(), 20);
    }

    // Kept in storage to stay within the EVM stack limit of one function.
    IV2Router internal router;
    CrypyTaxToken internal tt;

    /// @dev A buy through the real router; `fails`: the token must refuse it.
    function _buy(address who, uint256 coin, bool fails) internal {
        address[] memory p = path(router, address(tt), true);
        vm.prank(who);
        if (fails) vm.expectRevert();
        router.swapExactETHForTokensSupportingFeeOnTransferTokens{value: coin}(0, p, who, block.timestamp);
    }

    function _taxed() internal view returns (uint256) {
        return tt.balanceOf(marketing) + tt.balanceOf(team);
    }

    function test_fork_taxTokenFullLifecycle() public onFork {
        Dex memory dex = mainDex();
        router = dex.router;
        uint256 fee = d.taxFactory.fee();
        uint256 treasuryBefore = treasury.balance;

        vm.prank(creator);
        tt = CrypyTaxToken(
            d.taxFactory.createToken{value: fee}(
                params("Sunrise Coin", "SUN"), taxConfig(), keccak256("tax"), noPass()
            )
        );
        assertEq(treasury.balance - treasuryBefore, fee, "fee reaches the treasury");
        assertFalse(tt.tradingOpen());

        // The owner is exempt, so liquidity goes in before trading opens; then the pool is marked.
        (address pair, uint256 lp) = addLiquidity(dex, address(tt), (SUPPLY * UNIT) / 2);
        vm.prank(creator);
        tt.setPool(pair, true);
        assertTrue(tt.isPool(pair));

        // Nobody else can trade before trading opens.
        _buy(alice, liquidityCoin() / 1000, true);

        vm.prank(creator);
        tt.openTrading();

        _tradeChecks();

        // Renounce: no owner left, and trading stays open.
        vm.prank(creator);
        tt.renounceOwnership();
        assertEq(tt.owner(), address(0));
        assertTrue(tt.tradingOpen());

        // Lock the real LP tokens with linear vesting; withdraw part, extend, hand over, withdraw the rest.
        _vestingLock(pair, lp);
    }

    function _tradeChecks() internal {
        // Buy through the real router: 3% buy tax, split 60/40.
        _buy(alice, liquidityCoin() / 1000, false);
        uint256 got = tt.balanceOf(alice);
        uint256 taxed = _taxed();
        assertGt(got, 0);
        assertEq(taxed, ((got + taxed) * 300) / 10_000, "buy tax is 3%");
        assertEq(tt.balanceOf(marketing), (taxed * 6000) / 10_000);

        // Cooldown: a second trade within 30 s fails, after it works.
        _buy(alice, liquidityCoin() / 1000, true);
        vm.warp(block.timestamp + 31);

        // Max transaction: a buy above 1% of the supply fails.
        _buy(bob, liquidityCoin() / 10, true);

        // Sell through the real router (fee-on-transfer path): 5% sell tax, coins come back.
        uint256 coinBefore = alice.balance;
        uint256 taxBefore = _taxed();
        uint256 sell = got / 2;
        vm.startPrank(alice);
        tt.approve(address(router), sell);
        router.swapExactTokensForETHSupportingFeeOnTransferTokens(
            sell, 0, path(router, address(tt), false), alice, block.timestamp
        );
        vm.stopPrank();
        assertGt(alice.balance, coinBefore, "the sale paid out");
        assertEq(_taxed() - taxBefore, (sell * 500) / 10_000, "sell tax is 5%");

        // A plain wallet-to-wallet transfer pays the 1% transfer tax.
        uint256 send = tt.balanceOf(alice);
        vm.prank(alice);
        assertTrue(tt.transfer(bob, send));
        assertEq(tt.balanceOf(bob), send - (send * 100) / 10_000);
    }

    function _vestingLock(address pair, uint256 lp) internal {
        CrypyLock lock = d.lock;
        uint256 fee = lock.fee();
        uint256 treasuryBefore = treasury.balance;
        uint256 start = block.timestamp + 1 days;
        uint256 end = start + 10 days;
        vm.startPrank(creator);
        IERC20(pair).approve(address(lock), lp);
        uint256 id = lock.createLock{value: fee}(pair, lp, creator, start, end, noPass());
        vm.stopPrank();
        assertEq(treasury.balance - treasuryBefore, fee, "lock fee reaches the treasury");
        assertEq(lock.totalLocked(pair), lp);
        assertEq(IERC20(pair).balanceOf(address(lock)), lp);

        // Nothing before the start, then about half at the midpoint.
        vm.prank(creator);
        vm.expectRevert();
        lock.withdraw(id);
        vm.warp(start + 5 days);
        vm.prank(creator);
        uint256 half = lock.withdraw(id);
        assertApproxEqAbs(half, lp / 2, 1);

        // Extending can only move the end later; earlier is refused.
        vm.prank(creator);
        vm.expectRevert();
        lock.extendLock(id, start, end - 1);
        vm.prank(creator);
        lock.extendLock(id, start, end + 10 days);

        // Hand the lock to bob; only bob can withdraw now.
        vm.prank(creator);
        lock.transferLock(id, bob);
        vm.prank(creator);
        vm.expectRevert();
        lock.withdraw(id);
        vm.warp(end + 10 days);
        vm.prank(bob);
        lock.withdraw(id);
        assertEq(IERC20(pair).balanceOf(bob), lp - half);
        assertEq(lock.totalLocked(pair), 0);
    }

    function test_fork_standardTokenTradesAndTimeLock() public onFork {
        Dex memory dex = mainDex();
        uint256 fee = d.standardFactory.fee();
        vm.prank(creator);
        address token = d.standardFactory.createToken{value: fee}(
            params("Harbor Coin", "HBR"), keccak256("std"), noPass()
        );
        CrypyStandardToken t = CrypyStandardToken(token);
        assertEq(t.totalSupply(), SUPPLY * UNIT);

        (address pair, uint256 lp) = addLiquidity(dex, token, (SUPPLY * UNIT) / 2);

        // Plain swaps both ways, no tax.
        vm.prank(alice);
        uint256[] memory out = dex.router.swapExactETHForTokens{value: liquidityCoin() / 100}(
            0, path(dex.router, token, true), alice, block.timestamp
        );
        assertEq(t.balanceOf(alice), out[1]);
        uint256 coinBefore = alice.balance;
        vm.startPrank(alice);
        t.approve(address(dex.router), out[1]);
        dex.router.swapExactTokensForETH(out[1], 0, path(dex.router, token, false), alice, block.timestamp);
        vm.stopPrank();
        assertGt(alice.balance, coinBefore);

        // Time lock: nothing until the date, then everything.
        CrypyLock lock = d.lock;
        uint256 lockFee = lock.fee();
        uint256 end = block.timestamp + 30 days;
        vm.startPrank(creator);
        IERC20(pair).approve(address(lock), lp);
        uint256 id = lock.createLock{value: lockFee}(pair, lp, creator, end, end, noPass());
        vm.expectRevert();
        lock.withdraw(id);
        vm.stopPrank();
        vm.warp(end);
        vm.prank(creator);
        assertEq(lock.withdraw(id), lp);
        assertEq(IERC20(pair).balanceOf(creator), lp);

        vm.prank(creator);
        t.renounceOwnership();
        assertEq(t.owner(), address(0));
    }

    function test_fork_secondExchangePoolAndLock() public onFork {
        Dex memory dex = otherDex();
        if (bytes(dex.name).length == 0) vm.skip(true);
        uint256 fee = d.standardFactory.fee();
        vm.prank(creator);
        address token = d.standardFactory.createToken{value: fee}(
            params("Meadow Coin", "MDW"), keccak256("other"), noPass()
        );
        (address pair, uint256 lp) = addLiquidity(dex, token, (SUPPLY * UNIT) / 4);
        uint256 lockFee = d.lock.fee();
        vm.startPrank(creator);
        IERC20(pair).approve(address(d.lock), lp);
        d.lock.createLock{value: lockFee}(
            pair, lp, creator, block.timestamp + 1 days, block.timestamp + 1 days, noPass()
        );
        vm.stopPrank();
        assertEq(d.lock.totalLocked(pair), lp);
    }

    function test_fork_guardianPausesNewCreations() public onFork {
        // The guardian (Safe) can pause new creations at once (the rollback switch); existing tokens are untouched.
        uint256 fee = d.standardFactory.fee();
        vm.prank(creator);
        address token =
            d.standardFactory.createToken{value: fee}(params("Ember Coin", "EMB"), keccak256("p1"), noPass());
        vm.prank(safe);
        d.standardFactory.setCreationPaused(true);
        vm.prank(creator);
        vm.expectRevert();
        d.standardFactory.createToken{value: fee}(params("Ember Coin", "EMB"), keccak256("p2"), noPass());
        vm.prank(creator);
        assertTrue(IERC20(token).transfer(alice, 1));

        // The tax factory and the lock pause the same way; resuming works at once too.
        uint256 taxFee = d.taxFactory.fee();
        uint256 lockFee = d.lock.fee();
        vm.startPrank(safe);
        d.taxFactory.setCreationPaused(true);
        d.lock.setCreationPaused(true);
        vm.stopPrank();
        vm.startPrank(creator);
        IERC20(token).approve(address(d.lock), 1000);
        vm.expectRevert();
        d.lock.createLock{value: lockFee}(
            token, 1000, creator, block.timestamp + 1 days, block.timestamp + 1 days, noPass()
        );
        vm.stopPrank();
        vm.prank(safe);
        d.lock.setCreationPaused(false);
        vm.prank(creator);
        d.lock.createLock{value: lockFee}(
            token, 1000, creator, block.timestamp + 1 days, block.timestamp + 1 days, noPass()
        );
        assertEq(d.lock.totalLocked(token), 1000);
        vm.prank(safe);
        d.standardFactory.setCreationPaused(false);
        vm.prank(creator);
        d.standardFactory.createToken{value: fee}(params("Ember Coin", "EMB"), keccak256("p3"), noPass());
        assertTrue(d.taxFactory.creationPaused());
        assertGt(taxFee, 0);
    }
}

contract CrypyForkBsc is CrypyForkBase {
    function rpcEnv() internal pure override returns (string memory) {
        return "BSC_RPC_URL";
    }

    function defaultRpc() internal pure override returns (string memory) {
        return "https://bsc-rpc.publicnode.com";
    }

    function chainId() internal pure override returns (uint256) {
        return 56;
    }

    function mainDex() internal pure override returns (Dex memory) {
        // PancakeSwap v2 router and pool code hash (as in the website's lib/token-creator/onchain.ts).
        return Dex({
            name: "PancakeSwap v2",
            router: IV2Router(0x10ED43C718714eb63d5aA57B78B54704E256024E),
            initCodeHash: 0x00fb7f630766e6a796048ea87d01acd3068e8ff67d078148a3fa3f4a84f69bd5
        });
    }

    function otherDex() internal pure override returns (Dex memory) {
        return Dex({name: "", router: IV2Router(address(0)), initCodeHash: bytes32(0)});
    }

    function liquidityCoin() internal pure override returns (uint256) {
        return 5 ether; // BNB
    }
}

contract CrypyForkEthereum is CrypyForkBase {
    function rpcEnv() internal pure override returns (string memory) {
        return "ETH_RPC_URL";
    }

    function defaultRpc() internal pure override returns (string memory) {
        return "https://ethereum-rpc.publicnode.com";
    }

    function chainId() internal pure override returns (uint256) {
        return 1;
    }

    function mainDex() internal pure override returns (Dex memory) {
        return Dex({
            name: "Uniswap v2",
            router: IV2Router(0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D),
            initCodeHash: 0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f
        });
    }

    function otherDex() internal pure override returns (Dex memory) {
        return Dex({
            name: "SushiSwap v2",
            router: IV2Router(0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F),
            initCodeHash: 0xe18a34eb0e04b04f7a0ac29a6e80748dca96319b42c54d679cb821dca90c6303
        });
    }

    function liquidityCoin() internal pure override returns (uint256) {
        return 2 ether; // ETH
    }
}

contract CrypyForkBaseChain is CrypyForkBase {
    function rpcEnv() internal pure override returns (string memory) {
        return "BASE_RPC_URL";
    }

    function defaultRpc() internal pure override returns (string memory) {
        return "https://base-rpc.publicnode.com";
    }

    function chainId() internal pure override returns (uint256) {
        return 8453;
    }

    function mainDex() internal pure override returns (Dex memory) {
        // Uniswap v2 on Base (Uniswap's v2 deployments page).
        return Dex({
            name: "Uniswap v2",
            router: IV2Router(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24),
            initCodeHash: 0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f
        });
    }

    /// @dev Aerodrome has its own router shape; it is tested in CrypyForkAerodrome below.
    function otherDex() internal pure override returns (Dex memory) {
        return Dex({name: "", router: IV2Router(address(0)), initCodeHash: bytes32(0)});
    }

    function liquidityCoin() internal pure override returns (uint256) {
        return 2 ether; // ETH
    }
}

contract CrypyForkArbitrum is CrypyForkBase {
    function rpcEnv() internal pure override returns (string memory) {
        return "ARB_RPC_URL";
    }

    function defaultRpc() internal pure override returns (string memory) {
        return "https://arbitrum-one-rpc.publicnode.com";
    }

    function chainId() internal pure override returns (uint256) {
        return 42161;
    }

    function mainDex() internal pure override returns (Dex memory) {
        return Dex({
            name: "Uniswap v2",
            router: IV2Router(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24),
            initCodeHash: 0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f
        });
    }

    function otherDex() internal pure override returns (Dex memory) {
        // Camelot AMM v2 (Camelot's docs); its pool code hash was confirmed against getPair on-chain.
        return Dex({
            name: "Camelot v2",
            router: IV2Router(0xc873fEcbd354f5A56E00E710B90EF4201db2448d),
            initCodeHash: 0xa856464ae65f7619087bc369daaf7e387dae1e5af69cfa7935850ebf754b04c1
        });
    }

    function liquidityCoin() internal pure override returns (uint256) {
        return 2 ether; // ETH
    }
}

interface IAeroRouter {
    struct Route {
        address from;
        address to;
        bool stable;
        address factory;
    }

    function addLiquidityETH(
        address token,
        bool stable,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        address to,
        uint256 deadline
    ) external payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity);

    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        Route[] calldata routes,
        address to,
        uint256 deadline
    ) external;

    function swapExactETHForTokensSupportingFeeOnTransferTokens(
        uint256 amountOutMin,
        Route[] calldata routes,
        address to,
        uint256 deadline
    ) external payable;
}

interface IAeroFactory {
    function getPool(address a, address b, bool stable) external view returns (address);
    function implementation() external view returns (address);
}

interface IAeroPool {
    function poolFees() external view returns (address);
    function claimable0(address) external view returns (uint256);
    function claimable1(address) external view returns (uint256);
    function token0() external view returns (address);
}

/// @dev Aerodrome on a Base fork: volatile pool address as the website computes it, LP lock, and why tax tokens are
///      kept off Aerodrome (the pool's fee transfer to its fee contract is taxed like any other transfer).
contract CrypyForkAerodrome is CrypyForkBaseChain {
    IAeroRouter internal constant AERO = IAeroRouter(0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43);
    IAeroFactory internal constant AERO_FACTORY = IAeroFactory(0x420DD381b31aEf6683db6B902084cB0FFECe40Da);
    address internal constant WETH_BASE = 0x4200000000000000000000000000000000000006;

    function aeroPool(address token) internal view returns (address) {
        (address t0, address t1) = token < WETH_BASE ? (token, WETH_BASE) : (WETH_BASE, token);
        bytes32 initHash = keccak256(
            abi.encodePacked(
                hex"3d602d80600a3d3981f3363d3d373d3d3d363d73",
                AERO_FACTORY.implementation(),
                hex"5af43d82803e903d91602b57fd5bf3"
            )
        );
        bytes32 salt = keccak256(abi.encodePacked(t0, t1, false));
        return address(
            uint160(uint256(keccak256(abi.encodePacked(hex"ff", address(AERO_FACTORY), salt, initHash))))
        );
    }

    function aeroAdd(address token, uint256 tokens) internal returns (address pool, uint256 lp) {
        vm.startPrank(creator);
        IERC20(token).approve(address(AERO), tokens);
        (,, lp) = AERO.addLiquidityETH{value: 1 ether}(token, false, tokens, 0, 0, creator, block.timestamp);
        vm.stopPrank();
        pool = AERO_FACTORY.getPool(token, WETH_BASE, false);
        assertEq(pool, aeroPool(token), "Aerodrome pool address differs from the website's CREATE2 math");
        assertEq(IERC20(pool).balanceOf(creator), lp);
    }

    function test_fork_aerodromePoolAndLock() public onFork {
        uint256 fee = d.standardFactory.fee();
        vm.prank(creator);
        address token = d.standardFactory.createToken{value: fee}(
            params("Dune Coin", "DUNE"), keccak256("aero"), noPass()
        );
        (address pool, uint256 lp) = aeroAdd(token, (SUPPLY * UNIT) / 4);
        uint256 lockFee = d.lock.fee();
        uint256 end = block.timestamp + 7 days;
        vm.startPrank(creator);
        IERC20(pool).approve(address(d.lock), lp);
        uint256 id = d.lock.createLock{value: lockFee}(pool, lp, creator, end, end, noPass());
        vm.stopPrank();
        assertEq(d.lock.totalLocked(pool), lp);
        vm.warp(end);
        vm.prank(creator);
        assertEq(d.lock.withdraw(id), lp);
    }

    function test_fork_aerodromeTaxesTheFeeTransfer() public onFork {
        uint256 fee = d.taxFactory.fee();
        TaxConfig memory c = taxConfig();
        c.cooldown = 0;
        vm.prank(creator);
        address token = d.taxFactory.createToken{value: fee}(
            params("Mesa Coin", "MESA"), c, keccak256("aerotax"), noPass()
        );
        (address pool,) = aeroAdd(token, (SUPPLY * UNIT) / 4);
        vm.startPrank(creator);
        CrypyTaxToken(token).setPool(pool, true);
        CrypyTaxToken(token).openTrading();
        vm.stopPrank();

        // Alice buys, then sells: the pool's 0.3% fee in the token goes to its fee contract, and the token taxes it.
        IAeroRouter.Route[] memory buy = new IAeroRouter.Route[](1);
        buy[0] = IAeroRouter.Route(WETH_BASE, token, false, address(AERO_FACTORY));
        vm.prank(alice);
        AERO.swapExactETHForTokensSupportingFeeOnTransferTokens{value: 0.01 ether}(
            0, buy, alice, block.timestamp
        );
        uint256 amount = IERC20(token).balanceOf(alice) / 2;
        address poolFees = IAeroPool(pool).poolFees();
        uint256 before = IERC20(token).balanceOf(poolFees);
        IAeroRouter.Route[] memory sell = new IAeroRouter.Route[](1);
        sell[0] = IAeroRouter.Route(token, WETH_BASE, false, address(AERO_FACTORY));
        vm.startPrank(alice);
        IERC20(token).approve(address(AERO), amount);
        AERO.swapExactTokensForETHSupportingFeeOnTransferTokens(amount, 0, sell, alice, block.timestamp);
        vm.stopPrank();
        uint256 received = IERC20(token).balanceOf(poolFees) - before;
        // The pool sent its fee (30 bps of what arrived after the 5% sell tax), but the fee contract got less:
        // the transfer out of the marked pool counts as a buy and pays the 3% buy tax.
        uint256 arrived = (amount * 9500) / 10_000;
        uint256 poolFee = (arrived * 30) / 10_000;
        assertLt(received, poolFee, "fee contract should receive less than the pool credited");
    }
}
