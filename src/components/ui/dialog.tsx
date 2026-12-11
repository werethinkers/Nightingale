"use client";
import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** A modal box. With `sheet` it is a panel that slides in from the right on laptops and iPads (the studio
 *  stays visible, dimmed, on the left) and up from the bottom on phones. Its header stays put and `children`
 *  get the rest of the height as a flex column, so a flow inside can keep its own Back/Continue bar at the
 *  bottom while its body scrolls.
 *  Sheet pattern: https://21st.dev/@shadcnspace/components/sheet-01 and https://21st.dev/@adit-firdaus/components/sheet */
export function Dialog({ open, onClose, title, description, children, className, sheet }: { open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode; className?: string; sheet?: boolean }) {
  // One listener per open dialog, reading the latest onClose from a ref. Re-registering on every
  // render (onClose is usually an inline arrow) let other keydown handlers that re-render the page
  // remove this listener mid-dispatch, so Escape never reached it.
  const close = React.useRef(onClose);
  React.useEffect(() => { close.current = onClose; });
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [open]);
  React.useEffect(() => {
    if (!open || !sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open, sheet]);
  if (!open) return null;
  if (sheet) return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/50 backdrop-blur-[2px] ng-fade-in sm:items-stretch" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} data-testid="dialog-sheet" onMouseDown={(e) => e.stopPropagation()}
        className={cn(
          "flex w-full flex-col overscroll-contain border-border bg-card shadow-2xl",
          // phones: a bottom sheet that leaves a strip of the studio showing at the top
          "ng-sheet-in h-[92dvh] rounded-t-2xl border-t pb-[max(env(safe-area-inset-bottom),0.75rem)]",
          // iPads and laptops: a tall panel on the right, wide enough for picture grids
          "sm:h-dvh sm:max-w-2xl sm:rounded-t-none sm:rounded-l-2xl sm:border-t-0 sm:border-l sm:pb-5 lg:max-w-3xl",
          className)}>
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden />
        <div className="flex shrink-0 items-start gap-3 border-b border-border px-4 pt-3 pb-3 sm:px-6 sm:pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold tracking-tight sm:text-lg">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          <button onClick={onClose} className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close"><X className="size-5" /></button>
        </div>
        <div className="@container flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-4 sm:px-6 sm:pt-5">{children}</div>
      </div>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}
        className={cn("relative max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl border border-border bg-card p-6 shadow-2xl", className)}>
        <button onClick={onClose} className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close"><X className="size-4" /></button>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}
