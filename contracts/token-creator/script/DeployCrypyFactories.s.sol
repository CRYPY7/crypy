// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Script, console} from "forge-std/Script.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {FactoryConfig} from "../src/factory/CrypyFactoryBase.sol";
import {CrypyStandardTokenFactory} from "../src/factory/CrypyStandardTokenFactory.sol";
import {CrypyTaxTokenFactory} from "../src/factory/CrypyTaxTokenFactory.sol";

/// @title DeployCrypyFactories
/// @notice Deploys the 48-hour TimelockController and both CRYPY token factories.
///
/// NOT RUN YET. The owner runs it later from a hardware wallet; no key is ever written here or in a file:
///
///   forge script script/DeployCrypyFactories.s.sol --rpc-url <bsc|bsc_testnet|mainnet|sepolia> --ledger \
///     --sender <hardware wallet address> --broadcast
///
/// Settings come from environment variables (values in the chain's own coin, written in wei):
///   CRYPY_SAFE            the 2-of-3 Safe: guardian of both factories, and the only proposer and executor
///                         of the timelock (which owns both factories)
///   CRYPY_TREASURY        receives every fee (a Safe, never a single wallet)
///   CRYPY_PASS_SIGNER     address of the server key that signs Pro passes (address(0) = passes off)
///   CRYPY_STANDARD_FEE    planned: 0.1 BNB on BNB Chain, 0.03 ETH on Ethereum
///   CRYPY_TAX_FEE         planned: 0.15 BNB on BNB Chain, 0.05 ETH on Ethereum
///   CRYPY_STANDARD_MAX_FEE / CRYPY_TAX_MAX_FEE  hard maximum, fixed forever (owner decision; at most 1 coin)
///   CRYPY_DAILY_LIMIT     tokens per UTC day per factory (planned: 20 for the first 2 weeks; 0 = none)
contract DeployCrypyFactories is Script {
    uint256 public constant TIMELOCK_DELAY = 48 hours;

    struct Deployed {
        TimelockController timelock;
        CrypyStandardTokenFactory standardFactory;
        CrypyTaxTokenFactory taxFactory;
    }

    function run() external returns (Deployed memory d) {
        address safe = vm.envAddress("CRYPY_SAFE");
        address payable treasury = payable(vm.envAddress("CRYPY_TREASURY"));
        address passSigner = vm.envAddress("CRYPY_PASS_SIGNER");
        uint256 standardFee = vm.envUint("CRYPY_STANDARD_FEE");
        uint256 taxFee = vm.envUint("CRYPY_TAX_FEE");
        uint256 standardMax = vm.envUint("CRYPY_STANDARD_MAX_FEE");
        uint256 taxMax = vm.envUint("CRYPY_TAX_MAX_FEE");
        uint256 dailyLimit = vm.envUint("CRYPY_DAILY_LIMIT");

        uint256 id = block.chainid;
        bool known = id == 56 || id == 1 || id == 97 || id == 11155111 || id == 31337;
        require(known, "CRYPY: unsupported chain");
        if (id == 56 || id == 1) {
            // On mainnet the admin and the treasury must be contracts (the Safe), not plain wallets.
            require(safe.code.length > 0, "CRYPY: CRYPY_SAFE must be a deployed Safe");
            require(treasury.code.length > 0, "CRYPY: CRYPY_TREASURY must be a deployed Safe");
        }

        address[] memory safeOnly = new address[](1);
        safeOnly[0] = safe;

        vm.startBroadcast();
        // admin = address(0): the timelock administers itself, so its rules can only change through 48 h.
        d.timelock = new TimelockController(TIMELOCK_DELAY, safeOnly, safeOnly, address(0));
        d.standardFactory = new CrypyStandardTokenFactory(
            FactoryConfig({
                owner: address(d.timelock),
                guardian: safe,
                treasury: treasury,
                passSigner: passSigner,
                maxFee: standardMax,
                fee: standardFee,
                dailyLimit: dailyLimit
            })
        );
        d.taxFactory = new CrypyTaxTokenFactory(
            FactoryConfig({
                owner: address(d.timelock),
                guardian: safe,
                treasury: treasury,
                passSigner: passSigner,
                maxFee: taxMax,
                fee: taxFee,
                dailyLimit: dailyLimit
            })
        );
        vm.stopBroadcast();

        console.log("Chain id                 :", id);
        console.log("TimelockController (48h) :", address(d.timelock));
        console.log("CrypyStandardTokenFactory:", address(d.standardFactory));
        console.log("CrypyTaxTokenFactory     :", address(d.taxFactory));
    }
}
