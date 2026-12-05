import Link from "next/link";

export default function WalletLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <nav className="flex gap-4 border-b px-6 py-3 text-sm">
        <Link href="/">აქტივობა</Link>
        <Link href="/orders">შეკვეთები</Link>
        <Link href="/setup">ბარათი და მანდატი</Link>
      </nav>
      {children}
    </div>
  );
}
