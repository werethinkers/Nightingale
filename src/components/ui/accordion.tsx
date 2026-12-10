"use client";
// Stacked sections that expand in place. Structure adapted from 21st.dev's "Separated accordion with
// icons" (boardui): one bordered card per section, an icon, a title and a one-line summary of what's
// inside, a chevron that turns as the panel eases open. Rebuilt on this project's tokens without
// react-aria. Sections start closed and only one is open at a time.
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type Ctx = { open: string | null; toggle: (id: string) => void };
const AccordionContext = React.createContext<Ctx>({ open: null, toggle: () => {} });

export function Accordion({ children, className }: { children: React.ReactNode; className?: string }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const toggle = React.useCallback((id: string) => setOpen((o) => (o === id ? null : id)), []);
  return (
    <AccordionContext.Provider value={{ open, toggle }}>
      <div className={cn("flex flex-col gap-2", className)}>{children}</div>
    </AccordionContext.Provider>
  );
}

export function AccordionItem({ id, title, description, icon: Icon, children, testId }: {
  id: string; title: React.ReactNode; description?: React.ReactNode; icon?: React.ElementType; children: React.ReactNode; testId?: string;
}) {
  const { open, toggle } = React.useContext(AccordionContext);
  const expanded = open === id;
  const panelId = `acc-${id}`;
  return (
    <div className={cn("rounded-xl border bg-background/40 transition-colors", expanded ? "border-pink-500/40" : "border-border")} data-state={expanded ? "open" : "closed"}>
      <button type="button" onClick={() => toggle(id)} aria-expanded={expanded} aria-controls={panelId} data-testid={testId}
        className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {Icon && <Icon className={cn("size-4.5 shrink-0", expanded ? "text-pink-400" : "text-muted-foreground")} aria-hidden />}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">{title}</span>
          {description && <span className="truncate text-xs text-muted-foreground">{description}</span>}
        </span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", expanded && "rotate-180 text-foreground")} />
      </button>
      <div id={panelId} role="region" inert={!expanded}
        className={cn("grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <div className={cn("px-4 pb-4 transition-[opacity,translate] duration-300 motion-reduce:transition-none", expanded ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0")}>{children}</div>
        </div>
      </div>
    </div>
  );
}
