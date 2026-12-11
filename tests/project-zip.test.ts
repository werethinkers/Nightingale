import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { generateHome } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, toBrief } from "../src/lib/requirements";
import { projectEntries, projectZip, roomDetails } from "../src/lib/project-zip";
import { zipBytes, crc32 } from "../src/lib/zip";
import { elevationFrame, frontCamera, facadeOf } from "../src/components/studio/elevation-3d";

const house = () => {
  const g = generateHome(toBrief({ ...DEFAULT_REQUIREMENTS, name: "Sharma House", floors: 2, plotW: 9144, plotD: 15240, facade: "Modern box" }));
  const ground = g.plans[0], living = ground.rooms.find((r) => r.kind === "living")!;
  ground.furniture.push({ id: "f1", kind: "sofa", x: living.x + 300, y: living.y + 300, w: 2100, h: 900, rot: 0 });
  return g.plans;
};

describe("project zip", () => {
  it("writes a zip that standard tools can read", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const z = zipBytes([{ path: "a/b.txt", data: "hello" }, { path: "a/c/ü.txt", data: new Uint8Array([1, 2, 3]) }]);
    expect(new DataView(z.buffer).getUint32(0, true)).toBe(0x04034b50);
    expect(new DataView(z.buffer).getUint32(z.length - 22, true)).toBe(0x06054b50);
  });

  it("puts each floor in its own folder and each room in a folder under it", () => {
    const levels = house();
    const paths = projectEntries(levels, { dxf: true, boq: true, shop: true }, { requirements: { text: "brief", fileName: "Sharma House requirements.txt" } }).map((e) => e.path);
    expect(paths[0]).toBe("Sharma House/00 Read me.txt");
    expect(paths).toContain("Sharma House/01 Ground floor/Ground floor plan.pdf");
    expect(paths).toContain("Sharma House/01 Ground floor/Ground floor plan.dxf");
    expect(paths).toContain("Sharma House/02 First floor/First floor BOQ.xlsx");
    expect(paths.some((p) => /^Sharma House\/01 Ground floor\/Rooms\/\d\d .+\/Room details\.txt$/.test(p))).toBe(true);
    expect(paths.some((p) => /Rooms\/\d\d Living.*\/Shop drawings\/FT-.+\.pdf$/.test(p))).toBe(true);
    expect(paths).toContain("Sharma House/Requirements/Sharma House requirements.txt");
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("leaves out what the plan doesn't include and says so", async () => {
    const levels = house();
    const es = projectEntries(levels, { dxf: false, boq: false, shop: false });
    expect(es.some((e) => /\.dxf$|BOQ|Shop drawings/.test(e.path))).toBe(false);
    expect(String(await es[0].make())).toMatch(/Not included on this plan: DXF drawings for AutoCAD, BOQ in Excel and PDF, furniture shop drawings/);
  });

  it("describes a room with its size, finishes and furniture", () => {
    const [g] = house();
    const living = g.rooms.find((r) => r.kind === "living")!;
    const t = roomDetails(g, living, "Ground floor");
    expect(t).toMatch(/Size: \d+'-\d+" × \d+'-\d+"/);
    expect(t).toMatch(/Floor: /);
    expect(t).toMatch(/Furniture \(\d+\)/); expect(t).toMatch(/Sofa/);
  });

  it("builds the whole zip", async () => {
    const levels = house();
    const z = await projectZip(levels, { dxf: true, boq: true, shop: true }, { elevation: "data:image/png;base64,iVBORw0KGgo=" });
    expect(z.name).toBe("Sharma House.zip");
    writeFileSync("/tmp/ng-project.zip", new Uint8Array(await z.blob.arrayBuffer()));
    expect(z.count).toBeGreaterThan(10);
  }, 60_000);
});

describe("front elevation", () => {
  it("looks at the road side and fits the building", () => {
    const fp = { x: 0, y: 0, w: 9144, h: 15240 };
    const s = frontCamera(elevationFrame(fp, "s"), 10);
    expect(s.position.z).toBeGreaterThan(15.24);
    const e = frontCamera(elevationFrame(fp, "e"), 10);
    expect(e.position.x).toBeGreaterThan(9.144);
    const n = frontCamera(elevationFrame(fp, "n"), 10);
    expect(n.position.z).toBeLessThan(0);
    expect(facadeOf("Architect decides")).toBe("Contemporary with louvers");
    expect(house()[0].facade).toBe("Modern box");
  });
});
