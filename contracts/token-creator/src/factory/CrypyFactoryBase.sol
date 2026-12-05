// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Create2} from "@openzeppelin/contracts/utils/Create2.sol";

/// @notice A Pro discount pass, signed off-chain by the CRYPY pass signer (EIP-712).
///         The signed message binds the wallet (msg.sender), the fee, a single-use nonce and the expiry;
///         the EIP-712 domain binds the chain id and this factory's address.
///         An empty signature means "no pass": the standard fee is charged.
struct DiscountPass {
    uint256 fee;
    uint256 nonce;
    uint256 expiry;
    bytes signature;
}

/// @notice Settings a factory starts with.
/// @param owner Will be a TimelockController (48 h) held by the CRYPY Safe. Changes fee, treasury, guardian.
/// @param guardian The CRYPY Safe. Can stop new creations, replace the pass signer and set the daily limit at once.
/// @param treasury Receives every fee immediately.
/// @param passSigner Signs Pro discount passes. address(0) = passes disabled.
/// @param maxFee Hard maximum fee for this factory, fixed forever. At most ABSOLUTE_MAX_FEE.
/// @param fee Starting fee, at most maxFee.
/// @param dailyLimit Most tokens per UTC day. 0 = no limit.
struct FactoryConfig {
    address owner;
    address guardian;
    address payable treasury;
    address passSigner;
    uint256 maxFee;
    uint256 fee;
    uint256 dailyLimit;
}

/// @title CrypyFactoryBase
/// @notice Fee handling and deployment shared by every CRYPY token factory.
///         The factory takes the exact fee, forwards it to the treasury in the same transaction and keeps
///         no balance. It never has any role on the tokens it creates. Nothing is upgradeable.
/// @dev The token's creation code is too large to live inside the factory's runtime code (EIP-170), so the
///      constructor writes it once into a code-only contract (`tokenCode`, SSTORE2 layout: a 0x00 STOP byte
///      followed by the exact `type(Token).creationCode`). Every token is then a full copy deployed with
///      CREATE2 from those bytes plus its constructor arguments: the same init code as `new Token(...)`,
///      so explorers verify it like any directly deployed contract. `tokenCode` can never change.
abstract contract CrypyFactoryBase is Ownable2Step, EIP712, ReentrancyGuard {
    /// @notice No factory can ever charge more than this (in the chain's own coin).
    uint256 public constant ABSOLUTE_MAX_FEE = 1 ether;
    /// @notice A pass can not be valid for longer than this.
    uint256 public constant MAX_PASS_LIFETIME = 10 minutes;
    bytes32 public constant PASS_TYPEHASH =
        keccak256("DiscountPass(address wallet,uint256 fee,uint256 nonce,uint256 expiry)");

    /// @notice Hard maximum fee of this factory, fixed at deploy.
    uint256 public immutable maxFee;
    /// @notice Code-only contract holding the token template's creation code. Fixed at deploy.
    address public immutable tokenCode;

    uint256 public fee;
    address payable public treasury;
    address public guardian;
    address public passSigner;
    bool public creationPaused;
    uint256 public dailyLimit;
    uint256 public currentDay;
    uint256 public createdToday;

    mapping(uint256 nonce => bool) public passNonceUsed;

    event TokenCreated(
        address indexed token,
        address indexed creator,
        bytes32 indexed template,
        uint256 chainId,
        uint256 feePaid,
        bool passUsed
    );
    event FeeUpdated(uint256 fee);
    event TreasuryUpdated(address indexed treasury);
    event GuardianUpdated(address indexed guardian);
    event PassSignerUpdated(address indexed passSigner);
    event CreationPausedUpdated(bool paused);
    event DailyLimitUpdated(uint256 dailyLimit);

    error NotGuardianOrOwner();
    error InvalidAddress();
    error FeeAboveMax(uint256 fee, uint256 maxFee);
    error WrongFee(uint256 sent, uint256 required);
    error CreationIsPaused();
    error DailyLimitReached();
    error PassExpired();
    error PassLifetimeTooLong();
    error PassAboveFee();
    error PassNonceUsed();
    error InvalidPassSignature();
    error PassesDisabled();
    error TreasuryTransferFailed();
    error RenounceDisabled();

    modifier onlyGuardianOrOwner() {
        if (msg.sender != guardian && msg.sender != owner()) revert NotGuardianOrOwner();
        _;
    }

    constructor(string memory eip712Name, bytes memory tokenCreationCode, FactoryConfig memory cfg)
        Ownable(cfg.owner)
        EIP712(eip712Name, "1")
    {
        if (cfg.maxFee > ABSOLUTE_MAX_FEE) revert FeeAboveMax(cfg.maxFee, ABSOLUTE_MAX_FEE);
        maxFee = cfg.maxFee;
        _setFee(cfg.fee);
        _setTreasury(cfg.treasury);
        _setGuardian(cfg.guardian);
        _setPassSigner(cfg.passSigner);
        _setDailyLimit(cfg.dailyLimit);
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

    // ------------------------------------------------ owner (timelocked)

    function setFee(uint256 newFee) external onlyOwner {
        _setFee(newFee);
    }

    function setTreasury(address payable newTreasury) external onlyOwner {
        _setTreasury(newTreasury);
    }

    function setGuardian(address newGuardian) external onlyOwner {
        _setGuardian(newGuardian);
    }

    /// @dev Renouncing would freeze the fee and treasury forever; it is disabled.
    function renounceOwnership() public view override onlyOwner {
        revert RenounceDisabled();
    }

    // ------------------------------------------------ guardian (immediate)

    /// @notice Stop or restart NEW token creation. Tokens already made are never affected.
    function setCreationPaused(bool paused) external onlyGuardianOrOwner {
        creationPaused = paused;
        emit CreationPausedUpdated(paused);
    }

    /// @notice Replace the Pro pass signer (for example if its key is exposed). address(0) disables passes.
    function setPassSigner(address newSigner) external onlyGuardianOrOwner {
        _setPassSigner(newSigner);
    }

    /// @notice Most tokens per UTC day; 0 = no limit.
    function setDailyLimit(uint256 newLimit) external onlyGuardianOrOwner {
        _setDailyLimit(newLimit);
    }

    // ------------------------------------------------ views

    /// @notice EIP-712 digest of a pass, as the pass signer signs it.
    function passDigest(address wallet, uint256 passFee, uint256 nonce, uint256 expiry)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(PASS_TYPEHASH, wallet, passFee, nonce, expiry)));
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

    // ------------------------------------------------ fee flow

    /// @dev Checks and effects before the token is deployed. Returns the fee due and whether a pass was used.
    function _takeOrder(DiscountPass calldata pass) internal returns (uint256 due, bool passUsed) {
        if (creationPaused) revert CreationIsPaused();

        uint256 limit = dailyLimit;
        if (limit != 0) {
            uint256 day = block.timestamp / 1 days;
            if (day != currentDay) {
                currentDay = day;
                createdToday = 0;
            }
            if (createdToday >= limit) revert DailyLimitReached();
            ++createdToday;
        }

        due = fee;
        if (pass.signature.length != 0) {
            address signer = passSigner;
            if (signer == address(0)) revert PassesDisabled();
            if (block.timestamp > pass.expiry) revert PassExpired();
            if (pass.expiry - block.timestamp > MAX_PASS_LIFETIME) revert PassLifetimeTooLong();
            if (pass.fee > due) revert PassAboveFee();
            if (passNonceUsed[pass.nonce]) revert PassNonceUsed();
            bytes32 digest = passDigest(msg.sender, pass.fee, pass.nonce, pass.expiry);
            (address recovered, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, pass.signature);
            if (err != ECDSA.RecoverError.NoError || recovered != signer) revert InvalidPassSignature();
            passNonceUsed[pass.nonce] = true;
            due = pass.fee;
            passUsed = true;
        }
        if (msg.value != due) revert WrongFee(msg.value, due);
    }

    /// @dev Interactions after the token is deployed: event, then the fee goes straight to the treasury.
    function _settle(address token, bytes32 template, uint256 due, bool passUsed) internal {
        emit TokenCreated(token, msg.sender, template, block.chainid, due, passUsed);
        if (due != 0) {
            (bool ok,) = treasury.call{value: due}("");
            if (!ok) revert TreasuryTransferFailed();
        }
    }

    // ------------------------------------------------ internals

    function _setFee(uint256 newFee) private {
        if (newFee > maxFee) revert FeeAboveMax(newFee, maxFee);
        fee = newFee;
        emit FeeUpdated(newFee);
    }

    function _setTreasury(address payable newTreasury) private {
        if (newTreasury == address(0) || newTreasury == address(this)) revert InvalidAddress();
        treasury = newTreasury;
        emit TreasuryUpdated(newTreasury);
    }

    function _setGuardian(address newGuardian) private {
        if (newGuardian == address(0)) revert InvalidAddress();
        guardian = newGuardian;
        emit GuardianUpdated(newGuardian);
    }

    function _setPassSigner(address newSigner) private {
        passSigner = newSigner;
        emit PassSignerUpdated(newSigner);
    }

    function _setDailyLimit(uint256 newLimit) private {
        dailyLimit = newLimit;
        emit DailyLimitUpdated(newLimit);
    }
}
