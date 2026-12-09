import { type NextRequest } from "next/server";
import { type AbiFunction, type Hex, encodeFunctionData } from "viem";
import { z } from "zod";
import { getChain } from "@/config/chains";
import {
  type AbiValue,
  type ReadAnswer,
  cleanFunctions,
  isRead,
  outputFields,
  parseArg,
  signatureOf,
} from "@/lib/contracts/abi";
import { classifyDone } from "@/lib/outcomes/classify";
import { evmBlockAtTime } from "@/server/chains/evm/block-time";
import { archiveClient, getEvmClient } from "@/server/chains/evm/providers";
import { contractAbi } from "@/server/contracts/abi";
import { countContractUse } from "@/server/contracts/metrics";
import { fail, ok } from "@/server/http/response";
import { requestAccess } from "@/server/plans/access";
import { dailyLookupUsage, takeDailyLookup } from "@/server/plans/daily";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const MAX_READS = 40;
/** Dates before this aren't asked for (no EVM chain CRYPY supports is older). */
const EARLIEST = Date.UTC(2015, 6, 30) / 1000;

const body = z.object({
  chain: z.string().max(32),
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  calls: z
    .array(
      z.object({
        signature: z.string().max(2_000),
        args: z.array(z.unknown()).max(32),
        /** The function's ABI entry, for a pasted ABI or a function guessed from unverified bytecode. */
        fn: z.unknown().optional(),
      }),
    )
    .min(1)
    .max(MAX_READS),
  /** The no-input reads made when a contract opens: free (not counted), and only for functions without inputs. */
  auto: z.boolean().optional(),
  /** Pro: read at a past block, or at the first block at or after a time (Unix seconds). */
  at: z
    .union([
      z.object({ block: z.number().int().min(0).max(1e12) }),
      z.object({ time: z.number().int().min(EARLIEST).max(4e9) }),
    ])
    .optional(),
});

type ReadError = "PRO_ONLY" | "NO_ARCHIVE" | "PAST_DAILY_LIMIT" | "FUTURE";

/**
 * POST /api/v1/contract/read {chain, address, calls: [{signature, args, fn?}], auto?, at?} → each read function's
 * result. Only view/pure functions are called (the verified ABI's, or a pasted / guessed entry sent with the call),
 * with arguments checked against their types; each call is an eth_call (a read): nothing is signed or sent, and no
 * wallet is involved. A pasted or guessed function is still only a read: eth_call can't change anything.
 *
 * Limits: reads a person starts count toward the daily cap (10 visitors, 25 signed in, Pro none); the automatic
 * no-input reads on opening a contract don't. `at` (a past block or date) is Pro only, reads an archive node
 * (Alchemy, metered in its monthly budget) and has its own daily cap.
 */
export async function POST(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const text = await request.text().catch(() => "");
  if (text.length > 200_000) return fail("INVALID_INPUT");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("INVALID_INPUT");
  }
  const parsed = body.safeParse(json);
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live") return fail("INVALID_INPUT");
  const { address, calls, auto, at } = parsed.data;
  if (auto && (at || calls.some((c) => c.args.length > 0))) return fail("INVALID_INPUT");

  let client = getEvmClient(chain);
  let blockNumber: bigint | undefined;
  let blockTime: number | null = null;
  if (at) {
    const access = await requestAccess(request);
    if (access.limits.pastReadsPerDay <= 0) return readError("PRO_ONLY");
    const archive = archiveClient(chain);
    if (!archive) return readError("NO_ARCHIVE");
    try {
      const latest = await getEvmClient(chain).getBlockNumber();
      if ("block" in at) blockNumber = BigInt(at.block);
      else {
        const found = await evmBlockAtTime(chain, at.time);
        if (found.estimate) return readError("FUTURE");
        blockNumber = BigInt(found.block);
        blockTime = found.time;
      }
      if (blockNumber > latest) return readError("FUTURE");
    } catch {
      return fail("UPSTREAM_UNAVAILABLE");
    }
    if (!(await takeDailyLookup(request, "pastReadsPerDay"))) return readError("PAST_DAILY_LIMIT");
    client = archive;
  } else if (!auto && !(await takeDailyLookup(request, "contractReadsPerDay"))) return fail("DAILY_LIMIT");

  const needsVerified = calls.some((c) => c.fn === undefined);
  try {
    const answers = await observe(
      "contract-read",
      async () => {
        const found = needsVerified ? await contractAbi(chain, address) : null;
        if (needsVerified && found?.status !== "verified") return null;
        const bySignature = new Map<string, AbiFunction>(
          found?.status === "verified" ? found.abi.functions.map((fn) => [signatureOf(fn), fn]) : [],
        );
        return Promise.all(
          calls.map(async ({ signature, args, fn: given }): Promise<ReadAnswer> => {
            const fn = given === undefined ? bySignature.get(signature) : cleanFunctions([given])[0];
            if (!fn || signatureOf(fn) !== signature) return { signature, ok: false, error: "unknown-function" };
            if (!isRead(fn) && given === undefined) return { signature, ok: false, error: "not-read" };
            if (args.length !== fn.inputs.length) return { signature, ok: false, error: "bad-args" };
            const parsedArgs = fn.inputs.map((p, i) => parseArg(p, args[i]));
            if (parsedArgs.some((a) => !a.ok)) return { signature, ok: false, error: "bad-args" };
            const values = parsedArgs.map((a) => (a as { value: unknown }).value);
            try {
              // A guessed function has no known outputs: its raw answer is shown.
              if (fn.outputs.length === 0 && given !== undefined) {
                const data = encodeFunctionData({ abi: [fn], functionName: fn.name, args: values });
                const answer = await client.call({ to: address as Hex, data, blockNumber });
                return {
                  signature,
                  ok: true,
                  fields: answer.data
                    ? [{ name: "raw", type: "bytes", value: { kind: "bytes", value: answer.data } }]
                    : [],
                };
              }
              const result = await client.readContract({
                address: address as Hex,
                abi: [fn],
                functionName: fn.name,
                args: values,
                blockNumber,
              });
              return { signature, ok: true, fields: outputFields(fn, result) };
            } catch (error) {
              // A revert is an answer (the function refused these inputs); anything else is an outage.
              if (isRevert(error)) return { signature, ok: false, error: "reverted" };
              throw error;
            }
          }),
        );
      },
      classifyDone,
    );
    if (!answers) return fail("INVALID_INPUT");
    if (!auto) countContractUse(at ? "past" : "read", chain.key);
    const [usage, kinds] = await Promise.all([
      auto || at ? null : dailyLookupUsage(request, "contractReadsPerDay"),
      addressKinds(getEvmClient(chain), answers),
    ]);
    return ok(
      {
        chain: chain.key,
        address,
        results: answers,
        usage,
        kinds,
        ...(blockNumber !== undefined ? { block: Number(blockNumber), blockTime } : {}),
      },
      { sources: ["sourcify", "rpc"] },
    );
  } catch (error) {
    if (at && isMissingState(error)) return readError("NO_ARCHIVE");
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

const MAX_KINDS = 12;

/** Contract or wallet, for the addresses in the answers (at most MAX_KINDS; one getCode each). Never throws. */
async function addressKinds(
  client: ReturnType<typeof getEvmClient>,
  answers: ReadAnswer[],
): Promise<Record<string, "contract" | "wallet">> {
  const found = new Set<string>();
  const walk = (value: AbiValue) => {
    if (found.size >= MAX_KINDS) return;
    if (value.kind === "address") found.add(value.value.toLowerCase());
    else if (value.kind === "list") value.items.forEach(walk);
    else if (value.kind === "tuple") value.fields.forEach((f) => walk(f.value));
  };
  for (const answer of answers) if (answer.ok) answer.fields.forEach((f) => walk(f.value));
  found.delete("0x0000000000000000000000000000000000000000");
  const out: Record<string, "contract" | "wallet"> = {};
  await Promise.all(
    [...found].map(async (address) => {
      const code = await client.getCode({ address: address as Hex }).catch(() => null);
      if (code !== null) out[address] = code && code !== "0x" ? "contract" : "wallet";
    }),
  );
  return out;
}

/** GET /api/v1/contract/read → today's reads and the plan's cap ("Your reads today"). */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  return ok({ usage: await dailyLookupUsage(request, "contractReadsPerDay") }, { sources: [] });
}

/** A plan or node answer the page explains in its own words (HTTP 403/422 with a `reason`). */
function readError(reason: ReadError) {
  return Response.json(
    { ok: false, error: { code: reason === "PRO_ONLY" ? "FORBIDDEN" : "INVALID_INPUT", retryable: false, reason } },
    { status: reason === "PRO_ONLY" ? 403 : 422, headers: { "Cache-Control": "no-store" } },
  );
}

function isRevert(error: unknown): boolean {
  let e = error as { name?: string; message?: string; cause?: unknown } | undefined;
  for (let i = 0; e && i < 6; i++) {
    if (
      e.name === "ContractFunctionRevertedError" ||
      e.name === "ContractFunctionZeroDataError" ||
      e.name === "AbiDecodingZeroDataError" ||
      e.name === "AbiDecodingDataSizeTooSmallError" ||
      e.name === "PositionOutOfBoundsError" ||
      (e.name === "CallExecutionError" && /revert/i.test(String(e.message)))
    )
      return true;
    e = e.cause as typeof e;
  }
  return false;
}

/** "missing trie node", "header not found": the node doesn't keep state that old. */
function isMissingState(error: unknown): boolean {
  let e = error as { message?: string; details?: string; cause?: unknown } | undefined;
  for (let i = 0; e && i < 6; i++) {
    if (
      /missing trie node|header not found|state.*not available|historical state|pruned/i.test(
        `${e.message} ${e.details}`,
      )
    )
      return true;
    e = e.cause as typeof e;
  }
  return false;
}
