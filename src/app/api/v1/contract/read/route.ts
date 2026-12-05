import { type NextRequest } from "next/server";
import type { AbiFunction } from "viem";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { type ReadAnswer, isRead, outputFields, parseArg, signatureOf } from "@/lib/contracts/abi";
import { classifyDone } from "@/lib/outcomes/classify";
import { getEvmClient } from "@/server/chains/evm/providers";
import { contractAbi } from "@/server/contracts/abi";
import { fail, ok } from "@/server/http/response";
import { takeDailyLookup } from "@/server/plans/daily";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const MAX_READS = 40;

const body = z.object({
  chain: z.string().max(32),
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  calls: z
    .array(z.object({ signature: z.string().max(2_000), args: z.array(z.unknown()).max(32) }))
    .min(1)
    .max(MAX_READS),
});

/**
 * POST /api/v1/contract/read {chain, address, calls: [{signature, args}]} → each read function's result.
 * Only view/pure functions of the contract's verified ABI can be called, with arguments checked against their types;
 * the call is an eth_call (a read): nothing is signed or sent, and no wallet is involved.
 */
export async function POST(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const text = await request.text().catch(() => "");
  if (text.length > 100_000) return fail("INVALID_INPUT");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("INVALID_INPUT");
  }
  const parsed = body.safeParse(json);
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live") return fail("INVALID_INPUT");
  const { address, calls } = parsed.data;
  if (!(await takeDailyLookup(request, "contractReadsPerDay"))) return fail("DAILY_LIMIT");
  try {
    const answers = await observe(
      "contract-read",
      async () => {
        const found = await contractAbi(chain, address);
        if (found.status !== "verified") return null;
        const bySignature = new Map<string, AbiFunction>(found.abi.functions.map((fn) => [signatureOf(fn), fn]));
        const client = getEvmClient(chain);
        return Promise.all(
          calls.map(async ({ signature, args }): Promise<ReadAnswer> => {
            const fn = bySignature.get(signature);
            if (!fn) return { signature, ok: false, error: "unknown-function" };
            if (!isRead(fn)) return { signature, ok: false, error: "not-read" };
            if (args.length !== fn.inputs.length) return { signature, ok: false, error: "bad-args" };
            const parsedArgs = fn.inputs.map((p, i) => parseArg(p, args[i]));
            if (parsedArgs.some((a) => !a.ok)) return { signature, ok: false, error: "bad-args" };
            try {
              const result = await client.readContract({
                address: address as `0x${string}`,
                abi: [fn],
                functionName: fn.name,
                args: parsedArgs.map((a) => (a as { value: unknown }).value),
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
    return ok({ chain: chain.key, address, results: answers }, { sources: ["sourcify", "rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

function isRevert(error: unknown): boolean {
  let e = error as { name?: string; cause?: unknown } | undefined;
  for (let i = 0; e && i < 6; i++) {
    if (
      e.name === "ContractFunctionRevertedError" ||
      e.name === "ContractFunctionZeroDataError" ||
      e.name === "AbiDecodingZeroDataError" ||
      e.name === "AbiDecodingDataSizeTooSmallError" ||
      e.name === "PositionOutOfBoundsError"
    )
      return true;
    e = e.cause as typeof e;
  }
  return false;
}
