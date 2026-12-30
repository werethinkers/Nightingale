"use client";
// From 21st.dev: diarmuradi/sticky-header-navbar (adapted to Next Link + project Button).
import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { EqualIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Logo } from "@/components/logo";

const NAV_LINKS = [
  { label: "Make furniture", href: "/create" },
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how" },
  { label: "Pricing", href: "#pricing" },
  { label: "EzyYourLife", href: "https://ezyourlife.com" },
];

export function SiteHeader() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <header className="sticky top-3 z-50 flex w-full justify-center px-4">
      <nav className="flex w-full max-w-md flex-col gap-2 rounded-2xl border border-border/70 bg-background/70 backdrop-blur-xl sm:h-14 sm:max-w-fit sm:flex-row sm:items-center sm:gap-2 sm:px-2">
        <div className="flex h-14 w-full items-center justify-between px-2 sm:w-auto sm:shrink-0 sm:px-0">
          <Link href="/" className="flex items-center gap-2 rounded-xl px-1.5" aria-label="Arqzen home">
            <Logo className="size-7" /><span className="font-semibold tracking-tight">Arqzen</span>
          </Link>
          <Button onClick={() => setIsOpen(!isOpen)} variant="ghost" className="size-10 shrink-0 rounded-xl sm:hidden" aria-label={isOpen ? "Close Menu" : "Open Menu"} aria-expanded={isOpen}>
            {isOpen ? <XIcon /> : <EqualIcon />}
          </Button>
        </div>
        <div className="hidden h-5 items-center sm:flex"><Separator orientation="vertical" className="bg-border/50" /></div>
        <div className="group hidden items-center gap-1 sm:flex">
          {NAV_LINKS.map((link) => (
            <Button key={link.href} asChild variant="ghost" className="h-9 bg-transparent text-muted-foreground shadow-none transition-colors duration-300 group-has-[a:hover]:text-muted-foreground/50 hover:bg-transparent hover:text-foreground hover:group-has-[a:hover]:text-foreground">
              <Link href={link.href}>{link.label}</Link>
            </Button>
          ))}
        </div>
        <div className="hidden h-5 items-center sm:flex"><Separator orientation="vertical" className="bg-border/50" /></div>
        <div className="hidden shrink-0 items-center gap-1 sm:flex">
          <Button asChild variant="secondary" size="lg" className="h-10 rounded-l-full rounded-r-lg px-4"><Link href="/login">Sign in</Link></Button>
          <Button asChild size="lg" className="h-10 rounded-l-lg rounded-r-full px-4"><Link href="/create">Start with a photo</Link></Button>
        </div>
        <AnimatePresence>
          {isOpen && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease: "easeInOut" }} className="flex w-full flex-col gap-2 rounded-2xl bg-popover p-2 sm:hidden">
              {NAV_LINKS.map((link) => (
                <Button key={link.href} asChild variant="ghost" className="h-11 w-full justify-start rounded-xl px-4 text-muted-foreground" onClick={() => setIsOpen(false)}>
                  <Link href={link.href}>{link.label}</Link>
                </Button>
              ))}
              <Separator className="bg-border/50" />
              <div className="grid grid-cols-2 gap-1">
                <Button asChild variant="secondary" size="lg" className="h-11 rounded-l-2xl rounded-r-lg"><Link href="/login">Sign in</Link></Button>
                <Button asChild size="lg" className="h-11 rounded-l-lg rounded-r-2xl"><Link href="/studio">Open Studio</Link></Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    </header>
  );
}
