// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Create2} from "@openzeppelin/contracts/utils/Create2.sol";
import {CrypyFeeBase, DiscountPass, FeeConfig} from "../fees/CrypyFeeBase.sol";

/// @title CrypyFactoryBase
/// @notice Deployment shared by every CRYPY token factory, on top of the shared fee base.
///         The factory never has any role on the tokens it creates. Nothing is upgradeable.
/// @dev The token's creation code is too large to live inside the factory's runtime code (EIP-170), so the
///      constructor writes it once into a code-only contract (`tokenCode`, SSTORE2 layout: a 0x00 STOP byte
///      followed by the exact `type(Token).creationCode`). Every token is then a full copy deployed with
///      CREATE2 from those bytes plus its constructor arguments: the same init code as `new Token(...)`,
///      so explorers verify it like any directly deployed contract. `tokenCode` can never change.
abstract contract CrypyFactoryBase is CrypyFeeBase {
    /// @notice Code-only contract holding the token template's creation code. Fixed at deploy.
    address public immutable tokenCode;

    event TokenCreated(
        address indexed token,
        address indexed creator,
        bytes32 indexed template,
        uint256 chainId,
        uint256 feePaid,
        bool passUsed
    );

    constructor(string memory eip712Name, bytes memory tokenCreationCode, FeeConfig memory cfg)
        CrypyFeeBase(eip712Name, cfg)
    {
        // Last step. SSTORE2 init code: PUSH4 len, DUP1, PUSH1 0x0e, PUSH1 0, CODECOPY, PUSH1 0, RETURN; then 0x00 + code.
        tokenCode = Create2.deploy(
            0,
            bytes32(0),
            abi.encodePacked(
                hex"63",
                // forge-lint: disable-next-line(unsafe-typecast)
                uint32(tokenCreationCode.length + 1),
                hex"80600e6000396000f3",
                hex"00",
                tokenCreationCode
            )
        );
    }

    /// @dev Token init code: the stored creation code followed by the ABI-encoded constructor arguments.
    function _initCode(bytes memory args) internal view returns (bytes memory init) {
        address holder = tokenCode;
        uint256 codeLength = holder.code.length - 1;
        uint256 argsLength = args.length;
        init = new bytes(codeLength + argsLength);
        assembly ("memory-safe") {
            let dest := add(init, 0x20)
            extcodecopy(holder, dest, 1, codeLength)
            mcopy(add(dest, codeLength), add(args, 0x20), argsLength)
        }
    }

    /// @dev Deploys a full copy of the token with CREATE2. Constructor errors bubble up unchanged.
    function _deployToken(address creator, bytes32 salt, bytes memory args) internal returns (address) {
        return Create2.deploy(0, _creatorSalt(creator, salt), _initCode(args));
    }

    /// @dev Address of a token deployed by `_deployToken` with the same inputs.
    function _predict(address creator, bytes32 salt, bytes memory args) internal view returns (address) {
        return Create2.computeAddress(_creatorSalt(creator, salt), keccak256(_initCode(args)));
    }

    /// @dev The CREATE2 salt always includes the creator, so nobody can take another creator's address.
    function _creatorSalt(address creator, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(abi.encode(creator, salt));
    }

    /// @dev After the token is deployed: event, then the fee goes straight to the treasury.
    function _settle(address token, bytes32 template, uint256 due, bool passUsed) internal {
        emit TokenCreated(token, msg.sender, template, block.chainid, due, passUsed);
        _payTreasury(due);
    }
}
