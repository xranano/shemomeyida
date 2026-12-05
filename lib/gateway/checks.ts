// Ilo (I1): checks run in order; the first failure stops the request.
// 1. Mandate active, shop allowed, total fits remaining budget
// 2. Standing order active, confirmed, before deadline, under purchase count
// 3. Catalog: fetch product + price from the shop, ignore claimed_total;
//    model, condition and price + delivery must match
// 4. Firewall: no flagged content in the listing
export {};
