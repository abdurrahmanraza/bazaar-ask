# BazaarAsk Business Definitions

These definitions are encoded in `backend/semantic/retail.yaml` and shown on the app's **Help** screen.

- **Sales (Net Sales):** Total after discounts, minus returns.
  - Return value is computed as `returns.qty * sale_items.unit_price` and attributed to the date `returns.returned_at`.
  - When querying by store/date without `sale_items`: `SUM(sales.total) - COALESCE(return_value, 0)`.
  - When querying by category/brand/product (joining `sale_items`): `SUM(sale_items.qty * sale_items.unit_price) - COALESCE(return_value, 0)` (never sum `sales.total` alongside `sale_items` to avoid double-counting).
- **Last week:** Monday to Sunday of the previous calendar week.
- **Year:** Indian Financial Year, April to March (e.g. FY 2026-27 = `2026-04-01` to `2027-03-31`).
- **Currency:** Indian Rupees (`INR`), formatted in `lakh` (`1,00,000`) and `crore` (`1,00,00,000`).
- **Margin (Gross Margin):** `(Net sales - cost of goods) / Net sales`, where `cost of goods = SUM(sale_items.qty * products.cost_price)`.
- **Average Basket Value:** `Net sales / COUNT(DISTINCT sales.id)`.
- **Conversion Rate:** `COUNT(DISTINCT sales.id) / SUM(footfall.visitors)`.
- **Return Rate:** `SUM(returns.qty) / SUM(sale_items.qty)`.
