// From 21st.dev: shadcnui-blocks/stats-section (figures are product facts, not marketing claims).
import { IndianRupee, Ruler, Languages } from "lucide-react";

const items = [
  { icon: IndianRupee, value: "₹0", label: "per voice command. Speech runs in your browser.", color: "text-emerald-400" },
  { icon: Ruler, value: "1 mm", label: "precision. DWGs open at true scale, sizes typed in ft-in or metres.", color: "text-accent" },
  { icon: Languages, value: "EN + हिं", label: "English, Hindi and Hinglish commands.", color: "text-primary" },
];

export default function Stats() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-20">
      <h2 className="text-balance text-center text-4xl font-medium tracking-tight">Built for precision, priced for everyone</h2>
      <p className="mt-3.5 text-center text-xl tracking-[-0.015em] text-muted-foreground sm:text-lg">If something is unclear, Nightingale asks you. It never guesses.</p>
      <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
        {items.map((it) => (
          <div key={it.value} className="rounded-xl border border-border bg-muted p-6 py-7">
            <it.icon className={`mb-8 h-10 w-10 stroke-[1.75px] ${it.color}`} />
            <span className="text-5xl font-medium tracking-[-0.01em]">{it.value}</span>
            <p className="mt-4 text-lg text-foreground/80">{it.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
