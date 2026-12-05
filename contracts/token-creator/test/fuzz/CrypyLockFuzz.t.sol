// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Fixtures} from "../utils/Fixtures.sol";
import {MockToken, FeeOnTransferToken} from "../utils/LockMocks.sol";
import {CrypyLock} from "../../src/lock/CrypyLock.sol";

contract CrypyLockFuzzTest is Fixtures {
    CrypyLock internal lock;
    MockToken internal token;
    uint256 internal t0;

    function setUp() public {
        vm.warp(1_800_000_000);
        t0 = block.timestamp;
        lock = new CrypyLock(factoryConfig(0));
        token = new MockToken("Test", "TST");
        token.mint(alice, type(uint128).max);
        vm.prank(alice);
        token.approve(address(lock), type(uint256).max);
    }

    function testFuzz_createTimeRules(uint256 start, uint256 end, uint256 amount) public {
        start = bound(start, t0 - 10, t0 + 1000);
        end = bound(end, t0 - 10, t0 + 1000);
        amount = bound(amount, 0, 1e30);
        bool valid = amount > 0 && start >= t0 && end > t0 && start <= end;
        vm.prank(alice);
        if (!valid) vm.expectRevert();
        lock.createLock(address(token), amount, alice, start, end, noPass());
        assertEq(lock.lockCount(), valid ? 1 : 0);
    }

    function _vestingLock(uint256 amount, uint256 startIn, uint256 duration)
        internal
        returns (uint256 id, uint256 start, uint256 end)
    {
        start = t0 + bound(startIn, 0, 365 days);
        end = start + bound(duration, 0, 10 * 365 days);
        if (end == t0) end = t0 + 1;
        vm.prank(alice);
        id = lock.createLock(address(token), amount, alice, start, end, noPass());
    }

    function testFuzz_vestingCurve(uint256 amount, uint256 startIn, uint256 duration, uint256 ta, uint256 tb)
        public
    {
        amount = bound(amount, 1, type(uint128).max);
        (uint256 id, uint256 start, uint256 end) = _vestingLock(amount, startIn, duration);

        ta = bound(ta, t0, end + 30 days);
        tb = bound(tb, ta, end + 30 days);
        vm.warp(ta);
        uint256 ua = lock.unlockedAmount(id);
        vm.warp(tb);
        uint256 ub = lock.unlockedAmount(id);

        assertLe(ua, ub, "unlocking never goes back");
        assertLe(ub, amount, "never more than locked");
        if (ta < end && ta <= start) assertEq(ua, 0, "nothing before start");
        if (tb >= end) assertEq(ub, amount, "everything at the end");
    }

    function testFuzz_noEarlyWithdraw(uint256 lockFor, uint256 tryAt) public {
        lockFor = bound(lockFor, 1, 100 * 365 days);
        uint256 end = t0 + lockFor;
        vm.prank(alice);
        uint256 id = lock.createLock(address(token), 1e18, alice, end, end, noPass());
        tryAt = bound(tryAt, t0, end + 1 days);
        vm.warp(tryAt);
        vm.prank(alice);
        if (tryAt < end) {
            vm.expectRevert(CrypyLock.NothingToWithdraw.selector);
            lock.withdraw(id);
        } else {
            assertEq(lock.withdraw(id), 1e18);
        }
    }

    function testFuzz_extendNeverUnlocksSooner(
        uint256 s,
        uint256 d,
        uint256 newS,
        uint256 newE,
        uint256 probe
    ) public {
        (uint256 id, uint256 start, uint256 end) = _vestingLock(1e24, s, d);
        newS = bound(newS, t0, t0 + 12 * 365 days);
        newE = bound(newE, t0, t0 + 12 * 365 days);
        probe = bound(probe, t0, t0 + 12 * 365 days);

        vm.warp(probe);
        uint256 before = lock.unlockedAmount(id);
        vm.warp(t0);

        vm.prank(alice);
        if (!(newS >= start && newE >= end && newS <= newE)) vm.expectRevert();
        lock.extendLock(id, newS, newE);

        vm.warp(probe);
        assertLe(lock.unlockedAmount(id), before);
    }

    function testFuzz_feeOnTransferAccounting(uint256 bps, uint256 amount) public {
        bps = bound(bps, 0, 9999);
        amount = bound(amount, 1, 1e30);
        FeeOnTransferToken fot = new FeeOnTransferToken(bps);
        fot.mint(alice, amount);
        vm.prank(alice);
        fot.approve(address(lock), amount);
        uint256 expected = amount - (amount * bps) / 10_000;
        vm.prank(alice);
        if (expected == 0) {
            vm.expectRevert(CrypyLock.NothingReceived.selector);
            lock.createLock(address(fot), amount, alice, t0 + 1, t0 + 1, noPass());
            return;
        }
        uint256 id = lock.createLock(address(fot), amount, alice, t0 + 1, t0 + 1, noPass());
        assertEq(lock.getLock(id).amount, expected);
        assertEq(fot.balanceOf(address(lock)), lock.totalLocked(address(fot)));
    }
}
