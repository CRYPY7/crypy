// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {CrypyTaxToken, TaxConfig} from "../../src/tokens/CrypyTaxToken.sol";
import {DiscountPass} from "../../src/factory/CrypyFactoryBase.sol";
import {CrypyStandardTokenFactory} from "../../src/factory/CrypyStandardTokenFactory.sol";
import {CrypyTaxTokenFactory} from "../../src/factory/CrypyTaxTokenFactory.sol";

contract CrypyFuzzTest is Fixtures {
    // ------------------------------------------------ token parameters

    function testFuzz_standardParams(
        uint8 dec,
        uint256 supply,
        uint256 mintCap,
        bool burnable,
        bool withOwner
    ) public {
        supply = bound(supply, 0, 2e15);
        mintCap = bound(mintCap, 0, 5e15);
        TokenParams memory p = baseParams(withOwner ? creator : address(0));
        p.decimals = dec;
        p.supply = supply;
        p.mintCap = mintCap;
        p.burnable = burnable;

        bool valid = dec >= 6 && dec <= 18 && supply >= 1 && supply <= 1e15
            && (mintCap == 0 || (withOwner && mintCap > supply && mintCap <= supply * 2));

        if (!valid) {
            vm.expectRevert();
            new CrypyStandardToken(p);
            return;
        }
        CrypyStandardToken t = new CrypyStandardToken(p);
        uint256 unit = 10 ** uint256(dec);
        assertEq(t.totalSupply(), supply * unit);
        assertEq(t.cap(), mintCap == 0 ? supply * unit : mintCap * unit);
        assertLe(t.cap(), 2 * t.initialSupply());
        assertLe(t.totalSupply(), t.cap());
        assertEq(t.owner(), withOwner ? creator : address(0));
    }

    function testFuzz_mintNeverPastCap(uint256 a, uint256 b) public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyStandardToken t = new CrypyStandardToken(p);
        a = bound(a, 0, SUPPLY * UNIT * 2);
        b = bound(b, 0, SUPPLY * UNIT * 2);
        vm.startPrank(creator);
        if (a <= t.remainingMintable()) {
            t.mint(alice, a);
        } else {
            vm.expectRevert();
            t.mint(alice, a);
        }
        if (b <= t.remainingMintable()) {
            t.mint(bob, b);
        } else {
            vm.expectRevert();
            t.mint(bob, b);
        }
        vm.stopPrank();
        assertLe(t.totalSupply(), t.cap());
        assertLe(t.totalMinted(), t.cap());
    }

    function testFuzz_taxConfigLimits(
        uint16 buy,
        uint16 sell,
        uint16 xfer,
        uint256 maxTxBps,
        uint256 maxWalletBps,
        uint32 cd
    ) public {
        buy = uint16(bound(buy, 0, 1100));
        sell = uint16(bound(sell, 0, 1100));
        xfer = uint16(bound(xfer, 0, 600));
        maxTxBps = bound(maxTxBps, 0, 200); // in units of 0.01%
        maxWalletBps = bound(maxWalletBps, 0, 300);
        cd = uint32(bound(cd, 0, 120));
        TaxConfig memory c = fullTaxConfig();
        c.buyTaxBps = buy;
        c.sellTaxBps = sell;
        c.transferTaxBps = xfer;
        uint256 total = SUPPLY * UNIT;
        c.maxTx = (total * maxTxBps) / 10_000;
        c.maxWallet = (total * maxWalletBps) / 10_000;
        c.cooldown = cd;

        bool valid = buy <= 1000 && sell <= 1000 && xfer <= 500 && (maxTxBps == 0 || maxTxBps >= 50)
            && (maxWalletBps == 0 || maxWalletBps >= 100) && cd <= 60;
        if (!valid) {
            vm.expectRevert();
            newTaxToken(c);
            return;
        }
        CrypyTaxToken t = newTaxToken(c);
        assertLe(t.buyTaxBps(), 1000);
        assertLe(t.sellTaxBps(), 1000);
        assertLe(t.transferTaxBps(), 500);
        assertGe(t.maxTx(), (total * 50) / 10_000);
        assertGe(t.maxWallet(), total / 100);
        assertLe(t.cooldown(), 60);
    }

    // ------------------------------------------------ tax maths

    function _conservationToken(uint16 bps, uint16 s0, uint16 s1) internal returns (CrypyTaxToken t) {
        TaxConfig memory c = emptyTaxConfig();
        c.buyTaxBps = bps;
        c.sellTaxBps = bps * 2;
        c.transferTaxBps = bps;
        c.taxWallets = new address[](3);
        c.taxWallets[0] = marketing;
        c.taxWallets[1] = team;
        c.taxWallets[2] = liquidity;
        c.taxShares = new uint16[](3);
        c.taxShares[0] = s0;
        c.taxShares[1] = s1;
        c.taxShares[2] = 10_000 - s0 - s1;
        c.pools = new address[](1);
        c.pools[0] = pool;
        t = newTaxToken(c);
        vm.startPrank(creator);
        t.transfer(pool, SUPPLY * UNIT / 2);
        t.transfer(alice, SUPPLY * UNIT / 4);
        t.openTrading();
        vm.stopPrank();
    }

    function _taxTotal(CrypyTaxToken t) internal view returns (uint256) {
        return t.balanceOf(marketing) + t.balanceOf(team) + t.balanceOf(liquidity);
    }

    function testFuzz_taxConservation(uint256 amount, uint16 bps, uint16 s0, uint16 s1, uint8 kind) public {
        bps = uint16(bound(bps, 0, 500));
        s0 = uint16(bound(s0, 1, 9998));
        s1 = uint16(bound(s1, 1, 9999 - s0));
        CrypyTaxToken t = _conservationToken(bps, s0, s1);

        amount = bound(amount, 0, SUPPLY * UNIT / 4);
        kind = kind % 3;
        address from = kind == 0 ? pool : alice; // buy / sell / transfer
        address to = kind == 1 ? pool : bob;
        uint256 rate = kind == 1 ? uint256(bps) * 2 : bps;

        uint256 fromBefore = t.balanceOf(from);
        uint256 toBefore = t.balanceOf(to);
        vm.prank(from);
        t.transfer(to, amount);

        assertEq(fromBefore - t.balanceOf(from), amount, "sender pays exactly the amount");
        assertEq(t.balanceOf(to) - toBefore + _taxTotal(t), amount, "receiver + tax wallets == amount");
        assertEq(_taxTotal(t), (amount * rate) / 10_000, "tax never above the set rate");
        assertEq(t.totalSupply(), SUPPLY * UNIT);
        assertEq(t.balanceOf(address(t)), 0);
    }

    // ------------------------------------------------ one-way rules

    function testFuzz_oneWaySettings(uint16 b, uint16 s, uint16 x, uint256 mt, uint256 mw, uint32 cd) public {
        CrypyTaxToken t = newTaxToken(fullTaxConfig());
        vm.startPrank(creator);
        t.openTrading();

        uint16 b0 = t.buyTaxBps();
        uint16 s0 = t.sellTaxBps();
        uint16 x0 = t.transferTaxBps();
        if (b <= b0 && s <= s0 && x <= x0) {
            t.setTaxes(b, s, x);
        } else {
            vm.expectRevert(CrypyTaxToken.TaxIncreaseNotAllowed.selector);
            t.setTaxes(b, s, x);
        }
        assertLe(t.buyTaxBps(), b0);
        assertLe(t.sellTaxBps(), s0);
        assertLe(t.transferTaxBps(), x0);

        uint256 mt0 = t.maxTx();
        if (mt != 0 && mt < mt0) vm.expectRevert(CrypyTaxToken.LimitDecreaseNotAllowed.selector);
        t.setMaxTx(mt);
        assertGe(t.maxTx(), mt0);

        uint256 mw0 = t.maxWallet();
        if (mw != 0 && mw < mw0) vm.expectRevert(CrypyTaxToken.LimitDecreaseNotAllowed.selector);
        t.setMaxWallet(mw);
        assertGe(t.maxWallet(), mw0);

        uint32 cd0 = t.cooldown();
        if (cd > cd0) vm.expectRevert(CrypyTaxToken.CooldownIncreaseNotAllowed.selector);
        t.setCooldown(cd);
        assertLe(t.cooldown(), cd0);
        vm.stopPrank();
        assertTrue(t.tradingOpen());
    }

    // ------------------------------------------------ selling always works

    function testFuzz_holderCanAlwaysSellMaxTx(
        uint16 sell,
        uint256 maxTxBps,
        uint256 maxWalletBps,
        uint32 cd,
        uint256 buyAmount
    ) public {
        TaxConfig memory c = fullTaxConfig();
        c.sellTaxBps = uint16(bound(sell, 0, 1000));
        c.maxTx = (SUPPLY * UNIT * bound(maxTxBps, 50, 10_000)) / 10_000;
        c.maxWallet = (SUPPLY * UNIT * bound(maxWalletBps, 100, 10_000)) / 10_000;
        c.cooldown = uint32(bound(cd, 0, 60));
        CrypyTaxToken t = newTaxToken(c);
        vm.startPrank(creator);
        t.transfer(pool, SUPPLY * UNIT / 2);
        t.openTrading();
        vm.stopPrank();

        // carol buys from the pool (any amount allowed by the limits)
        uint256 maxBuy = t.maxTx() < t.maxWallet() ? t.maxTx() : t.maxWallet();
        if (maxBuy > t.balanceOf(pool)) maxBuy = t.balanceOf(pool);
        buyAmount = bound(buyAmount, 1, maxBuy);
        vm.prank(pool);
        t.transfer(carol, buyAmount);

        // then sells everything she can, up to max tx, once her cooldown passes
        vm.warp(block.timestamp + t.cooldown());
        uint256 bal = t.balanceOf(carol);
        uint256 sellAmount = bal < t.maxTx() ? bal : t.maxTx();
        vm.prank(carol);
        t.transfer(pool, sellAmount);
        assertEq(t.balanceOf(carol), bal - sellAmount);
    }

    // ------------------------------------------------ factory fee

    function testFuzz_exactFeeOnly(uint256 fee, uint256 sent) public {
        fee = bound(fee, 0, MAX_FEE);
        sent = bound(sent, 0, 1 ether);
        CrypyStandardTokenFactory f = new CrypyStandardTokenFactory(factoryConfig(fee));
        vm.deal(creator, sent);
        vm.prank(creator);
        if (sent != fee) vm.expectRevert();
        f.createToken{value: sent}(baseParams(creator), 0, noPass());
        assertEq(address(f).balance, 0);
        assertEq(treasury.balance, sent == fee ? fee : 0);
    }

    function testFuzz_passExpiry(uint256 expiryOffset, uint256 passFee) public {
        CrypyTaxTokenFactory f = new CrypyTaxTokenFactory(factoryConfig(TAX_FEE));
        vm.warp(1_800_000_000);
        expiryOffset = bound(expiryOffset, 0, 2 hours);
        passFee = bound(passFee, 0, TAX_FEE);
        // expiry from 1 hour in the past to 1 hour ahead
        uint256 expiry = block.timestamp - 1 hours + expiryOffset;
        DiscountPass memory pass = signPass(address(f), signerKey, creator, passFee, 9, expiry);
        vm.deal(creator, passFee);
        bool valid = expiry >= block.timestamp && expiry - block.timestamp <= 10 minutes;
        vm.prank(creator);
        if (!valid) vm.expectRevert();
        f.createToken{value: passFee}(baseParams(creator), fullTaxConfig(), 0, pass);
        assertEq(f.passNonceUsed(9), valid);
        assertEq(address(f).balance, 0);
    }

    function testFuzz_predictAddressMatches(bytes32 salt, uint256 seed) public {
        address who = vm.addr(bound(seed, 1, 1e30));
        CrypyStandardTokenFactory f = new CrypyStandardTokenFactory(factoryConfig(0));
        TokenParams memory p = baseParams(who);
        address predicted = f.predictAddress(who, p, salt);
        vm.prank(who);
        assertEq(f.createToken(p, salt, noPass()), predicted);
    }
}
