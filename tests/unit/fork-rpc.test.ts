import { afterEach, describe, expect, it } from "vitest";
import { forkRpc } from "@/server/chains/evm/providers";

/** The local-fork test switch must only ever point BNB Chain at this machine. */
describe("forkRpc (browser tests on a local fork)", () => {
  afterEach(() => {
    delete process.env.CRYPY_TEST_FORK_RPC_BSC;
  });

  it("is off unless set", () => {
    expect(forkRpc("bsc")).toBeNull();
  });

  it("accepts a local address for BNB Chain only", () => {
    process.env.CRYPY_TEST_FORK_RPC_BSC = "http://127.0.0.1:8546";
    expect(forkRpc("bsc")).toBe("http://127.0.0.1:8546");
    expect(forkRpc("ethereum")).toBeNull();
    process.env.CRYPY_TEST_FORK_RPC_BSC = "http://localhost:8546";
    expect(forkRpc("bsc")).toBe("http://localhost:8546");
  });

  it.each([
    "https://bsc-rpc.publicnode.com",
    "http://10.0.0.5:8546",
    "http://127.0.0.1.evil.com:8546",
    "http://127.0.0.1:8546/x",
  ])("refuses %s", (url) => {
    process.env.CRYPY_TEST_FORK_RPC_BSC = url;
    expect(forkRpc("bsc")).toBeNull();
  });
});
