import localFont from "next/font/local";
import { WalletHeader } from "@/components/wallet-header";
import { getSessionUser } from "@/lib/auth";
import { getSavedCard } from "./setup/data";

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
  // Each page checks sign-in itself; the layout only decides what the header shows.
  const user = await getSessionUser().catch(() => null);
  const card = user ? await getSavedCard(user.userId).catch(() => null) : null;
  return (
    <div
      className={`${googleSans.variable} ${mersad.variable} ${sonata.variable} wallet-font min-h-screen bg-white text-ink`}
    >
      <WalletHeader email={user?.email ?? null} maskedCard={card?.maskedCard ?? null} />
      {children}
    </div>
  );
}
