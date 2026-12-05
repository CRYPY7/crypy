/** "Scan in my browser" calls every chain's public nodes from the page: the CSP must allow each of them. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chains } from "@/config/chains";
import { TOKEN_CREATOR_TESTNETS } from "@/config/token-creator";

describe("content security policy", () => {
  const config = readFileSync("next.config.ts", "utf8");

  it("allows every public node a browser scan may call", () => {
    for (const chain of chains.filter((c) => c.status === "live")) {
      for (const url of chain.publicRpcUrls) expect(config, url).toContain(new URL(url).origin);
    }
  });

  it("allows the Token Creator test networks' nodes only through the testnet setting", () => {
    const list = config.slice(
      config.indexOf("const TESTNET_RPC_ORIGINS"),
      config.indexOf("const contentSecurityPolicy"),
    );
    for (const testnet of TOKEN_CREATOR_TESTNETS)
      for (const url of testnet.publicRpcUrls) expect(list, url).toContain(new URL(url).origin);
    expect(config).toContain('process.env.TOKEN_CREATOR_TESTNETS === "on" ? TESTNET_RPC_ORIGINS : ""');
  });
});
