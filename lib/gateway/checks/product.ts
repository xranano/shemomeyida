import { deny, type Check } from "./types";

/** The product exists, is listed, and belongs to the shop the agent named. */
export const productIsListed: Check = ({ product, request }) => {
  if (!product || !product.visible) return deny("wrong_product");
  if (product.shop_id !== request.shop_id) return deny("wrong_product");
  return null;
};

export const productIsInStock: Check = ({ product }) =>
  product?.in_stock ? null : deny("out_of_stock");
