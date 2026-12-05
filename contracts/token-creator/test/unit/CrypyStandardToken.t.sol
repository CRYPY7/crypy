// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams, CrypyTokenBase} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";

contract CrypyStandardTokenTest is Fixtures {
    function _deploy(TokenParams memory p) internal returns (CrypyStandardToken) {
        return new CrypyStandardToken(p);
    }

    // ------------------------------------------------ basics

    function test_basicDetails() public {
        CrypyStandardToken t = _deploy(baseParams(creator));
        assertEq(t.name(), "Crypy Test Token");
        assertEq(t.symbol(), "CTT");
        assertEq(t.decimals(), 18);
        assertEq(t.totalSupply(), SUPPLY * UNIT);
        assertEq(t.balanceOf(creator), SUPPLY * UNIT);
        assertEq(t.initialSupply(), SUPPLY * UNIT);
        assertEq(t.totalMinted(), SUPPLY * UNIT);
        assertEq(t.cap(), SUPPLY * UNIT, "fixed supply: cap equals supply");
        assertEq(t.owner(), creator);
        assertTrue(t.burnable());
        assertFalse(t.mintable());
        assertEq(t.remainingMintable(), 0);
    }

    function test_supplyGoesToOtherRecipient() public {
        TokenParams memory p = baseParams(creator);
        p.recipient = alice;
        CrypyStandardToken t = _deploy(p);
        assertEq(t.balanceOf(alice), SUPPLY * UNIT);
        assertEq(t.balanceOf(creator), 0);
        assertEq(t.owner(), creator);
    }

    function test_noOwnerIsRenouncedAtBirth() public {
        vm.expectEmit(true, true, false, false);
        emit Ownable.OwnershipTransferred(creator, address(0));
        CrypyStandardToken t = _deploy(baseParams(address(0)));
        assertEq(t.owner(), address(0));
        assertEq(t.pendingOwner(), address(0));
        assertEq(t.balanceOf(creator), SUPPLY * UNIT);
    }

    function test_zeroRecipientFails() public {
        TokenParams memory p = baseParams(creator);
        p.recipient = address(0);
        vm.expectRevert(CrypyTokenBase.InvalidRecipient.selector);
        _deploy(p);
    }

    // ------------------------------------------------ decimals edges

    function test_decimalsEdges() public {
        TokenParams memory p = baseParams(creator);
        p.decimals = 6;
        assertEq(_deploy(p).decimals(), 6);
        assertEq(_deploy(p).totalSupply(), SUPPLY * 1e6);
        p.decimals = 18;
        assertEq(_deploy(p).decimals(), 18);
    }

    function test_decimalsBelow6Fails() public {
        TokenParams memory p = baseParams(creator);
        p.decimals = 5;
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidDecimals.selector, uint8(5)));
        _deploy(p);
    }

    function test_decimalsAbove18Fails() public {
        TokenParams memory p = baseParams(creator);
        p.decimals = 19;
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidDecimals.selector, uint8(19)));
        _deploy(p);
    }

    // ------------------------------------------------ supply edges

    function test_supplyEdges() public {
        TokenParams memory p = baseParams(creator);
        p.supply = 1;
        assertEq(_deploy(p).totalSupply(), 1e18);
        p.supply = 1e15;
        assertEq(_deploy(p).totalSupply(), 1e15 * 1e18);
    }

    function test_zeroSupplyFails() public {
        TokenParams memory p = baseParams(creator);
        p.supply = 0;
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidSupply.selector, uint256(0)));
        _deploy(p);
    }

    function test_supplyAboveMaxFails() public {
        TokenParams memory p = baseParams(creator);
        p.supply = 1e15 + 1;
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidSupply.selector, uint256(1e15 + 1)));
        _deploy(p);
    }

    // ------------------------------------------------ capped mint

    function test_capEdges() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2; // exactly 2x: ok
        CrypyStandardToken t = _deploy(p);
        assertEq(t.cap(), SUPPLY * 2 * UNIT);
        assertTrue(t.mintable());
        assertEq(t.remainingMintable(), SUPPLY * UNIT);

        p.mintCap = SUPPLY + 1; // just above supply: ok
        assertEq(_deploy(p).cap(), (SUPPLY + 1) * UNIT);
    }

    function test_capAbove2xFails() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2 + 1;
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidMintCap.selector, SUPPLY * 2 + 1));
        _deploy(p);
    }

    function test_capEqualToSupplyFails() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY;
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidMintCap.selector, SUPPLY));
        _deploy(p);
    }

    function test_capWithoutOwnerFails() public {
        TokenParams memory p = baseParams(address(0));
        p.mintCap = SUPPLY * 2;
        vm.expectRevert(CrypyTokenBase.MintNeedsOwner.selector);
        _deploy(p);
    }

    function test_ownerMintsUpToCapExactly() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyStandardToken t = _deploy(p);
        vm.prank(creator);
        t.mint(alice, SUPPLY * UNIT);
        assertEq(t.totalSupply(), SUPPLY * 2 * UNIT);
        assertEq(t.balanceOf(alice), SUPPLY * UNIT);
        assertEq(t.remainingMintable(), 0);

        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(CrypyTokenBase.MintCapExceeded.selector, uint256(1), uint256(0))
        );
        t.mint(alice, 1);
    }

    function test_mintOnePastCapFails() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyStandardToken t = _deploy(p);
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(CrypyTokenBase.MintCapExceeded.selector, SUPPLY * UNIT + 1, SUPPLY * UNIT)
        );
        t.mint(alice, SUPPLY * UNIT + 1);
    }

    function test_fixedSupplyCanNotMint() public {
        CrypyStandardToken t = _deploy(baseParams(creator));
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(CrypyTokenBase.MintCapExceeded.selector, uint256(1), uint256(0))
        );
        t.mint(creator, 1);
    }

    function test_onlyOwnerMints() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyStandardToken t = _deploy(p);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        t.mint(alice, 1);
    }

    function test_burntTokensCanNotBeMintedAgain() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyStandardToken t = _deploy(p);
        vm.startPrank(creator);
        t.mint(creator, SUPPLY * UNIT);
        t.burn(SUPPLY * UNIT);
        vm.expectRevert(
            abi.encodeWithSelector(CrypyTokenBase.MintCapExceeded.selector, uint256(1), uint256(0))
        );
        t.mint(creator, 1);
        vm.stopPrank();
        assertEq(t.totalMinted(), t.cap());
    }

    function test_mintEndsOnRenounce() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyStandardToken t = _deploy(p);
        vm.prank(creator);
        t.renounceOwnership();
        assertFalse(t.mintable());
        assertEq(t.remainingMintable(), 0);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, creator));
        t.mint(creator, 1);
    }

    // ------------------------------------------------ burn

    function test_burnOwnTokens() public {
        CrypyStandardToken t = _deploy(baseParams(creator));
        vm.prank(creator);
        t.burn(100);
        assertEq(t.totalSupply(), SUPPLY * UNIT - 100);
    }

    function test_burnFromNeedsAllowance() public {
        CrypyStandardToken t = _deploy(baseParams(creator));
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientAllowance.selector, alice, uint256(0), uint256(5)
            )
        );
        t.burnFrom(creator, 5);

        vm.prank(creator);
        t.approve(alice, 5);
        vm.prank(alice);
        t.burnFrom(creator, 5);
        assertEq(t.totalSupply(), SUPPLY * UNIT - 5);
    }

    function test_burnDisabled() public {
        TokenParams memory p = baseParams(creator);
        p.burnable = false;
        CrypyStandardToken t = _deploy(p);
        assertFalse(t.burnable());
        vm.prank(creator);
        vm.expectRevert(CrypyTokenBase.BurnDisabled.selector);
        t.burn(1);
        vm.prank(creator);
        t.approve(alice, 5);
        vm.prank(alice);
        vm.expectRevert(CrypyTokenBase.BurnDisabled.selector);
        t.burnFrom(creator, 1);
    }

    // ------------------------------------------------ ownership

    function test_twoStepHandover() public {
        CrypyStandardToken t = _deploy(baseParams(creator));
        vm.prank(creator);
        t.transferOwnership(alice);
        assertEq(t.owner(), creator, "owner unchanged until accepted");
        assertEq(t.pendingOwner(), alice);

        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, bob));
        t.acceptOwnership();

        vm.prank(alice);
        t.acceptOwnership();
        assertEq(t.owner(), alice);
        assertEq(t.pendingOwner(), address(0));
    }

    function test_renounceIsFinal() public {
        CrypyStandardToken t = _deploy(baseParams(creator));
        vm.prank(creator);
        t.renounceOwnership();
        assertEq(t.owner(), address(0));
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, creator));
        t.transferOwnership(creator);
    }

    // ------------------------------------------------ permit

    function test_permit() public {
        uint256 key = 0xB0B;
        address holder = vm.addr(key);
        TokenParams memory p = baseParams(creator);
        p.recipient = holder;
        CrypyStandardToken t = _deploy(p);

        uint256 deadline = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"
                ),
                holder,
                alice,
                1000,
                t.nonces(holder),
                deadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", t.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        t.permit(holder, alice, 1000, deadline, v, r, s);
        assertEq(t.allowance(holder, alice), 1000);
        assertEq(t.nonces(holder), 1);

        vm.prank(alice);
        t.transferFrom(holder, bob, 1000);
        assertEq(t.balanceOf(bob), 1000);
    }

    // ------------------------------------------------ plain transfers

    function test_transferHasNoTax() public {
        CrypyStandardToken t = _deploy(baseParams(creator));
        vm.prank(creator);
        t.transfer(alice, 12345);
        assertEq(t.balanceOf(alice), 12345);
    }
}
