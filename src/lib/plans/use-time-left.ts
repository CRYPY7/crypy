"use client";

import { useEffect, useState } from "react";

/**
 * Hours and minutes until `iso`, updated every 30 s in the browser (null before the first tick, so the server and the
 * browser render the same text first).
 */
export function useTimeLeft(iso: string | null): { hours: number; minutes: number; days: number } | null {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!iso) return;
    const first = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [iso]);
  if (!iso || !now) return null;
  const ms = Math.max(0, new Date(iso).getTime() - now);
  const totalMinutes = Math.ceil(ms / 60_000);
  return {
    days: Math.floor(ms / 86_400_000),
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}
