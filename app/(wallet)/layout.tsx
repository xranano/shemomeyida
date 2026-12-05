import { walletFontVars } from "../fonts";
import { WalletHeader } from "@/components/wallet-header";
import { getSessionUser } from "@/lib/auth";
import { getSavedCard } from "./setup/data";

export default async function WalletLayout({ children }: { children: React.ReactNode }) {
  // Each page checks sign-in itself; the layout only decides what the header shows.
  const user = await getSessionUser().catch(() => null);
  const card = user ? await getSavedCard(user.userId).catch(() => null) : null;
  return (
    <div
      className={`${walletFontVars} wallet-font min-h-screen bg-white text-ink`}
    >
      <WalletHeader email={user?.email ?? null} maskedCard={card?.maskedCard ?? null} />
      {children}
    </div>
  );
}
