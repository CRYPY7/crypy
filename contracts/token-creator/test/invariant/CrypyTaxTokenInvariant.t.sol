// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyTaxToken, TaxConfig} from "../../src/tokens/CrypyTaxToken.sol";

/// @dev Drives a live tax token with random buys, sells, sends, burns, mints, time jumps and owner setting
///      changes. Rule breaks are counted in ghost variables that the invariants require to stay 0.
contract TaxTokenHandler is Test {
    CrypyTaxToken public immutable t;
    address public immutable owner;
    address public immutable pool;
    address[] public actors;
    address[] public taxWalletsAll;

    uint256 public ghostConservationBreaks;
    uint256 public ghostSellFailures;
    uint256 public ghostTightenings;
    uint256 public ghostSells;

    uint16 public lastBuy;
    uint16 public lastSell;
    uint16 public lastTransfer;
    uint256 public lastMaxTx;
    uint256 public lastMaxWallet;
    uint32 public lastCooldown;

    constructor(
        CrypyTaxToken token,
        address owner_,
        address pool_,
        address[] memory actors_,
        address[] memory w
    ) {
        t = token;
        owner = owner_;
        pool = pool_;
        actors = actors_;
        taxWalletsAll = w;
        _snapshot();
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function taxWalletCount() external view returns (uint256) {
        return taxWalletsAll.length;
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _taxSum() internal view returns (uint256 sum) {
        for (uint256 i; i < taxWalletsAll.length; ++i) {
            sum += t.balanceOf(taxWalletsAll[i]);
        }
    }

    function _snapshot() internal {
        lastBuy = t.buyTaxBps();
        lastSell = t.sellTaxBps();
        lastTransfer = t.transferTaxBps();
        lastMaxTx = t.maxTx();
        lastMaxWallet = t.maxWallet();
        lastCooldown = t.cooldown();
    }

    function _checkOneWay() internal {
        if (
            t.buyTaxBps() > lastBuy || t.sellTaxBps() > lastSell || t.transferTaxBps() > lastTransfer
                || t.maxTx() < lastMaxTx || t.maxWallet() < lastMaxWallet || t.cooldown() > lastCooldown
                || !t.tradingOpen()
        ) ghostTightenings++;
        _snapshot();
    }

    /// @dev Moves tokens and checks: sender pays exactly `amount`; receiver + tax wallets get exactly `amount`.
    function _move(address from, address to, uint256 amount) internal returns (bool ok) {
        if (from == to) return false;
        uint256 fromBefore = t.balanceOf(from);
        uint256 toBefore = t.balanceOf(to);
        uint256 taxBefore = _taxSum();
        vm.prank(from);
        try t.transfer(to, amount) {
            ok = true;
        } catch {
            return false;
        }
        bool toIsTaxWallet;
        for (uint256 i; i < taxWalletsAll.length; ++i) {
            if (taxWalletsAll[i] == to || taxWalletsAll[i] == from) toIsTaxWallet = true;
        }
        if (toIsTaxWallet) return true; // overlapping accounts: totals are checked by the supply invariant
        if (fromBefore - t.balanceOf(from) != amount) ghostConservationBreaks++;
        if ((t.balanceOf(to) - toBefore) + (_taxSum() - taxBefore) != amount) ghostConservationBreaks++;
    }

    // ------------------------------------------------ trading actions

    function buy(uint256 actorSeed, uint256 amount) external {
        amount = bound(amount, 0, t.balanceOf(pool));
        _move(pool, _actor(actorSeed), amount);
    }

    function sell(uint256 actorSeed, uint256 amount) external {
        address a = _actor(actorSeed);
        amount = bound(amount, 0, t.balanceOf(a));
        _move(a, pool, amount);
    }

    function send(uint256 fromSeed, uint256 toSeed, uint256 amount) external {
        address a = _actor(fromSeed);
        amount = bound(amount, 0, t.balanceOf(a));
        _move(a, _actor(toSeed), amount);
    }

    /// @dev The key safety property: a holder whose cooldown has passed can always sell up to max tx.
    function sellMax(uint256 actorSeed) external {
        address a = _actor(actorSeed);
        vm.warp(block.timestamp + t.cooldown());
        uint256 bal = t.balanceOf(a);
        uint256 amount = bal < t.maxTx() ? bal : t.maxTx();
        if (amount == 0) return;
        ghostSells++;
        if (!_move(a, pool, amount)) ghostSellFailures++;
    }

    function burn(uint256 actorSeed, uint256 amount) external {
        address a = _actor(actorSeed);
        amount = bound(amount, 0, t.balanceOf(a));
        vm.prank(a);
        t.burn(amount);
    }

    function mint(uint256 actorSeed, uint256 amount) external {
        amount = bound(amount, 0, t.cap());
        vm.prank(owner);
        try t.mint(_actor(actorSeed), amount) {} catch {}
    }

    function wait(uint256 secondsAhead) external {
        vm.warp(block.timestamp + bound(secondsAhead, 0, 2 days));
    }

    // ------------------------------------------------ owner tries to change settings (any direction)

    function ownerSetTaxes(uint16 b, uint16 s, uint16 x) external {
        vm.prank(owner);
        try t.setTaxes(uint16(bound(b, 0, 1200)), uint16(bound(s, 0, 1200)), uint16(bound(x, 0, 700))) {}
            catch {}
        _checkOneWay();
    }

    function ownerSetMaxTx(uint256 v) external {
        vm.prank(owner);
        try t.setMaxTx(bound(v, 0, t.totalSupply() * 2)) {} catch {}
        _checkOneWay();
    }

    function ownerSetMaxWallet(uint256 v) external {
        vm.prank(owner);
        try t.setMaxWallet(bound(v, 0, t.totalSupply() * 2)) {} catch {}
        _checkOneWay();
    }

    function ownerSetCooldown(uint32 v) external {
        vm.prank(owner);
        try t.setCooldown(uint32(bound(v, 0, 120))) {} catch {}
        _checkOneWay();
    }

    function ownerUnmarkPool() external {
        vm.prank(owner);
        try t.setPool(pool, false) {
            ghostTightenings++; // must never succeed after launch
        } catch {}
    }

    function ownerRemoveExempt() external {
        vm.prank(owner);
        try t.setExempt(owner, false) {
            ghostTightenings++; // must never succeed after launch
        } catch {}
    }

    function ownerSetTaxWallets(uint16 split) external {
        split = uint16(bound(split, 1, 9999));
        address[] memory w = new address[](2);
        w[0] = taxWalletsAll[0];
        w[1] = taxWalletsAll[3];
        uint16[] memory s = new uint16[](2);
        s[0] = split;
        s[1] = 10_000 - split;
        vm.prank(owner);
        t.setTaxWallets(w, s);
    }
}

contract CrypyTaxTokenInvariantTest is Fixtures {
    CrypyTaxToken internal t;
    TaxTokenHandler internal handler;
    address[] internal actors;
    address[] internal allTaxWallets;

    function setUp() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        t = new CrypyTaxToken(p, fullTaxConfig());

        actors.push(alice);
        actors.push(bob);
        actors.push(carol);
        actors.push(makeAddr("dave"));
        actors.push(makeAddr("erin"));

        allTaxWallets.push(marketing);
        allTaxWallets.push(team);
        allTaxWallets.push(liquidity);
        allTaxWallets.push(makeAddr("newTaxWallet"));

        vm.startPrank(creator);
        t.transfer(pool, (SUPPLY * UNIT) / 2);
        for (uint256 i; i < actors.length; ++i) {
            t.transfer(actors[i], (SUPPLY * UNIT) / 100);
        }
        t.openTrading();
        vm.stopPrank();

        handler = new TaxTokenHandler(t, creator, pool, actors, allTaxWallets);
        targetContract(address(handler));
    }

    function _sumBalances() internal view returns (uint256 sum) {
        sum = t.balanceOf(creator) + t.balanceOf(pool) + t.balanceOf(address(t));
        for (uint256 i; i < actors.length; ++i) {
            sum += t.balanceOf(actors[i]);
        }
        for (uint256 i; i < allTaxWallets.length; ++i) {
            sum += t.balanceOf(allTaxWallets[i]);
        }
    }

    function invariant_supplyNeverAboveCap() public view {
        assertLe(t.totalSupply(), t.cap());
        assertLe(t.totalMinted(), t.cap());
    }

    function invariant_sumOfBalancesEqualsSupply() public view {
        assertEq(_sumBalances(), t.totalSupply());
    }

    function invariant_taxWalletsPlusReceiverEqualAmount() public view {
        assertEq(handler.ghostConservationBreaks(), 0);
    }

    function invariant_holderCanAlwaysSellMaxTx() public view {
        assertEq(handler.ghostSellFailures(), 0);
    }

    function invariant_nothingTightensAfterLaunch() public view {
        assertEq(handler.ghostTightenings(), 0);
        assertTrue(t.tradingOpen());
        assertLe(t.buyTaxBps(), 300);
        assertLe(t.sellTaxBps(), 500);
        assertLe(t.transferTaxBps(), 100);
        assertGe(t.maxTx(), (SUPPLY * UNIT) / 100);
        assertGe(t.maxWallet(), (SUPPLY * UNIT) / 50);
        assertLe(t.cooldown(), 30);
        assertTrue(t.isPool(pool));
        assertTrue(t.isExempt(creator));
    }

    function invariant_tokenNeverHoldsTax() public view {
        assertEq(t.balanceOf(address(t)), 0);
    }
}
