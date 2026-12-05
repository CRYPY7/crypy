// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Vm} from "forge-std/Vm.sol";
import {console} from "forge-std/console.sol";
import {Fixtures} from "../utils/Fixtures.sol";
import {MockToken} from "../utils/LockMocks.sol";
import {CrypyLock} from "../../src/lock/CrypyLock.sol";

/// @dev Gas of the lock's main actions. Run: forge test --match-path test/gas/* -vv
contract CrypyLockGasTest is Fixtures {
    function _log(string memory label) internal view {
        Vm.Gas memory g = vm.lastFrameGas();
        console.log(label, g.gasTotalUsed);
    }

    function test_gasLock() public {
        vm.warp(1_800_000_000);
        uint256 t = block.timestamp;
        CrypyLock lock = new CrypyLock(factoryConfig(0.05 ether));
        MockToken token = new MockToken("LP", "LP");
        token.mint(alice, 1e24);
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        token.approve(address(lock), type(uint256).max);

        vm.prank(alice);
        uint256 a = lock.createLock{value: 0.05 ether}(
            address(token), 1e20, alice, t + 30 days, t + 30 days, noPass()
        );
        _log("createLock, time lock (first lock of token/owner):");

        vm.prank(alice);
        uint256 b = lock.createLock{value: 0.05 ether}(address(token), 1e20, alice, t, t + 365 days, noPass());
        _log("createLock, linear vesting (second lock)          :");

        vm.prank(alice);
        lock.extendLock(a, t + 60 days, t + 60 days);
        _log("extendLock                                         :");

        vm.prank(alice);
        lock.transferLock(a, bob);
        _log("transferLock                                       :");

        vm.warp(t + 100 days);
        vm.prank(alice);
        lock.withdraw(b);
        _log("withdraw (vesting, part)                           :");

        vm.prank(bob);
        lock.withdraw(a);
        _log("withdraw (time lock, all)                          :");
    }
}
