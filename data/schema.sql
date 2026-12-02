-- BazaarAsk Retail Schema (PostgreSQL 16)
-- 9 core retail tables + app metadata schema

CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL,
  opened_on DATE NOT NULL,
  size_sqft INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT NOT NULL,
  cost_price NUMERIC(10, 2) NOT NULL,
  list_price NUMERIC(10, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  loyalty_tier TEXT NOT NULL,
  city TEXT NOT NULL,
  joined_on DATE NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS promotions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  store_ids INTEGER[] NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  discount_pct NUMERIC(5, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
  id BIGINT PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  sold_at TIMESTAMP NOT NULL,
  total NUMERIC(12, 2) NOT NULL,
  discount NUMERIC(10, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sale_items (
  sale_id BIGINT NOT NULL REFERENCES sales(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL,
  unit_price NUMERIC(10, 2) NOT NULL,
  PRIMARY KEY (sale_id, product_id)
);

CREATE TABLE IF NOT EXISTS returns (
  id BIGINT PRIMARY KEY,
  sale_id BIGINT NOT NULL REFERENCES sales(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL,
  reason TEXT NOT NULL,
  returned_at TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS store_events (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id),
  date DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('closure', 'renovation', 'power cut', 'staff shortage')),
  note TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS footfall (
  store_id INTEGER NOT NULL REFERENCES stores(id),
  date DATE NOT NULL,
  visitors INTEGER NOT NULL,
  PRIMARY KEY (store_id, date)
);

-- Indexes for fast analytical queries
CREATE INDEX IF NOT EXISTS idx_sales_sold_at ON sales(sold_at);
CREATE INDEX IF NOT EXISTS idx_sales_store_sold_at ON sales(store_id, sold_at);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON sale_items(product_id);
CREATE INDEX IF NOT EXISTS idx_returns_returned_at ON returns(returned_at);
CREATE INDEX IF NOT EXISTS idx_returns_sale_product ON returns(sale_id, product_id);
CREATE INDEX IF NOT EXISTS idx_footfall_store_date ON footfall(store_id, date);
CREATE INDEX IF NOT EXISTS idx_store_events_store_date ON store_events(store_id, date);

-- App metadata schema (owned/used by bazaar_app, never by bazaar_readonly)
CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS app.conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app.query_log (
  id BIGSERIAL PRIMARY KEY,
  conversation_id TEXT,
  question TEXT NOT NULL,
  sql_text TEXT,
  status TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  result_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app.feedback (
  id BIGSERIAL PRIMARY KEY,
  query_log_id BIGINT REFERENCES app.query_log(id),
  rating TEXT NOT NULL CHECK (rating IN ('up', 'down')),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app.pins (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  question TEXT NOT NULL,
  sql_text TEXT NOT NULL,
  chart_type TEXT NOT NULL,
  last_result JSONB,
  last_refreshed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
