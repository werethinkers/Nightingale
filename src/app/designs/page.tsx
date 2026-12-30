import type { Metadata } from "next";
import { MyDesigns } from "@/components/maker/my-designs";
export const metadata: Metadata = { title: "My designs", description: "Every piece of furniture you have made in Arqzen.", robots: { index: false } };
export default function DesignsPage() { return <MyDesigns />; }
