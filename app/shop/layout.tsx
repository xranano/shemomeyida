import { Noto_Sans_Georgian } from "next/font/google";

// Nino (N2): the shop's own look, separate from the wallet site.
// A font with Georgian letters that reads well on a projector.
const shopFont = Noto_Sans_Georgian({
  subsets: ["georgian", "latin"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${shopFont.className} min-h-screen bg-slate-50 text-slate-900`}>{children}</div>;
}
