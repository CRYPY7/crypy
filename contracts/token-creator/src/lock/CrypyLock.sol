// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {EnumerableSet} from "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";
import {CrypyFeeBase, DiscountPass, FeeConfig} from "../fees/CrypyFeeBase.sol";

/// @title CrypyLock
/// @notice Token and LP lock. Locks any ERC-20, including Uniswap v2 / PancakeSwap v2 LP tokens (which are
///         ERC-20), either as a time lock (everything unlocks at one time) or with linear vesting (unlocks
///         evenly from a start time to an end time).
///
/// Rules:
///  - Nobody can withdraw anything before it unlocks: not the lock owner, not CRYPY, not this contract's
///    owner or guardian. CRYPY's roles only touch the creation fee; they have no function that moves tokens.
///  - The lock owner can only make a lock LATER (extend the start and/or end time) or hand the lock to
///    another wallet. Unlock times can never be moved earlier.
///  - Fee-on-transfer tokens: the lock records the amount this contract actually received.
///  - Every lock is readable on-chain by id, by token and by owner, so scanners can show them.
///  - Optional CRYPY fee in the native coin, through the shared fee base (exact fee, 48-hour timelock
///    owner, guardian, Pro pass). Pausing stops NEW locks only; withdrawals can never be paused.
///  - Not upgradeable. Every state-changing function is non-reentrant.
///
/// Not supported: Uniswap v3 / PancakeSwap v3 LP positions (NFTs), native coins, and tokens whose balance
/// changes by itself (rebasing / elastic-supply tokens): a negative rebase could leave the last lock short.
contract CrypyLock is CrypyFeeBase {
    using SafeERC20 for IERC20;
    using EnumerableSet for EnumerableSet.UintSet;

    /// @notice Latest allowed unlock time (fits in uint48; far beyond any real use).
    uint256 public constant MAX_UNLOCK_TIME = type(uint48).max;

    struct Lock {
        address token;
        uint48 startTime; // vesting starts; equals endTime for a plain time lock
        uint48 endTime; // everything is unlocked from this time
        address owner;
        uint48 createdAt;
        uint256 amount; // tokens actually received
        uint256 withdrawn;
    }

    Lock[] private _locks;
    mapping(address token => uint256[]) private _tokenLocks;
    mapping(address owner => EnumerableSet.UintSet) private _ownerLocks;

    /// @notice Tokens still held for all locks of a token (received minus withdrawn).
    mapping(address token => uint256) public totalLocked;

    event LockCreated(
        uint256 indexed lockId,
        address indexed token,
        address indexed owner,
        address creator,
        uint256 amount,
        uint256 startTime,
        uint256 endTime,
        uint256 feePaid,
        bool passUsed
    );
    event LockExtended(uint256 indexed lockId, uint256 startTime, uint256 endTime);
    event LockTransferred(uint256 indexed lockId, address indexed from, address indexed to);
    event Withdrawn(uint256 indexed lockId, address indexed to, uint256 amount);

    error InvalidToken();
    error InvalidLockOwner();
    error InvalidTimes();
    error ZeroAmount();
    error NothingReceived();
    error UnknownLock(uint256 lockId);
    error NotLockOwner();
    error NothingToWithdraw();
    error UnlockCanNotBeEarlier();

    constructor(FeeConfig memory cfg) CrypyFeeBase("CRYPY Lock", cfg) {}

    modifier onlyLockOwner(uint256 lockId) {
        if (_lock(lockId).owner != msg.sender) revert NotLockOwner();
        _;
    }

    // ---------------------------------------------------------------- create

    /// @notice Lock `amount` of `token` for `owner`.
    /// @param startTime When vesting starts. Equal to `endTime` for a plain time lock. Not in the past.
    /// @param endTime When everything is unlocked. In the future, at most MAX_UNLOCK_TIME.
    /// @param pass A Pro discount pass, or an empty signature for the standard fee.
    /// @dev The caller must approve this contract for `amount` first. The lock records what actually arrived.
    function createLock(
        address token,
        uint256 amount,
        address owner,
        uint256 startTime,
        uint256 endTime,
        DiscountPass calldata pass
    ) external payable nonReentrant returns (uint256 lockId) {
        if (token == address(0) || token == address(this) || token.code.length == 0) {
            revert InvalidToken();
        }
        if (owner == address(0) || owner == address(this)) revert InvalidLockOwner();
        if (amount == 0) revert ZeroAmount();
        if (startTime < block.timestamp || endTime <= block.timestamp || startTime > endTime) {
            revert InvalidTimes();
        }
        if (endTime > MAX_UNLOCK_TIME) revert InvalidTimes();

        (uint256 due, bool passUsed) = _takeOrder(pass);

        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - before;
        if (received == 0) revert NothingReceived();

        lockId = _locks.length;
        // The uint48 casts are safe: startTime <= endTime <= MAX_UNLOCK_TIME was checked above.
        _locks.push(
            Lock({
                token: token,
                // forge-lint: disable-next-line(unsafe-typecast)
                startTime: uint48(startTime),
                // forge-lint: disable-next-line(unsafe-typecast)
                endTime: uint48(endTime),
                owner: owner,
                // forge-lint: disable-next-line(unsafe-typecast)
                createdAt: uint48(block.timestamp),
                amount: received,
                withdrawn: 0
            })
        );
        _tokenLocks[token].push(lockId);
        _ownerLocks[owner].add(lockId);
        totalLocked[token] += received;

        emit LockCreated(lockId, token, owner, msg.sender, received, startTime, endTime, due, passUsed);
        _payTreasury(due);
    }

    // ---------------------------------------------------------------- lock owner

    /// @notice Withdraw everything unlocked so far to the lock owner.
    function withdraw(uint256 lockId) external nonReentrant onlyLockOwner(lockId) returns (uint256 amount) {
        Lock storage l = _locks[lockId];
        amount = _withdrawable(l);
        if (amount == 0) revert NothingToWithdraw();
        l.withdrawn += amount;
        totalLocked[l.token] -= amount;
        emit Withdrawn(lockId, msg.sender, amount);
        IERC20(l.token).safeTransfer(msg.sender, amount);
    }

    /// @notice Make a lock later. Neither the start nor the end can move earlier, so no part of the lock
    ///         ever unlocks sooner than before.
    function extendLock(uint256 lockId, uint256 newStartTime, uint256 newEndTime)
        external
        nonReentrant
        onlyLockOwner(lockId)
    {
        Lock storage l = _locks[lockId];
        if (newStartTime < l.startTime || newEndTime < l.endTime) revert UnlockCanNotBeEarlier();
        if (newStartTime > newEndTime || newEndTime > MAX_UNLOCK_TIME) revert InvalidTimes();
        // forge-lint: disable-next-line(unsafe-typecast)
        l.startTime = uint48(newStartTime);
        // forge-lint: disable-next-line(unsafe-typecast)
        l.endTime = uint48(newEndTime);
        emit LockExtended(lockId, newStartTime, newEndTime);
    }

    /// @notice Hand the lock (and the right to withdraw) to another wallet.
    function transferLock(uint256 lockId, address newOwner) external nonReentrant onlyLockOwner(lockId) {
        if (newOwner == address(0) || newOwner == address(this) || newOwner == msg.sender) {
            revert InvalidLockOwner();
        }
        _locks[lockId].owner = newOwner;
        _ownerLocks[msg.sender].remove(lockId);
        _ownerLocks[newOwner].add(lockId);
        emit LockTransferred(lockId, msg.sender, newOwner);
    }

    // ---------------------------------------------------------------- views

    function lockCount() external view returns (uint256) {
        return _locks.length;
    }

    function getLock(uint256 lockId) external view returns (Lock memory) {
        return _lock(lockId);
    }

    /// @notice Tokens unlocked so far (including what was already withdrawn).
    function unlockedAmount(uint256 lockId) external view returns (uint256) {
        return _unlocked(_lock(lockId));
    }

    /// @notice Tokens the lock owner can withdraw now.
    function withdrawable(uint256 lockId) external view returns (uint256) {
        return _withdrawable(_lock(lockId));
    }

    function tokenLockCount(address token) external view returns (uint256) {
        return _tokenLocks[token].length;
    }

    /// @notice Lock ids of a token, oldest first, `limit` at most from `offset`. Includes closed locks.
    function locksByToken(address token, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        uint256[] storage all = _tokenLocks[token];
        uint256 n = _pageLength(all.length, offset, limit);
        ids = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            ids[i] = all[offset + i];
        }
    }

    function ownerLockCount(address owner) external view returns (uint256) {
        return _ownerLocks[owner].length();
    }

    /// @notice Lock ids currently owned by `owner`, `limit` at most from `offset` (order not fixed).
    function locksByOwner(address owner, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        EnumerableSet.UintSet storage set = _ownerLocks[owner];
        uint256 n = _pageLength(set.length(), offset, limit);
        ids = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            ids[i] = set.at(offset + i);
        }
    }

    // ---------------------------------------------------------------- internals

    function _lock(uint256 lockId) private view returns (Lock storage) {
        if (lockId >= _locks.length) revert UnknownLock(lockId);
        return _locks[lockId];
    }

    function _unlocked(Lock storage l) private view returns (uint256) {
        uint256 end = l.endTime;
        if (block.timestamp >= end) return l.amount;
        uint256 start = l.startTime;
        if (block.timestamp <= start) return 0;
        // start < now < end here, so end > start (a time lock never reaches this line).
        return Math.mulDiv(l.amount, block.timestamp - start, end - start);
    }

    function _withdrawable(Lock storage l) private view returns (uint256) {
        uint256 unlocked = _unlocked(l);
        // After an extension, `unlocked` can be below what was already withdrawn.
        return unlocked > l.withdrawn ? unlocked - l.withdrawn : 0;
    }

    function _pageLength(uint256 total, uint256 offset, uint256 limit) private pure returns (uint256) {
        if (offset >= total) return 0;
        uint256 left = total - offset;
        return left < limit ? left : limit;
    }
}
