"use client";
// From 21st.dev: shadcnspace/cta-01 (copy + link changed).
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function CTA() {
  return (
    <section>
      <div className="py-8 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-16">
          <div className="relative isolate flex min-h-96 items-center justify-center overflow-hidden rounded-3xl border border-border px-6 before:absolute before:top-24 before:-z-10 before:h-4/5 before:w-full before:rounded-full before:bg-linear-to-r before:from-violet-500/15 before:from-30% before:via-transparent before:via-55% before:to-cyan-400/15 before:to-70% before:blur-3xl">
            <motion.div initial={{ y: "5%", opacity: 0 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true }} transition={{ duration: 0.8 }} className="mx-auto flex flex-col items-center gap-6">
              <div className="flex flex-col items-center gap-3 text-center">
                <h2 className="text-3xl font-medium md:text-5xl">See your home before you build it</h2>
                <p className="mx-auto max-w-2xl text-muted-foreground">Start with the sample 3BHK or your own plan. No sign-up needed to try.</p>
              </div>
              <Button asChild className="group relative h-12 w-fit overflow-hidden rounded-full p-1 pe-14 ps-6 text-sm font-medium transition-all duration-500 hover:pe-6 hover:ps-14">
                <Link href="/studio">
                  <span className="relative z-10 transition-all duration-500">Open the Studio</span>
                  <span className="absolute right-1 flex size-10 items-center justify-center rounded-full bg-background text-foreground transition-all duration-500 group-hover:right-[calc(100%-44px)] group-hover:rotate-45"><ArrowUpRight size={16} /></span>
                </Link>
              </Button>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
