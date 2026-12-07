/** Texts of the add-liquidity panel (messages: tools.add-liquidity.panel), passed from the server as one bag. */
export interface AddLiquidityStrings {
  title: string;
  intro: string;
  network: string;
  tokenLabel: string;
  tokenHint: string;
  tokenInvalid: string;
  exchange: string;
  exchangeInfo: string;
  pairWith: string;
  pairInfo: string;
  connectText: string;
  connect: string;
  loading: string;
  notAToken: string;
  unsupported: string;
  unreachable: string;
  retry: string;
  newPool: string;
  newPoolText: string;
  existingPool: string;
  existingPoolText: string;
  amountToken: string;
  amountPair: string;
  balance: string;
  max: string;
  autoFilled: string;
  slippage: string;
  slippageInfo: string;
  slippageNew: string;
  /** "More about: {label}", the name of each "?" button. */
  moreInfo: string;
  preview: {
    title: string;
    startPrice: string;
    currentPrice: string;
    usd: string;
    marketCap: string;
    share: string;
    lpTokens: string;
    minimums: string;
    deadline: string;
    deadlineValue: string;
    noFee: string;
    gas: string;
  };
  warnings: {
    setsPrice: string;
    small: string;
    notExempt: string;
    tax: string;
    maxTx: string;
    notEnough: string;
  };
  steps: {
    title: string;
    approve: string;
    approvePair: string;
    add: string;
    exact: string;
    alreadyApproved: string;
  };
  button: string;
  status: {
    checking: string;
    switching: string;
    approving: string;
    approve: string;
    approvePair: string;
    testing: string;
    confirm: string;
    pending: string;
  };
  done: {
    title: string;
    text: string;
    lpReceived: string;
    pool: string;
    tx: string;
    lock: string;
    lockText: string;
    again: string;
  };
  errors: {
    rejected: string;
    wrongAccount: string;
    wrongNetwork: string;
    insufficientFunds: string;
    reverted: string;
    failed: string;
    sent: string;
    reasons: Record<string, string>;
  };
  external: string;
}
