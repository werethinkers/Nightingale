"use client";
import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** A modal box. With `fullScreen` it fills the whole window instead (laptops, iPads and phones), with the
 *  header fixed at the top and `children` given the rest of the height as a flex column, so a flow
 *  inside can keep its own Back/Continue bar at the bottom while its body scrolls. */
export function Dialog({ open, onClose, title, description, children, className, fullScreen }: { open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode; className?: string; fullScreen?: boolean }) {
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
    if (!open || !fullScreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open, fullScreen]);
  if (!open) return null;
  if (fullScreen) return (
    <div role="dialog" aria-modal="true" aria-label={title} data-testid="dialog-full"
      className={cn("fixed inset-0 z-50 flex flex-col overscroll-contain bg-card pt-[max(env(safe-area-inset-top),0.75rem)] pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:pt-6 sm:pb-6", className)}>
      <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col px-4 sm:px-8">
        <div className="flex shrink-0 items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold tracking-tight sm:text-lg">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          <button onClick={onClose} className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close"><X className="size-5" /></button>
        </div>
        <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto sm:mt-5">{children}</div>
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
