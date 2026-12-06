import { createConfig, createStorage, fallback, http } from "wagmi";
import {
  arbitrum,
  arbitrumSepolia,
  avalanche,
  base,
  baseSepolia,
  bsc,
  bscTestnet,
  linea,
  mainnet,
  optimism,
  polygon,
  polygonAmoy,
  sepolia,
} from "wagmi/chains";
import { injected } from "wagmi/connectors/injected";
import { walletConnect } from "wagmi/connectors/walletConnect";
import { type ChainKey, chains } from "@/config/chains";
import { publicEnv } from "@/config/env";
import { type TestnetKey, testnetConfig } from "@/config/token-creator";

const rpc = (key: ChainKey) => chains.find((chain) => chain.key === key)?.publicRpcUrls[0];

/** Test networks: every public RPC in turn, so one node being down doesn't stop a trial. */
const testnetTransport = (key: TestnetKey) =>
  fallback((testnetConfig(key)?.publicRpcUrls ?? []).map((url) => http(url)));

/**
 * Browser wallet configuration.
 * - EIP-6963 discovery lists every installed browser wallet (MetaMask, Trust Wallet extension, Rabby…).
 * - WalletConnect (mobile wallets) only when a project ID is configured.
 * - Read-only public RPCs; secrets never reach the browser.
 */
export function createWalletConfig() {
  const projectId = publicEnv.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
  return createConfig({
    // The test networks are here only so the Token Creator / Token Lock can switch to them when the server's
    // TOKEN_CREATOR_TESTNETS setting offers them; no other part of the site asks for them.
    chains: [
      mainnet,
      bsc,
      base,
      arbitrum,
      polygon,
      optimism,
      avalanche,
      linea,
      bscTestnet,
      sepolia,
      baseSepolia,
      arbitrumSepolia,
      polygonAmoy,
    ],
    multiInjectedProviderDiscovery: true,
    connectors: [
      injected({ shimDisconnect: true }),
      ...(projectId
        ? [
            walletConnect({
              projectId,
              showQrModal: false,
              metadata: {
                name: "CRYPY",
                description: "Wallet safety and research toolkit",
                url: publicEnv.NEXT_PUBLIC_SITE_URL,
                icons: [`${publicEnv.NEXT_PUBLIC_SITE_URL}/icon.svg`],
              },
            }),
          ]
        : []),
    ],
    transports: {
      [mainnet.id]: http(rpc("ethereum")),
      [bsc.id]: http(rpc("bsc")),
      [base.id]: http(rpc("base")),
      [arbitrum.id]: http(rpc("arbitrum")),
      [polygon.id]: http(rpc("polygon")),
      [optimism.id]: http(rpc("optimism")),
      [avalanche.id]: http(rpc("avalanche")),
      [linea.id]: http(rpc("linea")),
      [bscTestnet.id]: testnetTransport("bsc-testnet"),
      [sepolia.id]: testnetTransport("sepolia"),
      [baseSepolia.id]: testnetTransport("base-sepolia"),
      [arbitrumSepolia.id]: testnetTransport("arbitrum-sepolia"),
      [polygonAmoy.id]: testnetTransport("polygon-amoy"),
    },
    storage: createStorage({ storage: typeof window === "undefined" ? undefined : window.localStorage, key: "crypy" }),
    // "ssr: true" makes wagmi restore sessions after rendering, avoiding render-time state updates.
    ssr: true,
  });
}
