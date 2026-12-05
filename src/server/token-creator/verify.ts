import "server-only";
import { type Hex, decodeFunctionData, encodeAbiParameters, getAddress } from "viem";
import type { TokenKind } from "@/config/token-creator";
import { standardFactoryAbi, standardTokenAbi, taxFactoryAbi, taxTokenAbi } from "@/lib/token-creator/abi.generated";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { serverEnv } from "@/server/env";
import { tcChain, tcChainKeys, tcClient } from "./networks";
import templates from "./templates.generated.json";
import sourceBundle from "./sources.generated.json";
import { type CreatedToken, dueForVerification, updateVerification } from "./store";

/**
 * Automatic source verification of created tokens. Each template is fixed, so CRYPY already has the exact sources and
 * compiler settings (exported from the Foundry build: contracts/token-creator/script/export-web.mjs):
 *  - Sourcify (free and open; CRYPY's scanner reads it): always.
 *  - Etherscan API V2 (Etherscan and BscScan): only with TOKEN_CREATOR_EXPLORER_VERIFY=on and an ETHERSCAN_API_KEY,
 *    which stay off until the owner confirms Etherscan's terms allow it.
 * Every attempt first asks whether the token is already verified (explorers often match identical code by themselves).
 * Failed attempts are retried with growing waits (explorers need the block indexed first); after 24 hours of failures
 * a token is marked "failed" and listed for the owner. Status is only "verified" once the service itself says so.
 */

const TEMPLATE_BY_KIND: Record<TokenKind, keyof typeof templates.templates> = {
  standard: "CRYPY_STANDARD_V1",
  tax: "CRYPY_TAX_V1",
};
const GIVE_UP_MS = 24 * 3_600_000;
const TIMEOUT_MS = 20_000;
const SOURCIFY = "https://sourcify.dev/server";
const ETHERSCAN = "https://api.etherscan.io/v2/api";

/** The standard JSON input for one template (only the sources it needs). */
export function standardJsonInput(kind: TokenKind) {
  const template = templates.templates[TEMPLATE_BY_KIND[kind]];
  const all = sourceBundle.sources as Record<string, string>;
  return {
    language: "Solidity",
    sources: Object.fromEntries(template.sources.map((path) => [path, { content: all[path] }])),
    settings: {
      ...sourceBundle.settings,
      outputSelection: { "*": { "*": ["abi", "evm.bytecode", "evm.deployedBytecode", "metadata"], "": ["ast"] } },
    },
  };
}

export function contractIdentifier(kind: TokenKind): string {
  return templates.templates[TEMPLATE_BY_KIND[kind]].contract;
}

/** Waits after the n-th failed attempt: 1, 2, 4 … minutes, at most an hour. */
export function retryDelayMs(attempts: number): number {
  return Math.min(60, 2 ** Math.max(0, attempts - 1)) * 60_000;
}

// ---- Sourcify ----

export async function sourcifyStatus(chainId: number, token: string): Promise<"verified" | "missing"> {
  const response = await limitedFetch(`${SOURCIFY}/v2/contract/${chainId}/${getAddress(token)}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  if (response.status === 404) {
    discardBody(response);
    return "missing";
  }
  if (!response.ok) {
    discardBody(response);
    throw new Error(`sourcify HTTP ${response.status}`);
  }
  const json = (await response.json()) as { match?: unknown };
  return json.match === "match" || json.match === "exact_match" ? "verified" : "missing";
}

async function sourcifySubmit(chainId: number, row: CreatedToken): Promise<void> {
  const kind = row.kind as TokenKind;
  const response = await limitedFetch(`${SOURCIFY}/v2/verify/${chainId}/${getAddress(row.token)}`, {
    method: "POST",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      stdJsonInput: standardJsonInput(kind),
      compilerVersion: templates.compiler.replace(/^v/, ""),
      contractIdentifier: contractIdentifier(kind),
      creationTransactionHash: row.txHash,
    }),
  });
  discardBody(response);
  // 202: accepted (checked next round); 409: already verified or being verified.
  if (response.status !== 202 && response.status !== 200 && response.status !== 409)
    throw new Error(`sourcify submit HTTP ${response.status}`);
}

// ---- Etherscan API V2 ----

/** The token's constructor arguments, rebuilt from the creating transaction's call to the factory. */
export async function constructorArgs(row: CreatedToken): Promise<Hex | null> {
  const chain = tcChain(row.chain);
  if (!chain) return null;
  const tx = await tcClient(chain).getTransaction({ hash: row.txHash as Hex });
  // Created through another contract (a multisig, a batch): the call can't be read from the transaction itself.
  if (!tx.to || tx.to.toLowerCase() !== row.factory.toLowerCase()) return null;
  return constructorArgsFromCall(row.kind as TokenKind, tx.input);
}

export function constructorArgsFromCall(kind: TokenKind, input: Hex): Hex | null {
  try {
    if (kind === "standard") {
      const { functionName, args } = decodeFunctionData({ abi: standardFactoryAbi, data: input });
      if (functionName !== "createToken") return null;
      const ctor = standardTokenAbi.find((item) => item.type === "constructor")!;
      return encodeAbiParameters(ctor.inputs, [args[0]]);
    }
    const { functionName, args } = decodeFunctionData({ abi: taxFactoryAbi, data: input });
    if (functionName !== "createToken") return null;
    const ctor = taxTokenAbi.find((item) => item.type === "constructor")!;
    return encodeAbiParameters(ctor.inputs, [args[0], args[1]]);
  } catch {
    return null;
  }
}

type EtherscanAnswer = { status?: unknown; message?: unknown; result?: unknown };

async function etherscan(chainId: number, params: Record<string, string>, post: boolean): Promise<EtherscanAnswer> {
  const key = serverEnv.ETHERSCAN_API_KEY!;
  const query = new URLSearchParams({ chainid: String(chainId) });
  const body = new URLSearchParams({ ...params, apikey: key });
  const response = post
    ? await limitedFetch(`${ETHERSCAN}?${query}`, {
        method: "POST",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      })
    : await limitedFetch(`${ETHERSCAN}?${query}&${body}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    discardBody(response);
    throw new Error(`etherscan HTTP ${response.status}`);
  }
  return (await response.json()) as EtherscanAnswer;
}

/** "verified", "pending" (job still running), or "missing" (submit again). */
async function etherscanCheck(chainId: number, guid: string): Promise<"verified" | "pending" | "missing"> {
  const answer = await etherscan(chainId, { module: "contract", action: "checkverifystatus", guid }, false);
  const result = String(answer.result ?? "");
  if (/^Pass|Already Verified/i.test(result)) return "verified";
  if (/Pending|queue/i.test(result)) return "pending";
  return "missing";
}

async function etherscanSubmit(
  chainId: number,
  row: CreatedToken,
): Promise<{ guid: string | null; verified: boolean }> {
  const kind = row.kind as TokenKind;
  const args = await constructorArgs(row);
  if (args === null) throw new Error("constructor arguments unreadable");
  const answer = await etherscan(
    chainId,
    {
      module: "contract",
      action: "verifysourcecode",
      codeformat: "solidity-standard-json-input",
      sourceCode: JSON.stringify(standardJsonInput(kind)),
      contractaddress: getAddress(row.token),
      contractname: contractIdentifier(kind),
      compilerversion: templates.compiler,
      constructorArguements: args.replace(/^0x/, ""),
    },
    true,
  );
  const result = String(answer.result ?? "");
  if (/already verified/i.test(result)) return { guid: null, verified: true };
  if (String(answer.status) === "1" && /^[A-Za-z0-9]{10,80}$/.test(result)) return { guid: result, verified: false };
  throw new Error("etherscan refused the submission");
}

// ---- One round ----

/** Short, key-free reason for the admin page. */
function reasonOf(error: unknown): string {
  return String((error as Error)?.message ?? "failed")
    .replace(/[?&]apikey=[^&\s]*/gi, "")
    .slice(0, 120);
}

/** Works through the tokens whose verification is due. Returns how many tokens were looked at. */
export async function verificationRound(limit = 5, now = new Date()): Promise<number> {
  // Only networks in use: with test networks off, their rows wait untouched (and never hold up the mainnets').
  const due = await dueForVerification(limit, { now, chains: tcChainKeys() });
  for (const row of due) await verifyOne(row, now);
  return due.length;
}

export async function verifyOne(row: CreatedToken, now = new Date()): Promise<void> {
  const chain = tcChain(row.chain);
  if (!chain) return;
  let sourcify = row.sourcify;
  let explorer = row.explorer;
  let guid = row.explorerGuid;
  let lastError: string | null = null;

  if (sourcify === "pending") {
    try {
      if ((await sourcifyStatus(chain.evmChainId, row.token)) === "verified") sourcify = "verified";
      else await sourcifySubmit(chain.evmChainId, row);
    } catch (error) {
      lastError = reasonOf(error);
    }
  }

  const explorerOn = serverEnv.TOKEN_CREATOR_EXPLORER_VERIFY === "on" && Boolean(serverEnv.ETHERSCAN_API_KEY);
  if (explorerOn && (explorer === "pending" || explorer === "submitted")) {
    try {
      const status = guid ? await etherscanCheck(chain.evmChainId, guid) : "missing";
      if (status === "verified") {
        explorer = "verified";
        guid = null;
      } else if (status === "missing") {
        const submitted = await etherscanSubmit(chain.evmChainId, row);
        explorer = submitted.verified ? "verified" : "submitted";
        guid = submitted.guid;
      }
    } catch (error) {
      lastError = lastError ?? reasonOf(error);
    }
  }

  const open = sourcify === "pending" || (explorerOn && (explorer === "pending" || explorer === "submitted"));
  const attempts = row.attempts + 1;
  const expired = now.getTime() - row.createdAt.getTime() > GIVE_UP_MS;
  if (open && expired) {
    await updateVerification(row.chain, row.token, {
      sourcify: sourcify === "pending" ? "failed" : sourcify,
      explorer: explorer === "pending" || explorer === "submitted" ? "failed" : explorer,
      explorerGuid: null,
      attempts,
      nextTryAt: null,
      lastError,
    });
    return;
  }
  await updateVerification(row.chain, row.token, {
    sourcify,
    explorer,
    explorerGuid: guid,
    attempts,
    nextTryAt: open ? new Date(now.getTime() + retryDelayMs(attempts)) : null,
    lastError,
  });
}

const nudging = new Set<string>();

/**
 * The result page's own nudge: when a token's verification is due, it runs once in the background after the page is
 * sent. So it finishes even where the worker is off or hasn't come round yet; the retry waits above still apply, so
 * reloading the page doesn't send more requests to Sourcify.
 */
export async function verifyIfDue(row: CreatedToken, now = new Date()): Promise<void> {
  if (!row.nextTryAt || row.nextTryAt.getTime() > now.getTime()) return;
  const key = `${row.chain}|${row.token}`;
  if (nudging.has(key)) return;
  nudging.add(key);
  try {
    await verifyOne(row, now);
  } catch {
    // The worker tries again later.
  } finally {
    nudging.delete(key);
  }
}
