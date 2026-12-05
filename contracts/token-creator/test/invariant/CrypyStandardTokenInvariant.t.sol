// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";

contract StandardTokenHandler is Test {
    CrypyStandardToken public immutable t;
    address public immutable owner;
    address[] public actors;

    constructor(CrypyStandardToken token, address owner_, address[] memory actors_) {
        t = token;
        owner = owner_;
        actors = actors_;
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function send(uint256 a, uint256 b, uint256 amount) external {
        address from = _actor(a);
        amount = bound(amount, 0, t.balanceOf(from));
        vm.prank(from);
        t.transfer(_actor(b), amount);
    }

    function burn(uint256 a, uint256 amount) external {
        address from = _actor(a);
        amount = bound(amount, 0, t.balanceOf(from));
        vm.prank(from);
        t.burn(amount);
    }

    function mint(uint256 a, uint256 amount) external {
        amount = bound(amount, 0, t.cap());
        vm.prank(owner);
        try t.mint(_actor(a), amount) {} catch {}
    }

    function renounce(uint256 dice) external {
        if (dice % 50 != 0) return; // rarely
        if (t.owner() == address(0)) return;
        vm.prank(owner);
        t.renounceOwnership();
    }
}

contract CrypyStandardTokenInvariantTest is Fixtures {
    CrypyStandardToken internal t;
    StandardTokenHandler internal handler;
    address[] internal actors;

    function setUp() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        t = new CrypyStandardToken(p);
        actors.push(creator);
        actors.push(alice);
        actors.push(bob);
        actors.push(carol);
        handler = new StandardTokenHandler(t, creator, actors);
        targetContract(address(handler));
    }

    function invariant_supplyNeverAboveCap() public view {
        assertLe(t.totalSupply(), t.cap());
        assertLe(t.totalMinted(), t.cap());
        assertEq(t.cap(), SUPPLY * 2 * UNIT);
    }

    function invariant_sumOfBalancesEqualsSupply() public view {
        uint256 sum;
        for (uint256 i; i < actors.length; ++i) {
            sum += t.balanceOf(actors[i]);
        }
        assertEq(sum, t.totalSupply());
    }

    function invariant_noMintAfterRenounce() public view {
        if (t.owner() == address(0)) assertEq(t.remainingMintable(), 0);
    }
}
