"use client";

import { Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { usePlan } from "@/lib/plans/use-plan";
import { useTimeLeft } from "@/lib/plans/use-time-left";
import { WALLET_FLAG_KEY } from "@/wallets/types";

export interface ProBannerStrings {
  /** {days}, {date} */
  endsIn: string;
  /** {date} */
  endsSoon: string;
  renew: string;
  dismiss: string;
}

const DISMISS_KEY = "crypy.proBanner";

/**
 * A line above the page in the last 7 days of Pro (Pro never renews by itself). Only for people who have used a
 * wallet on this device, so other visitors never ask the server for their plan. Dismissed per stage and end date.
 */
export function ProEndingBanner({ s, locale }: { s: ProBannerStrings; locale: string }) {
  const [walletUser, setWalletUser] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after the first render (localStorage)
      setWalletUser(localStorage.getItem(WALLET_FLAG_KEY) !== null);
    } catch {
      // Storage blocked: no banner.
    }
  }, []);
  return walletUser ? <Banner s={s} locale={locale} /> : null;
}

function Banner({ s, locale }: { s: ProBannerStrings; locale: string }) {
  const plan = usePlan();
  const left = useTimeLeft(plan.tier === "pro" ? plan.planUntil : null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after the first render (localStorage)
      setDismissed(localStorage.getItem(DISMISS_KEY));
    } catch {
      // Storage blocked: the banner can't be hidden for long.
    }
  }, []);
  if (plan.tier !== "pro" || !plan.planUntil || !left || left.days >= 7) return null;
  const key = `${left.days < 1 ? 1 : 7}:${plan.planUntil.slice(0, 10)}`;
  if (dismissed === key) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(plan.planUntil));
  const text =
    left.days < 1
      ? s.endsSoon.replace("{date}", date)
      : s.endsIn.replace("{days}", String(left.days + 1)).replace("{date}", date);
  return (
    <div role="status" className="border-b border-primary/30 bg-primary/10" data-testid="pro-ending">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 text-sm sm:px-6">
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="flex-1">{text}</p>
        <a href={`/${locale}/pro#buy`} className="font-semibold whitespace-nowrap text-primary underline">
          {s.renew}
        </a>
        <button
          type="button"
          aria-label={s.dismiss}
          onClick={() => {
            setDismissed(key);
            try {
              localStorage.setItem(DISMISS_KEY, key);
            } catch {
              // Hidden for this page view only.
            }
          }}
          className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
