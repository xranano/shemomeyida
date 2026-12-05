import type { Tetri } from "./contracts";

/** 43900 -> "439.00 ₾" */
export function formatGel(amount: Tetri): string {
  return `${(amount / 100).toFixed(2)} ₾`;
}

/** 439 -> 43900. Use only for user input; store and send tetri. */
export function gelToTetri(gel: number): Tetri {
  return Math.round(gel * 100);
}
