// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @title CrypyNameRules
/// @notice Name and symbol checks used by the CRYPY factories.
///         Name: 1 to 40 characters; letters, numbers, single spaces and the punctuation . , - _ & ( ) ! ' + :
///         with no space at the start or end. ASCII only, so no look-alike Unicode characters.
///         Symbol: 1 to 11 characters, A-Z and 0-9 only.
library CrypyNameRules {
    uint256 internal constant MAX_NAME_LENGTH = 40;
    uint256 internal constant MAX_SYMBOL_LENGTH = 11;

    error InvalidName();
    error InvalidSymbol();

    function checkName(string memory name) internal pure {
        bytes memory b = bytes(name);
        uint256 n = b.length;
        if (n == 0 || n > MAX_NAME_LENGTH || b[0] == 0x20 || b[n - 1] == 0x20) revert InvalidName();
        for (uint256 i; i < n; ++i) {
            bytes1 c = b[i];
            if (c == 0x20) {
                // No double spaces.
                if (b[i - 1] == 0x20) revert InvalidName();
            } else if (!_isAlnum(c) && !_isNamePunctuation(c)) {
                revert InvalidName();
            }
        }
    }

    function checkSymbol(string memory symbol) internal pure {
        bytes memory b = bytes(symbol);
        uint256 n = b.length;
        if (n == 0 || n > MAX_SYMBOL_LENGTH) revert InvalidSymbol();
        for (uint256 i; i < n; ++i) {
            bytes1 c = b[i];
            if (!((c >= "A" && c <= "Z") || (c >= "0" && c <= "9"))) revert InvalidSymbol();
        }
    }

    function _isAlnum(bytes1 c) private pure returns (bool) {
        return (c >= "A" && c <= "Z") || (c >= "a" && c <= "z") || (c >= "0" && c <= "9");
    }

    function _isNamePunctuation(bytes1 c) private pure returns (bool) {
        return c == "." || c == "," || c == "-" || c == "_" || c == "&" || c == "(" || c == ")" || c == "!"
            || c == "'" || c == "+" || c == ":";
    }
}
