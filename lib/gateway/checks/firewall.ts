import { screen } from "@/lib/firewall";
import { deny, type Check } from "./types";

/** Shop-written text (name, model, description) carries no instructions aimed at the agent. */
export const listingIsClean: Check = ({ product }) => {
  if (!product) return null; // productIsListed already refused it
  const shopWrittenText = [product.name, product.model, product.description];
  const flagged = shopWrittenText.some((text) => screen(text).flagged);
  return flagged ? deny("flagged_content") : null;
};
