import "server-only";
import { getTranslations } from "next-intl/server";
import { Share2 } from "lucide-react";
import { siteUrl } from "@/config/env";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

/**
 * F-237: share this check. The page link carries the card image (its preview on X and Telegram); the image itself
 * can be opened and saved. Plain links: nothing is sent anywhere until the person posts it themselves.
 */
export async function ShareBar({ path, image, text }: { path: string; image: string; text: string }) {
  const t = await getTranslations("entity.share");
  const url = new URL(path, siteUrl).toString();
  const e = encodeURIComponent;
  const link = cn(buttonVariants({ variant: "outline", size: "sm" }));
  return (
    <section aria-labelledby="share-check" className="rounded-2xl border bg-card p-4 sm:p-5" data-testid="share-bar">
      <div className="mb-2 flex items-center gap-2">
        <Share2 className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="share-check" className="font-sans text-base font-semibold">
          {t("title")}
        </h2>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          className={link}
          href={`https://x.com/intent/post?text=${e(text)}&url=${e(url)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("x")}
        </a>
        <a
          className={link}
          href={`https://t.me/share/url?url=${e(url)}&text=${e(text)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("telegram")}
        </a>
        <a className={link} href={image} target="_blank" rel="noopener" data-testid="share-image">
          {t("image")}
        </a>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t("note")}</p>
    </section>
  );
}
