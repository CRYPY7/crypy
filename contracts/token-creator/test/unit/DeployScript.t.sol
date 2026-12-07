// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {DeployCrypyFactories} from "../../script/DeployCrypyFactories.s.sol";

/// @dev Runs the deploy script inside the local test EVM only (no RPC, no broadcast to any chain),
///      to prove it wires the timelock, Safe, treasury and fees as intended.
contract DeployScriptTest is Test {
    address internal safe = makeAddr("safe");
    address internal treasury = makeAddr("treasury");
    address internal signer = makeAddr("signer");

    function _env() internal {
        vm.setEnv("CRYPY_SAFE", vm.toString(safe));
        vm.setEnv("CRYPY_TREASURY", vm.toString(treasury));
        vm.setEnv("CRYPY_PASS_SIGNER", vm.toString(signer));
    }

    function test_scriptWiresEverything() public {
        _env();
        DeployCrypyFactories s = new DeployCrypyFactories();
        DeployCrypyFactories.Deployed memory d = s.run();

        assertEq(d.standardFactory.owner(), address(d.timelock));
        assertEq(d.taxFactory.owner(), address(d.timelock));
        assertEq(d.standardFactory.guardian(), safe);
        assertEq(d.standardFactory.treasury(), treasury);
        assertEq(d.standardFactory.passSigner(), signer);
        assertEq(d.standardFactory.fee(), 0.1 ether);
        assertEq(d.taxFactory.fee(), 0.15 ether);
        assertEq(d.standardFactory.maxFee(), 0.2 ether);
        assertEq(d.taxFactory.maxFee(), 0.3 ether);
        assertEq(d.taxFactory.dailyLimit(), 20);
        assertEq(d.timelock.getMinDelay(), 48 hours);
        assertEq(d.lock.owner(), address(d.timelock));
        assertEq(d.lock.guardian(), safe);
        assertEq(d.lock.treasury(), treasury);
        assertEq(d.lock.fee(), 0.05 ether);
        assertEq(d.lock.maxFee(), 0.1 ether);
        assertEq(d.lock.dailyLimit(), 0);
        assertTrue(d.timelock.hasRole(d.timelock.PROPOSER_ROLE(), safe));
        assertTrue(d.timelock.hasRole(d.timelock.EXECUTOR_ROLE(), safe));
        assertFalse(d.timelock.hasRole(d.timelock.DEFAULT_ADMIN_ROLE(), address(s)));
    }

    function test_approvedFeesPerChain() public {
        DeployCrypyFactories s = new DeployCrypyFactories();
        DeployCrypyFactories.Fees memory bnb = s.feesFor(56);
        assertEq(bnb.standardFee, 0.1 ether);
        assertEq(bnb.standardMax, 0.2 ether);
        assertEq(bnb.taxFee, 0.15 ether);
        assertEq(bnb.taxMax, 0.3 ether);
        assertEq(bnb.lockFee, 0.05 ether);
        assertEq(bnb.lockMax, 0.1 ether);
        assertEq(s.feesFor(97).taxMax, 0.3 ether);
        DeployCrypyFactories.Fees memory eth = s.feesFor(1);
        assertEq(eth.standardFee, 0.03 ether);
        assertEq(eth.standardMax, 0.06 ether);
        assertEq(eth.taxFee, 0.05 ether);
        assertEq(eth.taxMax, 0.1 ether);
        assertEq(eth.lockFee, 0.015 ether);
        assertEq(eth.lockMax, 0.03 ether);
        assertEq(s.feesFor(11155111).standardFee, 0.03 ether);
    }

    function test_ethereumFeesOnSepolia() public {
        _env();
        vm.chainId(11155111);
        DeployCrypyFactories.Deployed memory d = new DeployCrypyFactories().run();
        assertEq(d.standardFactory.fee(), 0.03 ether);
        assertEq(d.standardFactory.maxFee(), 0.06 ether);
        assertEq(d.taxFactory.fee(), 0.05 ether);
        assertEq(d.taxFactory.maxFee(), 0.1 ether);
        assertEq(d.lock.fee(), 0.015 ether);
        assertEq(d.lock.maxFee(), 0.03 ether);
    }

    function test_mainnetNeedsSafeContracts() public {
        _env();
        vm.chainId(56);
        DeployCrypyFactories s = new DeployCrypyFactories();
        vm.expectRevert(bytes("CRYPY: CRYPY_SAFE must be a deployed Safe"));
        s.run();
    }

    function test_eoaTreasuryRefusedByDefault() public {
        _env();
        vm.chainId(1);
        DeployCrypyFactories s = new DeployCrypyFactories();
        assertFalse(s.allowEoaTreasury());
        vm.expectRevert(bytes("CRYPY: CRYPY_SAFE must be a deployed Safe"));
        s.run();
        // A Safe as admin does not let a plain-wallet treasury through.
        vm.etch(safe, hex"00");
        vm.expectRevert(bytes("CRYPY: CRYPY_TREASURY must be a deployed Safe"));
        s.run();
    }

    function test_eoaTreasuryAllowedOnlyWithTheFlag() public {
        // The owner's choice (2026-12-07): one plain wallet as treasury, guardian, proposer and executor.
        address payable wallet = payable(makeAddr("ownerWallet"));
        vm.chainId(56);
        DeployCrypyFactories s = new DeployCrypyFactories();
        // Without the flag the same values are refused.
        vm.expectRevert(bytes("CRYPY: CRYPY_SAFE must be a deployed Safe"));
        s.deploy(wallet, wallet, address(0), 20, false);
        DeployCrypyFactories.Deployed memory d = s.deploy(wallet, wallet, address(0), 20, true);
        assertEq(wallet.code.length, 0);
        assertEq(d.standardFactory.treasury(), wallet);
        assertEq(d.taxFactory.guardian(), wallet);
        assertEq(d.lock.treasury(), wallet);
        assertEq(d.lock.guardian(), wallet);
        assertEq(d.standardFactory.owner(), address(d.timelock));
        assertTrue(d.timelock.hasRole(d.timelock.PROPOSER_ROLE(), wallet));
        assertTrue(d.timelock.hasRole(d.timelock.EXECUTOR_ROLE(), wallet));
        assertEq(d.timelock.getMinDelay(), 48 hours);
        assertEq(d.standardFactory.fee(), 0.1 ether);
    }

    function test_zeroAddressesRefusedEvenWithTheFlag() public {
        vm.chainId(56);
        DeployCrypyFactories s = new DeployCrypyFactories();
        vm.expectRevert(bytes("CRYPY: CRYPY_SAFE and CRYPY_TREASURY must be set"));
        s.deploy(address(0), payable(address(0)), address(0), 20, true);
        vm.expectRevert(bytes("CRYPY: CRYPY_SAFE and CRYPY_TREASURY must be set"));
        s.deploy(safe, payable(address(0)), address(0), 20, true);
    }

    function test_proposedFeesTestnetsOnlyUntilApproved() public {
        _env();
        // Test networks of the TC-2 chains deploy with the proposed fees (paid in test coins)...
        vm.chainId(84532);
        DeployCrypyFactories.Deployed memory d = new DeployCrypyFactories().run();
        assertEq(d.standardFactory.fee(), 0.03 ether);
        vm.chainId(421614);
        d = new DeployCrypyFactories().run();
        assertEq(d.lock.maxFee(), 0.03 ether);
        // ...but their mainnets are refused until the owner approves the fees.
        uint256[2] memory mainnets = [uint256(8453), 42161];
        for (uint256 i; i < 2; ++i) {
            vm.chainId(mainnets[i]);
            DeployCrypyFactories s = new DeployCrypyFactories();
            assertFalse(s.feesApproved(mainnets[i]));
            assertTrue(s.isMainnet(mainnets[i]));
            vm.expectRevert(bytes("CRYPY: fees for this chain are proposed, not approved by the owner yet"));
            s.run();
        }
        assertTrue(new DeployCrypyFactories().feesApproved(56));
    }

    function test_polygonRefusedByTheFeeCap() public {
        _env();
        DeployCrypyFactories s = new DeployCrypyFactories();
        vm.expectRevert(bytes("CRYPY: Polygon needs a fee above the contracts' 1-coin cap (owner decision)"));
        s.feesFor(137);
        vm.chainId(80002);
        vm.expectRevert(bytes("CRYPY: Polygon needs a fee above the contracts' 1-coin cap (owner decision)"));
        s.run();
    }

    function test_unknownChainRefused() public {
        _env();
        vm.chainId(10);
        DeployCrypyFactories s = new DeployCrypyFactories();
        vm.expectRevert(bytes("CRYPY: unsupported chain"));
        s.run();
    }
}
