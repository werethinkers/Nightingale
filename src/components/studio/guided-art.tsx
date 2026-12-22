// The six panels of the generated image atlas are independent photographs.
// Keep the atlas as one compressed local asset; no external image requests.
import type { Creating } from "@/lib/requirements";

const PROPERTY: Record<Creating, number> = { "new-house": 0, apartment: 1, renovate: 2, redesign: 3 };

function AtlasTile({ index }: { index: number }) {
  return <span aria-hidden="true" className="block h-full w-full" style={{
    backgroundImage: "url('/guided/property-atlas.webp')",
    backgroundSize: "300% 200%",
    backgroundPosition: `${(index % 3) * 50}% ${Math.floor(index / 3) * 100}%`,
    backgroundRepeat: "no-repeat",
  }} />;
}

export function PropertyArt({ kind }: { kind: Creating }) {
  return <AtlasTile index={PROPERTY[kind]} />;
}

/** A count-accurate illustration for every supported height (including G+4).
 *  Unlike a stock facade photo, the miniature always shows the actual number of levels. */
export function FloorArt({ levels }: { levels: number }) {
  const top = 112 - levels * 18;
  return <svg viewBox="0 0 180 128" aria-hidden="true" className="h-full w-full">
    <rect width="180" height="128" rx="8" fill="#E8EBDD" />
    <ellipse cx="91" cy="114" rx="70" ry="7" fill="#CDD5BC" />
    {Array.from({length: levels}, (_,i) => {
      const y=112-(i+1)*18;
      return <g key={i}>
        <path d={`M41 ${y}h86v18H41z`} fill="#F8EAD0" stroke="#BBA98B"/>
        <path d={`M127 ${y}l17 -7v18l-17 7z`} fill="#B6A48B" stroke="#A9987A"/>
        {[50,76,102].map(x=><g key={x}><rect x={x} y={y+4} width="15" height="10" rx="1" fill="#658B7D"/><path d={`M${x+7.5} ${y+4}v10`} stroke="#DCE5D2"/></g>)}
      </g>;
    })}
    <path d={`M35 ${top}l17 -8h97l-17 8z`} fill="#416653"/>
    <rect x="35" y={top} width="97" height="4" fill="#294C3D"/>
    <rect x="24" y="102" width="5" height="12" fill="#9A7654"/><circle cx="26" cy="96" r="14" fill="#8AA578"/>
    <rect x="150" y="100" width="4" height="14" fill="#9A7654"/><circle cx="152" cy="92" r="12" fill="#93AA7B"/>
  </svg>;
}
