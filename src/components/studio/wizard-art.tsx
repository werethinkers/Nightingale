// Drawn pictures for the New design question cards: small room scenes and family avatars.
// They are plain SVG so they work offline and match the app's colours. A photo can replace any
// scene by adding it to ROOM_PHOTOS (a file under /public).
import * as React from "react";
import { cn } from "@/lib/utils";

export type ArtKind =
  | "bedroom" | "living" | "drawing" | "dining" | "mandir" | "garden" | "sitout" | "parking" | "utility" | "study" | "store" | "lift" | "gym" | "bath" | "lounge"
  | "kitchen-open" | "kitchen-closed" | "kitchen-convertible" | "kitchen-dual" | "kitchen-architect"
  | "living-family" | "living-formal" | "living-double"
  | "bedroom-master" | "bedroom-parents" | "bedroom-kids" | "bedroom-guest" | "dressing";

/** Photos to use instead of the drawn scene, e.g. { bedroom: "/rooms/bedroom.jpg" }. */
export const ROOM_PHOTOS: Partial<Record<ArtKind, string>> = {
  ...Object.fromEntries(["living","drawing","dining","bedroom-master","bedroom-kids","bedroom-guest","bedroom-parents","utility","store","garden","kitchen-open","kitchen-closed","bath","mandir","study","dressing","sitout","gym"].map(k=>[k,"/rooms/"+k+".webp"])),
  bedroom:"/rooms/bedroom-master.webp","living-family":"/rooms/living.webp","living-formal":"/rooms/drawing.webp",
};

const WOOD = "#B07A4F", WOOD_D = "#7A5236", FAB = "#C9B6E4", FAB_D = "#8E73C2", WALL = "#2A2340", FLOOR = "#3B3052", LIGHT = "#F4D9A6", GREEN = "#5FA36B", GREEN_D = "#3D7A4A", STEEL = "#9AA3AE", WHITE = "#EDE9F5";

function Room({ children, window = true }: { children: React.ReactNode; window?: boolean }) {
  return (
    <>
      <rect width="160" height="100" fill={WALL} />
      <polygon points="0,72 160,72 160,100 0,100" fill={FLOOR} />
      <line x1="0" y1="72" x2="160" y2="72" stroke="#4A3D66" />
      {window && <g><rect x="104" y="14" width="40" height="34" rx="2" fill="#6F8FD0" opacity=".55" /><line x1="124" y1="14" x2="124" y2="48" stroke={WALL} strokeWidth="2" /><rect x="104" y="14" width="40" height="34" rx="2" fill="none" stroke="#8C7BB0" /></g>}
      <circle cx="40" cy="10" r="3" fill={LIGHT} /><line x1="40" y1="0" x2="40" y2="7" stroke="#8C7BB0" />
      {children}
    </>
  );
}

const Plant = ({ x, y = 72, s = 1 }: { x: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><rect x="-4" y="-8" width="8" height="8" rx="1" fill={WOOD_D} /><ellipse cx="0" cy="-14" rx="7" ry="9" fill={GREEN} /><ellipse cx="-4" cy="-18" rx="4" ry="6" fill={GREEN_D} /></g>
);
const Counter = ({ x, w, y = 56 }: { x: number; w: number; y?: number }) => (
  <g><rect x={x} y={y} width={w} height={72 - y} fill={WHITE} /><rect x={x - 1} y={y - 3} width={w + 2} height="3" fill={STEEL} />{Array.from({ length: Math.floor(w / 14) }, (_, i) => <line key={i} x1={x + 14 * (i + 1)} y1={y} x2={x + 14 * (i + 1)} y2="72" stroke="#C8C2D6" />)}</g>
);

const SCENES: Record<ArtKind, React.ReactNode> = {
  bedroom: <Room><rect x="22" y="44" width="72" height="20" rx="3" fill={FAB} /><rect x="22" y="36" width="10" height="36" rx="2" fill={WOOD_D} /><rect x="34" y="40" width="16" height="8" rx="3" fill={WHITE} /><rect x="52" y="40" width="16" height="8" rx="3" fill={WHITE} /><rect x="44" y="50" width="50" height="14" rx="2" fill={FAB_D} /><rect x="98" y="58" width="12" height="14" fill={WOOD} /><circle cx="104" cy="52" r="4" fill={LIGHT} /></Room>,
  living: <Room><rect x="18" y="50" width="70" height="16" rx="4" fill={FAB_D} /><rect x="18" y="42" width="70" height="12" rx="4" fill={FAB} /><rect x="14" y="46" width="8" height="20" rx="3" fill={FAB_D} /><rect x="84" y="46" width="8" height="20" rx="3" fill={FAB_D} /><ellipse cx="60" cy="80" rx="34" ry="5" fill="#5A4A7A" /><rect x="48" y="70" width="26" height="5" rx="1" fill={WOOD} /><Plant x={146} /></Room>,
  "living-family": <Room><rect x="14" y="48" width="56" height="18" rx="4" fill={FAB} /><rect x="96" y="40" width="44" height="26" rx="2" fill="#141024" /><rect x="98" y="42" width="40" height="22" fill="#4C6EA8" /><rect x="92" y="66" width="52" height="6" fill={WOOD} /><circle cx="30" cy="44" r="5" fill={LIGHT} opacity=".0" /></Room>,
  "living-formal": <Room><rect x="20" y="48" width="22" height="18" rx="3" fill={FAB_D} /><rect x="20" y="40" width="22" height="10" rx="3" fill={FAB} /><rect x="96" y="48" width="22" height="18" rx="3" fill={FAB_D} /><rect x="96" y="40" width="22" height="10" rx="3" fill={FAB} /><rect x="54" y="62" width="30" height="6" fill={WOOD} /><circle cx="69" cy="58" r="3" fill={LIGHT} /><rect x="58" y="16" width="22" height="16" fill="#C08A52" opacity=".6" /></Room>,
  "living-double": <Room window={false}><rect x="96" y="4" width="48" height="60" rx="2" fill="#6F8FD0" opacity=".5" /><line x1="96" y1="34" x2="144" y2="34" stroke={WALL} strokeWidth="2" /><line x1="120" y1="4" x2="120" y2="64" stroke={WALL} strokeWidth="2" /><rect x="0" y="30" width="70" height="3" fill="#8C7BB0" /><rect x="16" y="52" width="60" height="16" rx="4" fill={FAB} /><circle cx="56" cy="24" r="6" fill={LIGHT} /></Room>,
  drawing: <Room><rect x="16" y="50" width="54" height="16" rx="4" fill="#9E5B5B" /><rect x="16" y="42" width="54" height="12" rx="4" fill="#B97373" /><rect x="76" y="52" width="18" height="14" rx="3" fill="#B97373" /><rect x="40" y="20" width="30" height="18" fill="#C08A52" opacity=".7" /><rect x="42" y="22" width="26" height="14" fill="#6B5A8E" /><Plant x={148} /></Room>,
  dining: <Room><rect x="30" y="56" width="76" height="5" fill={WOOD} /><rect x="36" y="61" width="4" height="11" fill={WOOD_D} /><rect x="96" y="61" width="4" height="11" fill={WOOD_D} />{[34, 56, 78, 100].map((x) => <g key={x}><rect x={x - 4} y="44" width="8" height="12" rx="2" fill={FAB_D} /></g>)}<circle cx="68" cy="22" r="7" fill={LIGHT} /><line x1="68" y1="0" x2="68" y2="15" stroke="#8C7BB0" /></Room>,
  mandir: <Room window={false}><rect x="50" y="20" width="60" height="52" fill="#E8C27A" /><polygon points="46,22 80,4 114,22" fill="#D9A441" /><rect x="60" y="30" width="40" height="34" fill="#7A3D2B" /><circle cx="80" cy="46" r="7" fill="#F4D9A6" /><circle cx="64" cy="70" r="2" fill="#F7A23B" /><circle cx="96" cy="70" r="2" fill="#F7A23B" />{[18, 142].map((x) => <g key={x}><rect x={x - 2} y="54" width="4" height="18" fill="#D9A441" /><ellipse cx={x} cy="52" rx="3" ry="4" fill="#F7A23B" /></g>)}</Room>,
  garden: <><rect width="160" height="100" fill="#7EA8D8" opacity=".6" /><rect width="160" height="100" fill="#2A2340" opacity=".5" /><rect y="64" width="160" height="36" fill={GREEN_D} /><ellipse cx="40" cy="56" rx="20" ry="18" fill={GREEN} /><rect x="38" y="60" width="4" height="12" fill={WOOD_D} /><ellipse cx="120" cy="50" rx="24" ry="22" fill={GREEN} /><rect x="118" y="58" width="5" height="14" fill={WOOD_D} />{[70, 82, 94].map((x) => <circle key={x} cx={x} cy="70" r="3" fill="#F7A23B" />)}<circle cx="140" cy="16" r="7" fill={LIGHT} /></>,
  sitout: <><rect width="160" height="100" fill={WALL} /><rect y="72" width="160" height="28" fill="#5A4A7A" /><polygon points="0,18 160,18 160,26 0,26" fill={WOOD_D} />{[16, 144].map((x) => <rect key={x} x={x} y="26" width="5" height="46" fill={WOOD} />)}<rect x="44" y="54" width="34" height="14" rx="3" fill={FAB} /><rect x="86" y="54" width="34" height="14" rx="3" fill={FAB} /><Plant x={136} /><Plant x={30} /></>,
  parking: <><rect width="160" height="100" fill={WALL} /><rect y="70" width="160" height="30" fill="#4A4458" /><path d="M32 66 L44 50 H104 L118 66 Z" fill="#8E73C2" /><rect x="26" y="62" width="100" height="12" rx="4" fill={FAB_D} /><path d="M50 52 L58 42 H92 L100 52 Z" fill="#6F8FD0" opacity=".7" /><circle cx="46" cy="76" r="7" fill="#1C1828" /><circle cx="106" cy="76" r="7" fill="#1C1828" /><rect x="134" y="40" width="10" height="30" rx="2" fill={STEEL} /><rect x="136" y="44" width="6" height="6" fill="#5FA36B" /></>,
  utility: <Room><rect x="22" y="40" width="30" height="32" rx="3" fill={WHITE} /><circle cx="37" cy="58" r="9" fill="#8DA2C6" /><circle cx="37" cy="58" r="6" fill="#5C6E94" /><rect x="58" y="52" width="40" height="20" fill={WHITE} /><rect x="64" y="48" width="28" height="4" fill={STEEL} /><line x1="110" y1="56" x2="150" y2="56" stroke="#8C7BB0" />{[116, 128, 140].map((x) => <rect key={x} x={x} y="56" width="8" height="12" fill={FAB} />)}</Room>,
  study: <Room><rect x="30" y="52" width="66" height="4" fill={WOOD} /><rect x="34" y="56" width="4" height="16" fill={WOOD_D} /><rect x="88" y="56" width="4" height="16" fill={WOOD_D} /><rect x="52" y="36" width="24" height="16" rx="1" fill="#141024" /><rect x="54" y="38" width="20" height="12" fill="#4C6EA8" /><rect x="58" y="58" width="12" height="14" rx="2" fill={FAB_D} /><rect x="6" y="20" width="18" height="52" fill={WOOD_D} />{[26, 38, 50, 62].map((y) => <rect key={y} x="8" y={y} width="14" height="8" fill="#C08A52" />)}</Room>,
  gym: <Room><rect x="22" y="62" width="58" height="8" rx="2" fill="#2A2238" /><rect x="70" y="34" width="5" height="30" fill="#9AA3AE" /><rect x="62" y="30" width="18" height="6" rx="2" fill="#141024" /><rect x="100" y="48" width="40" height="4" fill={WOOD_D} />{[106, 120, 134].map((x) => <g key={x}><rect x={x - 4} y="40" width="3" height="8" fill="#5A4A7A" /><rect x={x + 3} y="40" width="3" height="8" fill="#5A4A7A" /><rect x={x - 2} y="43" width="7" height="2" fill="#9AA3AE" /></g>)}<rect x="96" y="66" width="48" height="6" rx="1" fill="#C46A8A" opacity=".8" /></Room>,
  bath: <Room><rect x="18" y="50" width="64" height="20" rx="8" fill="#F4F1FF" /><rect x="22" y="54" width="56" height="10" rx="5" fill="#9FC6E8" /><rect x="106" y="40" width="18" height="16" rx="2" fill="#F4F1FF" /><rect x="102" y="56" width="26" height="14" rx="6" fill="#F4F1FF" /><rect x="138" y="22" width="12" height="18" rx="2" fill="#9FC6E8" opacity=".7" /><rect x="132" y="44" width="22" height="4" fill="#F4F1FF" /></Room>,
  lounge: <Room><rect x="34" y="50" width="70" height="18" rx="4" fill={FAB_D} /><rect x="30" y="44" width="12" height="24" rx="4" fill={FAB} /><rect x="96" y="44" width="12" height="24" rx="4" fill={FAB} /><rect x="42" y="42" width="54" height="12" rx="4" fill={FAB} /><rect x="118" y="44" width="26" height="24" rx="1" fill="#141024" /><rect x="120" y="46" width="22" height="14" fill="#4C6EA8" opacity=".8" /></Room>,
  store: <Room window={false}>{[28, 70, 112].map((x) => <g key={x}><rect x={x} y="16" width="30" height="56" fill={WOOD_D} />{[22, 40, 58].map((y) => <rect key={y} x={x + 3} y={y} width="24" height="12" fill="#C08A52" />)}</g>)}</Room>,
  lift: <Room window={false}><rect x="52" y="12" width="56" height="60" fill={STEEL} /><rect x="56" y="16" width="23" height="56" fill="#B7BEC7" /><rect x="81" y="16" width="23" height="56" fill="#B7BEC7" /><rect x="112" y="34" width="8" height="14" rx="2" fill="#1C1828" /><circle cx="116" cy="38" r="1.5" fill={LIGHT} /><circle cx="116" cy="44" r="1.5" fill={LIGHT} /></Room>,
  "bedroom-master": <Room><rect x="8" y="20" width="26" height="52" fill={WOOD_D} /><line x1="21" y1="20" x2="21" y2="72" stroke={WOOD} /><rect x="40" y="44" width="86" height="20" rx="3" fill={FAB} /><rect x="40" y="34" width="10" height="38" rx="2" fill={WOOD_D} /><rect x="54" y="38" width="20" height="9" rx="3" fill={WHITE} /><rect x="78" y="38" width="20" height="9" rx="3" fill={WHITE} /><rect x="64" y="50" width="62" height="14" rx="2" fill={FAB_D} /><ellipse cx="84" cy="82" rx="40" ry="5" fill="#5A4A7A" /><rect x="130" y="58" width="12" height="14" fill={WOOD} /><circle cx="136" cy="52" r="4" fill={LIGHT} /></Room>,
  "bedroom-parents": <Room><rect x="22" y="46" width="64" height="18" rx="3" fill={FAB} /><rect x="22" y="38" width="10" height="34" rx="2" fill={WOOD_D} /><rect x="36" y="42" width="18" height="8" rx="3" fill={WHITE} /><rect x="44" y="52" width="42" height="12" rx="2" fill={FAB_D} /><rect x="96" y="52" width="22" height="16" rx="3" fill="#9E5B5B" /><rect x="96" y="42" width="22" height="12" rx="3" fill="#B97373" /><line x1="128" y1="40" x2="128" y2="66" stroke={STEEL} strokeWidth="3" /><line x1="128" y1="40" x2="150" y2="40" stroke={STEEL} strokeWidth="3" /></Room>,
  "bedroom-kids": <Room><rect x="14" y="22" width="56" height="4" fill={WOOD_D} /><rect x="14" y="26" width="56" height="10" rx="2" fill="#6F8FD0" /><rect x="14" y="54" width="56" height="4" fill={WOOD_D} /><rect x="14" y="58" width="56" height="10" rx="2" fill="#E8A0BF" /><rect x="10" y="18" width="4" height="54" fill={WOOD} /><rect x="70" y="18" width="4" height="54" fill={WOOD} />{[30, 38, 46].map((y) => <rect key={y} x="74" y={y} width="8" height="2" fill={WOOD} />)}<circle cx="100" cy="66" r="6" fill="#F7A23B" /><rect x="112" y="58" width="12" height="12" fill="#5FA36B" /><rect x="128" y="62" width="10" height="8" fill="#E8A0BF" /></Room>,
  "bedroom-guest": <Room><rect x="24" y="48" width="50" height="16" rx="3" fill={FAB} /><rect x="24" y="40" width="8" height="32" rx="2" fill={WOOD_D} /><rect x="36" y="43" width="16" height="7" rx="3" fill={WHITE} /><rect x="48" y="52" width="26" height="12" rx="2" fill={FAB_D} /><rect x="92" y="48" width="22" height="24" rx="3" fill="#C46A8A" /><rect x="99" y="42" width="8" height="6" rx="2" fill="none" stroke="#C46A8A" strokeWidth="2" /><line x1="103" y1="52" x2="103" y2="68" stroke="#9E4F6C" /><Plant x={140} /></Room>,
  dressing: <Room window={false}>{[10, 44].map((x) => <g key={x}><rect x={x} y="12" width="32" height="60" fill={WOOD_D} /><rect x={x + 3} y="16" width="26" height="4" fill={STEEL} />{[22, 30, 38].map((xx) => <rect key={xx} x={x + xx - 18} y="20" width="6" height="22" rx="1" fill={[FAB, "#E8A0BF", "#6F8FD0"][xx % 3]} />)}<rect x={x + 3} y="48" width="26" height="10" fill={WOOD} /><rect x={x + 3} y="60" width="26" height="10" fill={WOOD} /></g>)}<rect x="96" y="14" width="26" height="50" rx="12" fill="#9FC6E8" opacity=".6" stroke="#C8C2D6" /><rect x="128" y="52" width="24" height="6" fill={WOOD} /><rect x="132" y="58" width="4" height="14" fill={WOOD_D} /><rect x="144" y="58" width="4" height="14" fill={WOOD_D} /></Room>,
  "kitchen-open": <Room><Counter x={8} w={70} /><rect x="14" y="20" width="56" height="16" fill={WOOD} /><rect x="96" y="58" width="44" height="4" fill={WOOD} /><rect x="102" y="62" width="3" height="10" fill={WOOD_D} /><rect x="130" y="62" width="3" height="10" fill={WOOD_D} />{[104, 120].map((x) => <rect key={x} x={x} y="50" width="8" height="8" rx="2" fill={FAB_D} />)}</Room>,
  "kitchen-closed": <Room window={false}><Counter x={8} w={98} /><rect x="14" y="16" width="86" height="18" fill={WOOD} /><rect x="116" y="18" width="34" height="54" fill="#5A4A7A" /><rect x="118" y="20" width="30" height="52" fill={WOOD_D} /><circle cx="143" cy="48" r="1.5" fill={LIGHT} /><rect x="40" y="46" width="22" height="7" fill="#1C1828" /></Room>,
  "kitchen-convertible": <Room><Counter x={8} w={70} /><rect x="14" y="20" width="56" height="16" fill={WOOD} />{[84, 96, 108].map((x) => <rect key={x} x={x} y="8" width="10" height="64" fill="#6F8FD0" opacity=".45" stroke="#8C7BB0" />)}<rect x="124" y="58" width="30" height="4" fill={WOOD} /></Room>,
  "kitchen-dual": <Room window={false}><Counter x={6} w={62} /><rect x="10" y="20" width="52" height="16" fill={WOOD} /><rect x="76" y="8" width="4" height="64" fill="#8C7BB0" /><Counter x={88} w={62} /><rect x="96" y="44" width="16" height="10" rx="2" fill={STEEL} /><rect x="120" y="44" width="16" height="10" rx="2" fill={STEEL} /><path d="M100 40 q4 -8 0 -14 M128 40 q4 -8 0 -14" stroke="#C8C2D6" fill="none" /></Room>,
  "kitchen-architect": <Room><Counter x={30} w={70} /><circle cx="128" cy="34" r="16" fill="#8E73C2" opacity=".5" /><text x="128" y="40" textAnchor="middle" fontSize="18" fill={WHITE}>?</text></Room>,
};

/** A room picture for a choice card: the photo if one is set, otherwise the drawn scene. */
export function RoomArt({ kind, className }: { kind: ArtKind; className?: string }) {
  const photo = ROOM_PHOTOS[kind];
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img loading="lazy" src={photo} alt="" className={cn("h-full w-full object-cover", className)} />;
  }
  return <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" className={cn("h-full w-full", className)} aria-hidden>{SCENES[kind]}</svg>;
}

export type AvatarKind = "elders" | "couple" | "man" | "woman" | "child" | "grandparent" | "help";

function Head({ x, y, hair, skin = "#E9B48A", grey = false, small = false }: { x: number; y: number; hair: string; skin?: string; grey?: boolean; small?: boolean }) {
  const r = small ? 7 : 9;
  return (
    <g>
      <rect x={x - r * 1.5} y={y + r * 0.9} width={r * 3} height={r * 2.4} rx={r * 1.2} fill={grey ? "#8E73C2" : "#C46A8A"} />
      <circle cx={x} cy={y} r={r} fill={skin} />
      <path d={`M${x - r} ${y - 1} a${r} ${r} 0 0 1 ${r * 2} 0 q-${r} -${r * 0.4} -${r * 2} 0`} fill={grey ? "#D8D4DE" : hair} />
      {grey && <circle cx={x} cy={y + 1} r={r * 0.55} fill="none" stroke="#5A4A7A" strokeWidth=".8" />}
    </g>
  );
}

const AVATARS: Record<AvatarKind, React.ReactNode> = {
  elders: <><Head x={24} y={22} hair="#ddd" grey /><Head x={42} y={22} hair="#ddd" grey /></>,
  grandparent: <Head x={32} y={22} hair="#ddd" grey />,
  couple: <><Head x={24} y={22} hair="#2B1B14" /><Head x={42} y={22} hair="#4A2A1A" skin="#D99E74" /></>,
  man: <Head x={32} y={22} hair="#2B1B14" />,
  woman: <><Head x={32} y={22} hair="#4A2A1A" skin="#D99E74" /><path d="M23 22 q0 14 4 16 M41 22 q0 14 -4 16" stroke="#4A2A1A" strokeWidth="3" fill="none" /></>,
  child: <Head x={32} y={26} hair="#3A2418" small />,
  help: <><Head x={32} y={22} hair="#2B1B14" skin="#C98E64" /><rect x="26" y="34" width="12" height="4" rx="1" fill="#F4D9A6" /></>,
};

export function Avatar({ kind, className }: { kind: AvatarKind; className?: string }) {
  return <svg viewBox="0 0 64 52" className={cn("h-full w-full", className)} aria-hidden>{AVATARS[kind]}</svg>;
}
