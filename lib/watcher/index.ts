// Nino (N4): load active, confirmed standing orders, read the catalog, and call
// the gateway with source "standing_order" for each order whose condition is met.
export async function tick(): Promise<{ checked: number; fired: number }> {
  return { checked: 0, fired: 0 };
}
