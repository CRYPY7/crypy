/**
 * Public test-network mode (owner decision 2026-12-07): the Token Creator, Token Lock and Add Liquidity are open on
 * test networks while the main networks are coming, and switch to live with a config change only (the addresses).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getAddress } from "viem";
import { TREASURY_ADDRESS } from "@/config/payments";
import {
  TOKEN_CREATOR_MAINNET_CONTROLLER,
  type TokenCreatorDeployment,
  tcContractDeployed,
  tcToolStatus,
  tokenCreatorDeployments,
} from "@/config/token-creator";
import { getTool } from "@/config/tools";
import { chainSoon } from "@/modules/tools/token-creator/create-flow";

const A = "0x0000000000000000000000000000000000000001" as const;
const row = (chain: TokenCreatorDeployment["chain"], factory: boolean, lock: boolean): TokenCreatorDeployment => ({
  chain,
  standardFactory: factory ? A : "",
  taxFactory: factory ? A : "",
  lock: lock ? A : "",
  timelock: "",
  fromBlock: 0,
});

describe("public test-network mode", () => {
  it("opens the three tools on test networks now", () => {
    const mainnetDeployed = tokenCreatorDeployments.some(
      (d) =>
        !d.chain.includes("testnet") &&
        d.chain !== "sepolia" &&
        !d.chain.endsWith("-sepolia") &&
        d.standardFactory !== "",
    );
    const expected = mainnetDeployed ? "live" : "testnet";
    expect(getTool("token-creator")!.status).toBe(expected);
    expect(getTool("add-liquidity")!.status).toBe(expected);
    expect(getTool("token-lock")!.status).toBe(tcToolStatus("lock"));
  });

  it("goes live as soon as a main network has an address, and testnets can stay next to it", () => {
    const testnetsOnly = [row("bsc", false, false), row("bsc-testnet", true, true), row("sepolia", true, true)];
    expect(tcToolStatus("factory", testnetsOnly)).toBe("testnet");
    expect(tcToolStatus("lock", testnetsOnly)).toBe("testnet");
    const withBsc = [row("bsc", true, true), row("bsc-testnet", true, true)];
    expect(tcToolStatus("factory", withBsc)).toBe("live");
    expect(tcToolStatus("lock", withBsc)).toBe("live");
    // A lock on BNB Chain doesn't make the Token Creator live, and the other way round.
    expect(tcToolStatus("factory", [row("bsc", false, true)])).toBe("soon");
    expect(tcToolStatus("lock", [row("bsc", true, false), row("sepolia", false, true)])).toBe("testnet");
    expect(tcToolStatus("factory", [])).toBe("soon");
  });

  it("counts a network as payable only once its contract is deployed (fee tables and structured data)", () => {
    const rows = [row("bsc", true, false), row("ethereum", false, false), row("sepolia", false, true)];
    expect(tcContractDeployed("bsc", "factory", rows)).toBe(true);
    expect(tcContractDeployed("bsc", "lock", rows)).toBe(false);
    expect(tcContractDeployed("ethereum", "factory", rows)).toBe(false);
    expect(tcContractDeployed("sepolia", "lock", rows)).toBe(true);
    expect(tcContractDeployed("polygon", "factory", rows)).toBe(false);
    // Today: BNB Chain has both, Ethereum neither.
    expect(tcContractDeployed("bsc", "factory")).toBe(true);
    expect(tcContractDeployed("bsc", "lock")).toBe(true);
    expect(tcContractDeployed("ethereum", "factory")).toBe(false);
    expect(tcContractDeployed("ethereum", "lock")).toBe(false);
  });

  it("shows a main network without CRYPY's contracts as 'Coming soon', never pickable", () => {
    const kinds = (configured: boolean) => ({
      standard: { configured, fee: null, paused: false },
      tax: { configured, fee: null, paused: false },
    });
    expect(chainSoon({ testnet: false, kinds: kinds(false) })).toBe(true);
    expect(chainSoon({ testnet: false, kinds: kinds(true) })).toBe(false);
    expect(chainSoon({ testnet: true, kinds: kinds(false) })).toBe(false);
    const cards = readFileSync("src/modules/tools/token-creator/network-cards.tsx", "utf8");
    expect(cards).toContain("disabled={c.soon}");
  });

  it("decides the test networks at run time, never in GitHub's build", () => {
    const page = readFileSync("src/app/[locale]/tools/add-liquidity/page.tsx", "utf8");
    expect(page).toMatch(/await connection\(\);[\s\S]*testnetsOn\(\)/);
    expect(readFileSync("next.config.ts", "utf8")).not.toContain("process.env.TOKEN_CREATOR_TESTNETS");
  });
});

describe("mainnet controller (owner decision 2026-12-07)", () => {
  it("is the Pro payment wallet, written with a valid EIP-55 checksum", () => {
    expect(TOKEN_CREATOR_MAINNET_CONTROLLER).toBe("0xEa59C9588E41ab0A654AA26d6849388fB597e7bb");
    expect(TOKEN_CREATOR_MAINNET_CONTROLLER).toBe(TREASURY_ADDRESS);
    expect(getAddress(TOKEN_CREATOR_MAINNET_CONTROLLER)).toBe(TOKEN_CREATOR_MAINNET_CONTROLLER);
  });

  it("the deploy script keeps the Safe check unless ALLOW_EOA_TREASURY=1", () => {
    const script = readFileSync("contracts/token-creator/script/DeployCrypyFactories.s.sol", "utf8");
    expect(script).toContain('vm.envOr("ALLOW_EOA_TREASURY", uint256(0)) == 1');
    expect(script).toContain('"CRYPY: CRYPY_TREASURY must be a deployed Safe"');
  });
});
