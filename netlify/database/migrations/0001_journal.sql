CREATE TABLE users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE,
    salt text NOT NULL,
    digest text NOT NULL,
    journal jsonb,
    revision integer NOT NULL DEFAULT 0,
    partner integer UNIQUE REFERENCES users(id),
    invite text UNIQUE,
    invite_expires timestamptz,
    CHECK (partner <> id)
);

CREATE TABLE sessions (
    token text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires);

CREATE TABLE login_limits (
    name text PRIMARY KEY,
    started timestamptz NOT NULL,
    attempts integer NOT NULL
);
