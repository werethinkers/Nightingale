import { cn } from "@/lib/utils";
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden="true">
      <defs>
        <linearGradient id="ng-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="hsl(254 89% 72%)" /><stop offset="1" stopColor="hsl(186 78% 48%)" /></linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#ng-g)" />
      <path d="M9 22V10l14 12V10" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
