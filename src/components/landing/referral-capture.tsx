"use client";
// ?ref=CODE on any landing visit: log the click once and remember it so a later sign-up is credited.
import * as React from "react";
import { cloudConfigured, supabase } from "@/lib/supabase";

export function ReferralCapture() {
  React.useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("ref");
    if (!code || !/^[A-Za-z0-9_-]{3,32}$/.test(code) || code === "guest") return;
    try {
      if (localStorage.getItem("nightingale:ref") === code) return;
      localStorage.setItem("nightingale:ref", code);
    } catch { /* local storage unavailable */ }
    if (!cloudConfigured) return;
    supabase().rpc("ng_log_referral", { p_code: code, p_kind: "visit" }).then(() => {}, () => {});
  }, []);
  return null;
}
