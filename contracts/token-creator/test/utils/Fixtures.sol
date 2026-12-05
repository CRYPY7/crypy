// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {TokenParams} from "../../src/tokens/CrypyTokenBase.sol";
import {CrypyStandardToken} from "../../src/tokens/CrypyStandardToken.sol";
import {CrypyTaxToken, TaxConfig} from "../../src/tokens/CrypyTaxToken.sol";
import {DiscountPass, FactoryConfig} from "../../src/factory/CrypyFactoryBase.sol";
import {CrypyStandardTokenFactory} from "../../src/factory/CrypyStandardTokenFactory.sol";
import {CrypyTaxTokenFactory} from "../../src/factory/CrypyTaxTokenFactory.sol";

/// @dev Shared settings and helpers for every CRYPY test. Test keys only; never a real key.
abstract contract Fixtures is Test {
    uint256 internal constant SUPPLY = 1_000_000; // whole tokens
    uint256 internal constant UNIT = 1e18;
    uint256 internal constant STANDARD_FEE = 0.1 ether;
    uint256 internal constant TAX_FEE = 0.15 ether;
    uint256 internal constant MAX_FEE = 0.5 ether;

    address internal creator = makeAddr("creator");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal pool = makeAddr("pool");
    address internal pool2 = makeAddr("pool2");
    address internal marketing = makeAddr("marketing");
    address internal team = makeAddr("team");
    address internal liquidity = makeAddr("liquidity");
    address internal factoryOwner = makeAddr("timelock");
    address internal guardian = makeAddr("safe");
    address payable internal treasury = payable(makeAddr("treasury"));

    uint256 internal signerKey = 0xA11CE;
    address internal passSigner = vm.addr(0xA11CE);

    function baseParams(address owner_) internal view returns (TokenParams memory p) {
        p = TokenParams({
            name: "Crypy Test Token",
            symbol: "CTT",
            decimals: 18,
            supply: SUPPLY,
            mintCap: 0,
            recipient: creator,
            owner: owner_,
            burnable: true
        });
    }

    function emptyTaxConfig() internal pure returns (TaxConfig memory c) {
        c.taxWallets = new address[](0);
        c.taxShares = new uint16[](0);
        c.pools = new address[](0);
        c.exempt = new address[](0);
    }

    /// @dev 3% buy, 5% sell, 1% transfer; three wallets 50/30/20; one pool; 1% max tx; 2% max wallet; 30 s.
    function fullTaxConfig() internal view returns (TaxConfig memory c) {
        c.buyTaxBps = 300;
        c.sellTaxBps = 500;
        c.transferTaxBps = 100;
        c.taxWallets = new address[](3);
        c.taxWallets[0] = marketing;
        c.taxWallets[1] = team;
        c.taxWallets[2] = liquidity;
        c.taxShares = new uint16[](3);
        c.taxShares[0] = 5000;
        c.taxShares[1] = 3000;
        c.taxShares[2] = 2000;
        c.pools = new address[](1);
        c.pools[0] = pool;
        c.maxTx = (SUPPLY * UNIT) / 100;
        c.maxWallet = (SUPPLY * UNIT) / 50;
        c.cooldown = 30;
        c.exempt = new address[](0);
    }

    function factoryConfig(uint256 fee) internal view returns (FactoryConfig memory) {
        return FactoryConfig({
            owner: factoryOwner,
            guardian: guardian,
            treasury: treasury,
            passSigner: passSigner,
            maxFee: MAX_FEE,
            fee: fee,
            dailyLimit: 0
        });
    }

    function noPass() internal pure returns (DiscountPass memory p) {
        p.signature = "";
    }

    function signPass(
        address factory,
        uint256 key,
        address wallet,
        uint256 fee,
        uint256 nonce,
        uint256 expiry
    ) internal view returns (DiscountPass memory p) {
        bytes32 digest = CrypyStandardTokenFactory(factory).passDigest(wallet, fee, nonce, expiry);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        p = DiscountPass({fee: fee, nonce: nonce, expiry: expiry, signature: abi.encodePacked(r, s, v)});
    }

    function newTaxToken(TaxConfig memory c) internal returns (CrypyTaxToken) {
        return new CrypyTaxToken(baseParams(creator), c);
    }
}
