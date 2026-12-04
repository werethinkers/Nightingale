"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("next") ?? "/projects";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/projects"; // no open redirects
  const [mode, setMode] = React.useState<"in" | "up">("in");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ kind: "err" | "ok"; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const sb = supabase();
    if (mode === "in") {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setMsg({ kind: "err", text: error.message });
      router.replace(next);
    } else {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}${next}` } });
      setBusy(false);
      if (error) return setMsg({ kind: "err", text: error.message });
      if (data.session) router.replace(next);
      else setMsg({ kind: "ok", text: "Check your inbox to confirm your email, then sign in." });
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-grid p-6">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border border-border bg-card/80 p-6 shadow-2xl backdrop-blur">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-7" /> Nightingale</Link>
        <div>
          <h1 className="text-xl font-semibold">{mode === "in" ? "Sign in" : "Create your account"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Save projects to the cloud and open them on any device. The Studio works without an account.</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <Input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="login-email" />
          <Input type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} placeholder="Password (8+ characters)" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required data-testid="login-password" />
          {msg && <p role="alert" className={msg.kind === "err" ? "text-sm text-destructive" : "text-sm text-emerald-300"}>{msg.text}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{mode === "in" ? "Sign in" : "Sign up"}</Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          {mode === "in" ? "New here?" : "Already have an account?"}{" "}
          <button className="text-primary hover:underline" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(null); }}>{mode === "in" ? "Create an account" : "Sign in"}</button>
        </p>
      </div>
    </div>
  );
}
