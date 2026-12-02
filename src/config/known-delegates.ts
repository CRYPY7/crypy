/**
 * EIP-7702 delegate contracts CRYPY can name (F-046), each confirmed from its publisher's own documentation or a
 * published security report. A wallet that delegates to a "wallet" entry uses a known smart-account contract (a fact
 * about the code, not a safety promise); a "drainer" entry means the wallet's key is in a thief's hands. These
 * contracts are deployed with CREATE2, so the address is the same on every chain where they exist.
 *
 * Anything else is "unknown": not proof of a problem, but research found most delegations in the wild point to
 * sweeper contracts, so CRYPY says so.
 */
export interface KnownDelegate {
  address: string;
  name: string;
  kind: "wallet" | "drainer";
  /** Where the address was confirmed. */
  source: string;
}

export const KNOWN_DELEGATES: readonly KnownDelegate[] = [
  {
    address: "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B",
    name: "MetaMask Smart Account (EIP7702StatelessDeleGator v1.3.0)",
    kind: "wallet",
    source: "https://github.com/MetaMask/delegation-framework/blob/main/documents/Deployments.md",
  },
  {
    address: "0x000000005c84F8Fd50b21CAC312528A64437030e",
    name: "Uniswap Wallet (Calibur v1.1.0)",
    kind: "wallet",
    source: "https://developers.uniswap.org/docs/protocols/smart-wallet/deployments",
  },
  {
    address: "0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00",
    name: "Uniswap Wallet (Calibur v1.0.0)",
    kind: "wallet",
    source: "https://docs.candide.dev/wallet/abstractionkit/calibur-account/",
  },
  {
    address: "0x930fcc37d6042c79211ee18a02857cb1fd7f0d0b",
    name: "Sweeper contract (sends incoming coins to a thief)",
    kind: "drainer",
    source: "https://defihacklabs.substack.com/p/top-7702-delegator-revealed-as-phishing",
  },
  {
    address: "0x89383882fc2d0cd4d7952a3267a3b6dae967e704",
    name: "CrimeEnjoyor sweeper",
    kind: "drainer",
    source: "https://blag.nullteilerfrei.de/?p=6189",
  },
];

export function knownDelegate(address: string): KnownDelegate | null {
  const lower = address.toLowerCase();
  return KNOWN_DELEGATES.find((d) => d.address.toLowerCase() === lower) ?? null;
}
