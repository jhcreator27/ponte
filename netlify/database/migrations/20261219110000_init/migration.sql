CREATE TABLE profiles (
  user_id      TEXT PRIMARY KEY,
  email        TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('brand','creator')),
  name         TEXT NOT NULL,
  company      TEXT,
  handle       TEXT,
  city         TEXT,
  category     TEXT,
  platform     TEXT,
  followers    INTEGER DEFAULT 0,
  engagement   NUMERIC(5,2) DEFAULT 0,
  price_from   INTEGER DEFAULT 0,
  bio          TEXT DEFAULT '',
  plan         TEXT NOT NULL DEFAULT 'free',
  plan_status  TEXT NOT NULL DEFAULT 'active',
  stripe_customer_id TEXT,
  hidden       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE proposals (
  id             SERIAL PRIMARY KEY,
  brand_user_id  TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  description    TEXT NOT NULL,
  category       TEXT NOT NULL,
  platform       TEXT NOT NULL,
  budget         INTEGER NOT NULL CHECK (budget >= 50),
  deadline       DATE NOT NULL,
  city           TEXT NOT NULL DEFAULT 'Remoto',
  featured_until TIMESTAMPTZ,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  hidden         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX proposals_open_idx ON proposals (status, deadline);

CREATE TABLE applications (
  id              SERIAL PRIMARY KEY,
  proposal_id     INTEGER NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
  creator_user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  fee             INTEGER NOT NULL CHECK (fee >= 0),
  message         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (proposal_id, creator_user_id)
);

CREATE TABLE messages (
  id          SERIAL PRIMARY KEY,
  from_user   TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  to_user     TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  read        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX messages_to_idx ON messages (to_user, created_at DESC);

CREATE TABLE ads (
  id         SERIAL PRIMARY KEY,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  link       TEXT NOT NULL CHECK (link LIKE 'https://%'),
  label      TEXT NOT NULL DEFAULT 'Scopri',
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reports (
  id          SERIAL PRIMARY KEY,
  reporter    TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('proposal','profile')),
  target      TEXT NOT NULL,
  reason      TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- one-time featured purchases already handled (webhook idempotency)
CREATE TABLE stripe_events (
  id         TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
