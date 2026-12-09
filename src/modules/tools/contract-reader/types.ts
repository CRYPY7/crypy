import type { AbiEvent, AbiFunction } from "viem";
import type { AbiError } from "@/lib/contracts/abi";

export interface ChainInfo {
  key: string;
  name: string;
  id: number;
  explorer: { name: string; url: string };
  /** The network's coin, for payable calls and fees. */
  native: { symbol: string; decimals: number };
}

export type ProxyKind = "eip1167" | "eip1967" | "beacon" | "eip1822" | "zeppelinos" | "diamond" | "sourcify";

export interface Loaded {
  chain: string;
  address: string;
  name: string;
  exact: boolean;
  verification: { sourcify: "exact" | "partial" | "none" | "unknown"; etherscan: "verified" | "missing" | "unknown" };
  compiler: string | null;
  proxy: {
    kind: ProxyKind;
    implementation: string;
    name: string;
    verified: boolean;
    selfVerified: boolean;
    facets?: { address: string; name: string; verified: boolean }[];
  } | null;
  functions: AbiFunction[];
  events: AbiEvent[];
  /** Custom errors, to explain a failed test of a write. */
  errors?: AbiError[];
  /** The functions come from an ABI the person pasted (not verified). */
  pasted?: boolean;
}

export interface ContractReaderStrings {
  network: string;
  address: string;
  addressPlaceholder: string;
  load: string;
  loading: string;
  example: string;
  verified: string;
  verifiedExact: string;
  verifiedPartial: string;
  /** {name} */
  proxy: string;
  proxyUnverified: string;
  proxyImplementationOnly: string;
  /** {read}, {write} */
  counts: string;
  readTitle: string;
  noReads: string;
  inputsTitle: string;
  read: string;
  reading: string;
  writeTitle: string;
  sourcify: string;
  noValue: string;
  /** {decimals} */
  withDecimals: string;
  argHint: string;
  results: Record<"reverted" | "bad-args" | "unknown-function" | "not-read" | "failed", string>;
  errors: Record<"address" | "no-code" | "not-verified" | "unavailable" | "rate-limited" | "daily", string>;
  header: {
    proxyKinds: Record<ProxyKind, string>;
    /** {symbol} */
    tokenChip: string;
    pastedChip: string;
    pastedName: string;
    /** {name} */
    implementationNote: string;
    /** {count} */
    diamondNote: string;
    openImplementation: string;
    copyAddress: string;
    copied: string;
    sourceCode: string;
    exact: string;
    notChecked: string;
    compiler: string;
    created: string;
    by: string;
    lastUpgrade: string;
    looking: string;
    notFound: string;
    neverUpgraded: string;
    notUpgradeable: string;
    history: string;
    tokenScan: string;
    approvals: string;
    approvalsHint: string;
    topHolders: string;
  };
  tabs: { read: string; events: string; source: string; write: string };
  toolbar: {
    find: string;
    readAt: string;
    latest: string;
    past: string;
    pro: string;
    readAll: string;
    share: string;
    linkCopied: string;
  };
  cards: {
    noInputs: string;
    withInputs: string;
    useWallet: string;
    raw: string;
    contractTag: string;
    walletTag: string;
    noMatch: string;
    /** {count} */
    constants: string;
    copy: string;
    copied: string;
    refused: string;
    adminOnly: string;
    fromSlot: string;
  };
  usage: {
    title: string;
    /** {used}, {max} */
    used: string;
    note: string;
    unlimited: string;
  };
  shared: { title: string; note: string; opened: string };
  writeNever: string;
  past: {
    title: string;
    block: string;
    date: string;
    note: string;
    proNote: string;
    getPro: string;
    /** {block} */
    readingAt: string;
    /** {block}, {date} */
    readAt: string;
    errors: Record<"PRO_ONLY" | "NO_ARCHIVE" | "PAST_DAILY_LIMIT" | "FUTURE" | "input", string>;
  };
  source: {
    implementation: string;
    proxy: string;
    /** {sources} */
    verifiedOn: string;
    files: string;
    copyFile: string;
    downloadAll: string;
    abiJson: string;
    loading: string;
    missing: string;
    /** {count} */
    truncated: string;
    untrusted: string;
  };
  unverified: {
    title: string;
    chip: string;
    text: string;
    runScan: string;
    compare: string;
    paste: string;
    selectorsTitle: string;
    /** {found}, {named} */
    selectorsCount: string;
    readPossible: string;
    write: string;
    unknown: string;
    note: string;
    namesNote: string;
    none: string;
    loading: string;
  };
  paste: {
    title: string;
    label: string;
    hint: string;
    use: string;
    cancel: string;
    errors: Record<"size" | "json" | "empty", string>;
    note: string;
  };
  events: {
    event: string;
    /** {count} */
    all: string;
    involving: string;
    blocks: string;
    lastBlocks: string;
    from: string;
    to: string;
    show: string;
    csv: string;
    freeNote: string;
    proNote: string;
    colEvent: string;
    colDetails: string;
    colBlock: string;
    colTime: string;
    colTx: string;
    /** {shown} */
    showing: string;
    loadMore: string;
    checkApproval: string;
    none: string;
    gaps: string;
    unknownEvent: string;
    loading: string;
    error: string;
  };
  write: WriteStrings;
}

export interface WriteStrings {
  intro: string;
  find: string;
  connect: string;
  connectButton: string;
  /** {network} */
  wrongNetwork: string;
  switchButton: string;
  switchFailed: string;
  risk: { normal: string; access: string; final: string };
  riskHelp: { access: string; final: string };
  ownerOnly: string;
  ownerOnlyNote: string;
  roleMissing: string;
  roleMissingNote: string;
  /** {symbol}, {decimals} */
  amountHint: string;
  /** {raw} */
  rawValue: string;
  unlimited: string;
  max: string;
  /** {coin} */
  value: string;
  /** {coin}, {decimals} */
  valueHint: string;
  test: string;
  testing: string;
  testFailed: string;
  unknownRevert: string;
  /** {code} */
  panic: string;
  badInput: string;
  useDot: string;
  feeKept: string;
  changedAfterTest: string;
  /** {max} */
  noTests: string;
  /** {used}, {max} */
  testsToday: string;
  rulesTitle: string;
  rules: string[];
  pastedNote: string;
  none: string;
  review: {
    title: string;
    passed: string;
    passedNote: string;
    /** {amount}, {to} */
    summaryTransfer: string;
    /** {amount}, {spender} */
    summaryApprove: string;
    /** {spender} */
    summaryApproveUnlimited: string;
    /** {fn}, {contract} */
    summaryCall: string;
    /** {wallet}, {network} */
    from: string;
    balances: string;
    you: string;
    noChanges: string;
    noSimulation: string;
    approvalRow: string;
    details: string;
    contract: string;
    verified: string;
    unverified: string;
    function: string;
    fee: string;
    feeUnknown: string;
    raw: string;
    riskTitle: { access: string; final: string };
    riskText: { access: string; final: string };
    tick: string;
    warnUnverified: string;
    warnFlagged: string;
    warnYoung: string;
    cancel: string;
    confirm: string;
    walletNote: string;
    retesting: string;
    reviewAgain: string;
    close: string;
  };
  steps: { checking: string; switching: string; testing: string; confirm: string; pending: string };
  outcome: {
    /** {block} */
    sent: string;
    sentNoReceipt: string;
    /** {explorer} */
    viewTx: string;
    events: string;
    reread: string;
    rejected: string;
    reverted: string;
    failed: string;
    slow: string;
    wrongAccount: string;
    wrongNetwork: string;
    changed: string;
    testFailed: string;
  };
}
