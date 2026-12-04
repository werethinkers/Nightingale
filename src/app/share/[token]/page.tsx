import type { Metadata } from "next";
import { Suspense } from "react";
import { ShareView } from "./share-view";

export const metadata: Metadata = { title: "Shared design", robots: { index: false } };

async function Resolved({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ShareView token={token} />;
}

export default function SharePage({ params }: { params: Promise<{ token: string }> }) {
  return <Suspense fallback={<div className="min-h-dvh" />}><Resolved params={params} /></Suspense>;
}
