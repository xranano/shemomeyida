"use client";

import { ErrorPage } from "@/components/notice";

export default function WalletError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorPage reset={reset} />;
}
