-- Optional accounts: email + password, stored here (no outside auth service).
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,            -- stored lower-cased
  password_hash TEXT NOT NULL,           -- scrypt, with its own salt and parameters
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Only a hash of the session token is stored; the token itself lives in an HttpOnly cookie.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Sign-in and sign-up attempts, for rate limiting by hashed IP.
CREATE TABLE auth_attempts (
  id BIGSERIAL PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  kind TEXT NOT NULL,                    -- 'login' or 'signup'
  email TEXT,                            -- the email tried, lower-cased (login limits are per email)
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX auth_attempts_ip_idx ON auth_attempts (ip_hash, created_at);

-- A board can belong to an account. Guest boards (user_id NULL) work as before.
ALTER TABLE boards ADD COLUMN user_id UUID REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX boards_user_idx ON boards (user_id);
