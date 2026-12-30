import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

const env = process.env.NEXT_PUBLIC_APP_ENV ?? "production";
const noIndex = env !== "production";

export const metadata: Metadata = {
  title: { default: "Arqzen · From photo to workshop drawing", template: "%s · Arqzen" },
  description: "Start with a photo of any piece of furniture and get its 3D model, design sheet, CAD drawing and bill of quantities. Or turn a floor-plan image or AutoCAD DWG into a 2D and 3D design. Change walls, floors and furniture by voice in English or Hindi, see live costs, and share with clients on WhatsApp. Part of EzyYourLife.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://nightingale.ezyourlife.com"),
  ...(noIndex ? { robots: { index: false, follow: false } } : {}),
};
export const viewport: Viewport = { themeColor: "#0c0c12" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} dark h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
