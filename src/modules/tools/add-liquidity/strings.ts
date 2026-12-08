import type { WaitStrings } from "../shared/wait-notice";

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
    approveWait: string;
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
  /** A wallet answer that never reached the page (see wallet-wait.ts). */
  wait: WaitStrings;
}

/** Texts of the remove-liquidity panel (messages: tools.add-liquidity.remove); shared words come from the add panel. */
export interface RemoveLiquidityStrings {
  title: string;
  intro: string;
  connectText: string;
  noPool: string;
  yourLp: string;
  noLp: string;
  share: string;
  worth: string;
  amount: string;
  amountInfo: string;
  amountInvalid: string;
  locked: string;
  withdrawable: string;
  openLocks: string;
  preview: {
    title: string;
    receive: string;
    minimums: string;
    share: string;
    deadline: string;
    deadlineValue: string;
    gas: string;
    noFee: string;
  };
  warnings: { tax: string; notOpen: string; feeForm: string };
  steps: { title: string; approve: string; remove: string; exact: string; alreadyApproved: string };
  button: string;
  status: {
    checking: string;
    switching: string;
    approve: string;
    approveWait: string;
    testing: string;
    confirm: string;
    pending: string;
  };
  done: { title: string; text: string; received: string; taxNote: string; tx: string; again: string };
  reasons: Record<string, string>;
}

/** Texts of "My pools" (messages: tools.add-liquidity.pools). */
export interface PoolsStrings {
  title: string;
  intro: string;
  owner: string;
  ownerHint: string;
  useMine: string;
  lookup: string;
  lookupInfo: string;
  lookupHint: string;
  show: string;
  loading: string;
  empty: string;
  unknown: string;
  limit: string;
  error: string;
  inWallet: string;
  inLock: string;
  share: string;
  worth: string;
  crypy: string;
  add: string;
  remove: string;
  lock: string;
  noShare: string;
}

/** The page's tabs (messages: tools.add-liquidity.tabs). */
export interface LiquidityTabStrings {
  label: string;
  add: string;
  remove: string;
  pools: string;
}
