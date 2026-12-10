"use client";
// Adapted from 21st.dev's "Dual Range Slider" (Spectrum UI) — https://21st.dev/@arihantcodes_1f7b8c4d/components/dual-range-slider —
// kept structurally the same (a Radix slider with one thumb per value and an optional floating label),
// restyled onto this project's own border/primary/background tokens instead of its defaults.
import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "@/lib/utils";

interface DualRangeSliderProps extends React.ComponentProps<typeof SliderPrimitive.Root> {
  labelPosition?: "top" | "bottom";
  label?: (value: number | undefined) => React.ReactNode;
}

export function DualRangeSlider({ className, label, labelPosition = "top", ...props }: DualRangeSliderProps) {
  const initialValue = Array.isArray(props.value) ? props.value : [props.min, props.max];
  return (
    <SliderPrimitive.Root className={cn("relative flex w-full touch-none select-none items-center", className)} {...props}>
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-secondary">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      {initialValue.map((value, index) => (
        <SliderPrimitive.Thumb key={index} className="relative block size-5 rounded-full border-2 border-primary bg-background shadow-md ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50">
          {label && (
            <span className={cn("absolute flex w-max -translate-x-1/2 justify-center left-1/2 text-xs font-medium text-foreground", labelPosition === "top" && "-top-7", labelPosition === "bottom" && "top-5")}>
              {label(value)}
            </span>
          )}
        </SliderPrimitive.Thumb>
      ))}
    </SliderPrimitive.Root>
  );
}
