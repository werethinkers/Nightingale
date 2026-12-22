import type { Requirements } from "./requirements";
import { MM_PER_FT } from "./units";

export const PLOT_PRESETS = [[20,40],[30,40],[30,50],[40,60],[50,80]] as const;
export const BUDGET_PRESETS = [[20,50],[50,75],[75,100],[100,150],[150,300]] as const;

/** Repeat taps on suggested values are still intentional client answers. */
export function confirmFields(r: Requirements, ...keys: (keyof Requirements)[]): Requirements {
  const touched = [...new Set([...r.touched, ...keys])];
  return touched.length === r.touched.length ? r : {...r, touched};
}

export function applyPlotPreset(r: Requirements, width: number, depth: number): Requirements {
  return confirmFields({...r, plotW:Math.round(width*MM_PER_FT),plotD:Math.round(depth*MM_PER_FT)}, "plotW", "plotD");
}

/** Don't leave a conflicting target from the old budget range. */
export function applyBudgetRange(r: Requirements, lo: number, hi: number): Requirements {
  const target = r.budgetTarget;
  return confirmFields({...r,budget:[lo,hi],budgetTarget:target!=null && target>=lo && target<=hi?target:null},"budget");
}
