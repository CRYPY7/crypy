// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Fixtures} from "../utils/Fixtures.sol";
import {MockToken, FeeOnTransferToken} from "../utils/LockMocks.sol";
import {CrypyLock} from "../../src/lock/CrypyLock.sol";
import {DiscountPass} from "../../src/fees/CrypyFeeBase.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @dev Random creates (time locks and vesting, normal and fee-on-transfer tokens), withdrawals by owners
///      and by strangers, extensions, transfers and time jumps.
contract LockHandler is Test {
    CrypyLock public immutable lock;
    address[] public tokens;
    address[] public actors;

    // The times each lock was created with. Extensions may only delay, so these bound every withdrawal.
    mapping(uint256 => uint256) public originalStart;
    mapping(uint256 => uint256) public originalEnd;

    uint256 public ghostStrangerWithdrawals;

    constructor(CrypyLock l, address[] memory tokens_, address[] memory actors_) {
        lock = l;
        tokens = tokens_;
        actors = actors_;
        for (uint256 i; i < actors_.length; ++i) {
            for (uint256 j; j < tokens_.length; ++j) {
                MockToken(tokens_[j]).mint(actors_[i], 1e30);
                vm.prank(actors_[i]);
                MockToken(tokens_[j]).approve(address(l), type(uint256).max);
            }
        }
    }

    function tokenCount() external view returns (uint256) {
        return tokens.length;
    }

    function _times(uint256 startIn, uint256 duration) internal view returns (uint256 start, uint256 end) {
        start = block.timestamp + bound(startIn, 0, 30 days);
        end = start + bound(duration, 0, 60 days);
        if (end == block.timestamp) end += 1;
    }

    function create(uint256 actorSeed, uint256 tokenSeed, uint256 amount, uint256 startIn, uint256 duration)
        external
    {
        (uint256 start, uint256 end) = _times(startIn, duration);
        DiscountPass memory none;
        vm.prank(actors[actorSeed % actors.length]);
        uint256 id = lock.createLock(
            tokens[tokenSeed % tokens.length],
            bound(amount, 1, 1e24),
            actors[(actorSeed / 7) % actors.length],
            start,
            end,
            none
        );
        originalStart[id] = start;
        originalEnd[id] = end;
    }

    function withdraw(uint256 idSeed) external {
        uint256 n = lock.lockCount();
        if (n == 0) return;
        uint256 id = idSeed % n;
        address owner = lock.getLock(id).owner;
        vm.prank(owner);
        try lock.withdraw(id) {} catch {}
    }

    function strangerWithdraw(uint256 idSeed, uint256 actorSeed) external {
        uint256 n = lock.lockCount();
        if (n == 0) return;
        uint256 id = idSeed % n;
        address a = actors[actorSeed % actors.length];
        if (a == lock.getLock(id).owner) return;
        vm.prank(a);
        try lock.withdraw(id) {
            ghostStrangerWithdrawals++;
        } catch {}
    }

    function extend(uint256 idSeed, uint256 addStart, uint256 addEnd) external {
        uint256 n = lock.lockCount();
        if (n == 0) return;
        uint256 id = idSeed % n;
        CrypyLock.Lock memory l = lock.getLock(id);
        uint256 newEnd = uint256(l.endTime) + bound(addEnd, 0, 30 days);
        uint256 newStart = uint256(l.startTime) + bound(addStart, 0, newEnd - l.startTime);
        vm.prank(l.owner);
        lock.extendLock(id, newStart, newEnd);
    }

    function transfer(uint256 idSeed, uint256 actorSeed) external {
        uint256 n = lock.lockCount();
        if (n == 0) return;
        uint256 id = idSeed % n;
        address owner = lock.getLock(id).owner;
        address to = actors[actorSeed % actors.length];
        if (to == owner) return;
        vm.prank(owner);
        lock.transferLock(id, to);
    }

    function wait(uint256 secondsAhead) external {
        vm.warp(block.timestamp + bound(secondsAhead, 0, 20 days));
    }
}

contract CrypyLockInvariantTest is Fixtures {
    CrypyLock internal lock;
    LockHandler internal handler;
    address[] internal tokens;
    address[] internal actors;

    function setUp() public {
        vm.warp(1_800_000_000);
        lock = new CrypyLock(factoryConfig(0));
        tokens.push(address(new MockToken("A", "A")));
        tokens.push(address(new MockToken("B", "B")));
        tokens.push(address(new FeeOnTransferToken(250)));
        actors.push(alice);
        actors.push(bob);
        actors.push(carol);
        handler = new LockHandler(lock, tokens, actors);
        targetContract(address(handler));
    }

    /// @dev The lock always holds at least what all open locks still owe, per token.
    function invariant_lockedBalanceCoversAllLocks() public view {
        uint256 n = lock.lockCount();
        for (uint256 j; j < tokens.length; ++j) {
            uint256 owed;
            for (uint256 i; i < n; ++i) {
                CrypyLock.Lock memory l = lock.getLock(i);
                if (l.token == tokens[j]) owed += l.amount - l.withdrawn;
            }
            assertEq(lock.totalLocked(tokens[j]), owed);
            assertGe(MockToken(tokens[j]).balanceOf(address(lock)), owed);
        }
    }

    /// @dev Nothing ever came out earlier than the original schedule allowed.
    function invariant_nothingWithdrawnEarly() public view {
        uint256 n = lock.lockCount();
        for (uint256 i; i < n; ++i) {
            CrypyLock.Lock memory l = lock.getLock(i);
            uint256 s = handler.originalStart(i);
            uint256 e = handler.originalEnd(i);
            uint256 allowed;
            if (block.timestamp >= e) allowed = l.amount;
            else if (block.timestamp > s) allowed = Math.mulDiv(l.amount, block.timestamp - s, e - s);
            assertLe(l.withdrawn, allowed);
            assertLe(l.withdrawn, l.amount);
            assertGe(l.startTime, s);
            assertGe(l.endTime, e);
        }
    }

    function invariant_onlyOwnersWithdraw() public view {
        assertEq(handler.ghostStrangerWithdrawals(), 0);
    }

    /// @dev Every lock is listed under exactly its current owner and under its token.
    function invariant_listsMatchLocks() public view {
        uint256 n = lock.lockCount();
        uint256 listed;
        for (uint256 a; a < actors.length; ++a) {
            listed += lock.ownerLockCount(actors[a]);
            uint256[] memory ids = lock.locksByOwner(actors[a], 0, type(uint256).max);
            for (uint256 k; k < ids.length; ++k) {
                assertEq(lock.getLock(ids[k]).owner, actors[a]);
            }
        }
        assertEq(listed, n);
        uint256 byToken;
        for (uint256 j; j < tokens.length; ++j) {
            byToken += lock.tokenLockCount(tokens[j]);
        }
        assertEq(byToken, n);
    }

    function invariant_noCoinsHeld() public view {
        assertEq(address(lock).balance, 0);
    }
}
