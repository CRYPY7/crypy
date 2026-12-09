import { type NextRequest } from "next/server";
import { type AbiFunction, encodeFunctionData } from "viem";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { type AbiError, cleanErrors, cleanFunctions, parseArg, signatureOf } from "@/lib/contracts/abi";
import { isWrite, riskOf } from "@/lib/contracts/write";
import { classifyDone } from "@/lib/outcomes/classify";
import { contractAbi } from "@/server/contracts/abi";
import { countContractUse } from "@/server/contracts/metrics";
import { testWrite } from "@/server/contracts/write";
import { fail, ok } from "@/server/http/response";
import { dailyLookupUsage, takeDailyLookup } from "@/server/plans/daily";
import { observe } from "@/server/outcomes/record";
import { clientKey, previewLimiter } from "@/server/rate-limit";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const body = z.object({
  chain: z.string().max(32),
  address,
  from: address,
  signature: z.string().max(2_000),
  args: z.array(z.unknown()).max(32),
  /** Coin sent with a payable call, in the smallest unit. */
  value: z.string().regex(/^\d{1,78}$/),
  /** A pasted ABI (the contract isn't verified): the function and the contract's errors. */
  fn: z.unknown().optional(),
  errors: z.unknown().optional(),
});

/**
 * POST /api/v1/contract/write/test {chain, address, from, signature, args, value, fn?, errors?} → the calldata built
 * here with the ABI encoder (never raw hex from the browser) and the result of testing it from `from` on top of the
 * latest block: success or the decoded revert, gas and fee, balance changes (eth_simulateV1), and warnings (unverified,
 * flagged, created in the last 24 hours). Nothing is signed or sent. Counted per day (25 free, Pro unlimited).
 */
export async function POST(request: NextRequest) {
  const limit = previewLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const text = await request.text().catch(() => "");
  if (text.length > 300_000) return fail("INVALID_INPUT");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("INVALID_INPUT");
  }
  const parsed = body.safeParse(json);
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live" || chain.family !== "evm") return fail("INVALID_INPUT");
  const input = parsed.data;
  const value = BigInt(input.value);
  if (value >= 2n ** 256n) return fail("INVALID_INPUT");

  let fn: AbiFunction | undefined;
  let errors: AbiError[] = [];
  let verified = false;
  try {
    const found = await contractAbi(chain, input.address);
    if (found.status === "verified") {
      verified = true;
      fn = found.abi.functions.find((f) => signatureOf(f) === input.signature);
      errors = found.abi.errors ?? [];
    } else if (input.fn !== undefined) {
      fn = cleanFunctions([input.fn])[0];
      errors = cleanErrors(input.errors);
    }
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  if (!fn || signatureOf(fn) !== input.signature || !isWrite(fn)) return fail("INVALID_INPUT");
  if (value > 0n && fn.stateMutability !== "payable") return fail("INVALID_INPUT");
  if (input.args.length !== fn.inputs.length) return fail("INVALID_INPUT");
  const args = fn.inputs.map((p, i) => parseArg(p, input.args[i]));
  if (args.some((a) => !a.ok)) return fail("INVALID_INPUT");
  const data = encodeFunctionData({
    abi: [fn],
    functionName: fn.name,
    args: args.map((a) => (a as { value: unknown }).value),
  });

  if (!(await takeDailyLookup(request, "writeTestsPerDay"))) return fail("DAILY_LIMIT");
  try {
    const test = await observe(
      "contract-read",
      () =>
        testWrite(chain, {
          from: input.from,
          to: input.address,
          data,
          value,
          errors,
          verified,
          readSupply: riskOf(fn) === "access",
        }),
      classifyDone,
    );
    countContractUse("test", chain.key);
    const usage = await dailyLookupUsage(request, "writeTestsPerDay");
    return ok({ ...test, usage }, { sources: ["rpc", "eth_simulateV1"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
