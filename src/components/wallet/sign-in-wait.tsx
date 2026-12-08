"use client";

import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

/** Under a "Sign in" button while the wallet is asked: where to look, and a way out. */
export function SignInWait({
  strings,
  onCancel,
  className,
}: {
  strings: { hint: string; cancel: string } | null;
  onCancel: () => void;
  className?: string;
}) {
  if (!strings) return null;
  return (
    <div
      role="status"
      data-testid="sign-in-wait"
      className={cn("flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className)}
    >
      <span>{strings.hint}</span>
      <button type="button" onClick={onCancel} className={buttonVariants({ variant: "ghost", size: "sm" })}>
        {strings.cancel}
      </button>
    </div>
  );
}
