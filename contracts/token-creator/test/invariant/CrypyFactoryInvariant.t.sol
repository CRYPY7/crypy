// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {CrypyTaxToken, TaxConfig} from "../../src/tokens/CrypyTaxToken.sol";
import {DiscountPass} from "../../src/factory/CrypyFactoryBase.sol";
import {CrypyStandardTokenFactory} from "../../src/factory/CrypyStandardTokenFactory.sol";
import {CrypyTaxTokenFactory} from "../../src/factory/CrypyTaxTokenFactory.sol";

/// @dev Random creations (right and wrong fees, with and without passes), fee changes and pauses.
contract FactoryHandler is Fixtures {
    CrypyStandardTokenFactory public immutable sf;
    CrypyTaxTokenFactory public immutable tf;

    uint256 public ghostFeesPaid;
    uint256 public ghostCreated;
    uint256 public ghostFactoryPower;
    uint256 public nonce;
    address[] public created;

    constructor(CrypyStandardTokenFactory s, CrypyTaxTokenFactory t) {
        sf = s;
        tf = t;
    }

    function createdCount() external view returns (uint256) {
        return created.length;
    }

    function _pass(address factory, address who, bool usePass, uint256 fee)
        internal
        returns (DiscountPass memory)
    {
        if (!usePass) return noPass();
        return signPass(factory, signerKey, who, fee / 2, ++nonce, block.timestamp + 5 minutes);
    }

    function createStandard(uint256 whoSeed, uint256 sent, bool usePass, bool exact) external {
        address who = vm.addr(bound(whoSeed, 1, 1000));
        uint256 fee = sf.fee();
        DiscountPass memory pass = _pass(address(sf), who, usePass, fee);
        uint256 due = usePass ? fee / 2 : fee;
        sent = exact ? due : bound(sent, 0, 1 ether);
        vm.deal(who, sent);
        TokenParams memory p = baseParams(who);
        p.recipient = who;
        vm.prank(who);
        try sf.createToken{value: sent}(p, bytes32(nonce++), pass) returns (address token) {
            ghostFeesPaid += sent;
            ghostCreated++;
            created.push(token);
            if (sent != due) ghostFactoryPower++; // wrong fee must never be accepted
            if (CrypyStandardToken(token).owner() != who) ghostFactoryPower++;
        } catch {}
    }

    function createTax(uint256 whoSeed, uint256 sent, bool usePass, bool exact) external {
        address who = vm.addr(bound(whoSeed, 1, 1000));
        uint256 fee = tf.fee();
        DiscountPass memory pass = _pass(address(tf), who, usePass, fee);
        uint256 due = usePass ? fee / 2 : fee;
        sent = exact ? due : bound(sent, 0, 1 ether);
        vm.deal(who, sent);
        TokenParams memory p = baseParams(who);
        p.recipient = who;
        vm.prank(who);
        try tf.createToken{value: sent}(p, fullTaxConfig(), bytes32(nonce++), pass) returns (address token) {
            ghostFeesPaid += sent;
            ghostCreated++;
            created.push(token);
            if (sent != due) ghostFactoryPower++;
            if (CrypyTaxToken(token).owner() != who || CrypyTaxToken(token).isExempt(address(tf))) {
                ghostFactoryPower++;
            }
        } catch {}
    }

    function changeFee(uint256 fee) external {
        fee = bound(fee, 0, 2 * MAX_FEE);
        vm.startPrank(factoryOwner);
        try sf.setFee(fee) {} catch {}
        try tf.setFee(fee) {} catch {}
        vm.stopPrank();
    }

    function pause(bool paused) external {
        vm.startPrank(guardian);
        sf.setCreationPaused(paused);
        tf.setCreationPaused(paused);
        vm.stopPrank();
    }
}

contract CrypyFactoryInvariantTest is Fixtures {
    CrypyStandardTokenFactory internal sf;
    CrypyTaxTokenFactory internal tf;
    FactoryHandler internal handler;

    function setUp() public {
        sf = new CrypyStandardTokenFactory(factoryConfig(STANDARD_FEE));
        tf = new CrypyTaxTokenFactory(factoryConfig(TAX_FEE));
        handler = new FactoryHandler(sf, tf);
        targetContract(address(handler));
    }

    function invariant_factoryNeverHoldsCoins() public view {
        assertEq(address(sf).balance, 0);
        assertEq(address(tf).balance, 0);
    }

    function invariant_everyFeeReachedTreasury() public view {
        assertEq(treasury.balance, handler.ghostFeesPaid());
    }

    function invariant_feeNeverAboveMax() public view {
        assertLe(sf.fee(), sf.maxFee());
        assertLe(tf.fee(), tf.maxFee());
    }

    function invariant_factoryHasNoPowerAndNoTokens() public view {
        assertEq(handler.ghostFactoryPower(), 0);
        uint256 n = handler.createdCount();
        for (uint256 i; i < n; ++i) {
            CrypyStandardToken token = CrypyStandardToken(handler.created(i));
            assertEq(token.balanceOf(address(sf)), 0);
            assertEq(token.balanceOf(address(tf)), 0);
            assertTrue(token.owner() != address(sf) && token.owner() != address(tf));
        }
    }
}
