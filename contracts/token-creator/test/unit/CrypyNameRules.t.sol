// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {CrypyNameRules} from "../../src/libraries/CrypyNameRules.sol";

/// @dev External wrapper so reverts can be caught with expectRevert.
contract NameRulesHarness {
    function name(string memory s) external pure {
        CrypyNameRules.checkName(s);
    }

    function symbol(string memory s) external pure {
        CrypyNameRules.checkSymbol(s);
    }
}

contract CrypyNameRulesTest is Test {
    NameRulesHarness internal h = new NameRulesHarness();

    function _badName(string memory s) internal {
        vm.expectRevert(CrypyNameRules.InvalidName.selector);
        h.name(s);
    }

    function _badSymbol(string memory s) internal {
        vm.expectRevert(CrypyNameRules.InvalidSymbol.selector);
        h.symbol(s);
    }

    function test_goodNames() public view {
        h.name("A");
        h.name("My Token");
        h.name("Rock & Roll (v2) Inc. - Fun_Coin!");
        h.name("O'Neil+1: yes, ok.");
        h.name("abcdefghijabcdefghijabcdefghijabcdefghij"); // 40
    }

    function test_badNames() public {
        _badName("");
        _badName("abcdefghijabcdefghijabcdefghijabcdefghijk"); // 41
        _badName(" Lead");
        _badName("Trail ");
        _badName("Two  Spaces");
        _badName("Angle<b>");
        _badName("Quote\"");
        _badName("Back`tick");
        _badName("Slash/");
        _badName("Semi;");
        _badName("Tab\tname");
        _badName("New\nline");
        _badName(unicode"Tеther"); // Cyrillic e look-alike
        _badName(unicode"Coin€");
    }

    function test_goodSymbols() public view {
        h.symbol("A");
        h.symbol("CTT");
        h.symbol("ABC123");
        h.symbol("ABCDEFGHIJK"); // 11
        h.symbol("0123456789Z");
    }

    function test_badSymbols() public {
        _badSymbol("");
        _badSymbol("ABCDEFGHIJKL"); // 12
        _badSymbol("abc");
        _badSymbol("AB C");
        _badSymbol("AB-C");
        _badSymbol("AB$");
        _badSymbol("@");
        _badSymbol("[");
        _badSymbol("/");
        _badSymbol(":");
        _badSymbol(unicode"ВТС");
    }

    function testFuzz_symbolCharset(bytes1 c) public {
        bool ok = (c >= "A" && c <= "Z") || (c >= "0" && c <= "9");
        string memory s = string(abi.encodePacked(c));
        if (!ok) vm.expectRevert(CrypyNameRules.InvalidSymbol.selector);
        h.symbol(s);
    }

    function testFuzz_nameCharset(bytes1 c) public {
        bool ok = (c >= "A" && c <= "Z") || (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "."
            || c == "," || c == "-" || c == "_" || c == "&" || c == "(" || c == ")" || c == "!" || c == "'"
            || c == "+" || c == ":";
        string memory s = string(abi.encodePacked("A", c, "B"));
        if (!ok && c != " ") vm.expectRevert(CrypyNameRules.InvalidName.selector);
        h.name(s);
    }
}
