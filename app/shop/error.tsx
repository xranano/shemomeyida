"use client";

import { ErrorPage } from "@/components/notice";
import { ShopHeader } from "./shop-ui";

export default function ShopError({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <ShopHeader />
      <ErrorPage reset={reset} homeHref="/shop" />
    </>
  );
}
