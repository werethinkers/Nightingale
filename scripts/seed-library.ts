import { MATERIALS, RATE_CARDS } from "../src/lib/library";
const q = (s: string) => "'" + String(s).replace(/'/g, "''") + "'";
const rows = MATERIALS.map((m: any) => `(${q(m.id)},${q(m.category)},${q(m.name)},${q(m.hex)},${m.pricePerSqm[0]},${m.pricePerSqm[1]},array[${(m.tags ?? []).map(q).join(",")}]::text[])`);
console.log(`insert into ng_materials(id,category,name,hex,price_low,price_high,tags) values\n${rows.join(",\n")}\non conflict (id) do update set category=excluded.category,name=excluded.name,hex=excluded.hex,price_low=excluded.price_low,price_high=excluded.price_high,tags=excluded.tags;`);
console.log(`insert into ng_rate_cards(city,labour,material_factor,updated,source) values\n${RATE_CARDS.map((r) => `(${q(r.city)},${q(JSON.stringify(r.labourPerHour))}::jsonb,${r.materialFactor},${q(r.updated)},${q(r.source)})`).join(",\n")}\non conflict (city) do update set labour=excluded.labour,material_factor=excluded.material_factor,updated=excluded.updated,source=excluded.source;`);
