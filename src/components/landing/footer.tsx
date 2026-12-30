// From 21st.dev: shadcnspace/footer-02 (newsletter swapped for product links).
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Logo } from "@/components/logo";

const links = [
  { label: "Make furniture", href: "/create" }, { label: "My designs", href: "/designs" }, { label: "Studio", href: "/studio" }, { label: "My projects", href: "/projects" }, { label: "Pricing", href: "/#pricing" }, { label: "How it works", href: "/#how" },
  { label: "Sign in", href: "/login" }, { label: "EzyYourLife", href: "https://ezyourlife.com" }, { label: "Features", href: "/#features" }, { label: "Contact", href: "https://ezyourlife.com" },
];

export default function Footer() {
  return (
    <footer className="bg-background">
      <div className="mx-auto max-w-7xl px-4 py-12 md:px-6 md:py-20 lg:px-8">
        <div className="flex flex-col gap-14">
          <Separator />
          <div className="grid grid-cols-12 gap-6">
            <div className="col-span-12 md:col-span-7">
              <h2 className="mb-6 text-3xl font-medium text-foreground sm:text-5xl">Design it by voice. Build it with confidence.</h2>
              <Button asChild className="h-auto rounded-full bg-accent px-6 py-3.5 hover:bg-accent/80"><Link href="/studio">Start designing</Link></Button>
            </div>
            <div className="md:col-span-1" />
            {[links.slice(0, 5), links.slice(5)].map((col, i) => (
              <div key={i} className="col-span-6 md:col-span-2">
                <div className="flex flex-col gap-4">
                  {col.map((l) => <Link key={l.label} href={l.href} className="block text-base text-muted-foreground hover:text-primary">{l.label}</Link>)}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-6">
            <Separator />
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-sm text-muted-foreground"><Logo className="size-5" /> Arqzen, part of EzyYourLife</span>
              <p className="text-sm text-muted-foreground">© 2026 EzyYourLife</p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
