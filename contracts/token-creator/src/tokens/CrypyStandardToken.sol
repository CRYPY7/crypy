// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {CrypyTokenBase, TokenParams} from "./CrypyTokenBase.sol";

/// @title CrypyStandardToken
/// @notice A plain CRYPY token: OpenZeppelin ERC-20 + permit, optional burn, optional capped mint and an
///         optional two-step owner. No tax, no limits, no blacklist, no pause, not upgradeable.
contract CrypyStandardToken is CrypyTokenBase {
    constructor(TokenParams memory p) CrypyTokenBase(p) {}
}
