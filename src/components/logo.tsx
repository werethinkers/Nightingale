import { cn } from "@/lib/utils";
/** The Arqzen mark: an arch ("arq") with a still circle resting in it ("zen"). */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#B4492D" />
      <path d="M6.5 25V15.5a9.5 9.5 0 0 1 19 0V25h-5v-9.5a4.5 4.5 0 0 0-9 0V25Z" fill="#FBF4E8" />
      <circle cx="16" cy="22.4" r="2.6" fill="#FBF4E8" />
    </svg>
  );
}
