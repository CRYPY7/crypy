import { BadgeCheck, Lock, ShieldCheck } from "lucide-react";
import { LOCK_AUDIT_REPORT_URL } from "@/config/token-creator";
import type { LockChipStrings } from "./strings";

/**
 * The trust chips of the approved lock designs. "Audited contract" appears only once a real audit report link is
 * configured (LOCK_AUDIT_REPORT_URL), and then links to it.
 */
export function LockChips({ strings: s }: { strings: LockChipStrings }) {
  const chip =
    "inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium";
  return (
    <ul className="flex flex-wrap gap-2">
      {LOCK_AUDIT_REPORT_URL && (
        <li>
          <a href={LOCK_AUDIT_REPORT_URL} target="_blank" rel="noopener noreferrer" className={chip}>
            <BadgeCheck aria-hidden="true" className="size-4 text-low" />
            {s.audited}
          </a>
        </li>
      )}
      <li className={chip}>
        <ShieldCheck aria-hidden="true" className="size-4 text-low" />
        {s.nonCustodial}
      </li>
      <li className={chip}>
        <Lock aria-hidden="true" className="size-4 text-low" />
        {s.noEarlyUnlock}
      </li>
    </ul>
  );
}
