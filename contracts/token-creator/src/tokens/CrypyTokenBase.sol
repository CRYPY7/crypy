// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// @notice Basic token settings, shared by every CRYPY template.
/// @param name Token name (the factory checks length and characters).
/// @param symbol Token symbol (the factory checks length and characters).
/// @param decimals 6 to 18.
/// @param supply Starting supply in WHOLE tokens, 1 to 1e15.
/// @param mintCap Most tokens that can ever exist, in WHOLE tokens. 0 = fixed supply (no mint).
///        Otherwise more than `supply` and at most 2x `supply`, and an owner is required.
/// @param recipient Receives the starting supply.
/// @param owner Owner of the token. address(0) = no owner (renounced at birth).
/// @param burnable Whether holders can burn their own tokens. Fixed forever.
struct TokenParams {
    string name;
    string symbol;
    uint8 decimals;
    uint256 supply;
    uint256 mintCap;
    address recipient;
    address owner;
    bool burnable;
}

/// @title CrypyTokenBase
/// @notice OpenZeppelin ERC-20 with permit, optional burn, an optional capped mint and an optional
///         two-step owner. Every feature is chosen at deploy and stored as an immutable value.
/// @dev Not upgradeable. The cap counts every token ever minted, so burnt tokens can not be minted again.
abstract contract CrypyTokenBase is ERC20, ERC20Permit, ERC20Burnable, Ownable2Step {
    uint8 public constant MIN_DECIMALS = 6;
    uint8 public constant MAX_DECIMALS = 18;
    uint256 public constant MAX_SUPPLY_WHOLE = 1e15;
    /// @notice The mint cap can be at most this many times the starting supply.
    uint256 public constant MAX_CAP_MULTIPLE = 2;

    uint8 private immutable _decimals;
    /// @notice Whether holders can burn their tokens. Fixed at deploy.
    bool public immutable burnable;
    /// @notice Starting supply in smallest units.
    uint256 public immutable initialSupply;
    uint256 private immutable _cap;

    /// @notice Every token ever minted, in smallest units (burns do not lower it).
    uint256 public totalMinted;

    error InvalidRecipient();
    error InvalidDecimals(uint8 decimals);
    error InvalidSupply(uint256 supply);
    error InvalidMintCap(uint256 mintCap);
    error MintNeedsOwner();
    error BurnDisabled();
    error MintCapExceeded(uint256 requested, uint256 remaining);

    constructor(TokenParams memory p) ERC20(p.name, p.symbol) ERC20Permit(p.name) Ownable(_initialOwner(p)) {
        if (p.decimals < MIN_DECIMALS || p.decimals > MAX_DECIMALS) revert InvalidDecimals(p.decimals);
        if (p.supply == 0 || p.supply > MAX_SUPPLY_WHOLE) revert InvalidSupply(p.supply);

        uint256 unit = 10 ** uint256(p.decimals);
        uint256 initial = p.supply * unit;
        uint256 cap_ = initial;
        if (p.mintCap != 0) {
            if (p.owner == address(0)) revert MintNeedsOwner();
            if (p.mintCap <= p.supply || p.mintCap > p.supply * MAX_CAP_MULTIPLE) {
                revert InvalidMintCap(p.mintCap);
            }
            cap_ = p.mintCap * unit;
        }

        _decimals = p.decimals;
        burnable = p.burnable;
        initialSupply = initial;
        _cap = cap_;
        totalMinted = initial;

        _mint(p.recipient, initial);

        // No owner chosen: the token is born renounced.
        if (p.owner == address(0)) _transferOwnership(address(0));
    }

    /// @dev Ownable needs a non-zero first owner. With no owner chosen, the recipient holds it for the
    ///      length of the constructor and the constructor then renounces it.
    function _initialOwner(TokenParams memory p) private pure returns (address) {
        if (p.recipient == address(0)) revert InvalidRecipient();
        return p.owner == address(0) ? p.recipient : p.owner;
    }

    function decimals() public view override returns (uint8) {
        return _decimals;
    }

    /// @notice Most tokens that can ever exist, in smallest units. Equals `initialSupply` for a fixed supply.
    function cap() public view returns (uint256) {
        return _cap;
    }

    /// @notice Whether the owner can still mint (a cap above the starting supply and an owner).
    function mintable() public view returns (bool) {
        return _cap > initialSupply && owner() != address(0);
    }

    /// @notice Tokens the owner can still mint, in smallest units. 0 after renounce.
    function remainingMintable() public view returns (uint256) {
        return owner() == address(0) ? 0 : _cap - totalMinted;
    }

    /// @notice Owner mints new tokens, never past the cap. Ends forever when ownership is renounced.
    function mint(address to, uint256 amount) external onlyOwner {
        uint256 remaining = _cap - totalMinted;
        if (amount > remaining) revert MintCapExceeded(amount, remaining);
        totalMinted += amount;
        _mint(to, amount);
    }

    function burn(uint256 value) public override {
        if (!burnable) revert BurnDisabled();
        super.burn(value);
    }

    function burnFrom(address account, uint256 value) public override {
        if (!burnable) revert BurnDisabled();
        super.burnFrom(account, value);
    }
}
