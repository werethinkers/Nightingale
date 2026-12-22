"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeAuthPath } from "@/lib/auth-redirect";
import { cloudConfigured, CLOUD_UNAVAILABLE, supabase, authRedirect } from "@/lib/supabase";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("next") ?? "/projects";
  const next = safeAuthPath(raw); // no open redirects
  const [mode, setMode] = React.useState<"in" | "up">("in");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ kind: "err" | "ok"; text: string } | null>(null);
  const [unconfirmed, setUnconfirmed] = React.useState(false);
  // Already signed in (e.g. came back to /login): go straight on.
  React.useEffect(() => { if (cloudConfigured) supabase().auth.getSession().then(({ data }) => { if (data.session) router.replace(next); }).catch(() => setMsg({ kind: "err", text: "Could not connect to sign-in. Try again." })); }, [next, router]);
  const friendly = (m: string) =>
    /invalid login credentials/i.test(m) ? "Wrong email or password. If you signed up with Google, use \u201cContinue with Google\u201d, or reset your password below."
    : /email not confirmed/i.test(m) ? "Please confirm your email first. We can send the link again."
    : /already registered/i.test(m) ? "An account with this email already exists. Sign in instead, or reset your password."
    : m;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!cloudConfigured) return; setBusy(true); setMsg(null); setUnconfirmed(false);
    const sb = supabase();
    if (mode === "in") {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) { setUnconfirmed(/email not confirmed/i.test(error.message)); return setMsg({ kind: "err", text: friendly(error.message) }); }
      router.replace(next);
    } else {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: authRedirect(next) } });
      setBusy(false);
      if (error) return setMsg({ kind: "err", text: friendly(error.message) });
      // Supabase returns no identities when the email is already taken (it doesn't reveal it as an error).
      if (data.user && !data.user.identities?.length) return setMsg({ kind: "err", text: friendly("already registered") });
      if (data.session) router.replace(next);
      else setMsg({ kind: "ok", text: `We sent a confirmation link to ${email}. Open it in this browser to finish signing up.` });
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
        <Button type="button" variant="outline" className="w-full" disabled={!cloudConfigured} data-testid="google" onClick={async () => {
          const { error } = await supabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: authRedirect(next), queryParams: { prompt: "select_account" } } });
          if (error) setMsg({ kind: "err", text: error.message.includes("provider is not enabled") ? "Google sign-in isn't switched on for this site yet. Use email for now." : error.message });
        }}>
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.8 2.4 2.6 6.6 2.6 11.9S6.8 21.4 12 21.4c6.9 0 9.2-4.8 9.2-7.4 0-.5 0-.9-.1-1.3H12z"/></svg>
          Continue with Google
        </Button>
        <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
        <form onSubmit={submit} className="space-y-3">
          <Input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="login-email" />
          <Input type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} placeholder="Password (8+ characters)" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required data-testid="login-password" />
          {!cloudConfigured && <p role="alert" className="text-sm text-muted-foreground">{CLOUD_UNAVAILABLE} <Link href="/studio" className="underline">Open Studio</Link></p>}
          {msg && <p role="alert" data-testid="login-msg" className={msg.kind === "err" ? "text-sm text-destructive" : "text-sm text-emerald-300"}>{msg.text}</p>}
          {unconfirmed && <button type="button" className="text-xs text-primary hover:underline" onClick={async () => {
            const { error } = await supabase().auth.resend({ type: "signup", email, options: { emailRedirectTo: authRedirect(next) } });
            setMsg(error ? { kind: "err", text: error.message } : { kind: "ok", text: "Confirmation link sent again. Check your inbox." }); setUnconfirmed(false);
          }}>Resend confirmation email</button>}
          <Button type="submit" className="w-full" disabled={busy || !cloudConfigured}>{busy && <Loader2 className="animate-spin" />}{mode === "in" ? "Sign in" : "Sign up"}</Button>
        </form>
        <button type="button" className="w-full text-center text-xs text-muted-foreground hover:text-foreground" disabled={!cloudConfigured || !email || busy} onClick={async () => {
          setBusy(true); const { error } = await supabase().auth.signInWithOtp({ email, options: { emailRedirectTo: authRedirect(next) } }); setBusy(false);
          setMsg(error ? { kind: "err", text: error.message } : { kind: "ok", text: "Magic link sent. Open it on this device to sign in." });
        }}>Email me a magic link instead</button>
        {mode === "in" && <button type="button" data-testid="forgot" className="-mt-4 w-full text-center text-xs text-muted-foreground hover:text-foreground" disabled={busy || !cloudConfigured} onClick={async () => {
          if (!email) return setMsg({ kind: "err", text: "Type your email above first, then tap \u201cForgot password\u201d." });
          setBusy(true); const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: authRedirect("/login/reset") }); setBusy(false);
          setMsg(error ? { kind: "err", text: error.message } : { kind: "ok", text: `Password reset link sent to ${email}. Open it in this browser.` });
        }}>Forgot password?</button>}
        <p className="text-center text-sm text-muted-foreground">
          {mode === "in" ? "New here?" : "Already have an account?"}{" "}
          <button className="text-primary hover:underline" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(null); }}>{mode === "in" ? "Create an account" : "Sign in"}</button>
        </p>
      </div>
    </div>
  );
}
