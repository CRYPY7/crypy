// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Vm} from "forge-std/Vm.sol";
import {console} from "forge-std/console.sol";
import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyTaxToken} from "../../src/tokens/CrypyTaxToken.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {CrypyStandardTokenFactory} from "../../src/factory/CrypyStandardTokenFactory.sol";
import {CrypyTaxTokenFactory} from "../../src/factory/CrypyTaxTokenFactory.sol";

/// @dev Gas per template for the Costs section. Run: forge test --match-path test/gas/* -vv
///      Figures are execution gas of the call as measured by Foundry (excludes the 21000 base and calldata).
contract CrypyGasTest is Fixtures {
    function _log(string memory label) internal view {
        Vm.Gas memory g = vm.lastFrameGas();
        console.log(label, g.gasTotalUsed);
    }

    function test_gasPerTemplate() public {
        vm.deal(creator, 10 ether);

        CrypyStandardTokenFactory sf = new CrypyStandardTokenFactory(factoryConfig(STANDARD_FEE));
        CrypyTaxTokenFactory tf = new CrypyTaxTokenFactory(factoryConfig(TAX_FEE));

        // Standard: fixed supply, burnable, owner
        vm.prank(creator);
        CrypyStandardToken s =
            CrypyStandardToken(sf.createToken{value: STANDARD_FEE}(baseParams(creator), "1", noPass()));
        _log("createToken Standard (fixed supply, owner)        :");

        // Standard: capped mint, no burn
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        p.burnable = false;
        vm.prank(creator);
        sf.createToken{value: STANDARD_FEE}(p, "2", noPass());
        _log("createToken Standard (capped mint)                 :");

        // Tax: no tax settings at all
        vm.prank(creator);
        tf.createToken{value: TAX_FEE}(baseParams(creator), emptyTaxConfig(), "3", noPass());
        _log("createToken Tax (no taxes or limits)               :");

        // Tax: full settings (3 wallets, 1 pool, limits, cooldown)
        vm.prank(creator);
        CrypyTaxToken t = CrypyTaxToken(
            tf.createToken{value: TAX_FEE}(baseParams(creator), fullTaxConfig(), "4", noPass())
        );
        _log("createToken Tax (3 wallets, pool, limits, cooldown):");

        vm.prank(creator);
        s.transfer(alice, 1000);
        _log("Standard transfer                                  :");

        vm.startPrank(creator);
        t.transfer(pool, SUPPLY * UNIT / 2);
        t.transfer(alice, SUPPLY * UNIT / 100);
        t.openTrading();
        vm.stopPrank();

        vm.prank(pool);
        t.transfer(bob, 1e18);
        _log("Tax token buy (3% tax, 3 wallets, cooldown)        :");

        vm.prank(alice);
        t.transfer(pool, 1e18);
        _log("Tax token sell (5% tax, 3 wallets, cooldown)       :");

        vm.prank(alice);
        t.transfer(carol, 1e18);
        _log("Tax token wallet send (1% tax)                     :");
    }
}
