import { EmptyState } from "@/components/notice";

// TODO(A7): live activity feed — purchases, denials, approvals, newest first.
export default function ActivityPage() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">აქტივობა</h1>
      <p className="mt-1 text-sm text-neutral-500">აგენტის ყველა ყიდვა, უარი და დასტური — უახლესი ზემოთ.</p>
      <EmptyState icon="🕊️" title="აქტივობა ჯერ არ არის" action={{ href: "/orders", label: "შეკვეთების ნახვა" }}>
        როცა აგენტი რამეს იყიდის ან ყიდვაზე უარს მიიღებს, აქ გამოჩნდება.
      </EmptyState>
    </main>
  );
}
