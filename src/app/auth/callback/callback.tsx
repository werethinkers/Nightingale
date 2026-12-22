"use client";
// Google sign-in, email confirmation, magic links and password-reset links all land here.
// We finish the sign-in on this site (PKCE code exchange), then go to `next`.
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { safeAuthPath } from "@/lib/auth-redirect";
import { cloudConfigured, CLOUD_UNAVAILABLE, supabase } from "@/lib/supabase";

export function AuthCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!cloudConfigured) { setErr(CLOUD_UNAVAILABLE); return; }
    const raw = params.get("next") ?? "/projects";
    const next = safeAuthPath(raw);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const bad = params.get("error_description") ?? hash.get("error_description");
    if (bad) { setErr(bad.replace(/\+/g, " ")); return; }
    (async () => {
      const sb = supabase();
      const code = params.get("code");
      let { data: { session } } = await sb.auth.getSession(); // the client may already have exchanged the code
      if (!session && code) {
        const { data, error } = await sb.auth.exchangeCodeForSession(code);
        if (error) { setErr(/verifier/i.test(error.message) ? "This link was opened in a different browser from the one you signed in with. Open it in the same browser, or sign in again." : error.message); return; }
        session = data.session;
      }
      if (!session) { setErr("The sign-in link has expired or was already used. Please sign in again."); return; }
      router.replace(next);
    })().catch(() => setErr("Could not connect to sign-in. Please try again."));
  }, [params, router]);
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center" data-testid="auth-callback">
      {err ? (
        <div className="max-w-sm space-y-3">
          <p className="font-semibold">Couldn&apos;t sign you in</p>
          <p className="text-sm text-muted-foreground">{err}</p>
          <Link href="/login" className="text-sm text-primary hover:underline">Back to sign in</Link>
        </div>
      ) : <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Signing you in…</p>}
    </div>
  );
}
