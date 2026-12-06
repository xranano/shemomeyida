import { deny, type Check } from "./types";

/** The product exists, is listed, and belongs to the shop the agent named. */
export const productIsListed: Check = ({ product, request }) => {
  if (!product || !product.visible) return deny("wrong_product");
  if (product.shop_id !== request.shop_id) return deny("wrong_product");
  return null;
};

export const productIsInStock: Check = ({ product }) =>
  product?.in_stock ? null : deny("out_of_stock");

/**
 * Prices are tetri, so only GEL listings can be charged. The products table also allows only GEL;
 * this check keeps a non-GEL listing from being charged as GEL if that rule is ever loosened.
 */
export const productIsInGel: Check = ({ product }) =>
  product?.currency === "GEL" ? null : deny("wrong_product");
