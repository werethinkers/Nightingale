import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import "./maker.css";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });
export const metadata: Metadata = { title: "Make furniture from a photo", description: "Add a photo, pick a template and say what to change. Get the 3D model, design sheet, CAD drawing and bill of quantities." };
export const viewport: Viewport = { themeColor: "#F5EFE4" };
export default function CreateLayout({ children }: { children: React.ReactNode }) { return <div className={`mk ${outfit.variable}`}>{children}</div>; }
