/**
 * Exchange wallets, only from lists the exchange published itself. A label to help people read a holder list (coins
 * at an exchange belong to many customers); never a safety verdict.
 *
 * Binance: the Ethereum and BNB Chain (BEP20) wallets in "Our Commitment To Transparency", Binance blog, 10 Nov 2022
 * (https://www.binance.com/en/blog/community/2895840147147652626), snapshot 10/11/2022 00:00 UTC.
 */
export interface ExchangeWallet {
  exchange: string;
}

const BINANCE: ExchangeWallet = { exchange: "Binance" };

const binanceEthereum = [
  "0xbe0eb53f46cd790cd13851d5eff43d12404d33e8",
  "0xf977814e90da44bfa03b6295a0616a897441acec",
  "0x5a52e96bacdabb82fd05763e25335261b270efcb",
  "0x28c6c06298d514db089934071355e5743bf21d60",
  "0x9696f59e4d72e237be84ffd425dcad154bf96976",
  "0x21a31ee1afc51d94c2efccaa2092ad1028285549",
  "0xdfd5293d8e347dfe59e90efd55b2956a1343963d",
  "0x56eddb7aa87536c09ccc2793473599fd21a8b17f",
  "0x4976a4a02f38326660d17bf34b431dc6e2eb2327",
  "0xa344c7ada83113b3b56941f6e85bf2eb425949f3",
  "0x47ac0fb4f2d84898e4d9e7b4dab3c24507a6d503",
];

const binanceBsc = [
  "0xf977814e90da44bfa03b6295a0616a897441acec",
  "0xbe0eb53f46cd790cd13851d5eff43d12404d33e8",
  "0x5a52e96bacdabb82fd05763e25335261b270efcb",
  "0x3c783c21a0383057d128bae431894a5c19f9cf06",
  "0xdccf3b77da55107280bd850ea519df3705d1a75a",
  "0x8894e0a0c962cb723c1976a4421c95949be2d4e3",
  "0x515b72ed8a97f42c568d6a143232775018f133c8",
  "0xbd612a3f30dca67bf60a39fd0d35e39b7ab80774",
  "0x01c952174c24e1210d26961d456a77a39e1f0bb0",
  "0x29bdfbf7d27462a2d115748ace2bd71a2646946c",
  "0xe2fc31f816a9b94326492132018c3aecc4a93ae1",
  "0x73f5ebe90f27b46ea12e5795d16c4b408b19cc6f",
  "0x161ba15a5f335c9f06bb5bbb0a9ce14076fbb645",
  "0x1fbe2acee135d991592f167ac371f3dd893a508b",
  "0xeb2d2f1b8c558a40207669291fda468e50c8a0bb",
  "0xa180fe01b906a1be37be6c534a3300785b20d947",
];

const byChain: Record<string, Record<string, ExchangeWallet>> = {
  ethereum: Object.fromEntries(binanceEthereum.map((a) => [a, BINANCE])),
  bsc: Object.fromEntries(binanceBsc.map((a) => [a, BINANCE])),
};

export function exchangeWallet(chain: string, address: string | null | undefined): ExchangeWallet | null {
  if (!address) return null;
  return byChain[chain]?.[address.toLowerCase()] ?? null;
}

/** For tests: every listed wallet per chain. */
export function exchangeWalletsFor(chain: string): string[] {
  return Object.keys(byChain[chain] ?? {});
}
