-- supabase_schema.sql
-- Mirrors PocketBase schema for ViPYemen.
-- All keys come from process.env only; no hardcoded secrets.

CREATE TABLE IF NOT EXISTS settings (
  id text PRIMARY KEY,
  created text,
  updated text,
  key text UNIQUE NOT NULL,
  value jsonb
);

CREATE TABLE IF NOT EXISTS requests (
  id text PRIMARY KEY,
  created text,
  updated text,
  user text,
  status text NOT NULL DEFAULT 'pending',
  message text,
  meta jsonb
);

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  created text,
  updated text,
  email text UNIQUE,
  name text,
  role text DEFAULT 'user',
  meta jsonb
);

CREATE TABLE IF NOT EXISTS workflows (
  id text PRIMARY KEY,
  created text,
  updated text,
  name text NOT NULL,
  payload jsonb,
  status text DEFAULT 'pending'
);

ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflows ENABLE ROW LEVEL SECURITY;

CREATE POLICY "settings_public" ON settings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "requests_public" ON requests FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "users_public" ON users FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "workflows_public" ON workflows FOR ALL USING (true) WITH CHECK (true);
