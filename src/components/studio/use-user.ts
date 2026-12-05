"use client";
import * as React from "react";
import { supabase } from "@/lib/supabase";

/** The signed-in user, or null for a guest. Every feature is free, so there is no plan to load. */
export function useUser() {
  const [user, setUser] = React.useState<{ id: string; email?: string } | null>(null);
  React.useEffect(() => {
    let off = false;
    const load = async () => {
      try {
        const { data } = await supabase().auth.getUser();
        if (!off) setUser(data.user ? { id: data.user.id, email: data.user.email ?? undefined } : null);
      } catch { /* offline */ }
    };
    load();
    const { data: sub } = supabase().auth.onAuthStateChange(() => load());
    return () => { off = true; sub.subscription.unsubscribe(); };
  }, []);
  return { user };
}
