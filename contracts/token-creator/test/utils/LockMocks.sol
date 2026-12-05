// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {DiscountPass} from "../../src/fees/CrypyFeeBase.sol";
import {CrypyLock} from "../../src/lock/CrypyLock.sol";

/// @dev Test-only tokens. Never deployed anywhere.
contract MockToken is ERC20 {
    constructor(string memory n, string memory s) ERC20(n, s) {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @dev Uniswap v2 / PancakeSwap v2 LP tokens are plain ERC-20 with token0/token1 views.
contract MockV2Pair is MockToken {
    address public immutable token0;
    address public immutable token1;

    constructor(address t0, address t1) MockToken("Pancake LPs", "Cake-LP") {
        token0 = t0;
        token1 = t1;
    }
}

/// @dev Burns `feeBps` of every transfer (a fee-on-transfer token).
contract FeeOnTransferToken is MockToken {
    uint256 public immutable feeBps;

    constructor(uint256 bps) MockToken("Fee Token", "FEE") {
        feeBps = bps;
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 cut = (value * feeBps) / 10_000;
            super._update(from, address(0), cut);
            super._update(from, to, value - cut);
        } else {
            super._update(from, to, value);
        }
    }
}

/// @dev transferFrom reports success but moves nothing.
contract NoopToken is MockToken {
    constructor() MockToken("Noop", "NOOP") {}

    function transferFrom(address, address, uint256) public pure override returns (bool) {
        return true;
    }
}

/// @dev Tries to re-enter the lock during transfers.
contract ReentrantToken is MockToken {
    CrypyLock public lock;
    uint8 public mode; // 1 = createLock, 2 = withdraw, 3 = extend, 4 = transferLock
    uint256 public targetId;

    constructor() MockToken("Reenter", "RE") {}

    function arm(CrypyLock l, uint8 m, uint256 id) external {
        lock = l;
        mode = m;
        targetId = id;
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        uint8 m = mode;
        if (m == 0) return;
        mode = 0;
        DiscountPass memory none;
        if (m == 1) {
            lock.createLock(address(this), 1, address(this), block.timestamp, block.timestamp + 1, none);
        }
        if (m == 2) lock.withdraw(targetId);
        if (m == 3) lock.extendLock(targetId, block.timestamp, type(uint48).max);
        if (m == 4) lock.transferLock(targetId, address(this));
    }
}
