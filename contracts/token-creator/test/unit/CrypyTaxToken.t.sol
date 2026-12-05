// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams, CrypyTokenBase} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyTaxToken, TaxConfig} from "../../src/tokens/CrypyTaxToken.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Errors} from "@openzeppelin/contracts/utils/Errors.sol";

contract CrypyTaxTokenTest is Fixtures {
    CrypyTaxToken internal t;

    uint256 internal constant TOTAL = SUPPLY * UNIT;

    function setUp() public {
        t = newTaxToken(fullTaxConfig());
        // Give trading wallets and the pool some tokens (creator is exempt as owner).
        vm.startPrank(creator);
        t.transfer(pool, TOTAL / 2);
        t.transfer(alice, TOTAL / 100);
        t.transfer(bob, TOTAL / 100);
        vm.stopPrank();
    }

    function _open() internal {
        vm.prank(creator);
        t.openTrading();
    }

    function _deployExpectRevert(TaxConfig memory c, bytes memory err) internal {
        TokenParams memory p = baseParams(creator);
        vm.expectRevert(err);
        new CrypyTaxToken(p, c);
    }

    // ================================================ deploy

    function test_deploySettings() public view {
        assertEq(t.buyTaxBps(), 300);
        assertEq(t.sellTaxBps(), 500);
        assertEq(t.transferTaxBps(), 100);
        assertEq(t.maxTx(), TOTAL / 100);
        assertEq(t.maxWallet(), TOTAL / 50);
        assertEq(t.cooldown(), 30);
        assertTrue(t.isPool(pool));
        assertTrue(t.isExempt(creator), "owner is exempt");
        assertFalse(t.tradingOpen());
        assertEq(t.tradingOpenedAt(), 0);
        assertEq(t.autoOpenAt(), block.timestamp + 30 days);
        (address[] memory w, uint16[] memory s) = t.taxWallets();
        assertEq(w.length, 3);
        assertEq(s[0] + s[1] + s[2], 10_000);
        assertEq(t.pools().length, 1);
        assertEq(t.exemptList().length, 1);
    }

    function test_noLimitsWhenZero() public {
        CrypyTaxToken u = newTaxToken(emptyTaxConfig());
        assertEq(u.maxTx(), type(uint256).max);
        assertEq(u.maxWallet(), type(uint256).max);
        assertEq(u.cooldown(), 0);
        assertEq(u.buyTaxBps(), 0);
    }

    function test_noOwnerOpensTradingAtBirth() public {
        TokenParams memory p = baseParams(address(0));
        CrypyTaxToken u = new CrypyTaxToken(p, fullTaxConfig());
        assertTrue(u.tradingOpen());
        assertEq(u.tradingOpenedAt(), block.timestamp);
        assertEq(u.owner(), address(0));
        assertFalse(u.isExempt(creator));
        assertEq(u.exemptList().length, 0);
    }

    // ------------------------------------------------ tax limits at the edge

    function test_buyTaxEdge() public {
        TaxConfig memory c = fullTaxConfig();
        c.buyTaxBps = 1000; // 10%: ok
        assertEq(newTaxToken(c).buyTaxBps(), 1000);
        c.buyTaxBps = 1001; // 10.01%: fails
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.TaxTooHigh.selector));
    }

    function test_sellTaxEdge() public {
        TaxConfig memory c = fullTaxConfig();
        c.sellTaxBps = 1000;
        assertEq(newTaxToken(c).sellTaxBps(), 1000);
        c.sellTaxBps = 1001;
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.TaxTooHigh.selector));
    }

    function test_transferTaxEdge() public {
        TaxConfig memory c = fullTaxConfig();
        c.transferTaxBps = 500; // 5%: ok
        assertEq(newTaxToken(c).transferTaxBps(), 500);
        c.transferTaxBps = 501; // 5.01%: fails
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.TaxTooHigh.selector));
    }

    function test_maxTxEdge() public {
        TaxConfig memory c = fullTaxConfig();
        c.maxTx = (TOTAL * 50) / 10_000; // 0.5%: ok
        assertEq(newTaxToken(c).maxTx(), TOTAL / 200);
        c.maxTx = (TOTAL * 50) / 10_000 - 1; // just below: fails
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.MaxTxTooLow.selector));
    }

    function test_hugeLimitsAtDeployMeanNoLimit() public {
        TaxConfig memory c = fullTaxConfig();
        c.maxTx = type(uint256).max;
        c.maxWallet = type(uint256).max;
        CrypyTaxToken u = newTaxToken(c);
        assertEq(u.maxTx(), type(uint256).max);
        assertEq(u.maxWallet(), type(uint256).max);
    }

    function test_maxWalletEdge() public {
        TaxConfig memory c = fullTaxConfig();
        c.maxWallet = TOTAL / 100; // 1%: ok
        assertEq(newTaxToken(c).maxWallet(), TOTAL / 100);
        c.maxWallet = (TOTAL * 99) / 10_000; // 0.99%: fails
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.MaxWalletTooLow.selector));
    }

    function test_cooldownEdge() public {
        TaxConfig memory c = fullTaxConfig();
        c.cooldown = 60; // ok
        assertEq(newTaxToken(c).cooldown(), 60);
        c.cooldown = 61; // fails
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.CooldownTooLong.selector));
    }

    // ------------------------------------------------ tax wallets rules

    function test_taxNeedsWallets() public {
        TaxConfig memory c = emptyTaxConfig();
        c.transferTaxBps = 1;
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.InvalidTaxWallets.selector));
        c.transferTaxBps = 0;
        c.buyTaxBps = 1;
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.InvalidTaxWallets.selector));
        c.buyTaxBps = 0;
        c.sellTaxBps = 1;
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.InvalidTaxWallets.selector));
    }

    function test_taxWalletRules() public {
        bytes memory err = abi.encodeWithSelector(CrypyTaxToken.InvalidTaxWallets.selector);
        TaxConfig memory c = fullTaxConfig();

        // length mismatch
        c.taxShares = new uint16[](2);
        _deployExpectRevert(c, err);

        // more than 3 wallets
        c = fullTaxConfig();
        c.taxWallets = new address[](4);
        c.taxShares = new uint16[](4);
        for (uint256 i; i < 4; ++i) {
            c.taxWallets[i] = address(uint160(100 + i));
            c.taxShares[i] = 2500;
        }
        _deployExpectRevert(c, err);

        // zero address
        c = fullTaxConfig();
        c.taxWallets[1] = address(0);
        _deployExpectRevert(c, err);

        // zero share
        c = fullTaxConfig();
        c.taxShares[0] = 0;
        c.taxShares[1] = 8000;
        _deployExpectRevert(c, err);

        // duplicate
        c = fullTaxConfig();
        c.taxWallets[2] = marketing;
        _deployExpectRevert(c, err);

        // shares not 100%
        c = fullTaxConfig();
        c.taxShares[2] = 1999;
        _deployExpectRevert(c, err);
        c.taxShares[2] = 2001;
        _deployExpectRevert(c, err);
    }

    function test_taxWalletCanNotBeTheToken() public {
        bytes memory err = abi.encodeWithSelector(CrypyTaxToken.InvalidTaxWallets.selector);
        vm.prank(creator);
        address[] memory w = new address[](1);
        w[0] = address(t);
        uint16[] memory s = new uint16[](1);
        s[0] = 10_000;
        vm.expectRevert(err);
        t.setTaxWallets(w, s);
    }

    function test_setTaxWallets() public {
        address[] memory w = new address[](1);
        w[0] = carol;
        uint16[] memory s = new uint16[](1);
        s[0] = 10_000;
        vm.prank(creator);
        t.setTaxWallets(w, s);
        (address[] memory w2,) = t.taxWallets();
        assertEq(w2[0], carol);
        _open();
        vm.prank(alice);
        t.transfer(bob, 10_000);
        assertEq(t.balanceOf(carol), 100); // 1% transfer tax, all to carol
    }

    function test_emptyTaxWalletsOnlyWhenNoTax() public {
        vm.prank(creator);
        vm.expectRevert(CrypyTaxToken.InvalidTaxWallets.selector);
        t.setTaxWallets(new address[](0), new uint16[](0));

        vm.startPrank(creator);
        t.setTaxes(0, 0, 0);
        t.setTaxWallets(new address[](0), new uint16[](0));
        vm.stopPrank();
        (address[] memory w,) = t.taxWallets();
        assertEq(w.length, 0);
    }

    // ================================================ trading start

    function test_tradingClosedBlocksNonExempt() public {
        vm.prank(alice);
        vm.expectRevert(CrypyTaxToken.TradingNotOpen.selector);
        t.transfer(bob, 1);
        vm.prank(pool);
        vm.expectRevert(CrypyTaxToken.TradingNotOpen.selector);
        t.transfer(alice, 1);
    }

    function test_exemptCanMoveBeforeOpen() public {
        // owner adds liquidity before opening
        vm.prank(creator);
        t.transfer(pool, 1000);
        // exempt receiver also works
        vm.prank(creator);
        t.setExempt(carol, true);
        vm.prank(alice);
        t.transfer(carol, 1000);
        assertEq(t.balanceOf(carol), 1000);
    }

    function test_openTradingOnceNeverClose() public {
        vm.expectEmit(false, false, false, true);
        emit CrypyTaxToken.TradingOpened(block.timestamp);
        _open();
        assertTrue(t.tradingOpen());
        assertEq(t.tradingOpenedAt(), block.timestamp);
        vm.prank(creator);
        vm.expectRevert(CrypyTaxToken.TradingAlreadyOpen.selector);
        t.openTrading();
    }

    function test_onlyOwnerOpens() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        t.openTrading();
    }

    function test_autoOpenAfter30Days() public {
        vm.warp(block.timestamp + 30 days - 1);
        assertFalse(t.tradingOpen());
        vm.warp(block.timestamp + 1);
        assertTrue(t.tradingOpen());
        assertEq(t.tradingOpenedAt(), t.autoOpenAt());
        vm.prank(alice);
        t.transfer(bob, 100);
        vm.prank(creator);
        vm.expectRevert(CrypyTaxToken.TradingAlreadyOpen.selector);
        t.openTrading();
    }

    function test_renounceOpensTrading() public {
        vm.prank(creator);
        t.renounceOwnership();
        assertTrue(t.tradingOpen());
        assertEq(t.owner(), address(0));
    }

    function test_renounceAfterOpenKeepsOpenTime() public {
        _open();
        uint256 openedAt = t.tradingOpenedAt();
        vm.warp(block.timestamp + 100);
        vm.prank(creator);
        t.renounceOwnership();
        assertEq(t.tradingOpenedAt(), openedAt);
    }

    // ================================================ tax maths

    function test_buyTaxSplit() public {
        _open();
        uint256 amount = 1_000_000; // small, under limits
        vm.prank(pool);
        t.transfer(carol, amount);
        uint256 tax = (amount * 300) / 10_000; // 30000
        assertEq(t.balanceOf(carol), amount - tax);
        assertEq(t.balanceOf(marketing), (tax * 5000) / 10_000);
        assertEq(t.balanceOf(team), (tax * 3000) / 10_000);
        assertEq(t.balanceOf(liquidity), tax - (tax * 5000) / 10_000 - (tax * 3000) / 10_000);
        assertEq(t.balanceOf(address(t)), 0, "token never holds tax");
    }

    function test_sellTax() public {
        _open();
        uint256 poolBefore = t.balanceOf(pool);
        vm.prank(alice);
        t.transfer(pool, 10_000);
        assertEq(t.balanceOf(pool) - poolBefore, 9500);
        assertEq(t.balanceOf(marketing) + t.balanceOf(team) + t.balanceOf(liquidity), 500);
    }

    function test_transferTax() public {
        _open();
        vm.prank(alice);
        t.transfer(carol, 10_000);
        assertEq(t.balanceOf(carol), 9900);
    }

    function test_roundingRemainderGoesToLastWallet() public {
        _open();
        // tax = 7 * 300 / 10000 = 0 -> no tax at all on dust
        vm.prank(pool);
        t.transfer(carol, 7);
        assertEq(t.balanceOf(carol), 7);
        // tax = 34 (buy 3% of 1134) -> 17 / 10 / 7 (remainder to last)
        vm.warp(block.timestamp + 31);
        vm.prank(pool);
        t.transfer(carol, 1134);
        assertEq(t.balanceOf(marketing), 17);
        assertEq(t.balanceOf(team), 10);
        assertEq(t.balanceOf(liquidity), 7);
    }

    function test_tinyTaxSkipsZeroParts() public {
        _open();
        // tax = 1: marketing 0, team 0, liquidity 1
        vm.prank(alice);
        t.transfer(carol, 100);
        assertEq(t.balanceOf(marketing), 0);
        assertEq(t.balanceOf(liquidity), 1);
        assertEq(t.balanceOf(carol), 99);
    }

    function test_exemptPaysNoTax() public {
        _open();
        vm.prank(creator);
        t.transfer(carol, 10_000);
        assertEq(t.balanceOf(carol), 10_000);
        vm.prank(carol);
        vm.warp(block.timestamp + 1);
        // carol (not exempt) sending to the owner (exempt): no tax either
        t.transfer(creator, 10_000);
        assertEq(t.balanceOf(carol), 0);
    }

    function test_burnAndMintIgnoreTax() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyTaxToken u = new CrypyTaxToken(p, fullTaxConfig());
        vm.prank(creator);
        u.mint(alice, 1000);
        assertEq(u.balanceOf(alice), 1000);
        vm.prank(alice);
        u.burn(1000); // works even before trading opens
        assertEq(u.balanceOf(alice), 0);
    }

    // ================================================ limits

    function test_maxTxOnBuyAndSell() public {
        _open();
        uint256 m = t.maxTx();
        // buy at the limit: ok
        vm.prank(pool);
        t.transfer(carol, m);
        // buy above: fails
        vm.warp(block.timestamp + 31);
        vm.prank(pool);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.MaxTxExceeded.selector, m + 1, m));
        t.transfer(carol, m + 1);
        // sell above: fails
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.MaxTxExceeded.selector, m + 1, m));
        t.transfer(pool, m + 1);
        // sell at the limit: ok
        vm.prank(alice);
        t.transfer(pool, m);
    }

    function test_maxTxNotOnWalletTransfers() public {
        _open();
        uint256 m = t.maxTx();
        vm.prank(creator);
        t.transfer(alice, m * 3);
        vm.prank(alice);
        t.transfer(carol, m * 2);
        assertGt(t.balanceOf(carol), m);
    }

    function test_maxWalletOnBuy() public {
        _open();
        uint256 mw = t.maxWallet(); // 2%
        uint256 m = t.maxTx(); // 1%
        // carol buys 1% twice -> ~1.94%: ok
        vm.prank(pool);
        t.transfer(carol, m);
        vm.warp(block.timestamp + 31);
        vm.prank(pool);
        t.transfer(carol, m);
        assertLe(t.balanceOf(carol), mw);
        // third buy pushes past 2%: fails
        vm.warp(block.timestamp + 31);
        vm.prank(pool);
        vm.expectRevert();
        t.transfer(carol, m);
    }

    function test_maxWalletExactEdge() public {
        TaxConfig memory c = fullTaxConfig();
        c.buyTaxBps = 0;
        c.maxTx = 0;
        CrypyTaxToken u = newTaxToken(c);
        vm.startPrank(creator);
        u.transfer(pool, TOTAL / 2);
        u.openTrading();
        vm.stopPrank();
        uint256 mw = u.maxWallet();
        vm.prank(pool);
        u.transfer(carol, mw); // exactly the max: ok
        vm.warp(block.timestamp + 31);
        vm.prank(pool);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.MaxWalletExceeded.selector, mw + 1, mw));
        u.transfer(carol, 1);
    }

    function test_cooldown() public {
        _open();
        vm.prank(pool);
        t.transfer(carol, 1000);
        uint256 readyAt = block.timestamp + 30;
        vm.warp(block.timestamp + 29);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.CooldownActive.selector, readyAt));
        t.transfer(pool, 100);
        vm.warp(block.timestamp + 1);
        vm.prank(carol);
        t.transfer(pool, 100);
        assertEq(t.lastTradeAt(carol), block.timestamp);
    }

    function test_cooldownSkipsPoolToPool() public {
        vm.startPrank(creator);
        t.setPool(pool2, true);
        t.openTrading();
        vm.stopPrank();
        vm.prank(pool);
        t.transfer(pool2, 1000);
        vm.prank(pool);
        t.transfer(pool2, 1000);
        assertEq(t.lastTradeAt(pool), 0);
    }

    function test_noCooldownRecordsNothing() public {
        vm.startPrank(creator);
        t.setCooldown(0);
        t.openTrading();
        vm.stopPrank();
        vm.prank(pool);
        t.transfer(carol, 1000);
        vm.prank(carol);
        t.transfer(pool, 100);
        assertEq(t.lastTradeAt(carol), 0);
    }

    // ================================================ one-way rules

    function test_taxesOnlyGoDown() public {
        _open();
        vm.startPrank(creator);
        vm.expectRevert(CrypyTaxToken.TaxIncreaseNotAllowed.selector);
        t.setTaxes(301, 500, 100);
        vm.expectRevert(CrypyTaxToken.TaxIncreaseNotAllowed.selector);
        t.setTaxes(300, 501, 100);
        vm.expectRevert(CrypyTaxToken.TaxIncreaseNotAllowed.selector);
        t.setTaxes(300, 500, 101);
        t.setTaxes(300, 500, 100); // same: ok
        t.setTaxes(100, 200, 0);
        vm.expectRevert(CrypyTaxToken.TaxIncreaseNotAllowed.selector);
        t.setTaxes(100, 200, 1); // a removed tax can not come back
        vm.stopPrank();
        assertEq(t.buyTaxBps(), 100);
        assertEq(t.sellTaxBps(), 200);
        assertEq(t.transferTaxBps(), 0);
    }

    function test_taxesOnlyGoDownBeforeOpenToo() public {
        vm.prank(creator);
        vm.expectRevert(CrypyTaxToken.TaxIncreaseNotAllowed.selector);
        t.setTaxes(301, 500, 100);
    }

    function test_maxTxOnlyUp() public {
        _open();
        uint256 m = t.maxTx();
        vm.startPrank(creator);
        vm.expectRevert(CrypyTaxToken.LimitDecreaseNotAllowed.selector);
        t.setMaxTx(m - 1);
        t.setMaxTx(m + 1);
        assertEq(t.maxTx(), m + 1);
        t.setMaxTx(0); // remove
        assertEq(t.maxTx(), type(uint256).max);
        vm.expectRevert(CrypyTaxToken.LimitDecreaseNotAllowed.selector);
        t.setMaxTx(m); // can not come back
        vm.stopPrank();
    }

    function test_maxWalletOnlyUp() public {
        _open();
        uint256 mw = t.maxWallet();
        vm.startPrank(creator);
        vm.expectRevert(CrypyTaxToken.LimitDecreaseNotAllowed.selector);
        t.setMaxWallet(mw - 1);
        t.setMaxWallet(mw + 1);
        assertEq(t.maxWallet(), mw + 1);
        t.setMaxWallet(0);
        assertEq(t.maxWallet(), type(uint256).max);
        vm.expectRevert(CrypyTaxToken.LimitDecreaseNotAllowed.selector);
        t.setMaxWallet(mw);
        vm.stopPrank();
    }

    function test_cooldownOnlyDown() public {
        _open();
        vm.startPrank(creator);
        vm.expectRevert(CrypyTaxToken.CooldownIncreaseNotAllowed.selector);
        t.setCooldown(31);
        t.setCooldown(10);
        assertEq(t.cooldown(), 10);
        t.setCooldown(0);
        vm.expectRevert(CrypyTaxToken.CooldownIncreaseNotAllowed.selector);
        t.setCooldown(1);
        vm.stopPrank();
    }

    function test_settersOnlyOwner() public {
        bytes memory err = abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice);
        vm.startPrank(alice);
        vm.expectRevert(err);
        t.setTaxes(0, 0, 0);
        vm.expectRevert(err);
        t.setMaxTx(0);
        vm.expectRevert(err);
        t.setMaxWallet(0);
        vm.expectRevert(err);
        t.setCooldown(0);
        vm.expectRevert(err);
        t.setTaxWallets(new address[](0), new uint16[](0));
        vm.expectRevert(err);
        t.setPool(carol, true);
        vm.expectRevert(err);
        t.setExempt(carol, true);
        vm.expectRevert(err);
        t.rescueToken(address(1), alice, 1);
        vm.expectRevert(err);
        t.rescueNative(payable(alice), 1);
        vm.expectRevert(err);
        t.renounceOwnership();
        vm.stopPrank();
    }

    function test_renounceFreezesEverything() public {
        vm.prank(creator);
        t.renounceOwnership();
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, creator));
        t.setExempt(carol, true);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, creator));
        t.setPool(carol, true);
    }

    // ================================================ pools and exempt lists

    function test_poolListRules() public {
        vm.startPrank(creator);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.InvalidAddress.selector, address(0)));
        t.setPool(address(0), true);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.InvalidAddress.selector, address(t)));
        t.setPool(address(t), true);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.InvalidAddress.selector, creator));
        t.setPool(creator, true); // exempt can not be a pool
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.AlreadyListed.selector, pool));
        t.setPool(pool, true);
        for (uint256 i = 1; i < 5; ++i) {
            t.setPool(address(uint160(0x1000 + i)), true);
        }
        assertEq(t.pools().length, 5);
        vm.expectRevert(CrypyTaxToken.ListFull.selector);
        t.setPool(address(0x2000), true);

        // removal before open: ok
        t.setPool(address(0x1002), false);
        assertFalse(t.isPool(address(0x1002)));
        assertEq(t.pools().length, 4);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.NotListed.selector, address(0x1002)));
        t.setPool(address(0x1002), false);

        // after open: add ok, remove fails
        t.openTrading();
        t.setPool(address(0x2000), true);
        vm.expectRevert(CrypyTaxToken.ListFrozenAfterLaunch.selector);
        t.setPool(pool, false);
        vm.stopPrank();
    }

    function test_exemptListRules() public {
        vm.startPrank(creator);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.InvalidAddress.selector, address(0)));
        t.setExempt(address(0), true);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.InvalidAddress.selector, pool));
        t.setExempt(pool, true); // a pool can not be exempt (would switch its taxes off)
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.AlreadyListed.selector, creator));
        t.setExempt(creator, true);
        for (uint256 i = 1; i < 10; ++i) {
            t.setExempt(address(uint160(0x1000 + i)), true);
        }
        assertEq(t.exemptList().length, 10);
        vm.expectRevert(CrypyTaxToken.ListFull.selector);
        t.setExempt(address(0x2000), true);

        t.setExempt(address(0x1001), false);
        assertFalse(t.isExempt(address(0x1001)));
        assertEq(t.exemptList().length, 9);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.NotListed.selector, address(0x1001)));
        t.setExempt(address(0x1001), false);

        t.openTrading();
        t.setExempt(address(0x2000), true);
        vm.expectRevert(CrypyTaxToken.ListFrozenAfterLaunch.selector);
        t.setExempt(address(0x1003), false);
        vm.stopPrank();
    }

    function test_deployListLimits() public {
        TaxConfig memory c = fullTaxConfig();
        c.exempt = new address[](10); // + owner = 11
        for (uint256 i; i < 10; ++i) {
            c.exempt[i] = address(uint160(0x3000 + i));
        }
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.ListFull.selector));

        c = fullTaxConfig();
        c.pools = new address[](6);
        for (uint256 i; i < 6; ++i) {
            c.pools[i] = address(uint160(0x4000 + i));
        }
        _deployExpectRevert(c, abi.encodeWithSelector(CrypyTaxToken.ListFull.selector));
    }

    function test_deployExemptAndPoolsListed() public {
        TaxConfig memory c = fullTaxConfig();
        c.exempt = new address[](1);
        c.exempt[0] = alice;
        CrypyTaxToken u = newTaxToken(c);
        assertTrue(u.isExempt(alice));
        assertEq(u.exemptList().length, 2);
    }

    // ================================================ rescue

    function test_rescueOtherToken() public {
        CrypyStandardToken other = new CrypyStandardToken(baseParams(creator));
        vm.prank(creator);
        other.transfer(address(t), 500);
        vm.expectEmit(true, true, false, true);
        emit CrypyTaxToken.Rescued(address(other), alice, 500);
        vm.prank(creator);
        t.rescueToken(address(other), alice, 500);
        assertEq(other.balanceOf(alice), 500);
    }

    function test_rescueOwnTokenFails() public {
        vm.prank(creator);
        vm.expectRevert(CrypyTaxToken.CannotRescueOwnToken.selector);
        t.rescueToken(address(t), alice, 1);
    }

    function test_rescueToZeroFails() public {
        vm.startPrank(creator);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.InvalidAddress.selector, address(0)));
        t.rescueToken(address(1), address(0), 1);
        vm.expectRevert(abi.encodeWithSelector(CrypyTaxToken.InvalidAddress.selector, address(0)));
        t.rescueNative(payable(address(0)), 1);
        vm.stopPrank();
    }

    function test_rescueNative() public {
        vm.deal(address(t), 1 ether); // forced coins (no receive function)
        vm.prank(creator);
        t.rescueNative(payable(alice), 1 ether);
        assertEq(alice.balance, 1 ether);
    }

    function test_rescueNativeTooMuchFails() public {
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Errors.InsufficientBalance.selector, uint256(0), uint256(1)));
        t.rescueNative(payable(alice), 1);
    }

    function test_tokenRejectsPlainCoins() public {
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        (bool ok,) = address(t).call{value: 1}("");
        assertFalse(ok);
    }

    // ================================================ selling always works

    function test_holderCanAlwaysSellMaxTx() public {
        _open();
        uint256 m = t.maxTx();
        vm.prank(creator);
        t.transfer(carol, m);
        vm.prank(carol);
        t.transfer(pool, m);
        assertEq(t.balanceOf(carol), 0);
    }

    function test_unmarkedPoolIsPlainTransferWithoutLimits() public {
        _open();
        // A real pool that the owner never marked: trades are plain transfers (transfer tax, no limits).
        address unmarked = makeAddr("unmarked");
        vm.prank(creator);
        t.transfer(unmarked, TOTAL / 4); // way above max wallet
        uint256 amount = t.maxTx() / 10;
        vm.prank(alice);
        t.transfer(unmarked, amount);
        assertEq(t.balanceOf(unmarked), TOTAL / 4 + amount - amount / 100);
    }

    // ================================================ CREATE2 of base token with mint cap
    function test_mintTaxTokenCap() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2 + 1;
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidMintCap.selector, SUPPLY * 2 + 1));
        new CrypyTaxToken(p, fullTaxConfig());
    }

    function test_rescueNativeToRejectingReceiverFails() public {
        vm.deal(address(t), 1);
        address payable rejecter = payable(address(new Rejecter()));
        vm.prank(creator);
        vm.expectRevert(bytes("no")); // the receiver's own error bubbles up
        t.rescueNative(rejecter, 1);
    }
}

contract Rejecter {
    receive() external payable {
        revert("no");
    }
}
