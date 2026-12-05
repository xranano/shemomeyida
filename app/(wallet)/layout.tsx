import { Noto_Sans_Georgian } from "next/font/google";
import { WalletHeader } from "@/components/wallet-header";

// Georgian letters: Geist has none, so the wallet uses Noto like the shop.
const walletFont = Noto_Sans_Georgian({
  subsets: ["georgian", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export default function WalletLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${walletFont.className} min-h-screen bg-neutral-50 text-neutral-900`}>
      <WalletHeader />
      {children}
    </div>
  );
}
