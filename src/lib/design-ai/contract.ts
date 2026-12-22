// Types for the design layer's answers. The schemas, vocabularies, models and system instruction live in one
// shared file that the Supabase function also reads.
export * from "../../../supabase/functions/ng-design-ai/contract";
import type { Placement, Status, Task } from "../../../supabase/functions/ng-design-ai/contract";

export type PaletteItem = { id: string; role: string; name?: string; hex: string; cat: string; finish?: string; texture?: string };
export type Recommendation = { id?: string; pri: "critical" | "high" | "medium" | "low"; topic?: string; text: string; target?: string };
export type Conflict = { id?: string; text: string; needs: "clarification" | "infeasible" | "verification" };
export type Envelope<T> = {
  schema_version: string; task: Task; project_id?: string; status: Status; result: T;
  recommendations?: Recommendation[]; conflicts?: Conflict[]; unsupported?: string[];
};

/** One room as a block of grid cells. Columns run west to east, rows north to south; c1/r1 are one past the last. */
export type CellRoom = { name: string; kind: string; c0: number; r0: number; c1: number; r1: number; why?: string };
export type LayoutResult = {
  concept: string;
  grid: { cols: number[]; rows: number[] };
  floors: { floor: number; rooms: CellRoom[] }[];
  links?: { a: string; b: string; how: "direct" | "near" | "apart"; why?: string }[];
};

export type RoomPlanItem = {
  name: string; floor: number; zone: string;
  pref_w: number; pref_d: number; min_w: number; min_d: number; max_w?: number; max_d?: number;
  near?: string[]; apart?: string[]; why: string;
};
export type PlanningResult = {
  concept: string;
  vertical: { strategy: string; core?: string; floors: { floor: number; use: string }[] };
  rooms: RoomPlanItem[];
  links?: { a: string; b: string; how: "direct" | "near" | "apart"; why?: string }[];
};

export type ObjectItem = {
  id: string; room: string; kind: string; place: Placement; wall?: string; ref?: string;
  w: number; d: number; min_w?: number; max_w?: number; c?: string; c2?: string; alt?: Placement; why?: string;
};
export type LightItem = { room: string; kind: string; n: number; k: number; lm?: number; why?: string };
export type ProductItem = { room: string; cat: string; n: number; size?: string; why?: string };
export type InteriorResult = {
  palette: PaletteItem[];
  surfaces: { s: string; c: string }[];
  objects: ObjectItem[];
  lights: LightItem[];
  products?: ProductItem[];
};

export type ElevationResult = {
  style: string;
  palette: PaletteItem[];
  surfaces: { s: string; c: string; why?: string }[];
  frames?: { o: string; c: string }[];
  lighting?: { kind: string; k: number; target: string }[];
  /** The front in an architect's words, shown to the client. */
  language?: string;
  /** The moves that make the front: see FacadeElement in lib/facade.ts. */
  elements?: Record<string, unknown>[];
};

export type RepairResult = { objects?: ObjectItem[]; rooms?: RoomPlanItem[]; note?: string };
export type BriefReview = {summary:string; questions:string[]; suggestions:string[]; evidence:string[]};
export type ResultOf<T extends Task> = T extends "house_concept" ? unknown : T extends "refine_brief" ? BriefReview : T extends "layout" ? LayoutResult : T extends "planning" ? PlanningResult : T extends "interior" ? InteriorResult : T extends "elevation" ? ElevationResult : RepairResult;
