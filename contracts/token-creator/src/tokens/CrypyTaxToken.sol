// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {CrypyTokenBase, TokenParams} from "./CrypyTokenBase.sol";

/// @notice Tax and limit settings of a CRYPY tax token. Amounts are in smallest units, taxes in basis points.
/// @param buyTaxBps Tax on buys from a marked pool, 0 to 1000 (10%).
/// @param sellTaxBps Tax on sells to a marked pool, 0 to 1000 (10%).
/// @param transferTaxBps Tax on wallet-to-wallet sends, 0 to 500 (5%).
/// @param taxWallets 0 to 3 wallets that receive the tax (at least 1 when any tax is above 0).
/// @param taxShares Share of each tax wallet in basis points; together exactly 10000.
/// @param pools DEX pool addresses (at most 5). Trades with them are buys and sells.
/// @param maxTx Largest buy or sell in one trade. 0 = no limit; otherwise at least 0.5% of the starting supply.
/// @param maxWallet Most a wallet can hold after a buy. 0 = no limit; otherwise at least 1% of the starting supply.
/// @param cooldown Seconds a wallet waits between buys and sells, 0 to 60.
/// @param exempt Wallets free of tax, limits and the trading-start rule (at most 10 with the owner).
struct TaxConfig {
    uint16 buyTaxBps;
    uint16 sellTaxBps;
    uint16 transferTaxBps;
    address[] taxWallets;
    uint16[] taxShares;
    address[] pools;
    uint256 maxTx;
    uint256 maxWallet;
    uint32 cooldown;
    address[] exempt;
}

/// @title CrypyTaxToken
/// @notice A CRYPY token with optional taxes and anti-bot limits, each with a hard limit in this code.
///
/// The one-way rule: from deploy on, every setting can only move in buyers' favour. Taxes only go
/// down, max transaction and max wallet only go up (or are removed), the cooldown only gets shorter
/// (or is removed), trading can be opened once and never closed, and after trading opens the pool
/// and exempt lists can only grow. There is no blacklist, no pause, no tax increase, no uncapped
/// mint and no upgrade path.
///
/// Tax is taken in tokens and sent straight to the tax wallets inside the same transfer, so the token
/// never holds tax and never calls a DEX router. Selling can never be blocked by the token: a holder
/// can always sell up to the max-transaction amount once trading is open and their cooldown has passed.
contract CrypyTaxToken is CrypyTokenBase {
    using SafeERC20 for IERC20;

    uint256 private constant BPS = 10_000;
    uint16 public constant MAX_BUY_TAX_BPS = 1000;
    uint16 public constant MAX_SELL_TAX_BPS = 1000;
    uint16 public constant MAX_TRANSFER_TAX_BPS = 500;
    /// @notice Max transaction is at least 0.5% of the starting supply.
    uint256 public constant MIN_MAX_TX_BPS = 50;
    /// @notice Max wallet is at least 1% of the starting supply.
    uint256 public constant MIN_MAX_WALLET_BPS = 100;
    uint32 public constant MAX_COOLDOWN = 60;
    uint256 public constant MAX_TAX_WALLETS = 3;
    uint256 public constant MAX_POOLS = 5;
    uint256 public constant MAX_EXEMPT = 10;
    /// @notice Trading opens by itself this long after deploy, even if the owner never opens it.
    uint256 public constant AUTO_OPEN_DELAY = 30 days;

    /// @notice Time at which trading opens by itself.
    uint256 public immutable autoOpenAt;

    uint16 public buyTaxBps;
    uint16 public sellTaxBps;
    uint16 public transferTaxBps;
    uint32 public cooldown;
    uint64 private _openedAt;

    /// @notice Largest buy or sell; type(uint256).max = no limit.
    uint256 public maxTx;
    /// @notice Most a wallet can hold after a buy; type(uint256).max = no limit.
    uint256 public maxWallet;

    address[] private _taxWallets;
    uint16[] private _taxShares;
    address[] private _pools;
    address[] private _exempt;

    mapping(address account => bool) public isPool;
    mapping(address account => bool) public isExempt;
    mapping(address account => uint256) public lastTradeAt;

    event TaxesUpdated(uint16 buyTaxBps, uint16 sellTaxBps, uint16 transferTaxBps);
    event TaxWalletsUpdated(address[] wallets, uint16[] shares);
    event MaxTxUpdated(uint256 maxTx);
    event MaxWalletUpdated(uint256 maxWallet);
    event CooldownUpdated(uint32 cooldown);
    event PoolUpdated(address indexed pool, bool isPool);
    event ExemptUpdated(address indexed account, bool isExempt);
    event TradingOpened(uint256 timestamp);
    event Rescued(address indexed token, address indexed to, uint256 amount);

    error TaxTooHigh();
    error TaxIncreaseNotAllowed();
    error InvalidTaxWallets();
    error MaxTxTooLow();
    error MaxWalletTooLow();
    error LimitDecreaseNotAllowed();
    error CooldownTooLong();
    error CooldownIncreaseNotAllowed();
    error InvalidAddress(address account);
    error ListFull();
    error AlreadyListed(address account);
    error NotListed(address account);
    error ListFrozenAfterLaunch();
    error TradingNotOpen();
    error TradingAlreadyOpen();
    error MaxTxExceeded(uint256 amount, uint256 maxTx);
    error MaxWalletExceeded(uint256 balance, uint256 maxWallet);
    error CooldownActive(uint256 readyAt);
    error CannotRescueOwnToken();

    constructor(TokenParams memory p, TaxConfig memory c) CrypyTokenBase(p) {
        autoOpenAt = block.timestamp + AUTO_OPEN_DELAY;

        if (
            c.buyTaxBps > MAX_BUY_TAX_BPS || c.sellTaxBps > MAX_SELL_TAX_BPS
                || c.transferTaxBps > MAX_TRANSFER_TAX_BPS
        ) {
            revert TaxTooHigh();
        }
        buyTaxBps = c.buyTaxBps;
        sellTaxBps = c.sellTaxBps;
        transferTaxBps = c.transferTaxBps;
        _setTaxWallets(c.taxWallets, c.taxShares);

        uint256 initial = initialSupply;
        if (c.maxTx == 0) {
            maxTx = type(uint256).max;
        } else {
            if (c.maxTx < Math.ceilDiv(initial * MIN_MAX_TX_BPS, BPS)) revert MaxTxTooLow();
            maxTx = c.maxTx;
        }
        if (c.maxWallet == 0) {
            maxWallet = type(uint256).max;
        } else {
            if (c.maxWallet < Math.ceilDiv(initial * MIN_MAX_WALLET_BPS, BPS)) revert MaxWalletTooLow();
            maxWallet = c.maxWallet;
        }
        if (c.cooldown > MAX_COOLDOWN) revert CooldownTooLong();
        cooldown = c.cooldown;

        emit TaxesUpdated(c.buyTaxBps, c.sellTaxBps, c.transferTaxBps);
        emit MaxTxUpdated(maxTx);
        emit MaxWalletUpdated(maxWallet);
        emit CooldownUpdated(c.cooldown);

        if (p.owner != address(0)) _addExempt(p.owner);
        for (uint256 i; i < c.exempt.length; ++i) {
            _addExempt(c.exempt[i]);
        }
        for (uint256 i; i < c.pools.length; ++i) {
            _addPool(c.pools[i]);
        }

        // No owner means nobody could ever open trading, so it is open from birth.
        if (p.owner == address(0)) _open();
    }

    // ---------------------------------------------------------------- views

    /// @notice Whether trading is open (opened by the owner, or 30 days after deploy).
    function tradingOpen() public view returns (bool) {
        return _openedAt != 0 || block.timestamp >= autoOpenAt;
    }

    /// @notice When trading opened; 0 while it is still closed.
    function tradingOpenedAt() external view returns (uint256) {
        if (_openedAt != 0) return _openedAt;
        return block.timestamp >= autoOpenAt ? autoOpenAt : 0;
    }

    function taxWallets() external view returns (address[] memory wallets, uint16[] memory shares) {
        return (_taxWallets, _taxShares);
    }

    function pools() external view returns (address[] memory) {
        return _pools;
    }

    function exemptList() external view returns (address[] memory) {
        return _exempt;
    }

    // ------------------------------------------------- owner: one-way settings

    /// @notice Lower taxes. A tax can never go up.
    function setTaxes(uint16 buyBps, uint16 sellBps, uint16 transferBps) external onlyOwner {
        if (buyBps > buyTaxBps || sellBps > sellTaxBps || transferBps > transferTaxBps) {
            revert TaxIncreaseNotAllowed();
        }
        buyTaxBps = buyBps;
        sellTaxBps = sellBps;
        transferTaxBps = transferBps;
        emit TaxesUpdated(buyBps, sellBps, transferBps);
    }

    /// @notice Raise the max transaction. 0 or type(uint256).max removes it. It can never be lowered.
    function setMaxTx(uint256 newMaxTx) external onlyOwner {
        if (newMaxTx == 0) newMaxTx = type(uint256).max;
        if (newMaxTx < maxTx) revert LimitDecreaseNotAllowed();
        maxTx = newMaxTx;
        emit MaxTxUpdated(newMaxTx);
    }

    /// @notice Raise the max wallet. 0 or type(uint256).max removes it. It can never be lowered.
    function setMaxWallet(uint256 newMaxWallet) external onlyOwner {
        if (newMaxWallet == 0) newMaxWallet = type(uint256).max;
        if (newMaxWallet < maxWallet) revert LimitDecreaseNotAllowed();
        maxWallet = newMaxWallet;
        emit MaxWalletUpdated(newMaxWallet);
    }

    /// @notice Shorten the cooldown. 0 removes it. It can never get longer.
    function setCooldown(uint32 newCooldown) external onlyOwner {
        if (newCooldown > cooldown) revert CooldownIncreaseNotAllowed();
        cooldown = newCooldown;
        emit CooldownUpdated(newCooldown);
    }

    /// @notice Change the tax wallets and their split. Every change is public through the event.
    function setTaxWallets(address[] calldata wallets, uint16[] calldata shares) external onlyOwner {
        _setTaxWallets(wallets, shares);
    }

    /// @notice Mark a DEX pool. Unmarking is only possible before trading opens.
    function setPool(address pool, bool marked) external onlyOwner {
        if (marked) {
            _addPool(pool);
        } else {
            if (tradingOpen()) revert ListFrozenAfterLaunch();
            if (!isPool[pool]) revert NotListed(pool);
            isPool[pool] = false;
            _removeFrom(_pools, pool);
            emit PoolUpdated(pool, false);
        }
    }

    /// @notice Add or remove an exempt wallet. Removing is only possible before trading opens.
    function setExempt(address account, bool exempt) external onlyOwner {
        if (exempt) {
            _addExempt(account);
        } else {
            if (tradingOpen()) revert ListFrozenAfterLaunch();
            if (!isExempt[account]) revert NotListed(account);
            isExempt[account] = false;
            _removeFrom(_exempt, account);
            emit ExemptUpdated(account, false);
        }
    }

    /// @notice Open trading. Can be done once and never undone.
    function openTrading() external onlyOwner {
        if (tradingOpen()) revert TradingAlreadyOpen();
        _open();
    }

    /// @notice Renouncing opens trading if it is still closed, and freezes every setting and list.
    function renounceOwnership() public override onlyOwner {
        if (!tradingOpen()) _open();
        super.renounceOwnership();
    }

    /// @notice Return OTHER tokens sent here by mistake. Never this token.
    function rescueToken(address token, address to, uint256 amount) external onlyOwner {
        if (token == address(this)) revert CannotRescueOwnToken();
        if (to == address(0)) revert InvalidAddress(to);
        emit Rescued(token, to, amount);
        IERC20(token).safeTransfer(to, amount);
    }

    /// @notice Return BNB/ETH forced into this contract. The token has no receive function.
    function rescueNative(address payable to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert InvalidAddress(to);
        emit Rescued(address(0), to, amount);
        Address.sendValue(to, amount);
    }

    // ---------------------------------------------------------------- transfer

    function _update(address from, address to, uint256 value) internal override {
        // Mint, burn and any transfer with an exempt side use plain ERC-20 logic.
        if (from == address(0) || to == address(0) || isExempt[from] || isExempt[to]) {
            super._update(from, to, value);
            return;
        }
        if (!tradingOpen()) revert TradingNotOpen();

        bool sell = isPool[to];
        bool buy = !sell && isPool[from];
        uint256 bps;
        if (buy || sell) {
            if (value > maxTx) revert MaxTxExceeded(value, maxTx);
            address trader = sell ? from : to;
            uint32 wait = cooldown;
            if (wait != 0 && !isPool[trader]) {
                uint256 last = lastTradeAt[trader];
                if (last != 0 && block.timestamp < last + wait) revert CooldownActive(last + wait);
                lastTradeAt[trader] = block.timestamp;
            }
            bps = sell ? sellTaxBps : buyTaxBps;
        } else {
            bps = transferTaxBps;
        }

        uint256 tax = (value * bps) / BPS;
        if (tax != 0) {
            uint256 last = _taxWallets.length - 1;
            uint256 left = tax;
            for (uint256 i; i < last; ++i) {
                uint256 part = (tax * _taxShares[i]) / BPS;
                if (part != 0) {
                    super._update(from, _taxWallets[i], part);
                    left -= part;
                }
            }
            // The last wallet takes the remainder, so no rounding is ever lost.
            super._update(from, _taxWallets[last], left);
        }
        super._update(from, to, value - tax);

        if (buy && balanceOf(to) > maxWallet) revert MaxWalletExceeded(balanceOf(to), maxWallet);
    }

    // ---------------------------------------------------------------- internals

    function _open() private {
        // forge-lint: disable-next-line(unsafe-typecast)
        _openedAt = uint64(block.timestamp); // fits until the year 584 billion
        emit TradingOpened(block.timestamp);
    }

    function _setTaxWallets(address[] memory wallets, uint16[] memory shares) private {
        uint256 n = wallets.length;
        if (n != shares.length || n > MAX_TAX_WALLETS) revert InvalidTaxWallets();
        if (n == 0) {
            if (buyTaxBps != 0 || sellTaxBps != 0 || transferTaxBps != 0) revert InvalidTaxWallets();
        } else {
            uint256 sum = 0;
            for (uint256 i; i < n; ++i) {
                address w = wallets[i];
                if (w == address(0) || w == address(this) || shares[i] == 0) revert InvalidTaxWallets();
                for (uint256 j; j < i; ++j) {
                    if (wallets[j] == w) revert InvalidTaxWallets();
                }
                sum += shares[i];
            }
            if (sum != BPS) revert InvalidTaxWallets();
        }
        _taxWallets = wallets;
        _taxShares = shares;
        emit TaxWalletsUpdated(wallets, shares);
    }

    function _addPool(address pool) private {
        if (pool == address(0) || pool == address(this) || isExempt[pool]) revert InvalidAddress(pool);
        if (isPool[pool]) revert AlreadyListed(pool);
        if (_pools.length >= MAX_POOLS) revert ListFull();
        isPool[pool] = true;
        _pools.push(pool);
        emit PoolUpdated(pool, true);
    }

    function _addExempt(address account) private {
        if (account == address(0) || isPool[account]) revert InvalidAddress(account);
        if (isExempt[account]) revert AlreadyListed(account);
        if (_exempt.length >= MAX_EXEMPT) revert ListFull();
        isExempt[account] = true;
        _exempt.push(account);
        emit ExemptUpdated(account, true);
    }

    function _removeFrom(address[] storage list, address account) private {
        uint256 n = list.length;
        for (uint256 i; i < n; ++i) {
            if (list[i] == account) {
                list[i] = list[n - 1];
                list.pop();
                return;
            }
        }
    }
}
