// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Script, console} from "forge-std/Script.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {FeeConfig} from "../src/fees/CrypyFeeBase.sol";
import {CrypyStandardTokenFactory} from "../src/factory/CrypyStandardTokenFactory.sol";
import {CrypyTaxTokenFactory} from "../src/factory/CrypyTaxTokenFactory.sol";
import {CrypyLock} from "../src/lock/CrypyLock.sol";

/// @title DeployCrypyFactories
/// @notice Deploys the 48-hour TimelockController, both CRYPY token factories and the Token and LP Lock.
///
/// NOT RUN YET. The owner runs it later from a hardware wallet; no key is ever written here or in a file:
///
///   forge script script/DeployCrypyFactories.s.sol --rpc-url <bsc|bsc_testnet|mainnet|sepolia> --ledger \
///     --sender <hardware wallet address> --broadcast
///
/// Fees are the owner-approved values for each chain (decision 2026-12-05), see `feesFor`:
///
///   | Chain                         | Standard fee | Standard max | Tax fee  | Tax max | Lock fee  | Lock max |
///   | BNB Chain (56) / testnet (97) | 0.1 BNB      | 0.2 BNB      | 0.15 BNB | 0.3 BNB | 0.05 BNB  | 0.1 BNB  |
///   | Ethereum (1) / Sepolia        | 0.03 ETH     | 0.06 ETH     | 0.05 ETH | 0.1 ETH | 0.015 ETH | 0.03 ETH |
///
/// PROPOSED, owner to confirm (2026-12-06; mainnet deploys refused until `feesApproved`):
///   | Base (8453) / Base Sepolia, Arbitrum (42161) / Arbitrum Sepolia | as Ethereum, in ETH |
///   Polygon (137) / Amoy (80002): refused. Every fee is capped at 1 coin (ABSOLUTE_MAX_FEE) and 1 POL is ~$0.06.
///
/// The maximum is fixed forever; the fee can later change only through the 48-hour timelock.
/// Factory addresses differ per chain (the fees are constructor arguments); this is the approved choice.
///
/// Addresses come from environment variables:
///   CRYPY_SAFE            the 2-of-3 Safe: guardian of both factories, and the only proposer and executor
///                         of the timelock (which owns both factories)
///   CRYPY_TREASURY        receives every fee (a Safe by default)
///   ALLOW_EOA_TREASURY    optional; 1 = allow a plain wallet (no contract code) as CRYPY_SAFE and CRYPY_TREASURY on
///                         a mainnet, with a printed warning (owner decision 2026-12-07). Default: a Safe is required.
///   CRYPY_PASS_SIGNER     address of the server key that signs Pro passes (address(0) = passes off)
///   CRYPY_DAILY_LIMIT     optional; tokens per UTC day per factory (default 20 for the first 2 weeks; 0 = none)
contract DeployCrypyFactories is Script {
    uint256 public constant TIMELOCK_DELAY = 48 hours;

    struct Fees {
        uint256 standardFee;
        uint256 standardMax;
        uint256 taxFee;
        uint256 taxMax;
        uint256 lockFee;
        uint256 lockMax;
    }

    struct Deployed {
        TimelockController timelock;
        CrypyStandardTokenFactory standardFactory;
        CrypyTaxTokenFactory taxFactory;
        CrypyLock lock;
    }

    /// @notice Owner-approved fees per chain. 31337 is the local test chain (BNB Chain values).
    function feesFor(uint256 chainId) public pure returns (Fees memory) {
        if (chainId == 56 || chainId == 97 || chainId == 31337) {
            return Fees({
                standardFee: 0.1 ether,
                standardMax: 0.2 ether,
                taxFee: 0.15 ether,
                taxMax: 0.3 ether,
                lockFee: 0.05 ether,
                lockMax: 0.1 ether
            });
        }
        if (chainId == 1 || chainId == 11155111) {
            return Fees({
                standardFee: 0.03 ether,
                standardMax: 0.06 ether,
                taxFee: 0.05 ether,
                taxMax: 0.1 ether,
                lockFee: 0.015 ether,
                lockMax: 0.03 ether
            });
        }
        // TC-2 networks: PROPOSED fees (2026-12-06), not approved by the owner yet. Base and Arbitrum pay in ETH and
        // match Ethereum. Their test networks use the same values (paid in test coins). Mainnets stay refused until
        // `feesApproved`.
        if (chainId == 8453 || chainId == 84532 || chainId == 42161 || chainId == 421614) {
            return Fees({
                standardFee: 0.03 ether,
                standardMax: 0.06 ether,
                taxFee: 0.05 ether,
                taxMax: 0.1 ether,
                lockFee: 0.015 ether,
                lockMax: 0.03 ether
            });
        }
        // Polygon (137) and Amoy (80002): not possible with these contracts. CrypyFeeBase caps every fee at
        // ABSOLUTE_MAX_FEE = 1 coin, and 1 POL was about $0.06 on 2026-12-06. A fee like the other networks' (about
        // $45) needs a contract change and a new audit, so this is an owner decision.
        if (chainId == 137 || chainId == 80002) {
            revert("CRYPY: Polygon needs a fee above the contracts' 1-coin cap (owner decision)");
        }
        revert("CRYPY: unsupported chain");
    }

    /// @notice Whether the owner has approved the fees above for this chain. Mainnets with proposed fees are refused.
    function feesApproved(uint256 chainId) public pure virtual returns (bool) {
        // Set to true per chain once the owner confirms the proposed fees (then update the README fee table).
        bool tc2FeesApproved = false;
        if (chainId == 8453 || chainId == 42161 || chainId == 137) return tc2FeesApproved;
        return true;
    }

    /// @notice Mainnets, where the admin and the treasury must be deployed Safe contracts unless ALLOW_EOA_TREASURY=1.
    function isMainnet(uint256 chainId) public pure returns (bool) {
        return chainId == 56 || chainId == 1 || chainId == 8453 || chainId == 42161 || chainId == 137;
    }

    /// @notice True only when ALLOW_EOA_TREASURY=1 is set for this run (any other value or none keeps the Safe check).
    function allowEoaTreasury() public view virtual returns (bool) {
        return vm.envOr("ALLOW_EOA_TREASURY", uint256(0)) == 1;
    }

    function run() external returns (Deployed memory) {
        return deploy(
            vm.envAddress("CRYPY_SAFE"),
            payable(vm.envAddress("CRYPY_TREASURY")),
            vm.envAddress("CRYPY_PASS_SIGNER"),
            vm.envOr("CRYPY_DAILY_LIMIT", uint256(20)),
            allowEoaTreasury()
        );
    }

    /// @notice The deployment itself, with the values `run` reads from the environment.
    function deploy(
        address safe,
        address payable treasury,
        address passSigner,
        uint256 dailyLimit,
        bool allowEoa
    ) public returns (Deployed memory d) {
        uint256 id = block.chainid;
        Fees memory fees = feesFor(id);
        require(feesApproved(id), "CRYPY: fees for this chain are proposed, not approved by the owner yet");
        require(
            safe != address(0) && treasury != address(0), "CRYPY: CRYPY_SAFE and CRYPY_TREASURY must be set"
        );
        if (isMainnet(id)) {
            // By default the admin and the treasury must be contracts (the Safe), not plain wallets. The owner may
            // choose a plain wallet for both (decision 2026-12-07) only by setting ALLOW_EOA_TREASURY=1 on purpose.
            if (!allowEoa) {
                require(safe.code.length > 0, "CRYPY: CRYPY_SAFE must be a deployed Safe");
                require(treasury.code.length > 0, "CRYPY: CRYPY_TREASURY must be a deployed Safe");
            } else if (safe.code.length == 0 || treasury.code.length == 0) {
                console.log("WARNING: ALLOW_EOA_TREASURY=1. A plain wallet (no Safe) will control CRYPY:");
                console.log("WARNING:   guardian + timelock proposer/executor (CRYPY_SAFE):", safe);
                console.log("WARNING:   fee receiver (CRYPY_TREASURY)                  :", treasury);
                console.log("WARNING: one lost or stolen key controls pauses, fee changes and all fees.");
                console.log("WARNING: move these roles to a Safe later through the 48-hour timelock.");
            }
        }

        address[] memory safeOnly = new address[](1);
        safeOnly[0] = safe;

        vm.startBroadcast();
        // admin = address(0): the timelock administers itself, so its rules can only change through 48 h.
        d.timelock = new TimelockController(TIMELOCK_DELAY, safeOnly, safeOnly, address(0));
        d.standardFactory = new CrypyStandardTokenFactory(
            FeeConfig({
                owner: address(d.timelock),
                guardian: safe,
                treasury: treasury,
                passSigner: passSigner,
                maxFee: fees.standardMax,
                fee: fees.standardFee,
                dailyLimit: dailyLimit
            })
        );
        d.taxFactory = new CrypyTaxTokenFactory(
            FeeConfig({
                owner: address(d.timelock),
                guardian: safe,
                treasury: treasury,
                passSigner: passSigner,
                maxFee: fees.taxMax,
                fee: fees.taxFee,
                dailyLimit: dailyLimit
            })
        );
        d.lock = new CrypyLock(
            FeeConfig({
                owner: address(d.timelock),
                guardian: safe,
                treasury: treasury,
                passSigner: passSigner,
                maxFee: fees.lockMax,
                fee: fees.lockFee,
                dailyLimit: 0
            })
        );
        vm.stopBroadcast();

        console.log("Chain id                 :", id);
        console.log("TimelockController (48h) :", address(d.timelock));
        console.log("CrypyStandardTokenFactory:", address(d.standardFactory));
        console.log("CrypyTaxTokenFactory     :", address(d.taxFactory));
        console.log("CrypyLock                :", address(d.lock));
    }
}
