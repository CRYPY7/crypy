"use client";

import { ArrowRight, Check, Clock } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

/** Products the price cards can pre-select in the checkout below (`crypy:pro-product`). */
export type ChoosableProduct = "pro-month" | "pro-year" | "scan-credits";
export const PRO_PRODUCT_EVENT = "crypy:pro-product";

export function chooseProduct(product: ChoosableProduct) {
  window.dispatchEvent(new CustomEvent<ChoosableProduct>(PRO_PRODUCT_EVENT, { detail: product }));
  document.getElementById("buy")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export interface PlanCardStrings {
  billing: string;
  monthly: string;
  yearly: string;
  save: string;
  freeName: string;
  freePrice: string;
  freePeriod: string;
  freeText: string;
  freeFeatures: string[];
  freeCta: string;
  proName: string;
  proBadge: string;
  proMonthPrice: string;
  proYearPrice: string;
  perMonth: string;
  perYear: string;
  yearlyEquivalent: string;
  monthlyNote: string;
  proText: string;
  proFeatures: string[];
  proSoonFeature: string;
  soon: string;
  proCta: string;
}

/** The Free and Pro price cards with a Monthly / Yearly switch (the yearly price is the default). */
export function PlanCards({ s, freeHref }: { s: PlanCardStrings; freeHref: string }) {
  const [yearly, setYearly] = useState(true);
  const feature = (text: string) => (
    <li key={text} className="flex items-start gap-2">
      <Check className="mt-0.5 size-4 shrink-0 text-low" aria-hidden="true" />
      <span>{text}</span>
    </li>
  );

  return (
    <div>
      <div className="flex justify-center">
        <div
          role="group"
          aria-label={s.billing}
          className="inline-flex items-center gap-1 rounded-full border bg-card p-1"
        >
          {[false, true].map((y) => (
            <button
              key={String(y)}
              type="button"
              aria-pressed={yearly === y}
              onClick={() => setYearly(y)}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium",
                yearly === y ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {y ? s.yearly : s.monthly}
              {y && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-semibold",
                    yearly ? "bg-background text-foreground" : "bg-low/15 text-low",
                  )}
                >
                  {s.save}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-6 grid max-w-4xl gap-5 md:grid-cols-2">
        <article className="flex flex-col rounded-2xl border bg-card p-6">
          <h3 className="text-lg font-semibold">{s.freeName}</h3>
          <p className="mt-3 flex items-baseline gap-1.5">
            <span className="text-4xl font-bold">{s.freePrice}</span>
            <span className="text-muted-foreground">{s.freePeriod}</span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">{s.freeText}</p>
          <ul className="mt-5 flex flex-1 flex-col gap-2.5 text-sm">{s.freeFeatures.map(feature)}</ul>
          <a href={freeHref} className={cn(buttonVariants({ variant: "outline", size: "xl" }), "mt-6 w-full")}>
            {s.freeCta}
          </a>
        </article>

        <article
          className="relative flex flex-col rounded-2xl border-2 border-primary bg-card p-6 shadow-lg shadow-primary/10"
          data-testid="pro-card"
        >
          <span className="absolute -top-3 start-6 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
            {s.proBadge}
          </span>
          <h3 className="text-lg font-semibold">{s.proName}</h3>
          <p className="mt-3 flex items-baseline gap-1.5">
            <span className="text-4xl font-bold">{yearly ? s.proYearPrice : s.proMonthPrice}</span>
            <span className="text-muted-foreground">{yearly ? s.perYear : s.perMonth}</span>
          </p>
          <p className="mt-1 text-sm text-low">{yearly ? s.yearlyEquivalent : s.monthlyNote}</p>
          <p className="mt-2 text-sm text-muted-foreground">{s.proText}</p>
          <ul className="mt-5 flex flex-1 flex-col gap-2.5 text-sm">
            {s.proFeatures.map(feature)}
            <li className="flex items-start gap-2 text-muted-foreground">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                {s.proSoonFeature}{" "}
                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold">{s.soon}</span>
              </span>
            </li>
          </ul>
          <button
            type="button"
            onClick={() => chooseProduct(yearly ? "pro-year" : "pro-month")}
            className={cn(buttonVariants({ size: "xl" }), "mt-6 w-full")}
          >
            {s.proCta}
            <ArrowRight aria-hidden="true" className="rtl:rotate-180" />
          </button>
        </article>
      </div>
    </div>
  );
}

/** A plain button that pre-selects a product in the checkout and scrolls to it. */
export function ChooseProductButton({
  product,
  className,
  children,
}: {
  product: ChoosableProduct;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={() => chooseProduct(product)} className={className}>
      {children}
    </button>
  );
}
