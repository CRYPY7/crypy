// SPDX-License-Identifier: MIT
// Test doubles for scripts/verify-trade-test.mjs only. Never deployed anywhere.
pragma solidity 0.8.28;
contract MockWETH {
    mapping(address => uint256) public balanceOf;
    function deposit() external payable { balanceOf[msg.sender] += msg.value; }
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function approve(address, uint256) external pure returns (bool) { return true; }
}
/// Takes 1% of every transfer.
contract MockFoT {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a - a / 100; return true; }
    function approve(address, uint256) external pure returns (bool) { return true; }
}
interface ICb { function uniswapV3SwapCallback(int256, int256, bytes calldata) external; }
interface IT { function balanceOf(address) external view returns (uint256); function transfer(address, uint256) external returns (bool); }
/// 1:1 price, exact input, checks it was paid like Uniswap v3 does.
contract MockV3Pool {
    address public token0; address public token1;
    function init(address a, address b) external { token0 = a; token1 = b; }
    function swap(address recipient, bool zeroForOne, int256 amountSpecified, uint160, bytes calldata data) external returns (int256 a0, int256 a1) {
        uint256 amt = uint256(amountSpecified);
        (address tin, address tout) = zeroForOne ? (token0, token1) : (token1, token0);
        IT(tout).transfer(recipient, amt);
        uint256 before = IT(tin).balanceOf(address(this));
        (a0, a1) = zeroForOne ? (int256(amt), -int256(amt)) : (-int256(amt), int256(amt));
        ICb(msg.sender).uniswapV3SwapCallback(a0, a1, data);
        require(IT(tin).balanceOf(address(this)) >= before + amt, "IIA");
    }
}
/// Solidly-style volatile pair at 1:1 with no swap fee: quotes, then pays out what was asked once the reserves allow it.
contract MockSolidlyPair {
    address public token0; address public token1;
    uint256 internal r0; uint256 internal r1;
    function init(address a, address b) external { token0 = a; token1 = b; }
    function sync() external { r0 = IT(token0).balanceOf(address(this)); r1 = IT(token1).balanceOf(address(this)); }
    function getReserves() external view returns (uint256, uint256, uint256) { return (r0, r1, 0); }
    function getAmountOut(uint256 amountIn, address) external pure returns (uint256) { return amountIn; }
    function swap(uint256 a0Out, uint256 a1Out, address to, bytes calldata) external {
        if (a0Out > 0) IT(token0).transfer(to, a0Out);
        if (a1Out > 0) IT(token1).transfer(to, a1Out);
        uint256 b0 = IT(token0).balanceOf(address(this)); uint256 b1 = IT(token1).balanceOf(address(this));
        // Constant sum at 1:1: what came in must cover what went out.
        require(b0 + b1 >= r0 + r1, "K");
        r0 = b0; r1 = b1;
    }
}
