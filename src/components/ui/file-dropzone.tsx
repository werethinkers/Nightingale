"use client";
// From 21st.dev: joyco/file-dropzone (adapted: hook inlined, project tokens, any-file support).
import * as React from "react";
import { AlertCircleIcon, FileIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FileDropzoneProps {
  accept?: string;
  maxSizeMB?: number;
  title?: string;
  hint?: string;
  onFile: (file: File) => Promise<unknown> | void;
  className?: string;
  testId?: string;
}

export function FileDropzone({ accept, maxSizeMB = 20, title = "Drop your file here", hint, onFile, className, testId }: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const accepts = (f: File) => {
    if (!accept) return true;
    return accept.split(",").map((s) => s.trim().toLowerCase()).some((a) =>
      a.startsWith(".") ? f.name.toLowerCase().endsWith(a) : a.endsWith("/*") ? f.type.startsWith(a.slice(0, -1)) : f.type === a);
  };
  const handle = async (f?: File | null) => {
    if (!f) return;
    setError(null);
    if (!accepts(f)) return setError(`“${f.name}” is not a supported file type (${accept}).`);
    if (f.size > maxSizeMB * 1024 * 1024) return setError(`File is larger than ${maxSizeMB} MB.`);
    setBusy(f.name);
    try { await onFile(f); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        className="relative flex min-h-40 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-input p-4 transition-colors has-[input:focus]:border-ring data-[dragging=true]:border-primary data-[dragging=true]:bg-primary/10"
        data-dragging={dragging || undefined}
        onDragEnter={(e) => { e.preventDefault(); setDragging(true); }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={(e) => { e.preventDefault(); setDragging(false); }}
        onDrop={(e) => { e.preventDefault(); setDragging(false); handle(e.dataTransfer.files?.[0]); }}
      >
        <input ref={inputRef} data-testid={testId} type="file" accept={accept} className="sr-only" aria-label={title} onChange={(e) => { handle(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="flex flex-col items-center justify-center px-4 py-3 text-center">
          <div aria-hidden="true" className="mb-2 flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background">
            {busy ? <FileIcon className="size-4 animate-pulse opacity-70" /> : <UploadIcon className="size-4 opacity-70" />}
          </div>
          <p className="mb-1.5 text-sm font-medium">{busy ? `Reading ${busy}…` : title}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          <Button className="mt-4" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={!!busy}>
            <UploadIcon className="-ms-1 opacity-60" /> Choose file
          </Button>
        </div>
      </div>
      {error && (
        <div className="flex items-center gap-1 text-xs text-destructive" role="alert">
          <AlertCircleIcon className="size-3 shrink-0" /> <span>{error}</span>
        </div>
      )}
    </div>
  );
}
