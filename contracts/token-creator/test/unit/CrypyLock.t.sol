// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Fixtures} from "../utils/Fixtures.sol";
import {MockToken, MockV2Pair, FeeOnTransferToken, NoopToken, ReentrantToken} from "../utils/LockMocks.sol";
import {CrypyLock} from "../../src/lock/CrypyLock.sol";
import {CrypyFeeBase, DiscountPass} from "../../src/fees/CrypyFeeBase.sol";
import {CrypyTaxToken} from "../../src/tokens/CrypyTaxToken.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";

contract CrypyLockTest is Fixtures {
    uint256 internal constant LOCK_FEE = 0.05 ether;
    uint256 internal constant AMOUNT = 1000e18;

    CrypyLock internal lock;
    MockToken internal token;
    uint256 internal t0;

    function setUp() public {
        vm.warp(1_800_000_000);
        t0 = block.timestamp;
        lock = new CrypyLock(factoryConfig(LOCK_FEE));
        token = new MockToken("Test", "TST");
        token.mint(alice, 1_000_000e18);
        vm.prank(alice);
        token.approve(address(lock), type(uint256).max);
        vm.deal(alice, 100 ether);
    }

    function _create(address tok, uint256 amount, address owner, uint256 start, uint256 end)
        internal
        returns (uint256)
    {
        vm.prank(alice);
        return lock.createLock{value: LOCK_FEE}(tok, amount, owner, start, end, noPass());
    }

    function _timeLock(uint256 end) internal returns (uint256) {
        return _create(address(token), AMOUNT, alice, end, end);
    }

    // ================================================ create

    function test_createTimeLock() public {
        vm.expectEmit(true, true, true, true, address(lock));
        emit CrypyLock.LockCreated(
            0, address(token), alice, alice, AMOUNT, t0 + 1 days, t0 + 1 days, LOCK_FEE, false
        );
        uint256 id = _timeLock(t0 + 1 days);
        assertEq(id, 0);
        CrypyLock.Lock memory l = lock.getLock(id);
        assertEq(l.token, address(token));
        assertEq(l.owner, alice);
        assertEq(l.amount, AMOUNT);
        assertEq(l.withdrawn, 0);
        assertEq(l.startTime, t0 + 1 days);
        assertEq(l.endTime, t0 + 1 days);
        assertEq(l.createdAt, t0);
        assertEq(token.balanceOf(address(lock)), AMOUNT);
        assertEq(lock.totalLocked(address(token)), AMOUNT);
        assertEq(lock.lockCount(), 1);
        assertEq(treasury.balance, LOCK_FEE);
        assertEq(address(lock).balance, 0);
    }

    function test_createForAnotherOwner() public {
        uint256 id = _create(address(token), AMOUNT, bob, t0 + 10, t0 + 10);
        assertEq(lock.getLock(id).owner, bob);
        assertEq(lock.ownerLockCount(bob), 1);
        assertEq(lock.ownerLockCount(alice), 0);
    }

    function test_lockLpToken() public {
        MockV2Pair lp = new MockV2Pair(address(token), makeAddr("wbnb"));
        lp.mint(alice, 50e18);
        vm.prank(alice);
        lp.approve(address(lock), 50e18);
        uint256 id = _create(address(lp), 50e18, alice, t0 + 365 days, t0 + 365 days);
        assertEq(lock.getLock(id).amount, 50e18);
        assertEq(lock.totalLocked(address(lp)), 50e18);
    }

    function test_createChecks() public {
        vm.startPrank(alice);
        vm.expectRevert(CrypyLock.InvalidToken.selector);
        lock.createLock{value: LOCK_FEE}(address(0), 1, alice, t0 + 1, t0 + 1, noPass());
        vm.expectRevert(CrypyLock.InvalidToken.selector);
        lock.createLock{value: LOCK_FEE}(address(lock), 1, alice, t0 + 1, t0 + 1, noPass());
        vm.expectRevert(CrypyLock.InvalidToken.selector);
        lock.createLock{value: LOCK_FEE}(bob, 1, alice, t0 + 1, t0 + 1, noPass()); // not a contract
        vm.expectRevert(CrypyLock.InvalidLockOwner.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, address(0), t0 + 1, t0 + 1, noPass());
        vm.expectRevert(CrypyLock.InvalidLockOwner.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, address(lock), t0 + 1, t0 + 1, noPass());
        vm.expectRevert(CrypyLock.ZeroAmount.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 0, alice, t0 + 1, t0 + 1, noPass());
        vm.stopPrank();
    }

    function test_timeEdges() public {
        vm.startPrank(alice);
        // end must be in the future
        vm.expectRevert(CrypyLock.InvalidTimes.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, t0, t0, noPass());
        // start can not be in the past
        vm.expectRevert(CrypyLock.InvalidTimes.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, t0 - 1, t0 + 10, noPass());
        // start after end
        vm.expectRevert(CrypyLock.InvalidTimes.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, t0 + 11, t0 + 10, noPass());
        // end beyond uint48
        uint256 max = lock.MAX_UNLOCK_TIME();
        vm.expectRevert(CrypyLock.InvalidTimes.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, t0 + 1, max + 1, noPass());
        // edges that work: start now, end 1 s ahead; end at the max
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, t0, t0 + 1, noPass());
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, max, max, noPass());
        vm.stopPrank();
        assertEq(lock.getLock(1).endTime, max);
    }

    function test_needsApproval() public {
        vm.prank(bob);
        token.approve(address(lock), 0);
        token.mint(bob, 10);
        vm.deal(bob, 1 ether);
        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(lock), 0, 10)
        );
        lock.createLock{value: LOCK_FEE}(address(token), 10, bob, t0 + 1, t0 + 1, noPass());
    }

    // ================================================ fee-on-transfer

    function test_feeOnTransferRecordsReceived() public {
        FeeOnTransferToken fot = new FeeOnTransferToken(300); // 3%
        fot.mint(alice, AMOUNT);
        vm.prank(alice);
        fot.approve(address(lock), AMOUNT);
        uint256 id = _create(address(fot), AMOUNT, alice, t0 + 100, t0 + 100);
        assertEq(lock.getLock(id).amount, (AMOUNT * 97) / 100);
        assertEq(lock.totalLocked(address(fot)), fot.balanceOf(address(lock)));

        vm.warp(t0 + 100);
        vm.prank(alice);
        lock.withdraw(id);
        assertEq(fot.balanceOf(address(lock)), 0);
        assertEq(lock.totalLocked(address(fot)), 0);
    }

    function test_crypyTaxTokenLockedWithTransferTax() public {
        CrypyTaxToken tax = newTaxToken(fullTaxConfig()); // 1% transfer tax, lock not exempt
        vm.startPrank(creator);
        tax.openTrading();
        tax.transfer(alice, AMOUNT); // creator is exempt: no tax
        vm.stopPrank();
        vm.prank(alice);
        tax.approve(address(lock), AMOUNT);
        uint256 id = _create(address(tax), AMOUNT, alice, t0 + 10, t0 + 10);
        assertEq(lock.getLock(id).amount, (AMOUNT * 99) / 100);
    }

    function test_nothingReceivedFails() public {
        NoopToken noop = new NoopToken();
        vm.prank(alice);
        vm.expectRevert(CrypyLock.NothingReceived.selector);
        lock.createLock{value: LOCK_FEE}(address(noop), 10, alice, t0 + 1, t0 + 1, noPass());
    }

    // ================================================ withdraw: time lock

    function test_noWithdrawBeforeUnlock() public {
        uint256 id = _timeLock(t0 + 30 days);
        vm.warp(t0 + 30 days - 1);
        assertEq(lock.withdrawable(id), 0);
        vm.prank(alice);
        vm.expectRevert(CrypyLock.NothingToWithdraw.selector);
        lock.withdraw(id);
    }

    function test_withdrawAtUnlockSecond() public {
        uint256 id = _timeLock(t0 + 30 days);
        vm.warp(t0 + 30 days);
        uint256 before = token.balanceOf(alice);
        vm.expectEmit(true, true, false, true, address(lock));
        emit CrypyLock.Withdrawn(id, alice, AMOUNT);
        vm.prank(alice);
        assertEq(lock.withdraw(id), AMOUNT);
        assertEq(token.balanceOf(alice) - before, AMOUNT);
        assertEq(lock.getLock(id).withdrawn, AMOUNT);
        assertEq(lock.totalLocked(address(token)), 0);
        vm.prank(alice);
        vm.expectRevert(CrypyLock.NothingToWithdraw.selector);
        lock.withdraw(id);
    }

    function test_onlyLockOwnerWithdraws() public {
        uint256 id = _timeLock(t0 + 1);
        vm.warp(t0 + 1);
        vm.prank(bob);
        vm.expectRevert(CrypyLock.NotLockOwner.selector);
        lock.withdraw(id);
        // CRYPY's owner (timelock) and guardian have no way to move tokens either
        vm.prank(factoryOwner);
        vm.expectRevert(CrypyLock.NotLockOwner.selector);
        lock.withdraw(id);
        vm.prank(guardian);
        vm.expectRevert(CrypyLock.NotLockOwner.selector);
        lock.withdraw(id);
    }

    function test_unknownLock() public {
        vm.expectRevert(abi.encodeWithSelector(CrypyLock.UnknownLock.selector, 5));
        lock.getLock(5);
        vm.expectRevert(abi.encodeWithSelector(CrypyLock.UnknownLock.selector, 0));
        lock.withdraw(0);
        vm.expectRevert(abi.encodeWithSelector(CrypyLock.UnknownLock.selector, 0));
        lock.withdrawable(0);
        vm.expectRevert(abi.encodeWithSelector(CrypyLock.UnknownLock.selector, 0));
        lock.unlockedAmount(0);
    }

    // ================================================ withdraw: vesting

    function test_linearVesting() public {
        uint256 id = _create(address(token), AMOUNT, alice, t0 + 100, t0 + 1100);
        assertEq(lock.unlockedAmount(id), 0);
        vm.warp(t0 + 100);
        assertEq(lock.unlockedAmount(id), 0, "nothing at the start second");
        vm.warp(t0 + 101);
        assertEq(lock.unlockedAmount(id), AMOUNT / 1000);
        vm.warp(t0 + 600);
        assertEq(lock.withdrawable(id), AMOUNT / 2);
        vm.prank(alice);
        lock.withdraw(id);
        assertEq(lock.withdrawable(id), 0);
        vm.warp(t0 + 850);
        assertEq(lock.withdrawable(id), AMOUNT / 4);
        vm.warp(t0 + 1100);
        assertEq(lock.withdrawable(id), AMOUNT / 2);
        vm.prank(alice);
        lock.withdraw(id);
        assertEq(lock.getLock(id).withdrawn, AMOUNT);
        assertEq(token.balanceOf(address(lock)), 0);
    }

    function test_vestingRoundsDown() public {
        uint256 id = _create(address(token), 10, alice, t0, t0 + 3);
        vm.warp(t0 + 1);
        assertEq(lock.withdrawable(id), 3); // 10/3 rounded down
        vm.warp(t0 + 3);
        assertEq(lock.withdrawable(id), 10);
    }

    // ================================================ extend

    function test_extendLater() public {
        uint256 id = _create(address(token), AMOUNT, alice, t0 + 100, t0 + 200);
        vm.expectEmit(true, false, false, true, address(lock));
        emit CrypyLock.LockExtended(id, t0 + 150, t0 + 400);
        vm.prank(alice);
        lock.extendLock(id, t0 + 150, t0 + 400);
        CrypyLock.Lock memory l = lock.getLock(id);
        assertEq(l.startTime, t0 + 150);
        assertEq(l.endTime, t0 + 400);
    }

    function test_extendNeverEarlier() public {
        uint256 id = _create(address(token), AMOUNT, alice, t0 + 100, t0 + 200);
        vm.startPrank(alice);
        vm.expectRevert(CrypyLock.UnlockCanNotBeEarlier.selector);
        lock.extendLock(id, t0 + 99, t0 + 200);
        vm.expectRevert(CrypyLock.UnlockCanNotBeEarlier.selector);
        lock.extendLock(id, t0 + 100, t0 + 199);
        vm.expectRevert(CrypyLock.InvalidTimes.selector);
        lock.extendLock(id, t0 + 300, t0 + 250);
        uint256 max = lock.MAX_UNLOCK_TIME();
        vm.expectRevert(CrypyLock.InvalidTimes.selector);
        lock.extendLock(id, t0 + 100, max + 1);
        lock.extendLock(id, t0 + 100, t0 + 200); // same times: allowed, nothing changes
        lock.extendLock(id, max, max); // to the very end
        vm.stopPrank();
    }

    function test_onlyLockOwnerExtends() public {
        uint256 id = _timeLock(t0 + 10);
        vm.prank(bob);
        vm.expectRevert(CrypyLock.NotLockOwner.selector);
        lock.extendLock(id, t0 + 20, t0 + 20);
    }

    function test_extendAfterPartialWithdrawNeverGivesMore() public {
        uint256 id = _create(address(token), AMOUNT, alice, t0, t0 + 1000);
        vm.warp(t0 + 500);
        vm.prank(alice);
        lock.withdraw(id); // half out
        vm.prank(alice);
        lock.extendLock(id, t0, t0 + 4000); // now only 1/8 unlocked < half withdrawn
        assertEq(lock.withdrawable(id), 0);
        vm.warp(t0 + 3000);
        assertEq(lock.withdrawable(id), (AMOUNT * 3) / 4 - AMOUNT / 2);
    }

    function test_relockAfterUnlock() public {
        uint256 id = _timeLock(t0 + 10);
        vm.warp(t0 + 20);
        vm.prank(alice);
        lock.extendLock(id, t0 + 100, t0 + 100);
        assertEq(lock.withdrawable(id), 0);
    }

    // ================================================ transfer

    function test_transferLock() public {
        uint256 id = _timeLock(t0 + 10);
        vm.expectEmit(true, true, true, false, address(lock));
        emit CrypyLock.LockTransferred(id, alice, bob);
        vm.prank(alice);
        lock.transferLock(id, bob);
        assertEq(lock.getLock(id).owner, bob);
        assertEq(lock.ownerLockCount(alice), 0);
        assertEq(lock.ownerLockCount(bob), 1);
        vm.warp(t0 + 10);
        vm.prank(alice);
        vm.expectRevert(CrypyLock.NotLockOwner.selector);
        lock.withdraw(id);
        vm.prank(bob);
        lock.withdraw(id);
        assertEq(token.balanceOf(bob), AMOUNT);
    }

    function test_transferChecks() public {
        uint256 id = _timeLock(t0 + 10);
        vm.startPrank(alice);
        vm.expectRevert(CrypyLock.InvalidLockOwner.selector);
        lock.transferLock(id, address(0));
        vm.expectRevert(CrypyLock.InvalidLockOwner.selector);
        lock.transferLock(id, address(lock));
        vm.expectRevert(CrypyLock.InvalidLockOwner.selector);
        lock.transferLock(id, alice);
        vm.stopPrank();
        vm.prank(bob);
        vm.expectRevert(CrypyLock.NotLockOwner.selector);
        lock.transferLock(id, bob);
    }

    // ================================================ listing

    function test_listsByTokenAndOwner() public {
        MockToken other = new MockToken("Other", "OTH");
        other.mint(alice, AMOUNT);
        vm.prank(alice);
        other.approve(address(lock), AMOUNT);

        _timeLock(t0 + 1); // 0 token, alice
        _create(address(other), 10, bob, t0 + 1, t0 + 1); // 1 other, bob
        _create(address(token), 10, bob, t0 + 1, t0 + 1); // 2 token, bob
        _timeLock(t0 + 2); // 3 token, alice

        assertEq(lock.tokenLockCount(address(token)), 3);
        uint256[] memory ids = lock.locksByToken(address(token), 0, 10);
        assertEq(ids.length, 3);
        assertEq(ids[0], 0);
        assertEq(ids[1], 2);
        assertEq(ids[2], 3);
        ids = lock.locksByToken(address(token), 1, 1);
        assertEq(ids.length, 1);
        assertEq(ids[0], 2);
        assertEq(lock.locksByToken(address(token), 3, 10).length, 0);
        assertEq(lock.locksByToken(address(token), 99, 10).length, 0);
        assertEq(lock.locksByToken(address(token), 0, 0).length, 0);

        assertEq(lock.ownerLockCount(bob), 2);
        ids = lock.locksByOwner(bob, 0, 10);
        assertEq(ids.length, 2);
        assertEq(ids[0], 1);
        assertEq(ids[1], 2);
        assertEq(lock.locksByOwner(bob, 1, 10).length, 1);
        assertEq(lock.locksByOwner(bob, 2, 10).length, 0);

        // Closed locks stay listed (history for scanners).
        vm.warp(t0 + 2);
        vm.prank(alice);
        lock.withdraw(0);
        assertEq(lock.tokenLockCount(address(token)), 3);
        assertEq(lock.ownerLockCount(alice), 2);
    }

    // ================================================ fees and passes

    function test_exactFee() public {
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(CrypyFeeBase.WrongFee.selector, LOCK_FEE - 1, LOCK_FEE));
        lock.createLock{value: LOCK_FEE - 1}(address(token), 1, alice, t0 + 1, t0 + 1, noPass());
        vm.expectRevert(abi.encodeWithSelector(CrypyFeeBase.WrongFee.selector, LOCK_FEE + 1, LOCK_FEE));
        lock.createLock{value: LOCK_FEE + 1}(address(token), 1, alice, t0 + 1, t0 + 1, noPass());
        vm.stopPrank();
    }

    function test_freeLocksWhenFeeZero() public {
        vm.prank(factoryOwner);
        lock.setFee(0);
        vm.prank(alice);
        lock.createLock(address(token), 1, alice, t0 + 1, t0 + 1, noPass());
        assertEq(treasury.balance, 0);
    }

    function test_proPass() public {
        DiscountPass memory pass = signPass(address(lock), signerKey, alice, LOCK_FEE / 2, 1, t0 + 60);
        vm.prank(alice);
        lock.createLock{value: LOCK_FEE / 2}(address(token), 1, alice, t0 + 1, t0 + 1, pass);
        assertEq(treasury.balance, LOCK_FEE / 2);
    }

    function test_treasuryFailureRevertsLock() public {
        address payable rejecter = payable(address(new RejectCoins()));
        vm.prank(factoryOwner);
        lock.setTreasury(rejecter);
        vm.prank(alice);
        vm.expectRevert(CrypyFeeBase.TreasuryTransferFailed.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, t0 + 1, t0 + 1, noPass());
        assertEq(token.balanceOf(address(lock)), 0);
    }

    function test_pauseStopsNewLocksNeverWithdrawals() public {
        uint256 id = _timeLock(t0 + 10);
        vm.prank(guardian);
        lock.setCreationPaused(true);
        vm.prank(alice);
        vm.expectRevert(CrypyFeeBase.CreationIsPaused.selector);
        lock.createLock{value: LOCK_FEE}(address(token), 1, alice, t0 + 1, t0 + 1, noPass());
        vm.warp(t0 + 10);
        vm.prank(alice);
        lock.withdraw(id); // still works
        vm.prank(alice);
        lock.extendLock(id, t0 + 10, t0 + 10);
    }

    function test_feeOwnerIsNotLockOwner() public {
        assertEq(lock.owner(), factoryOwner);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        lock.setFee(0);
    }

    // ================================================ reentrancy

    function _reentrantLock(uint8 mode) internal returns (ReentrantToken re, uint256 id) {
        re = new ReentrantToken();
        re.mint(alice, 100);
        vm.prank(alice);
        re.approve(address(lock), 100);
        id = _create(address(re), 50, alice, block.timestamp + 1, block.timestamp + 1);
        re.arm(lock, mode, id);
    }

    function test_reentryOnCreateBlocked() public {
        (ReentrantToken re,) = _reentrantLock(1);
        vm.prank(alice);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        lock.createLock{value: LOCK_FEE}(address(re), 10, alice, t0 + 1, t0 + 1, noPass());
    }

    function test_reentryOnWithdrawBlocked() public {
        for (uint8 mode = 2; mode <= 4; ++mode) {
            (ReentrantToken re, uint256 id) = _reentrantLock(mode);
            vm.warp(block.timestamp + 1);
            vm.prank(alice);
            vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
            lock.withdraw(id);
            re;
        }
    }

    function test_lockRejectsPlainCoins() public {
        vm.prank(alice);
        (bool ok,) = address(lock).call{value: 1}("");
        assertFalse(ok);
    }
}

contract RejectCoins {
    receive() external payable {
        revert();
    }
}
