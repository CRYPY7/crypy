"use client";

import { useEffect, useId, useState } from "react";
import type { AbiFunction } from "viem";
import { type AbiDecodeResult, decodeWithAbi } from "@/lib/contracts/abi";
import { cn } from "@/lib/utils";
import { ValueView } from "../contract-reader/values";
import { Notice, fill, inputClass } from "../shared/ui";

export interface VerifiedAbiStrings {
  title: string;
  intro: string;
  network: string;
  address: string;
  load: string;
  loading: string;
  /** {name}, {count} */
  loaded: string;
  /** {name} */
  decoded: string;
  /** {name} */
  noMatch: string;
  mismatch: string;
  privacy: string;
  errors: Record<"address" | "no-code" | "not-verified" | "unavailable" | "rate-limited", string>;
}

interface Contract {
  name: string;
  functions: AbiFunction[];
}

/**
 * F-024: decode call data with the verified ABI of any contract (Sourcify), loaded by its address. Only the contract
 * address goes to CRYPY's server; the call data is decoded in the browser.
 */
export function VerifiedAbi({
  data,
  strings,
  chains,
  locale,
}: {
  data: string;
  strings: VerifiedAbiStrings;
  chains: { key: string; name: string }[];
  locale: string;
}) {
  const id = useId();
  const [chain, setChain] = useState(chains[0]?.key ?? "ethereum");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<keyof VerifiedAbiStrings["errors"] | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);

  const load = async (nextChain: string, nextAddress: string) => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(nextAddress.trim())) return setError("address");
    setBusy(true);
    setError(null);
    setContract(null);
    try {
      const response = await fetch(`/api/v1/contract/abi?chain=${nextChain}&address=${nextAddress.trim()}`);
      const body = (await response.json()) as {
        ok: boolean;
        data?: { status: string; abi?: Contract };
        error?: { code?: string };
      };
      if (!body.ok || !body.data) return setError(body.error?.code === "RATE_LIMITED" ? "rate-limited" : "unavailable");
      if (body.data.status === "no-code") return setError("no-code");
      if (body.data.status !== "verified" || !body.data.abi) return setError("not-verified");
      setContract(body.data.abi);
    } catch {
      setError("unavailable");
    } finally {
      setBusy(false);
    }
  };

  // Opened from the Contract Reader: #contract=<chain>:<address>
  useEffect(() => {
    const match = /(?:^#|&)contract=([a-z]+):(0x[0-9a-fA-F]{40})/.exec(window.location.hash);
    if (!match || !chains.some((c) => c.key === match[1])) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChain(match[1]!);
    setAddress(match[2]!);
    void load(match[1]!, match[2]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hex = /^0x[0-9a-fA-F]{8,}$/.test(data) && data.length % 2 === 0 ? data : null;
  const result: AbiDecodeResult | null = contract && hex ? decodeWithAbi(hex, contract.functions) : null;
  const name = contract?.name || address;

  return (
    <details className="mt-5 rounded-xl border border-border p-3" open={Boolean(contract) || undefined}>
      <summary className="cursor-pointer text-sm font-semibold">{strings.title}</summary>
      <p className="mt-2 text-sm text-muted-foreground">{strings.intro}</p>
      <form
        className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void load(chain, address);
        }}
      >
        <label htmlFor={`${id}-chain`} className="sr-only">
          {strings.network}
        </label>
        <select id={`${id}-chain`} value={chain} onChange={(e) => setChain(e.target.value)} className={inputClass}>
          {chains.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-address`} className="sr-only">
          {strings.address}
        </label>
        <input
          id={`${id}-address`}
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          value={address}
          placeholder={strings.address}
          onChange={(e) => setAddress(e.target.value)}
          className={cn(inputClass, "technical text-sm")}
        />
        <button
          type="submit"
          disabled={busy}
          className="h-12 rounded-xl border border-border-strong px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          {busy ? strings.loading : strings.load}
        </button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">{strings.privacy}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-high">
          {strings.errors[error]}
        </p>
      )}
      {contract && (
        <p className="mt-2 text-sm text-low" data-testid="abi-loaded">
          {fill(strings.loaded, { name, count: contract.functions.length })}
        </p>
      )}
      {result && (
        <div className="mt-3" aria-live="polite" data-testid="abi-decoded">
          {result.status === "no-match" && <Notice tone="medium" title={fill(strings.noMatch, { name })} />}
          {result.status === "mismatch" && (
            <Notice tone="medium" title={strings.mismatch}>
              <span dir="ltr" className="technical break-all">
                {result.signature}
              </span>
            </Notice>
          )}
          {result.status === "decoded" && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">{fill(strings.decoded, { name })}</p>
              <p dir="ltr" className="technical text-lg font-semibold break-all">
                {result.signature}
              </p>
              {result.params.length > 0 && (
                <dl className="divide-y divide-border rounded-xl border border-border">
                  {result.params.map((param, i) => (
                    <div key={i} className="grid gap-1 p-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                      <dt className="technical text-sm">
                        {param.name}
                        <span className="ms-2 text-xs text-muted-foreground">{param.type}</span>
                      </dt>
                      <dd className="min-w-0 text-sm">
                        <ValueView field={param} locale={locale} strings={{ withDecimals: "" }} />
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
