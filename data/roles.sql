-- Database roles and least-privilege permissions for BazaarAsk

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bazaar_readonly') THEN
    CREATE ROLE bazaar_readonly WITH LOGIN PASSWORD 'bazaar_readonly_pass';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bazaar_app') THEN
    CREATE ROLE bazaar_app WITH LOGIN PASSWORD 'bazaar_app_pass';
  END IF;
END
$$;

-- Enforce 10-second query timeout on AI readonly queries
ALTER ROLE bazaar_readonly SET statement_timeout = '10s';

-- Revoke broad public privileges
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM bazaar_readonly;
REVOKE ALL ON SCHEMA app FROM bazaar_readonly;

-- Grant read-only SELECT on 8 non-PII tables
GRANT USAGE ON SCHEMA public TO bazaar_readonly;
GRANT SELECT ON stores, products, promotions, sales, sale_items, returns, store_events, footfall TO bazaar_readonly;

-- Column-level SELECT on customers (explicitly excluding phone and email)
GRANT SELECT (id, loyalty_tier, city, joined_on) ON customers TO bazaar_readonly;

-- Grant app metadata permissions to bazaar_app
GRANT USAGE ON SCHEMA public, app TO bazaar_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO bazaar_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO bazaar_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO bazaar_app;
