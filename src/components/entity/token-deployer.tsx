import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Hammer } from "lucide-react";
import type { Locale } from "@/i18n/locales";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { cachedDeployer } from "@/server/services/lookups";

const K = "entity.tokenSecurity.deployer";
const OTHERS_READ = 100;
/** A heuristic note under this age: many scam tokens live only days. */
const NEW_TOKEN_DAYS = 7;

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
 * Token page, Security tab (F-069): when and by whom the token was created, through which factory, and other
 * contracts the same wallet created. Read on-chain; anything not found is said plainly.
 */
export async function DeployerCard({
  chainKey,
  address,
  locale,
}: {
  chainKey: string;
  address: string;
  locale: Locale;
}) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.tokenSecurity.deployer.title", values);
  const info = await cachedDeployer(chainKey, address).catch(() => undefined);
  if (info === null) return null;
  const date = (seconds: number | null) =>
    seconds === null
      ? k("dateUnknown")
      : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(seconds * 1000));

  // Age when it was read (the reading's own time keeps the page cacheable).
  const age =
    info?.status === "found" && info.time !== null
      ? Math.max(0, Math.floor((info.checkedAt / 1000 - info.time) / 86_400))
      : null;

  return (
    <section
      aria-labelledby="sec-deployer"
      data-testid="token-deployer"
      data-status={info?.status ?? "error"}
      className="rounded-2xl border bg-card p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center gap-2">
        <Hammer className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="sec-deployer" className="font-sans text-base font-semibold">
          {k("title")}
        </h2>
        <span
          title={t("entity.tokenSecurity.class.verifiedTip")}
          className="ms-auto shrink-0 rounded-full border border-low/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-low"
        >
          {t("entity.tokenSecurity.class.verified")}
        </span>
      </div>
      {!info ? (
        <p className="text-sm text-muted-foreground">{k("unavailable")}</p>
      ) : info.status === "no-archive" ? (
        <p className="text-sm text-muted-foreground">{k("noArchive")}</p>
      ) : info.status === "not-contract" ? (
        <p className="text-sm text-muted-foreground">{k("notContract")}</p>
      ) : (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border bg-background px-3 py-2.5 text-sm">
            <dt className="text-muted-foreground">{k("created")}</dt>
            <dd className="text-end tabular-nums">
              {date(info.time)} · {k("block", { block: info.block ?? 0 })}
              {age !== null && (
                <span className="block text-xs text-muted-foreground" data-testid="deployer-age">
                  {k("age", { days: age })}
                </span>
              )}
            </dd>
            {info.creator && (
              <>
                <dt className="text-muted-foreground">{k("creator")}</dt>
                <dd className="text-end text-xs" data-testid="deployer-creator">
                  <AddressLink address={info.creator} locale={locale} />
                </dd>
              </>
            )}
            {info.factory && (
              <>
                <dt className="text-muted-foreground">{k("factory")}</dt>
                <dd className="text-end text-xs">
                  <AddressLink address={info.factory} locale={locale} />
                </dd>
              </>
            )}
            {info.tx && (
              <>
                <dt className="text-muted-foreground">{k("tx")}</dt>
                <dd className="text-end text-xs">
                  <Link
                    href={localePath(locale, `/tx/${info.tx}?chain=${info.chain}`)}
                    prefetch={false}
                    className="technical text-primary hover:underline"
                    dir="ltr"
                  >
                    {shortenId(info.tx)}
                  </Link>
                </dd>
              </>
            )}
          </dl>
          {age !== null && age < NEW_TOKEN_DAYS && (
            <p className="mt-2 text-sm text-medium" data-testid="deployer-new">
              {k("young", { days: NEW_TOKEN_DAYS })}
            </p>
          )}
          {!info.creator && (
            <p className="mt-2 text-sm text-muted-foreground">{k("creatorUnknown", { block: info.block ?? 0 })}</p>
          )}
          {info.creator && (
            <div className="mt-3 text-sm">
              <p className="font-semibold">{k("others")}</p>
              {info.others === null ? (
                <p className="text-xs text-muted-foreground">{k("othersUnavailable")}</p>
              ) : info.others.length === 0 ? (
                <p className="text-xs text-muted-foreground">{k("othersNone", { count: OTHERS_READ })}</p>
              ) : (
                <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs" data-testid="deployer-others">
                  {info.others.map((o) => (
                    <li key={o.address}>
                      <AddressLink address={o.address} locale={locale} />
                    </li>
                  ))}
                </ul>
              )}
              {info.othersMore && (
                <p className="mt-1 text-xs text-muted-foreground">{k("othersMore", { count: OTHERS_READ })}</p>
              )}
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{k("how")}</p>
        </>
      )}
    </section>
  );
}
