"use client";

import { useEffect, useState } from "react";

/**
 * A large countdown to a moment (unix seconds), updated every minute. The server's time renders first; the browser
 * takes over after loading, so the page never shows a stale number for long.
 */
export function Countdown({
  until,
  serverNow,
  units,
  label,
}: {
  until: number;
  serverNow: number;
  units: { d: string; h: string; m: string };
  label: string;
}) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  const left = Math.max(0, until - now);
  const parts = [
    { n: Math.floor(left / 86_400), unit: units.d },
    { n: Math.floor((left % 86_400) / 3_600), unit: units.h },
    { n: Math.floor((left % 3_600) / 60), unit: units.m },
  ];
  return (
    <div role="timer" aria-label={`${label}: ${parts.map((p) => `${p.n} ${p.unit}`).join(" ")}`} className="flex gap-2">
      {parts.map((p) => (
        <span
          key={p.unit}
          aria-hidden="true"
          className="flex flex-col items-center rounded-xl border border-border bg-background px-4 py-2"
        >
          <span className="technical text-2xl font-bold tabular-nums">{p.n}</span>
          <span className="text-xs text-muted-foreground">{p.unit}</span>
        </span>
      ))}
    </div>
  );
}
