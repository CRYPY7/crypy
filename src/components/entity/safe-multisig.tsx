import "server-only";
import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import type { Locale } from "@/i18n/locales";
import type { AddressLookup } from "@/lib/chains/types";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import type { SafeInfo } from "@/lib/safe/types";
import { cachedSafe } from "@/server/services/lookups";
import { safeServiceSupports } from "@/server/safe/tx-service";
import { ProLockedSection } from "@/components/plans/plan-gate";
import { SafeTransactions } from "./safe-transactions";

function AddressLink({ address, locale }: { address: string; locale: Locale }) {
  return (
    <Link
      href={localePath(locale, `/address/${address}`)}
      prefetch={false}
      className="technical text-primary hover:underline"
      dir="ltr"
      title={address}
    >
      {shortenId(address)}
    </Link>
  );
}

/**
 * Address page (F-166): for each chain where the address is a contract, whether it is a Safe multisig, and if so its
 * signers, how many must agree, version, nonce, modules, guard and fallback handler, read from the contract.
 */
export async function SafeCards({
  address,
  lookups,
  locale,
  transactions = false,
}: {
  address: string;
  lookups: readonly AddressLookup[];
  locale: Locale;
  /** The plan shows the Safe's pending and past transactions (Pro, plan of 2026-12-05). */
  transactions?: boolean;
}) {
  const contracts = lookups.filter((l) => l.kind === "contract");
  if (contracts.length === 0) return null;
  const found = (await Promise.all(contracts.map((l) => cachedSafe(l.chain, address).catch(() => null)))).filter(
    (s): s is SafeInfo => s !== null,
  );
  if (found.length === 0) return null;
  return <SafeList safes={found} locale={locale} transactions={transactions} />;
}

async function SafeList({ safes, locale, transactions }: { safes: SafeInfo[]; locale: Locale; transactions: boolean }) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`entity.safe.${key}` as "entity.safe.title", values);
  return (
    <>
      {safes.map((s) => (
        <section
          key={s.chain}
          aria-labelledby={`safe-${s.chain}`}
          data-testid="safe-multisig"
          className="rounded-2xl border bg-card p-4 sm:p-5"
        >
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="size-[18px] text-primary" aria-hidden="true" />
            <h2 id={`safe-${s.chain}`} className="font-sans text-base font-semibold">
              {k("title", { chain: t(`chains.${s.chain}` as "chains.bsc") })}
            </h2>
            <span
              title={t("entity.tokenSecurity.class.verifiedTip")}
              className="ms-auto shrink-0 rounded-full border border-low/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-low"
            >
              {t("entity.tokenSecurity.class.verified")}
            </span>
          </div>
          <p className="text-sm font-semibold" data-testid="safe-threshold">
            {k("threshold", { threshold: s.threshold, owners: s.owners.length })}
          </p>
          {s.threshold === 1 && s.owners.length > 0 && <p className="mt-1 text-sm text-high">{k("oneSigner")}</p>}
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border bg-background px-3 py-2.5 text-sm">
            <dt className="text-muted-foreground">{k("version")}</dt>
            <dd className="text-end tabular-nums technical" dir="ltr">
              {s.version}
            </dd>
            <dt className="text-muted-foreground">{k("nonce")}</dt>
            <dd className="text-end tabular-nums">{k("nonceValue", { nonce: s.nonce })}</dd>
            <dt className="text-muted-foreground">{k("guard")}</dt>
            <dd className="text-end text-xs">
              {s.guard ? <AddressLink address={s.guard} locale={locale} /> : k("none")}
            </dd>
            <dt className="text-muted-foreground">{k("fallback")}</dt>
            <dd className="text-end text-xs">
              {s.fallbackHandler ? <AddressLink address={s.fallbackHandler} locale={locale} /> : k("none")}
            </dd>
          </dl>
          <div className="mt-3 text-sm">
            <p className="font-semibold">{k("owners", { count: s.owners.length })}</p>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs" data-testid="safe-owners">
              {s.owners.map((o) => (
                <li key={o}>
                  <AddressLink address={o} locale={locale} />
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-3 text-sm" data-testid="safe-modules">
            <p className="font-semibold">{k("modules", { count: s.modules.length })}</p>
            {s.modules.length === 0 ? (
              <p className="text-xs text-muted-foreground">{k("modulesNone")}</p>
            ) : (
              <>
                <p className="text-xs text-high">{k("modulesWarning")}</p>
                <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {s.modules.map((m) => (
                    <li key={m}>
                      <AddressLink address={m} locale={locale} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {s.modulesMore && <p className="mt-1 text-xs text-muted-foreground">{k("modulesMore")}</p>}
          </div>
          {safeServiceSupports(s.chain) &&
            (transactions ? (
              <Suspense fallback={<p className="mt-3 text-xs text-muted-foreground">{k("tx.loading")}</p>}>
                <SafeTransactions chain={s.chain} address={s.address} nonce={s.nonce} locale={locale} />
              </Suspense>
            ) : (
              <ProLockedSection
                locale={locale}
                id={`safe-tx-${s.chain}`}
                heading={k("tx.title")}
                text={k("tx.lockText")}
                rows={3}
                className="mt-3"
              />
            ))}
          <p className="mt-3 text-xs text-muted-foreground">{k("how")}</p>
        </section>
      ))}
    </>
  );
}
