import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Check, ExternalLink, Lock, LockOpen } from "lucide-react";
import { EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { lockFor } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { shortenId } from "@/lib/format/amount";
import { localePath, toolPath } from "@/lib/routes";
import { LockManage } from "@/modules/tools/token-lock/lock-manage";
import {
  fillText,
  lockDate,
  nowSeconds,
  percentScale,
  sharePercent,
  todayUtc,
  tokenAmount,
} from "@/modules/tools/token-lock/format";
import { ScheduleChart } from "@/modules/tools/token-lock/schedule-chart";
import { Countdown } from "@/modules/tools/token-lock/countdown";
import { ShareButton } from "@/modules/tools/token-creator/next-steps";
import { transparencyFacts } from "@/server/token-creator/transparency";
import { HelpProvider, InfoTip } from "@/modules/tools/token-creator/info-tip";
import type { LockCreateStrings, LockManageStrings, LockViewStrings } from "@/modules/tools/token-lock/strings";
import { PageAccessNotice } from "@/components/entity/page-access-notice";
import { pageAccess } from "@/server/page-guard";
import { tcChain, tcChainName } from "@/server/token-creator/networks";
import { LOCK_LIST_LIMIT, type LockState, lockState, locksOfToken } from "@/server/token-lock/state";
import { type LockEventRow, lockHistory } from "@/server/token-lock/store";

type Props = PageProps<"/[locale]/token-lock/[chain]/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chain, id } = await params;
  const t = await getTranslations();
  const known = tcChain(chain);
  const network = known ? tcChainName(t as (key: string) => string, known.key) : chain;
  return {
    title: fillText(t.raw("tools.token-lock.view.metaTitle") as string, { id: id.slice(0, 20), network }),
    robots: { index: false, follow: false },
    // The lock's share card is the link's preview image on X and Telegram.
    ...(known && /^\d{1,30}$/.test(id)
      ? {
          openGraph: { images: [`/api/v1/token-lock/card?chain=${known.key}&id=${id}`] },
          twitter: {
            card: "summary_large_image" as const,
            images: [`/api/v1/token-lock/card?chain=${known.key}&id=${id}`],
          },
        }
      : {}),
  };
}

/**
 * A lock's public page (approved design "Lock — lock details page"). Everything is read from CRYPY's lock contract
 * (getLock) at request time; the history comes from the contract's events as read by the worker. The owner-only actions
 * appear only for the connected withdrawal wallet.
 */
export default function LockPage(props: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <LockContent {...props} />
      </Suspense>
    </div>
  );
}

async function LockContent({ params }: Props) {
  const [{ chain: chainKey, id }, locale] = await Promise.all([params, localeParam()]);
  if (!isLocale(locale)) notFound();
  // Test networks exist here only when the server switched them on (TOKEN_CREATOR_TESTNETS); otherwise 404.
  const chain = tcChain(chainKey);
  if (!chain || !/^\d{1,30}$/.test(id)) notFound();
  const t = await getTranslations();
  const v = t.raw("tools.token-lock.view") as LockViewStrings;
  const network = tcChainName(t as (key: string) => string, chain.key);

  const crumbs = (
    <Breadcrumbs
      label={t("nav.breadcrumb")}
      items={[
        { label: t("nav.home"), href: localePath(locale) },
        { label: t("tools.token-lock.name"), href: toolPath(locale, "token-lock") },
        { label: fillText(v.breadcrumb, { id }) },
      ]}
    />
  );
  const lockAddress = lockFor(chain.key);
  if (!lockAddress)
    return (
      <div className="flex flex-col gap-5">
        {crumbs}
        <Notice tone="info">{fillText(v.notDeployed, { network })}</Notice>
      </div>
    );

  const access = await pageAccess();
  if (access !== "ok") return <PageAccessNotice access={access} />;

  // Read first (no JSX inside try: render errors must reach the error boundary, not this catch).
  let lock: LockState | null = null;
  let failed = false;
  try {
    lock = await lockState(chain.key, id);
  } catch {
    failed = true;
  }
  if (failed || !lock)
    return (
      <div className="flex flex-col gap-5">
        {crumbs}
        <Notice tone={failed ? "warning" : "info"}>{failed ? v.error : fillText(v.notFound, { id, network })}</Notice>
      </div>
    );
  // The history, the other locks of this token and the contract's Sourcify answer are niceties: without them the
  // page still shows the lock.
  const [history, others, transparency] = await Promise.all([
    lockHistory(chain.key, lockAddress, id).catch(() => [] as LockEventRow[]),
    locksOfToken(chain.key, lock.token).catch(() => null),
    transparencyFacts(["lock"]).catch(() => null),
  ]);
  const createdTx = history.find((e) => e.kind === "created")?.txHash ?? null;
  const lockCell = transparency?.rows[0]?.cells[chain.key] ?? null;

  const now = nowSeconds();
  const today = todayUtc();
  const { meta } = lock;
  const decimals = meta.decimals;
  const symbol = meta.symbol;
  const amount = BigInt(lock.amount);
  const withdrawn = BigInt(lock.withdrawn);
  const unlocked = BigInt(lock.unlocked);
  const gradual = lock.startTime !== lock.endTime;
  const fmt = (raw: bigint | string) => tokenAmount(String(raw), decimals, locale);
  const supplyShare = sharePercent(amount, BigInt(meta.totalSupply), locale);
  const title = meta.lp ? fillText(v.lpTitle, { pair: `${meta.lp.symbol0}/${meta.lp.symbol1}` }) : meta.name || symbol;
  // Unlock progress, as shares of the locked amount (withdrawn ≤ unlocked ≤ amount).
  const part = (raw: bigint) => (amount > 0n ? Number((raw * 10_000n) / amount) / 100 : 0);
  const bars = [
    {
      key: "withdrawn",
      width: part(withdrawn),
      className: "bg-muted-foreground/40",
      label: v.progress.withdrawn,
      raw: withdrawn,
    },
    {
      key: "available",
      width: part(unlocked - withdrawn),
      className: "bg-primary",
      label: v.progress.available,
      raw: unlocked - withdrawn,
    },
    {
      key: "locked",
      width: part(amount - unlocked),
      className: "bg-low",
      label: v.progress.locked,
      raw: amount - unlocked,
    },
  ];
  const otherLocks = others ? others.locks.filter((l) => l.id !== lock.id) : [];
  const explorerName = chain.explorer.name;
  const explorer = chain.explorer.url;
  // Test network tokens have no CRYPY token page: link to the explorer instead.
  const tokenHref = chain.testnet
    ? `${explorer}/token/${lock.token}`
    : localePath(locale, `/token/${chain.key}/${lock.token}`);

  const remaining = (until: number) => {
    const seconds = until - now;
    if (seconds >= 2 * 86_400) return fillText(v.countdown.days, { n: Math.floor(seconds / 86_400) });
    if (seconds >= 3_600) return fillText(v.countdown.hours, { n: Math.floor(seconds / 3_600) });
    return v.countdown.lessThanHour;
  };
  const countdown =
    now < lock.startTime
      ? {
          label: gradual ? v.countdown.startsIn : v.countdown.unlocksIn,
          value: remaining(lock.startTime),
          date: lock.startTime,
        }
      : now < lock.endTime
        ? { label: v.countdown.fullyIn, value: remaining(lock.endTime), date: lock.endTime }
        : { label: v.countdown.done, value: lockDate(lock.endTime, locale), date: null };
  const statusTone =
    lock.status === "locked"
      ? "bg-low/10 text-low"
      : lock.status === "closed"
        ? "bg-muted"
        : "bg-primary/12 text-primary";

  return (
    <div className="flex flex-col gap-6">
      {crumbs}
      {chain.testnet && (
        <Notice tone="warning" title={t("tools.token-creator.testnets.badge")}>
          {t("tools.token-creator.testnets.notice")}
        </Notice>
      )}

      <HelpProvider
        strings={{
          moreInfo: t.raw("tools.token-lock.create.help.moreInfo") as string,
          example: t("tools.token-creator.help.example"),
          learnMore: t("tools.token-creator.help.learnMore"),
          guide: localePath(locale, "/token-creator/guide"),
        }}
      >
        {/* Hero */}
        <section className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-start gap-5">
            <span
              aria-hidden="true"
              className={`flex size-14 shrink-0 items-center justify-center rounded-2xl ${lock.status === "locked" ? "bg-low/10 text-low" : "bg-primary/12 text-primary"}`}
            >
              {lock.status === "locked" ? <Lock className="size-7" /> : <LockOpen className="size-7" />}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold sm:text-3xl">
                  <bdi>{title}</bdi>
                </h1>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusTone}`}>
                  {v.status[lock.status]}
                </span>
                <InfoTip id="tl-status" label={v.status[lock.status]} text={v.help.status} learn="lock" />
              </div>
              <p className="text-sm text-muted-foreground">
                {fillText(v.lockNumber, { id: lock.id, network })} · {gradual ? v.gradualBadge : v.onceBadge}
                {meta.lp ? ` · ${v.lpBadge}` : ""}
              </p>
              <p className="text-3xl font-bold">
                <span className="technical">{fmt(amount)}</span> <bdi className="text-muted-foreground">{symbol}</bdi>
              </p>
              <p className="text-sm text-muted-foreground">
                {supplyShare
                  ? `${fillText(meta.lp ? v.lpSupplyShare : v.supplyShare, { percent: supplyShare })} · `
                  : ""}
                <Link href={tokenHref} prefetch={false} className="font-medium text-primary hover:underline">
                  {v.openToken}
                </Link>
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">{countdown.label}</p>
              {countdown.date !== null ? (
                <>
                  <Countdown until={countdown.date} serverNow={now} units={v.units} label={countdown.label} />
                  <p className="text-sm text-muted-foreground">{lockDate(countdown.date, locale)}</p>
                </>
              ) : (
                <p className="text-2xl font-bold">{countdown.value}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <ShareButton label={v.share} copiedLabel={v.copied} />
            <a
              href={`${explorer}/address/${lockAddress}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <ExternalLink aria-hidden="true" className="size-4" />
              {fillText(v.viewOnExplorer, { explorer: explorerName })}
            </a>
          </div>
        </section>

        {/* Tiles */}
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: v.tiles.locked, value: `${fmt(amount - unlocked)} ${symbol}` },
            { label: v.tiles.unlocked, value: `${fmt(unlocked)} ${symbol}` },
            { label: v.tiles.withdrawn, value: `${fmt(withdrawn)} ${symbol}` },
            { label: v.tiles.fullyUnlocked, value: lockDate(lock.endTime, locale) },
          ].map((tile) => (
            <div key={tile.label} className="rounded-2xl border border-border bg-card p-5">
              <dt className="text-sm text-muted-foreground">{tile.label}</dt>
              <dd className="technical mt-1 text-lg font-semibold">{tile.value}</dd>
            </div>
          ))}
        </dl>

        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="flex min-w-0 flex-col gap-6">
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">
                {v.scheduleTitle}
                <InfoTip id="tl-schedule" label={v.scheduleTitle} text={v.help.schedule} learn="lock" />
              </h2>
              <ScheduleChart
                times={{ start: lock.startTime, end: lock.endTime }}
                from={Math.min(lock.createdAt, lock.startTime)}
                today={now}
                todayLabel={t("tools.token-lock.create.schedule.today")}
                label={v.scheduleTitle}
                scale={percentScale(locale)}
                dates={{
                  from: lockDate(Math.min(lock.createdAt, lock.startTime), locale),
                  start: lockDate(lock.startTime, locale),
                  end: lockDate(lock.endTime, locale),
                }}
              />
              <div className="mt-2 flex flex-col gap-2">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-medium">{v.progress.title}</span>
                  <span className="text-muted-foreground">
                    {fillText(v.progress.unlocked, { percent: sharePercent(unlocked, amount, locale) || "0%" })}
                  </span>
                </div>
                <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  {bars.map((b) => (
                    <span key={b.key} className={b.className} style={{ width: `${b.width}%` }} />
                  ))}
                </div>
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {bars.map((b) => (
                    <li key={b.key} className="flex items-center gap-1.5">
                      <span aria-hidden="true" className={`size-2.5 rounded-full ${b.className}`} />
                      {b.label}
                      <span className="technical text-muted-foreground">
                        {fmt(b.raw)} {symbol}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 text-sm">
              <h2 className="mb-2 text-lg font-semibold">
                {v.detailsTitle}
                <InfoTip id="tl-details" label={v.details.owner} text={v.help.owner} learn="lock" />
              </h2>
              <dl>
                <Row label={v.details.id}>
                  <span className="technical">#{lock.id}</span>
                </Row>
                <Row label={v.details.owner}>
                  <Link
                    href={localePath(locale, `/address/${lock.owner}`)}
                    prefetch={false}
                    className="technical text-primary hover:underline"
                  >
                    {shortenId(lock.owner, 10, 8)}
                  </Link>
                </Row>
                <Row label={v.details.token}>
                  <Link href={tokenHref} prefetch={false} className="technical text-primary hover:underline">
                    {shortenId(lock.token, 10, 8)}
                  </Link>
                </Row>
                <Row label={v.details.lockContract}>
                  <a
                    href={`${explorer}/address/${lockAddress}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="technical inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    {shortenId(lockAddress, 10, 8)}
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                  </a>
                  {lockCell?.verified && (
                    <a
                      href={lockCell.sourcify}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ms-2 inline-flex items-center gap-1 text-xs font-medium text-low hover:underline"
                    >
                      <Check aria-hidden="true" className="size-3.5" />
                      {v.details.verified}
                    </a>
                  )}
                </Row>
                <Row label={v.details.network}>{network}</Row>
                <Row label={v.details.created}>{lockDate(lock.createdAt, locale)}</Row>
                {createdTx && (
                  <Row label={v.details.createdTx}>
                    <a
                      href={`${explorer}/tx/${createdTx}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="technical inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      {shortenId(createdTx, 10, 8)}
                      <ExternalLink aria-hidden="true" className="size-3.5" />
                    </a>
                  </Row>
                )}
              </dl>
            </section>

            {others && (
              <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
                <h2 className="text-lg font-semibold">{v.others.title}</h2>
                <p>
                  <span className="font-semibold">
                    {fillText(v.others.total, { amount: fmt(others.totalLocked), symbol })}
                  </span>
                  {sharePercent(BigInt(others.totalLocked), BigInt(meta.totalSupply), locale) && (
                    <span className="block text-muted-foreground">
                      {fillText(v.others.totalShare, {
                        percent: sharePercent(BigInt(others.totalLocked), BigInt(meta.totalSupply), locale),
                        count: others.total,
                      })}
                    </span>
                  )}
                </p>
                {otherLocks.length === 0 ? (
                  <p className="text-muted-foreground">{v.others.none}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b text-muted-foreground">
                          <th scope="col" className="px-3 py-2 text-start font-medium whitespace-nowrap">
                            {v.others.lock}
                          </th>
                          <th scope="col" className="px-3 py-2 text-end font-medium whitespace-nowrap">
                            {v.others.amount}
                          </th>
                          <th scope="col" className="px-3 py-2 text-start font-medium whitespace-nowrap">
                            {v.others.unlocks}
                          </th>
                          <th
                            scope="col"
                            className="hidden px-3 py-2 text-start font-medium whitespace-nowrap sm:table-cell"
                          >
                            {v.others.status}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {otherLocks.slice(0, 10).map((other) => (
                          <tr key={other.id} className="border-b last:border-b-0">
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <Link
                                href={localePath(locale, `/token-lock/${chain.key}/${other.id}`)}
                                prefetch={false}
                                className="text-primary hover:underline"
                              >
                                #{other.id}
                              </Link>
                            </td>
                            <td className="technical px-3 py-2.5 text-end whitespace-nowrap tabular-nums">
                              {fmt(other.amount)} {symbol}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {lockDate(other.endTime, locale)}
                              {/* Phones: the status sits under the date instead of in its own column. */}
                              <span className="block text-xs text-muted-foreground sm:hidden">
                                {v.status[other.status]}
                              </span>
                            </td>
                            <td className="hidden px-3 py-2.5 whitespace-nowrap sm:table-cell">
                              {v.status[other.status]}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {others.total > LOCK_LIST_LIMIT && (
                  <p className="text-xs text-muted-foreground">{fillText(v.others.more, { n: LOCK_LIST_LIMIT })}</p>
                )}
              </section>
            )}

            <section className="rounded-2xl border border-border bg-card p-5 text-sm">
              <h2 className="mb-2 text-lg font-semibold">{v.historyTitle}</h2>
              {history.length === 0 ? (
                <p className="text-muted-foreground">{v.historyEmpty}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th scope="col" className="px-3 py-2 text-start font-medium whitespace-nowrap">
                          {v.history.event}
                        </th>
                        <th scope="col" className="px-3 py-2 text-end font-medium whitespace-nowrap">
                          {v.history.amount}
                        </th>
                        <th scope="col" className="px-3 py-2 text-start font-medium whitespace-nowrap">
                          {v.history.date}
                        </th>
                        <th scope="col" className="px-3 py-2 text-start font-medium whitespace-nowrap">
                          {v.history.transaction}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((event) => (
                        <tr key={`${event.txHash}-${event.logIndex}`} className="border-b last:border-b-0">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {v.history[event.kind as "created" | "extended" | "transferred" | "withdrawn"] ??
                              event.kind}
                            {event.kind === "extended" && event.endTime !== null && (
                              <span className="block text-xs text-muted-foreground">
                                {fillText(v.history.extendedTo, { date: lockDate(event.endTime, locale) })}
                              </span>
                            )}
                            {event.kind === "transferred" && event.account && (
                              <span className="technical block text-xs text-muted-foreground">
                                {fillText(v.history.transferredTo, { wallet: shortenId(event.account, 8, 6) })}
                              </span>
                            )}
                          </td>
                          <td className="technical px-3 py-2.5 text-end whitespace-nowrap tabular-nums">
                            {event.amount ? `${fmt(event.amount)} ${symbol}` : "—"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {lockDate(Math.floor(event.at.getTime() / 1000), locale)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <a
                              href={`${explorer}/tx/${event.txHash}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="technical text-primary hover:underline"
                            >
                              {shortenId(event.txHash, 8, 6)}
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-xs text-muted-foreground">{v.historyLag}</p>
            </section>
          </div>

          <aside className="flex flex-col gap-6 lg:sticky lg:top-20">
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
              <h2 className="text-lg font-semibold">
                {v.guaranteesTitle}
                <InfoTip id="tl-guarantees" label={v.guaranteesTitle} text={v.help.verify} learn="lock" />
              </h2>
              <ul className="flex flex-col gap-2">
                {v.guarantees.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-low" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">{v.guaranteesNote}</p>
            </section>
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
              <h2 className="text-lg font-semibold">{v.proof.title}</h2>
              <p className="text-muted-foreground">{v.proof.intro}</p>
              <ul className="flex flex-col gap-2.5">
                {[
                  {
                    href: `${explorer}/address/${lockAddress}#readContract`,
                    text: fillText(v.proof.lock, { explorer: explorerName }),
                    note: fillText(v.proof.lockHow, { id: lock.id }),
                  },
                  ...(lockCell?.verified ? [{ href: lockCell.sourcify, text: v.proof.source, note: null }] : []),
                  {
                    href: `${explorer}/token/${lock.token}`,
                    text: fillText(v.proof.token, { explorer: explorerName }),
                    note: null,
                  },
                  ...(createdTx ? [{ href: `${explorer}/tx/${createdTx}`, text: v.proof.created, note: null }] : []),
                ].map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                    >
                      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                      {item.text}
                    </a>
                    {item.note && <span className="block text-xs text-muted-foreground">{item.note}</span>}
                  </li>
                ))}
              </ul>
            </section>
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">
                {v.manage.title}
                <InfoTip id="tl-manage" label={v.manage.title} text={v.help.manage} learn="lock" />
              </h2>
              <LockManage
                lock={{
                  chainId: chain.evmChainId,
                  chainName: network,
                  coin: chain.nativeSymbol,
                  id: lock.id,
                  owner: lock.owner,
                  symbol,
                  withdrawable: fmt(lock.withdrawable),
                  canWithdraw: BigInt(lock.withdrawable) > 0n,
                  closed: lock.status === "closed",
                  startTime: lock.startTime,
                  endTime: lock.endTime,
                }}
                strings={v.manage as LockManageStrings}
                errors={t.raw("tools.token-lock.create.errors") as LockCreateStrings["errors"]}
                steps={t.raw("tools.token-lock.create.status") as LockCreateStrings["status"]}
                today={today}
                dateLabels={{
                  start: t("tools.token-lock.create.schedule.start"),
                  end: t("tools.token-lock.create.schedule.end"),
                  once: t("tools.token-lock.create.schedule.unlockDate"),
                }}
              />
            </section>
          </aside>
        </div>
      </HelpProvider>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border py-2.5 first:border-t-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}
