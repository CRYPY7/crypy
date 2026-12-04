import Link from "next/link";
import { Boxes, ShieldAlert, Store } from "lucide-react";
import { protocolContract } from "@/config/protocols";
import { knownContract } from "@/config/known-contracts";
import type { TxBatchCall } from "@/lib/chains/types";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import type { DecodedValue } from "@/modules/tools/tx-decoder/decode";
import { formatSmall } from "./tx-sections";
import { Box, type StoryContext, namedTitle } from "./tx-story";

/**
 * Transaction explainer part 2 on /tx pages: actions named after the app that did them (F-034) and the calls
 * inside a batch transaction (F-033). Server components; all text through next-intl.
 */

const n = (ctx: StoryContext, key: string, values?: Record<string, string | number>) =>
  ctx.t(`entity.tx.story.named.${key}`, values);
const b = (ctx: StoryContext, key: string, values?: Record<string, string | number>) =>
  ctx.t(`entity.tx.story.batch.${key}`, values);

const evidenceTone = {
  event: "border-low/40 text-low",
  contract: "border-primary/40 text-primary",
} as const;

/** "Apps in this transaction": every named action with how it was recognised. */
export function StoryProtocol(ctx: StoryContext) {
  const { it } = ctx;
  if (it.named.length === 0) return null;
  return (
    <Box id="tx-protocol" title={n(ctx, "boxTitle")} icon={Store}>
      <ul className="divide-y border-t">
        {it.named.map((action, i) => (
          <li key={i} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5 text-sm">
            <bdi className="min-w-0 flex-1 font-medium">{namedTitle(ctx, action)}</bdi>
            <span
              title={n(ctx, `evidence.${action.evidence}Tip`)}
              className={`rounded-md border px-2 py-0.5 text-xs font-medium ${evidenceTone[action.evidence]}`}
            >
              {n(ctx, `evidence.${action.evidence}`)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">{n(ctx, "registryNote")}</p>
    </Box>
  );
}

// ---------- batch ----------

const SPECIAL: Record<string, string> = {
  "0x0000000000000000000000000000000000000001": "msgSender",
  "0x0000000000000000000000000000000000000002": "addressThis",
};

/** Router commands with a plain explanation (others show their technical name only). */
const EXPLAINED = new Set([
  "V3_SWAP_EXACT_IN",
  "V3_SWAP_EXACT_OUT",
  "V2_SWAP_EXACT_IN",
  "V2_SWAP_EXACT_OUT",
  "V4_SWAP",
  "PERMIT2_PERMIT",
  "PERMIT2_PERMIT_BATCH",
  "PERMIT2_TRANSFER_FROM",
  "PERMIT2_TRANSFER_FROM_BATCH",
  "SWEEP",
  "TRANSFER",
  "PAY_PORTION",
  "WRAP_ETH",
  "UNWRAP_WETH",
  "BALANCE_CHECK_ERC20",
  "EXECUTE_SUB_PLAN",
]);

function targetLabel(ctx: StoryContext, address: string): string {
  return (
    protocolContract(ctx.tx.chain, address)?.name ?? knownContract(ctx.tx.chain, address)?.name ?? shortenId(address)
  );
}

function valueText(ctx: StoryContext, value: DecodedValue): string {
  switch (value.kind) {
    case "address": {
      const special = SPECIAL[value.value.toLowerCase()];
      if (special) return b(ctx, special);
      const token = ctx.tx.tokens[value.value.toLowerCase()];
      return token?.symbol || targetLabel(ctx, value.value);
    }
    case "number":
      return value.unlimited ? b(ctx, "unlimited") : value.time ? value.time.slice(0, 10) : value.value;
    case "bool":
      return String(value.value);
    case "bytes":
      return shortenId(value.value, 10, 4);
    case "list":
      return value.items.map((item) => valueText(ctx, item)).join(" → ");
    case "call":
      return value.result.status === "decoded" ? value.result.signature : b(ctx, "nestedCall");
  }
}

function callExplanation(
  ctx: StoryContext,
  call: TxBatchCall,
): { title: string; text: string; technical: string | null } {
  if (call.command) {
    const name = call.command.name;
    if (!name)
      return {
        title: b(ctx, "commandUnknownTitle", { code: call.command.code.toString(16).padStart(2, "0") }),
        text: b(ctx, "commandUnknown"),
        technical: null,
      };
    return {
      title: name,
      text: EXPLAINED.has(name) ? b(ctx, `commands.${name}`) : b(ctx, "commandOther"),
      technical: null,
    };
  }
  if (!call.call) return { title: b(ctx, "coinOnlyTitle"), text: b(ctx, "coinOnly"), technical: null };
  if (call.call.status === "decoded") {
    const fn = /^(\w+)\(/.exec(call.call.signature)?.[1] ?? call.call.signature;
    return {
      title: fn,
      text: ctx.t(`utilities.tx-decoder.functions.${call.call.key}`),
      technical: call.call.signature,
    };
  }
  if (call.abi) return { title: call.abi.name, text: b(ctx, "abiFound"), technical: call.abi.signature };
  const selector = "selector" in call.call ? call.call.selector : "";
  return { title: b(ctx, "unknownTitle", { selector }), text: b(ctx, "unknown"), technical: null };
}

export function StoryBatch(props: StoryContext & { idSuffix?: string }) {
  const { idSuffix = "", ...ctx } = props;
  const batch = ctx.tx.batch;
  if (!batch || batch.calls.length === 0) return null;
  const risky = batch.calls.filter((c) => c.risks.length > 0);
  return (
    <Box id={`tx-batch${idSuffix}`} title={b(ctx, "title", { count: batch.total })} icon={Boxes}>
      <p className="text-sm text-muted-foreground">
        {b(ctx, `format.${batch.format}`, { wallet: batch.wallet ? shortenId(batch.wallet) : "" })}
      </p>
      {risky.length > 0 && (
        <p
          role="note"
          className="mt-3 flex items-start gap-2 rounded-lg border border-high/50 bg-high/8 p-3 text-sm font-medium"
        >
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-high" aria-hidden="true" />
          {b(ctx, "riskNote", { count: risky.length })}
        </p>
      )}
      <ol className="mt-3 divide-y border-t">
        {batch.calls.map((call) => {
          const { title, text, technical } = callExplanation(ctx, call);
          const value = BigInt(call.value);
          return (
            <li key={call.index} className="flex flex-col gap-1 py-3 text-sm" data-testid="tx-batch-call">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground tabular-nums">{call.index + 1}.</span>
                <span className="technical font-semibold">{title}</span>
                {call.target ? (
                  <span className="text-muted-foreground">
                    {b(ctx, "on")}{" "}
                    <Link
                      href={localePath(ctx.locale, `/address/${call.target}`)}
                      prefetch={false}
                      className="text-primary hover:underline"
                    >
                      <bdi>{targetLabel(ctx, call.target)}</bdi>
                    </Link>
                  </span>
                ) : (
                  <span className="text-muted-foreground">{b(ctx, "insideRouter")}</span>
                )}
                {call.allowFailure && (
                  <span className="rounded-md border px-1.5 py-0.5 text-xs text-muted-foreground">
                    {b(ctx, "allowFailure")}
                  </span>
                )}
                {call.risks.map((risk) => (
                  <span
                    key={risk}
                    className="rounded-md bg-critical/12 px-1.5 py-0.5 text-xs font-semibold text-critical"
                  >
                    {b(ctx, `risk.${risk}`)}
                  </span>
                ))}
              </div>
              <p className="text-muted-foreground">{text}</p>
              {value > 0n && (
                <p>
                  {b(ctx, "value", { amount: `${formatSmall(call.value, 18, ctx.locale)} ${ctx.chain.nativeSymbol}` })}
                </p>
              )}
              {call.inputs && call.inputs.length > 0 && (
                <dl className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                  {call.inputs.map((param, i) => (
                    <div key={i} className="flex gap-1">
                      <dt className="text-muted-foreground">{param.name}</dt>
                      <dd className="technical">{valueText(ctx, param.value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {technical && <p className="technical text-xs break-all text-muted-foreground">{technical}</p>}
            </li>
          );
        })}
      </ol>
      {batch.truncated && (
        <p className="mt-2 text-xs text-muted-foreground">
          {b(ctx, "truncated", { shown: batch.calls.length, total: batch.total })}
        </p>
      )}
    </Box>
  );
}
