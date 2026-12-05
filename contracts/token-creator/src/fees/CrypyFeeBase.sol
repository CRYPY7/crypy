// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice A Pro discount pass, signed off-chain by the CRYPY pass signer (EIP-712).
///         The signed message binds the wallet (msg.sender), the fee, a single-use nonce and the expiry;
///         the EIP-712 domain binds the chain id and the address of the contract that takes the fee.
///         An empty signature means "no pass": the standard fee is charged.
struct DiscountPass {
    uint256 fee;
    uint256 nonce;
    uint256 expiry;
    bytes signature;
}

/// @notice Fee settings a CRYPY paid contract (token factory or lock) starts with.
/// @param owner Will be a TimelockController (48 h) held by the CRYPY Safe. Changes fee, treasury, guardian.
/// @param guardian The CRYPY Safe. Can stop new creations, replace the pass signer and set the daily limit at once.
/// @param treasury Receives every fee immediately.
/// @param passSigner Signs Pro discount passes. address(0) = passes disabled.
/// @param maxFee Hard maximum fee for this contract, fixed forever. At most ABSOLUTE_MAX_FEE.
/// @param fee Starting fee, at most maxFee.
/// @param dailyLimit Most paid creations (tokens or locks) per UTC day. 0 = no limit.
struct FeeConfig {
    address owner;
    address guardian;
    address payable treasury;
    address passSigner;
    uint256 maxFee;
    uint256 fee;
    uint256 dailyLimit;
}

/// @title CrypyFeeBase
/// @notice Fee handling shared by every paid CRYPY contract (the token factories and the lock).
///         The exact fee is required and forwarded to the treasury in the same transaction; the contract
///         keeps no coin balance. Fee, treasury and guardian change only through the owner (a 48-hour
///         TimelockController held by the CRYPY Safe); the guardian (the Safe) can pause new creations, replace
///         the Pro pass signer and set the daily limit at once. Nothing is upgradeable.
abstract contract CrypyFeeBase is Ownable2Step, EIP712, ReentrancyGuard {
    /// @notice No CRYPY contract can ever charge more than this (in the chain's own coin).
    uint256 public constant ABSOLUTE_MAX_FEE = 1 ether;
    /// @notice A pass can not be valid for longer than this.
    uint256 public constant MAX_PASS_LIFETIME = 10 minutes;
    bytes32 public constant PASS_TYPEHASH =
        keccak256("DiscountPass(address wallet,uint256 fee,uint256 nonce,uint256 expiry)");

    /// @notice Hard maximum fee of this contract, fixed at deploy.
    uint256 public immutable maxFee;

    uint256 public fee;
    address payable public treasury;
    address public guardian;
    address public passSigner;
    bool public creationPaused;
    uint256 public dailyLimit;
    uint256 public currentDay;
    uint256 public createdToday;

    mapping(uint256 nonce => bool) public passNonceUsed;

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

    constructor(string memory eip712Name, FeeConfig memory cfg) Ownable(cfg.owner) EIP712(eip712Name, "1") {
        if (cfg.maxFee > ABSOLUTE_MAX_FEE) revert FeeAboveMax(cfg.maxFee, ABSOLUTE_MAX_FEE);
        maxFee = cfg.maxFee;
        _setFee(cfg.fee);
        _setTreasury(cfg.treasury);
        _setGuardian(cfg.guardian);
        _setPassSigner(cfg.passSigner);
        _setDailyLimit(cfg.dailyLimit);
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

    /// @notice Stop or restart NEW creations. Tokens or locks already made are never affected.
    function setCreationPaused(bool paused) external onlyGuardianOrOwner {
        creationPaused = paused;
        emit CreationPausedUpdated(paused);
    }

    /// @notice Replace the Pro pass signer (for example if its key is exposed). address(0) disables passes.
    function setPassSigner(address newSigner) external onlyGuardianOrOwner {
        _setPassSigner(newSigner);
    }

    /// @notice Most paid creations per UTC day; 0 = no limit.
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

    // ------------------------------------------------ fee flow

    /// @dev Checks and effects before a paid creation. Returns the fee due and whether a pass was used.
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

    /// @dev Last interaction of a paid creation: the fee goes straight to the treasury.
    function _payTreasury(uint256 due) internal {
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
