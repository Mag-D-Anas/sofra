-- A bill or order round. `data` holds people, prices and matches as JSON.
-- `tick` goes up on every change so phones can ask "anything new?" cheaply.
CREATE TABLE bills (
  code TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL,
  data TEXT NOT NULL,
  summary TEXT NOT NULL,
  stage TEXT NOT NULL,
  closes INTEGER,
  rev INTEGER NOT NULL,
  tick INTEGER NOT NULL DEFAULT 1,
  created INTEGER NOT NULL
);
CREATE INDEX bills_owner_time ON bills (owner, created);

-- One row per dish a person asked for, so simultaneous orders never collide.
CREATE TABLE orders (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL,
  person INTEGER NOT NULL,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL,
  note TEXT NOT NULL,
  backup TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX orders_code ON orders (code, at);

-- Payment log. Rows are cancelled with `voided`, never edited or deleted.
CREATE TABLE payments (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL,
  owner TEXT NOT NULL,
  person INTEGER NOT NULL,
  contact TEXT NOT NULL,
  amount INTEGER NOT NULL,
  kind TEXT NOT NULL,
  by INTEGER NOT NULL,
  at INTEGER NOT NULL,
  voided INTEGER NOT NULL DEFAULT 0,
  voidedby INTEGER NOT NULL DEFAULT -1
);
CREATE INDEX payments_code ON payments (code, at);
CREATE INDEX payments_owner ON payments (owner, contact);

CREATE TABLE contacts (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX contacts_owner ON contacts (owner, name);

-- What finished rounds taught Sofra about each restaurant.
CREATE TABLE prices (
  owner TEXT NOT NULL,
  place TEXT NOT NULL,
  app TEXT NOT NULL,
  item TEXT NOT NULL,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (owner, place, app, item)
);
CREATE TABLE aliases (
  owner TEXT NOT NULL,
  place TEXT NOT NULL,
  typed TEXT NOT NULL,
  item TEXT NOT NULL,
  PRIMARY KEY (owner, place, typed)
);

CREATE TABLE scan_usage (
  owner TEXT PRIMARY KEY NOT NULL,
  day INTEGER NOT NULL,
  count INTEGER NOT NULL,
  last INTEGER NOT NULL
);
