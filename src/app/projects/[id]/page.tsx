import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectDetail } from "./project-detail";

export const metadata: Metadata = { title: "Project", robots: { index: false } };

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetail id={id} />;
}

export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<div className="min-h-dvh" />}><Resolved params={params} /></Suspense>;
}
