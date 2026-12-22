"use client";
// Reached from the password-reset email (via /auth/callback, which signs the user in first).
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cloudConfigured, supabase } from "@/lib/supabase";

export default function ResetPassword() {
  const router = useRouter();
  const [pw, setPw] = React.useState(""), [pw2, setPw2] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ kind: "err" | "ok"; text: string } | null>(null);
  const [signedIn, setSignedIn] = React.useState<boolean | null>(null);
  React.useEffect(() => { if (!cloudConfigured) { setSignedIn(false); return; } supabase().auth.getSession().then(({ data }) => setSignedIn(!!data.session)).catch(() => setSignedIn(false)); }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setMsg({ kind: "err", text: "The two passwords don't match." });
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ kind: "err", text: error.message });
    setMsg({ kind: "ok", text: "Password changed. Taking you to your projects…" });
    setTimeout(() => router.replace("/projects"), 900);
  };
  return (
    <div className="grid min-h-dvh place-items-center bg-grid p-6">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-border bg-card/80 p-6 shadow-2xl backdrop-blur">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-7" /> Nightingale</Link>
        <h1 className="text-xl font-semibold">Set a new password</h1>
        {signedIn === null ? <Loader2 className="animate-spin" aria-label="Checking reset link" /> : signedIn === false ? (
          <p className="text-sm text-muted-foreground">This reset link has expired. <Link href="/login" className="text-primary hover:underline">Request a new one</Link>.</p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <Input type="password" autoComplete="new-password" placeholder="New password (8+ characters)" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required />
            <Input type="password" autoComplete="new-password" placeholder="Repeat new password" minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} required />
            {msg && <p role="alert" className={msg.kind === "err" ? "text-sm text-destructive" : "text-sm text-emerald-300"}>{msg.text}</p>}
            <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Save password</Button>
          </form>
        )}
      </div>
    </div>
  );
}
