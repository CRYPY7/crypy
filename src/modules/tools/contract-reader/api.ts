import type { AbiFunction } from "viem";
import type { ReadAnswer } from "@/lib/contracts/abi";
import type { AddressKinds } from "./values";

export interface Usage {
  used: number;
  /** null: no daily cap on this plan. */
  max: number | null;
}

export type At = { block: number } | { time: number };

export interface ReadReply {
  results: ReadAnswer[];
  usage: Usage | null;
  kinds: AddressKinds;
  block?: number;
  blockTime?: number | null;
}

export type ReadFailure = { error: string | undefined; reason?: string };

/** One request to the read API. `fn` is sent for functions from a pasted ABI or guessed from bytecode. */
export async function postReads(
  chain: string,
  address: string,
  calls: { signature: string; args: unknown[]; fn?: AbiFunction }[],
  options: { auto?: boolean; at?: At | null } = {},
): Promise<ReadReply | ReadFailure> {
  const response = await fetch("/api/v1/contract/read", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chain,
      address,
      calls,
      ...(options.auto ? { auto: true } : {}),
      ...(options.at ? { at: options.at } : {}),
    }),
  });
  const body = (await response.json()) as {
    ok: boolean;
    data?: ReadReply;
    error?: { code?: string; reason?: string };
  };
  return body.ok && body.data ? body.data : { error: body.error?.code, reason: body.error?.reason };
}

export function isFailure(reply: ReadReply | ReadFailure): reply is ReadFailure {
  return "error" in reply;
}

/** The link that reopens the reader on this contract (and a function with its inputs). Results are never in it. */
export function shareUrl(
  base: string,
  chain: string,
  address: string,
  call?: { signature: string; args: string[] } | null,
): string {
  const params = new URLSearchParams({ chain, address });
  if (call) {
    params.set("fn", call.signature);
    if (call.args.length > 0) params.set("args", JSON.stringify(call.args));
  }
  return `${base}?${params}`;
}

/** Reads the share parameters; anything malformed is ignored. Exported for tests. */
export function readShareParams(search: string): {
  chain: string | null;
  address: string | null;
  call: { signature: string; args: string[] } | null;
} {
  const params = new URLSearchParams(search);
  const address = params.get("address");
  const fn = params.get("fn");
  let args: string[] = [];
  try {
    const parsed = JSON.parse(params.get("args") ?? "[]") as unknown;
    if (Array.isArray(parsed) && parsed.length <= 32 && parsed.every((a) => typeof a === "string" && a.length <= 4_000))
      args = parsed as string[];
  } catch {
    args = [];
  }
  return {
    chain: params.get("chain"),
    address: address && /^0x[0-9a-fA-F]{40}$/.test(address) ? address : null,
    call: fn && fn.length <= 2_000 && /^[A-Za-z_$][A-Za-z0-9_$]*\(.*\)$/.test(fn) ? { signature: fn, args } : null,
  };
}
