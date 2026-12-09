import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { siteUrl } from "@/config/env";

export type Crumb = { label: string; href?: string; mono?: boolean };

/**
 * Small server-rendered trail. The last crumb is the current page. With `path` (the current page's path), the same
 * trail is also given to search engines as BreadcrumbList structured data (task 9).
 */
export function Breadcrumbs({ items, label, path }: { items: Crumb[]; label: string; path?: string }) {
  return (
    <>
      {path && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: items.map((item, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: item.label,
              item: new URL(index === items.length - 1 ? path : (item.href ?? path), siteUrl).toString(),
            })),
          }}
        />
      )}
      <nav aria-label={label} className="mb-4 text-sm text-muted-foreground">
        <ol className="flex min-w-0 flex-wrap items-center gap-1.5">
          {items.map((item, index) => {
            const last = index === items.length - 1;
            return (
              <li key={index} className="flex min-w-0 items-center gap-1.5">
                {item.href && !last ? (
                  <Link href={item.href} prefetch={false} className="hover:text-foreground">
                    {item.label}
                  </Link>
                ) : (
                  <span
                    aria-current={last ? "page" : undefined}
                    className={item.mono ? "truncate font-mono text-foreground" : "truncate text-foreground"}
                    dir={item.mono ? "ltr" : undefined}
                  >
                    {item.label}
                  </span>
                )}
                {!last && <ChevronRight className="size-3.5 shrink-0 rtl:-scale-x-100" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
