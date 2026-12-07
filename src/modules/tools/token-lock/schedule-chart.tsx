import { type LockTimes, schedulePoints } from "@/lib/token-lock/schedule";

/**
 * The unlock schedule as a small line chart (approved design "Lock — create a lock" / "Lock — lock details page").
 * Plain SVG with no state (colours from CSS variables, so it adds no CSS), so both the create form (browser) and the lock page (server) can draw it.
 */
export function ScheduleChart({
  times,
  from,
  today,
  label,
  dates,
  scale,
  todayLabel,
}: {
  times: LockTimes;
  /** Where the time axis starts (seconds): today on the form, the lock's creation on the lock page. */
  from: number;
  /** Draws the "Today" marker at this time (seconds). */
  today?: number;
  /** Text alternative for the chart. */
  label: string;
  /** Formatted axis dates: the axis start, the unlock start and the full unlock. */
  dates: { from: string; start: string; end: string };
  /** Locale-formatted "100%" and "0%" for the vertical axis. */
  scale: { full: string; none: string };
  todayLabel?: string;
}) {
  const W = 600;
  const H = 160;
  const left = 44;
  const right = 580;
  const top = 24;
  const bottom = 124;
  const x = (f: number) => left + f * (right - left);
  const y = (f: number) => bottom - f * (bottom - top);
  const points = schedulePoints(times, from);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join(" ");
  const startX = x(points[1]!.x);
  const area = `M${startX.toFixed(1)} ${bottom} ${points
    .slice(1)
    .map((p) => `L${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`)
    .join(" ")} V${bottom} Z`;
  const span = Math.max(1, times.end - from);
  const todayX = today === undefined ? null : x(Math.min(1, Math.max(0, (today - from) / span)));
  const gradual = times.start !== times.end;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} className="text-primary">
      <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="var(--border-strong)" />
      <line x1={left} y1={top} x2={right} y2={top} stroke="var(--border)" strokeDasharray="3 4" />
      <path d={area} fill="currentColor" fillOpacity={0.12} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={2.5} />
      <circle cx={startX} cy={gradual ? y(points[1]!.y) : top} r={4} fill="currentColor" />
      <circle cx={right} cy={top} r={4} fill="currentColor" />
      {todayX !== null && (
        <>
          <line x1={todayX} y1={top - 8} x2={todayX} y2={bottom} stroke="var(--low)" strokeDasharray="4 4" />
          {todayLabel && (
            <text x={todayX + 6} y={top - 8} fill="var(--low)" fontSize={11} fontWeight={600}>
              {todayLabel}
            </text>
          )}
        </>
      )}
      <g fill="var(--muted-foreground)" fontSize={11}>
        <text x={left} y={bottom + 22}>
          {dates.from}
        </text>
        {gradual && startX - left > 70 && right - startX > 70 && (
          <text x={startX} y={bottom + 22} textAnchor="middle">
            {dates.start}
          </text>
        )}
        <text x={right} y={bottom + 22} textAnchor="end">
          {dates.end}
        </text>
        <text x={left - 6} y={top + 4} textAnchor="end">
          {scale.full}
        </text>
        <text x={left - 6} y={bottom + 4} textAnchor="end">
          {scale.none}
        </text>
      </g>
    </svg>
  );
}
