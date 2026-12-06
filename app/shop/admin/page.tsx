import { adminConfigured, isAdmin } from "@/lib/shop/admin-auth";
import { ShopHeader } from "../shop-ui";
import { LoginForm } from "./login-form";
import { PriceEditor } from "./price-editor";

export const dynamic = "force-dynamic";

// Nino (N3, N7): live price editor and, later, trap switches. Password protected.
export default async function ShopAdminPage() {
  if (!adminConfigured()) {
    return (
      <>
        <ShopHeader />
        <main className="mx-auto max-w-md p-6">
          <h1 className="text-2xl font-semibold">ფასების რედაქტორი</h1>
          <p className="mt-4 rounded bg-red-50 p-3 text-sm text-red-800">
            SHOP_ADMIN_PASSWORD არ არის მითითებული. დაამატეთ ის <code>.env</code> ფაილში.
          </p>
        </main>
      </>
    );
  }
  return (
    <>
      <ShopHeader />
      {(await isAdmin()) ? <PriceEditor /> : <LoginForm />}
    </>
  );
}
