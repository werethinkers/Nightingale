// 3D file for SketchUp (File > Import > COLLADA), Blender and others: one named object for each part, with its colour.
import { tintOf, type Design, type Part } from "./model";
import { solid } from "./solids";

const x = (s: string) => s.replace(/[<>&"]/g, "");
export function dae(d: Design): string {
  const parts = d.parts.flatMap((p): Part[] => (p.copies ? p.copies.map((c, i) => ({ ...p, no: p.no * 1000 + i, name: `${p.name} ${i + 1}`, mesh: c.mesh, at: [c.at] })) : [p])), key = (p: Part) => (p.look ? `look-${p.look.id}` : p.role), r = (v: number) => Math.round(v * 1000) / 1000, roles = [...new Map(parts.map((p) => [key(p), p])).values()];
  const rgb = (h: string) => [1, 3, 5].map((i) => r(parseInt(h.slice(i, i + 2), 16) / 255)).join(" ");
  const geo = parts.map((p) => {
    const s = solid(p, [0, 0, 0]), pos: number[] = [], nor: number[] = [], vc: number[] = [], idx: number[] = []; let v = 0;
    s.faces.forEach((f, i) => { nor.push(...f.n.map(r)); vc.push(f.pts.length); f.pts.forEach((q) => { pos.push(...q.map(r)); idx.push(v++, i); }); });
    const src = (id: string, a: number[]) => `<source id="g${p.no}-${id}"><float_array id="g${p.no}-${id}-a" count="${a.length}">${a.join(" ")}</float_array><technique_common><accessor source="#g${p.no}-${id}-a" count="${a.length / 3}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>`;
    return `<geometry id="g${p.no}" name="${x(p.name)}"><mesh>${src("p", pos)}${src("n", nor)}<vertices id="g${p.no}-v"><input semantic="POSITION" source="#g${p.no}-p"/></vertices><polylist material="m" count="${vc.length}"><input semantic="VERTEX" source="#g${p.no}-v" offset="0"/><input semantic="NORMAL" source="#g${p.no}-n" offset="1"/><vcount>${vc.join(" ")}</vcount><p>${idx.join(" ")}</p></polylist></mesh></geometry>`;
  }).join("");
  const nodes = parts.flatMap((p) => p.at.map((a, i) => `<node id="n${p.no}-${i}" name="${p.no >= 1000 ? Math.floor(p.no / 1000) : p.no} ${x(p.name)}${p.at.length > 1 ? ` ${i + 1}` : ""}"><translate>${a.map(r).join(" ")}</translate><instance_geometry url="#g${p.no}"><bind_material><technique_common><instance_material symbol="m" target="#mat-${key(p)}"/></technique_common></bind_material></instance_geometry></node>`)).join("");
  return `<?xml version="1.0" encoding="utf-8"?>\n<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><contributor><authoring_tool>Arqzen</authoring_tool></contributor><created>2026-01-01T00:00:00Z</created><modified>2026-01-01T00:00:00Z</modified><unit name="millimeter" meter="0.001"/><up_axis>Y_UP</up_axis></asset>` +
    `<library_effects>${roles.map((q) => `<effect id="fx-${key(q)}"><profile_COMMON><technique sid="common"><lambert><diffuse><color>${rgb(tintOf(d, q))} 1</color></diffuse></lambert></technique></profile_COMMON></effect>`).join("")}</library_effects><library_materials>${roles.map((q) => `<material id="mat-${key(q)}" name="${x(q.look?.name ?? q.role)}"><instance_effect url="#fx-${key(q)}"/></material>`).join("")}</library_materials>` +
    `<library_geometries>${geo}</library_geometries><library_visual_scenes><visual_scene id="scene"><node id="product" name="${x(d.name)}">${nodes}</node></visual_scene></library_visual_scenes><scene><instance_visual_scene url="#scene"/></scene></COLLADA>`;
}
