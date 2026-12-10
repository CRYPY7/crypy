"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { markBrowser } from "@/lib/browser-marker";

/**
 * Shown instead of a result on a browser's very first page: sets the browser marker and asks for the page again, which
 * takes a moment once. A program that never runs scripts stops here, so it costs no blockchain lookups.
 */
export function BrowserCheck({ children, blocked }: { children: ReactNode; blocked: ReactNode }) {
  const router = useRouter();
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (markBrowser()) router.refresh();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- whether cookies work is known only in the browser
    else setRefused(true);
  }, [router]);
  return refused ? blocked : children;
}
