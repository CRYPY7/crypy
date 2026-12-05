// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Fixtures} from "../utils/Fixtures.sol";
import {TokenParams, CrypyTokenBase} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {CrypyTaxToken, TaxConfig} from "../../src/tokens/CrypyTaxToken.sol";
import {CrypyFactoryBase, DiscountPass, FactoryConfig} from "../../src/factory/CrypyFactoryBase.sol";
import {CrypyStandardTokenFactory} from "../../src/factory/CrypyStandardTokenFactory.sol";
import {CrypyTaxTokenFactory} from "../../src/factory/CrypyTaxTokenFactory.sol";
import {CrypyNameRules} from "../../src/libraries/CrypyNameRules.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

contract CrypyFactoriesTest is Fixtures {
    CrypyStandardTokenFactory internal sf;
    CrypyTaxTokenFactory internal tf;

    function setUp() public {
        sf = new CrypyStandardTokenFactory(factoryConfig(STANDARD_FEE));
        tf = new CrypyTaxTokenFactory(factoryConfig(TAX_FEE));
        vm.deal(creator, 100 ether);
        vm.deal(alice, 100 ether);
        vm.warp(1_800_000_000);
    }

    function _createStandard(TokenParams memory p, bytes32 salt, DiscountPass memory pass, uint256 value)
        internal
        returns (CrypyStandardToken)
    {
        vm.prank(creator);
        return CrypyStandardToken(sf.createToken{value: value}(p, salt, pass));
    }

    // ================================================ deployment of the factory

    function test_factoryStartsWithConfig() public view {
        assertEq(sf.owner(), factoryOwner);
        assertEq(sf.guardian(), guardian);
        assertEq(sf.treasury(), treasury);
        assertEq(sf.passSigner(), passSigner);
        assertEq(sf.maxFee(), MAX_FEE);
        assertEq(sf.fee(), STANDARD_FEE);
        assertEq(tf.fee(), TAX_FEE);
        assertEq(sf.dailyLimit(), 0);
        assertFalse(sf.creationPaused());
        assertEq(sf.TEMPLATE(), bytes32("CRYPY_STANDARD_V1"));
        assertEq(tf.TEMPLATE(), bytes32("CRYPY_TAX_V1"));
    }

    function test_tokenCodeIsExactTemplateBytecode() public view {
        assertEq(sf.tokenCode().code, abi.encodePacked(hex"00", type(CrypyStandardToken).creationCode));
        assertEq(tf.tokenCode().code, abi.encodePacked(hex"00", type(CrypyTaxToken).creationCode));
    }

    function test_tokenCodeHolderDoesNothingWhenCalled() public {
        (bool ok, bytes memory ret) = sf.tokenCode().call("anything");
        assertTrue(ok); // first byte is STOP
        assertEq(ret.length, 0);
    }

    function test_factoryConfigChecks() public {
        FactoryConfig memory c = factoryConfig(STANDARD_FEE);
        c.maxFee = 1 ether + 1;
        vm.expectRevert(abi.encodeWithSelector(CrypyFactoryBase.FeeAboveMax.selector, 1 ether + 1, 1 ether));
        new CrypyStandardTokenFactory(c);

        c = factoryConfig(MAX_FEE + 1);
        vm.expectRevert(abi.encodeWithSelector(CrypyFactoryBase.FeeAboveMax.selector, MAX_FEE + 1, MAX_FEE));
        new CrypyStandardTokenFactory(c);

        c = factoryConfig(STANDARD_FEE);
        c.treasury = payable(address(0));
        vm.expectRevert(CrypyFactoryBase.InvalidAddress.selector);
        new CrypyStandardTokenFactory(c);

        c = factoryConfig(STANDARD_FEE);
        c.guardian = address(0);
        vm.expectRevert(CrypyFactoryBase.InvalidAddress.selector);
        new CrypyStandardTokenFactory(c);

        c = factoryConfig(STANDARD_FEE);
        c.owner = address(0);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new CrypyStandardTokenFactory(c);
    }

    // ================================================ create: standard

    function test_createStandardToken() public {
        bytes32 salt = keccak256("s1");
        TokenParams memory p = baseParams(creator);
        address predicted = sf.predictAddress(creator, p, salt);

        vm.expectEmit(true, true, true, true, address(sf));
        emit CrypyFactoryBase.TokenCreated(
            predicted, creator, "CRYPY_STANDARD_V1", block.chainid, STANDARD_FEE, false
        );
        CrypyStandardToken t = _createStandard(p, salt, noPass(), STANDARD_FEE);

        assertEq(address(t), predicted);
        assertEq(t.name(), "Crypy Test Token");
        assertEq(t.balanceOf(creator), SUPPLY * UNIT);
        assertEq(t.owner(), creator);
        assertEq(treasury.balance, STANDARD_FEE, "fee arrives in treasury");
        assertEq(address(sf).balance, 0, "factory holds nothing");
        assertEq(creator.balance, 100 ether - STANDARD_FEE);
    }

    function test_createStandardTokenWithoutOwner() public {
        CrypyStandardToken t = _createStandard(baseParams(address(0)), 0, noPass(), STANDARD_FEE);
        assertEq(t.owner(), address(0));
    }

    function test_ownerMustBeCreatorOrNone() public {
        vm.prank(creator);
        vm.expectRevert(CrypyStandardTokenFactory.OwnerMustBeCreatorOrNone.selector);
        sf.createToken{value: STANDARD_FEE}(baseParams(alice), 0, noPass());

        vm.prank(creator);
        vm.expectRevert(CrypyTaxTokenFactory.OwnerMustBeCreatorOrNone.selector);
        tf.createToken{value: TAX_FEE}(baseParams(alice), fullTaxConfig(), 0, noPass());
    }

    // ================================================ create: tax

    function test_createTaxToken() public {
        bytes32 salt = keccak256("tax");
        TokenParams memory p = baseParams(creator);
        TaxConfig memory c = fullTaxConfig();
        address predicted = tf.predictAddress(creator, p, c, salt);

        vm.expectEmit(true, true, true, true, address(tf));
        emit CrypyFactoryBase.TokenCreated(predicted, creator, "CRYPY_TAX_V1", block.chainid, TAX_FEE, false);
        vm.prank(creator);
        CrypyTaxToken t = CrypyTaxToken(tf.createToken{value: TAX_FEE}(p, c, salt, noPass()));

        assertEq(address(t), predicted);
        assertEq(t.sellTaxBps(), 500);
        assertEq(t.owner(), creator);
        assertTrue(t.isExempt(creator));
        assertFalse(t.isExempt(address(tf)), "factory is never exempt");
        assertEq(treasury.balance, TAX_FEE);
        assertEq(address(tf).balance, 0);
    }

    function test_taxTokenConstructorErrorsBubbleUp() public {
        TaxConfig memory c = fullTaxConfig();
        c.sellTaxBps = 1001;
        vm.prank(creator);
        vm.expectRevert(CrypyTaxToken.TaxTooHigh.selector);
        tf.createToken{value: TAX_FEE}(baseParams(creator), c, 0, noPass());
    }

    function test_standardConstructorErrorsBubbleUp() public {
        TokenParams memory p = baseParams(creator);
        p.supply = 0;
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(CrypyTokenBase.InvalidSupply.selector, uint256(0)));
        sf.createToken{value: STANDARD_FEE}(p, 0, noPass());

        p = baseParams(creator);
        p.recipient = address(0);
        vm.prank(creator);
        vm.expectRevert(CrypyTokenBase.InvalidRecipient.selector);
        sf.createToken{value: STANDARD_FEE}(p, 0, noPass());
    }

    function test_taxFactoryChecksNames() public {
        TokenParams memory p = baseParams(creator);
        p.symbol = "bad";
        vm.prank(creator);
        vm.expectRevert(CrypyNameRules.InvalidSymbol.selector);
        tf.createToken{value: TAX_FEE}(p, fullTaxConfig(), 0, noPass());

        p = baseParams(creator);
        p.name = "";
        vm.prank(creator);
        vm.expectRevert(CrypyNameRules.InvalidName.selector);
        tf.createToken{value: TAX_FEE}(p, fullTaxConfig(), 0, noPass());
    }

    // ================================================ exact fee

    function test_wrongFeeFails() public {
        TokenParams memory p = baseParams(creator);
        vm.startPrank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(CrypyFactoryBase.WrongFee.selector, STANDARD_FEE - 1, STANDARD_FEE)
        );
        sf.createToken{value: STANDARD_FEE - 1}(p, 0, noPass());
        vm.expectRevert(
            abi.encodeWithSelector(CrypyFactoryBase.WrongFee.selector, STANDARD_FEE + 1, STANDARD_FEE)
        );
        sf.createToken{value: STANDARD_FEE + 1}(p, 0, noPass());
        vm.expectRevert(abi.encodeWithSelector(CrypyFactoryBase.WrongFee.selector, 0, STANDARD_FEE));
        sf.createToken(p, 0, noPass());
        vm.stopPrank();
        assertEq(treasury.balance, 0);
    }

    function test_zeroFeeSendsNothing() public {
        vm.prank(factoryOwner);
        sf.setFee(0);
        _createStandard(baseParams(creator), 0, noPass(), 0);
        assertEq(treasury.balance, 0);
    }

    function test_treasurySendFailureFailsAll() public {
        RevertingTreasury bad = new RevertingTreasury();
        vm.prank(factoryOwner);
        sf.setTreasury(payable(address(bad)));
        TokenParams memory p = baseParams(creator);
        address predicted = sf.predictAddress(creator, p, 0);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.TreasuryTransferFailed.selector);
        sf.createToken{value: STANDARD_FEE}(p, 0, noPass());
        assertEq(predicted.code.length, 0, "no token was left behind");
        assertEq(creator.balance, 100 ether);
    }

    function test_reentrantTreasuryCanNotReenter() public {
        ReentrantTreasury bad = new ReentrantTreasury(sf);
        vm.prank(factoryOwner);
        sf.setTreasury(payable(address(bad)));
        vm.prank(creator);
        // The guard stops the inner call, so the treasury reverts and the whole creation fails.
        vm.expectRevert(CrypyFactoryBase.TreasuryTransferFailed.selector);
        sf.createToken{value: STANDARD_FEE}(baseParams(creator), 0, noPass());
        assertTrue(bad.attempted() == false); // state rolled back with the revert
    }

    // ================================================ CREATE2 and front-running

    function test_sameSaltDifferentCreatorsDifferentAddresses() public {
        TokenParams memory pc = baseParams(creator);
        TokenParams memory pa = baseParams(alice);
        address a1 = sf.predictAddress(creator, pc, "same");
        address a2 = sf.predictAddress(alice, pc, "same");
        assertTrue(a1 != a2);

        // Alice copies the creator's exact params and salt: she gets a different address.
        pc.owner = address(0);
        vm.prank(alice);
        address got = sf.createToken{value: STANDARD_FEE}(pc, "same", noPass());
        assertEq(got, sf.predictAddress(alice, pc, "same"));
        assertTrue(got != sf.predictAddress(creator, pc, "same"));
        pa; // silence
    }

    function test_sameCreatorSameSaltTwiceFails() public {
        TokenParams memory p = baseParams(creator);
        _createStandard(p, "x", noPass(), STANDARD_FEE);
        vm.prank(creator);
        vm.expectRevert();
        sf.createToken{value: STANDARD_FEE}(p, "x", noPass());
    }

    // ================================================ Pro discount pass

    function test_validPass() public {
        uint256 half = STANDARD_FEE / 2;
        DiscountPass memory pass =
            signPass(address(sf), signerKey, creator, half, 1, block.timestamp + 10 minutes);
        vm.expectEmit(false, true, true, true, address(sf));
        emit CrypyFactoryBase.TokenCreated(
            address(0), creator, "CRYPY_STANDARD_V1", block.chainid, half, true
        );
        _createStandard(baseParams(creator), 0, pass, half);
        assertEq(treasury.balance, half);
        assertTrue(sf.passNonceUsed(1));
    }

    function test_passNeedsExactDiscountedFee() public {
        uint256 half = STANDARD_FEE / 2;
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, half, 1, block.timestamp + 60);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(CrypyFactoryBase.WrongFee.selector, STANDARD_FEE, half));
        sf.createToken{value: STANDARD_FEE}(baseParams(creator), 0, pass);
    }

    function test_expiredPass() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp);
        vm.warp(block.timestamp + 1);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.PassExpired.selector);
        sf.createToken{value: 1}(baseParams(creator), 0, pass);
    }

    function test_passAtExpirySecondWorks() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp);
        _createStandard(baseParams(creator), 0, pass, 1);
    }

    function test_passLifetimeEdge() public {
        DiscountPass memory ok = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp + 600);
        _createStandard(baseParams(creator), "a", ok, 1);
        DiscountPass memory tooLong = signPass(address(sf), signerKey, creator, 1, 2, block.timestamp + 601);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.PassLifetimeTooLong.selector);
        sf.createToken{value: 1}(baseParams(creator), "b", tooLong);
    }

    function test_reusedPass() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 7, block.timestamp + 60);
        _createStandard(baseParams(creator), "a", pass, 1);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.PassNonceUsed.selector);
        sf.createToken{value: 1}(baseParams(creator), "b", pass);
    }

    function test_wrongWalletPass() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp + 60);
        vm.prank(alice);
        vm.expectRevert(CrypyFactoryBase.InvalidPassSignature.selector);
        sf.createToken{value: 1}(baseParams(alice), 0, pass);
    }

    function test_passForOtherFactoryFails() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp + 60);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.InvalidPassSignature.selector);
        tf.createToken{value: 1}(baseParams(creator), fullTaxConfig(), 0, pass);
    }

    function test_passForOtherChainFails() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp + 60);
        vm.chainId(97);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.InvalidPassSignature.selector);
        sf.createToken{value: 1}(baseParams(creator), 0, pass);
    }

    function test_passWithTamperedFeeFails() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 2, 1, block.timestamp + 60);
        pass.fee = 1;
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.InvalidPassSignature.selector);
        sf.createToken{value: 1}(baseParams(creator), 0, pass);
    }

    function test_passFromWrongSignerFails() public {
        DiscountPass memory pass = signPass(address(sf), 0xBAD, creator, 1, 1, block.timestamp + 60);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.InvalidPassSignature.selector);
        sf.createToken{value: 1}(baseParams(creator), 0, pass);
    }

    function test_malformedSignatureFails() public {
        DiscountPass memory pass =
            DiscountPass({fee: 1, nonce: 1, expiry: block.timestamp + 60, signature: hex"01"});
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.InvalidPassSignature.selector);
        sf.createToken{value: 1}(baseParams(creator), 0, pass);
    }

    function test_passAboveFeeFails() public {
        DiscountPass memory pass =
            signPass(address(sf), signerKey, creator, STANDARD_FEE + 1, 1, block.timestamp + 60);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.PassAboveFee.selector);
        sf.createToken{value: STANDARD_FEE + 1}(baseParams(creator), 0, pass);
    }

    function test_passesDisabled() public {
        vm.prank(guardian);
        sf.setPassSigner(address(0));
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp + 60);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.PassesDisabled.selector);
        sf.createToken{value: 1}(baseParams(creator), 0, pass);
    }

    function test_signerRotationKillsOldPasses() public {
        DiscountPass memory pass = signPass(address(sf), signerKey, creator, 1, 1, block.timestamp + 60);
        vm.prank(guardian);
        sf.setPassSigner(vm.addr(0xC0DE));
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.InvalidPassSignature.selector);
        sf.createToken{value: 1}(baseParams(creator), 0, pass);
        DiscountPass memory fresh = signPass(address(sf), 0xC0DE, creator, 1, 1, block.timestamp + 60);
        _createStandard(baseParams(creator), 0, fresh, 1);
    }

    function test_taxFactoryPass() public {
        uint256 half = TAX_FEE / 2;
        DiscountPass memory pass = signPass(address(tf), signerKey, creator, half, 1, block.timestamp + 60);
        vm.prank(creator);
        tf.createToken{value: half}(baseParams(creator), fullTaxConfig(), 0, pass);
        assertEq(treasury.balance, half);
    }

    // ================================================ pause and daily limit

    function test_guardianPausesNewCreationsOnly() public {
        CrypyStandardToken existing = _createStandard(baseParams(creator), "a", noPass(), STANDARD_FEE);
        vm.prank(guardian);
        sf.setCreationPaused(true);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.CreationIsPaused.selector);
        sf.createToken{value: STANDARD_FEE}(baseParams(creator), "b", noPass());

        // Existing tokens keep working.
        vm.prank(creator);
        existing.transfer(alice, 1);
        assertEq(existing.balanceOf(alice), 1);

        vm.prank(guardian);
        sf.setCreationPaused(false);
        _createStandard(baseParams(creator), "b", noPass(), STANDARD_FEE);
    }

    function test_dailyLimit() public {
        vm.prank(guardian);
        sf.setDailyLimit(2);
        _createStandard(baseParams(creator), "1", noPass(), STANDARD_FEE);
        _createStandard(baseParams(creator), "2", noPass(), STANDARD_FEE);
        vm.prank(creator);
        vm.expectRevert(CrypyFactoryBase.DailyLimitReached.selector);
        sf.createToken{value: STANDARD_FEE}(baseParams(creator), "3", noPass());
        vm.warp(block.timestamp + 1 days);
        _createStandard(baseParams(creator), "3", noPass(), STANDARD_FEE);
        assertEq(sf.createdToday(), 1);
    }

    // ================================================ access control

    function test_onlyOwnerChangesFeeTreasuryGuardian() public {
        vm.startPrank(guardian);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guardian));
        sf.setFee(1);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guardian));
        sf.setTreasury(payable(alice));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guardian));
        sf.setGuardian(alice);
        vm.stopPrank();
    }

    function test_onlyGuardianOrOwnerForEmergencyControls() public {
        vm.startPrank(alice);
        vm.expectRevert(CrypyFactoryBase.NotGuardianOrOwner.selector);
        sf.setCreationPaused(true);
        vm.expectRevert(CrypyFactoryBase.NotGuardianOrOwner.selector);
        sf.setPassSigner(alice);
        vm.expectRevert(CrypyFactoryBase.NotGuardianOrOwner.selector);
        sf.setDailyLimit(1);
        vm.stopPrank();

        vm.startPrank(factoryOwner);
        sf.setCreationPaused(true);
        sf.setPassSigner(alice);
        sf.setDailyLimit(5);
        vm.stopPrank();
        assertTrue(sf.creationPaused());
        assertEq(sf.passSigner(), alice);
        assertEq(sf.dailyLimit(), 5);
    }

    function test_feeNeverAboveHardMax() public {
        vm.startPrank(factoryOwner);
        sf.setFee(MAX_FEE);
        assertEq(sf.fee(), MAX_FEE);
        vm.expectRevert(abi.encodeWithSelector(CrypyFactoryBase.FeeAboveMax.selector, MAX_FEE + 1, MAX_FEE));
        sf.setFee(MAX_FEE + 1);
        vm.stopPrank();
    }

    function test_ownerSetters() public {
        vm.startPrank(factoryOwner);
        sf.setTreasury(payable(alice));
        sf.setGuardian(bob);
        vm.expectRevert(CrypyFactoryBase.InvalidAddress.selector);
        sf.setTreasury(payable(address(0)));
        vm.expectRevert(CrypyFactoryBase.InvalidAddress.selector);
        sf.setTreasury(payable(address(sf)));
        vm.expectRevert(CrypyFactoryBase.InvalidAddress.selector);
        sf.setGuardian(address(0));
        vm.stopPrank();
        assertEq(sf.treasury(), alice);
        assertEq(sf.guardian(), bob);
    }

    function test_renounceDisabled() public {
        vm.prank(factoryOwner);
        vm.expectRevert(CrypyFactoryBase.RenounceDisabled.selector);
        sf.renounceOwnership();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        sf.renounceOwnership();
    }

    function test_factoryOwnershipIsTwoStep() public {
        vm.prank(factoryOwner);
        sf.transferOwnership(alice);
        assertEq(sf.owner(), factoryOwner);
        vm.prank(alice);
        sf.acceptOwnership();
        assertEq(sf.owner(), alice);
    }

    // ================================================ timelock (48 h) held by the Safe

    function test_feeChangeWaits48Hours() public {
        address[] memory safe = new address[](1);
        safe[0] = guardian;
        TimelockController timelock = new TimelockController(48 hours, safe, safe, address(0));
        FactoryConfig memory c = factoryConfig(STANDARD_FEE);
        c.owner = address(timelock);
        CrypyStandardTokenFactory f = new CrypyStandardTokenFactory(c);

        bytes memory call = abi.encodeCall(CrypyFactoryBase.setFee, (0.2 ether));
        vm.prank(guardian);
        vm.expectRevert(); // below the minimum delay
        timelock.schedule(address(f), 0, call, 0, 0, 48 hours - 1);

        vm.prank(guardian);
        timelock.schedule(address(f), 0, call, 0, 0, 48 hours);

        vm.warp(block.timestamp + 48 hours - 1);
        vm.prank(guardian);
        vm.expectRevert();
        timelock.execute(address(f), 0, call, 0, 0);
        assertEq(f.fee(), STANDARD_FEE);

        vm.warp(block.timestamp + 1);
        vm.prank(guardian);
        timelock.execute(address(f), 0, call, 0, 0);
        assertEq(f.fee(), 0.2 ether);

        // The Safe itself can not skip the timelock, but can pause at once.
        vm.prank(guardian);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guardian));
        f.setFee(0.3 ether);
        vm.prank(guardian);
        f.setCreationPaused(true);
        assertTrue(f.creationPaused());
    }

    // ================================================ no power over tokens

    function test_factoryHasNoPowerOverTokens() public {
        TokenParams memory p = baseParams(creator);
        p.mintCap = SUPPLY * 2;
        CrypyStandardToken s = _createStandard(p, "s", noPass(), STANDARD_FEE);
        vm.prank(creator);
        CrypyTaxToken t = CrypyTaxToken(tf.createToken{value: TAX_FEE}(p, fullTaxConfig(), "t", noPass()));

        // Not owner, not pending owner, holds nothing, not exempt.
        assertEq(s.owner(), creator);
        assertEq(t.owner(), creator);
        assertEq(s.pendingOwner(), address(0));
        assertEq(t.pendingOwner(), address(0));
        assertEq(s.balanceOf(address(sf)), 0);
        assertEq(t.balanceOf(address(tf)), 0);
        assertFalse(t.isExempt(address(tf)));
        assertEq(s.allowance(creator, address(sf)), 0);

        // Factory (or anyone acting as it) can not mint or change settings.
        vm.startPrank(address(sf));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(sf)));
        s.mint(address(sf), 1);
        vm.stopPrank();
        vm.startPrank(address(tf));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(tf)));
        t.setTaxes(0, 0, 0);
        vm.stopPrank();

        // No coins stay anywhere.
        assertEq(address(sf).balance, 0);
        assertEq(address(tf).balance, 0);
        assertEq(address(s).balance, 0);
        assertEq(address(t).balance, 0);
    }

    function test_factoryRejectsPlainCoins() public {
        vm.prank(alice);
        (bool ok,) = address(sf).call{value: 1}("");
        assertFalse(ok);
        vm.prank(alice);
        (ok,) = address(tf).call{value: 1}("");
        assertFalse(ok);
    }
}

contract RevertingTreasury {
    receive() external payable {
        revert("closed");
    }
}

contract ReentrantTreasury {
    CrypyStandardTokenFactory internal immutable factory;
    bool public attempted;

    constructor(CrypyStandardTokenFactory f) {
        factory = f;
    }

    receive() external payable {
        attempted = true;
        TokenParams memory p;
        p.name = "Again";
        p.symbol = "AGN";
        p.decimals = 18;
        p.supply = 1;
        p.recipient = address(this);
        DiscountPass memory none;
        factory.createToken{value: msg.value}(p, "again", none);
    }
}
