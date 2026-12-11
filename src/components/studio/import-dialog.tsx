"use client";
import * as React from "react";
import { FileImage, FileCode2, Home, Layers, Square } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { Button } from "@/components/ui/button";
import { blankPlan, sampleImagePlan, migrate, type Plan } from "@/lib/plan";
import { readCadFile } from "@/lib/cad";

function Card({ icon: Icon, title, body, onClick, testId }: { icon: React.ElementType; title: string; body: string; onClick: () => void; testId: string }) {
  return (
    <button data-testid={testId} onClick={onClick} className="group flex flex-col items-start gap-2 rounded-xl border border-border bg-background/50 p-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/5">
      <span className="grid size-9 place-items-center rounded-lg bg-primary/15 text-primary"><Icon className="size-4.5" /></span>
      <span className="font-medium">{title}</span>
      <span className="text-xs text-muted-foreground">{body}</span>
    </button>
  );
}

export function ImportDialog({ open, onClose, onPlan, onImageLoaded, onMultiFloor }: {
  open: boolean; onClose: () => void;
  /** Plans for several floors: open the floor-by-floor flow instead. */
  onMultiFloor?: () => void;
  onPlan: (p: Plan) => void;
  onImageLoaded: (p: Plan) => void;
}) {
  const [tab, setTab] = React.useState<"start" | "image" | "cad">("start");
  return (
    <Dialog open={open} onClose={() => { setTab("start"); onClose(); }} title="Start a design" description="Everything here is processed in your browser. Nothing is uploaded until you save or share.">
      {tab === "start" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Card testId="import-sample" icon={Home} title="Sample: 3BHK 50′×48′" body="The south-facing plan image, traced room by room. Good for trying voice edits." onClick={() => { onPlan(sampleImagePlan("/samples/3bhk-50x48.jpg")); onClose(); }} />
          <Card testId="import-image" icon={FileImage} title="Floor plan image" body="JPG/PNG. You set the scale with two clicks, then draw rooms over it." onClick={() => setTab("image")} />
          <Card testId="import-cad" icon={FileCode2} title="AutoCAD DWG / DXF" body="Read directly in the browser at true scale (mm). Walls become 3D." onClick={() => setTab("cad")} />
          {onMultiFloor && <Card testId="import-floors" icon={Layers} title="Plans for every floor" body="A plan per floor (G to G+4), or one DWG with all floors. Put each on its floor and we stack them into 3D." onClick={() => { onClose(); onMultiFloor(); }} />}
          <Card testId="import-blank" icon={Square} title="Blank room" body="One 4.8 m × 3.6 m room to start from." onClick={() => { onPlan(blankPlan()); onClose(); }} />
        </div>
      )}
      {tab === "image" && (
        <div className="space-y-3">
          <FileDropzone testId="image-input" accept="image/png,image/jpeg,image/webp" maxSizeMB={8} title="Drop a floor plan image" hint="PNG, JPG or WebP, up to 8 MB"
            onFile={async (f) => {
              const src = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(f); });
              const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Could not open this image.")); i.src = src; });
              const mmPerPx = 10; // temporary until calibrated
              const p: Plan = migrate({ version: 1, name: f.name.replace(/\.[^.]+$/, ""), width: img.naturalWidth * mmPerPx, height: img.naturalHeight * mmPerPx, wallHeight: 2700, rooms: [], furniture: [],
                underlay: { src, x: 0, y: 0, w: img.naturalWidth * mmPerPx, h: img.naturalHeight * mmPerPx, opacity: 0.8 },
                notes: ["Image imported. Set the scale: click two points of a known length (for example the 50'-0\" plot edge), then enter that length."] });
              onImageLoaded(p); setTab("start"); onClose();
            }} />
          <Button variant="ghost" size="sm" onClick={() => setTab("start")}>← Back</Button>
        </div>
      )}
      {tab === "cad" && (
        <div className="space-y-3">
          <FileDropzone testId="cad-input" accept=".dwg,.dxf" maxSizeMB={30} title="Drop a DWG or DXF file" hint="AutoCAD R14 to 2018+ DWG, or DXF. Up to 30 MB."
            onFile={async (f) => {
              const cad = await readCadFile(f);
              const p: Plan = migrate({ version: 1, name: f.name.replace(/\.[^.]+$/, ""), width: cad.bounds.maxX, height: cad.bounds.maxY, wallHeight: 3000, rooms: [], furniture: [], cad,
                notes: [`Read ${cad.segs.length / 5} line segments and ${cad.texts.length} labels from ${f.name}. Units: ${cad.units}. Wall layer: ${cad.layers.filter((l) => l.isWall).map((l) => l.name).join(", ") || "none detected"}.`] });
              onPlan(p); setTab("start"); onClose();
            }} />
          <Button variant="ghost" size="sm" onClick={() => setTab("start")}>← Back</Button>
        </div>
      )}
    </Dialog>
  );
}
