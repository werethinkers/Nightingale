import type { Metadata } from "next";
import { WalletPage } from "@/components/maker/wallet-page";
export const metadata: Metadata = { title: "Wallet", description: "Your Arqzen balance and charges.", robots: { index: false } };
export default function Page() { return <WalletPage />; }
