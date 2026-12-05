import localFont from "next/font/local";
import { WalletHeader } from "@/components/wallet-header";
import { getSavedCard } from "./setup/data";
import { DEMO_USER_ID } from "./orders/data";

// The design's type: Google Sans for Latin, Mersad for Georgian, Sonata No5 for the wordmark.
const googleSans = localFont({
  src: [
    { path: "../fonts/google-sans-400.ttf", weight: "400" },
    { path: "../fonts/google-sans-500.ttf", weight: "500" },
    { path: "../fonts/google-sans-700.ttf", weight: "700" },
  ],
  variable: "--font-gsans",
  display: "swap",
});
const mersad = localFont({ src: "../fonts/mersad.otf", variable: "--font-mersad", display: "swap" });
const sonata = localFont({ src: "../fonts/sonata-no5.otf", variable: "--font-sonata", display: "swap" });

export default async function WalletLayout({ children }: { children: React.ReactNode }) {
  // TODO(U3): use the signed-in user instead of the demo user.
  const card = await getSavedCard(DEMO_USER_ID).catch(() => null);
  return (
    <div
      className={`${googleSans.variable} ${mersad.variable} ${sonata.variable} wallet-font min-h-screen bg-white text-ink`}
    >
      <WalletHeader maskedCard={card?.maskedCard ?? null} />
      {children}
    </div>
  );
}
