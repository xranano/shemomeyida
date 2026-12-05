import { NotFoundPage } from "@/components/notice";
import { ShopHeader } from "../shop-ui";

export default function ProductNotFound() {
  return (
    <>
      <ShopHeader />
      <NotFoundPage homeHref="/shop" homeLabel="ყველა პროდუქტი" standalone={false} />
    </>
  );
}
