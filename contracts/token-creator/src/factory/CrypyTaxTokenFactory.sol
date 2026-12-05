// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {CrypyFactoryBase} from "./CrypyFactoryBase.sol";
import {DiscountPass, FeeConfig} from "../fees/CrypyFeeBase.sol";
import {CrypyNameRules} from "../libraries/CrypyNameRules.sol";
import {CrypyTaxToken, TaxConfig} from "../tokens/CrypyTaxToken.sol";
import {TokenParams} from "../tokens/CrypyTokenBase.sol";

/// @title CrypyTaxTokenFactory
/// @notice Deploys a full copy of CrypyTaxToken for the caller, for the exact fee.
contract CrypyTaxTokenFactory is CrypyFactoryBase {
    bytes32 public constant TEMPLATE = "CRYPY_TAX_V1";

    error OwnerMustBeCreatorOrNone();

    constructor(FeeConfig memory cfg)
        CrypyFactoryBase("CRYPY Tax Token Factory", type(CrypyTaxToken).creationCode, cfg)
    {}

    /// @notice Create a token. `params.owner` must be the caller or address(0) (no owner).
    /// @param salt Any value; it is combined with the caller's address for CREATE2.
    /// @param pass A Pro discount pass, or an empty signature for the standard fee.
    function createToken(
        TokenParams calldata params,
        TaxConfig calldata config,
        bytes32 salt,
        DiscountPass calldata pass
    ) external payable nonReentrant returns (address token) {
        CrypyNameRules.checkName(params.name);
        CrypyNameRules.checkSymbol(params.symbol);
        if (params.owner != address(0) && params.owner != msg.sender) revert OwnerMustBeCreatorOrNone();

        (uint256 due, bool passUsed) = _takeOrder(pass);
        token = _deployToken(msg.sender, salt, abi.encode(params, config));
        _settle(token, TEMPLATE, due, passUsed);
    }

    /// @notice The address `createToken` will deploy to for this creator, settings and salt.
    function predictAddress(
        address creator,
        TokenParams calldata params,
        TaxConfig calldata config,
        bytes32 salt
    ) external view returns (address) {
        return _predict(creator, salt, abi.encode(params, config));
    }
}
