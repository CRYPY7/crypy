import { CircleCheck, ExternalLink, HardDrive, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { buttonVariants } from "@/components/ui/button-variants";
import { HARDWARE_WALLETS, walletLink } from "@/config/hardware-wallets";
import { isLocale } from "@/i18n/locales";
import { pageAlternates } from "@/lib/metadata";
import { localePath } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  if (!isLocale(locale)) return {};
  const t = await getTranslations("hardwareWallets");
  return {
    title: { absolute: t("seoTitle") },
    description: t("seoDescription"),
    ...pageAlternates(locale, "/hardware-wallets"),
  };
}

/**
 * Hardware wallets (X-30): why to use one, what to compare, five makers in alphabetical order with links to their own
 * stores (affiliate links once the owner adds them, marked and disclosed), and how to buy and set one up safely.
 * No prices, ratings or reviews; nothing here depends on a commission.
 */
export default async function HardwareWalletsPage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const wallets = [...HARDWARE_WALLETS].sort((a, b) => a.brand.localeCompare(b.brand));
  const anyAffiliate = wallets.some((w) => walletLink(w).affiliate);
  const list = (items: string[]) => (
    <ul className="mt-3 flex flex-col gap-2">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[{ label: t("nav.home"), href: localePath(locale) }, { label: t("hardwareWallets.title") }]}
        path={localePath(locale, "/hardware-wallets")}
      />
      <header className="mt-6">
        <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <HardDrive className="size-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-3xl font-bold sm:text-4xl">{t("hardwareWallets.title")}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("hardwareWallets.intro")}</p>
      </header>

      <div className="mt-10 grid gap-6 sm:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="text-lg font-semibold">{t("hardwareWallets.whyTitle")}</h2>
          {list(t.raw("hardwareWallets.why") as string[])}
        </section>
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="text-lg font-semibold">{t("hardwareWallets.chooseTitle")}</h2>
          {list(t.raw("hardwareWallets.choose") as string[])}
        </section>
      </div>

      <section className="mt-12" aria-labelledby="hw-list">
        <h2 id="hw-list" className="text-2xl font-bold">
          {t("hardwareWallets.listTitle")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("hardwareWallets.listNote")}</p>
        <ul className="mt-6 flex flex-col gap-4">
          {wallets.map((wallet) => {
            const link = walletLink(wallet);
            return (
              <li key={wallet.id} className="rounded-2xl border bg-card p-5" data-testid="hardware-wallet">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold">{wallet.brand}</h3>
                    <p className="text-sm text-muted-foreground">
                      {t("hardwareWallets.models", { models: wallet.models.join(", ") })}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <a
                      href={link.href}
                      target="_blank"
                      rel={link.affiliate ? "sponsored nofollow noopener noreferrer" : "noopener noreferrer"}
                      className={buttonVariants({ variant: "outline" })}
                    >
                      {t("hardwareWallets.visit", { brand: wallet.brand })}
                      <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                    {link.affiliate && (
                      <span className="text-xs text-muted-foreground">{t("hardwareWallets.affiliateTag")}</span>
                    )}
                  </div>
                </div>
                <p className="mt-3">{t(`hardwareWallets.descriptions.${wallet.id}`)}</p>
                <p className="mt-3 text-xs font-medium text-muted-foreground">{t("hardwareWallets.rangeTitle")}</p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {wallet.features.map((f) => (
                    <li key={f} className="rounded-full border px-2.5 py-0.5 text-xs">
                      {t(`hardwareWallets.features.${f}`)}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-muted-foreground" data-testid="affiliate-disclosure">
          {anyAffiliate ? t("hardwareWallets.disclosure") : t("hardwareWallets.noAffiliate")}
        </p>
      </section>

      <section className="mt-12 rounded-2xl border border-high/40 bg-high/8 p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldAlert className="size-5 text-high" aria-hidden="true" />
          {t("hardwareWallets.safetyTitle")}
        </h2>
        {list(t.raw("hardwareWallets.safety") as string[])}
      </section>

      <section className="mt-12">
        <h2 className="text-lg font-semibold">{t("hardwareWallets.useTitle")}</h2>
        {list(t.raw("hardwareWallets.use") as string[])}
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            prefetch={false}
            href={localePath(locale, "/tools/approval-checker")}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("hardwareWallets.approvalsLink")}
          </Link>
          <Link
            prefetch={false}
            href={localePath(locale, "/tools/signature-decoder")}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("hardwareWallets.signatureLink")}
          </Link>
        </div>
      </section>

      <p className="mt-12 text-sm text-muted-foreground">{t("hardwareWallets.notAdvice")}</p>
    </div>
  );
}
