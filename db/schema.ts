import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const bills = sqliteTable(
  'bills',
  {
    code: text('code').primaryKey(),
    owner: text('owner').notNull(),
    data: text('data').notNull(),
    summary: text('summary').notNull(),
    rev: integer('rev').notNull(),
    created: integer('created').notNull(),
  },
  (t) => [index('bills_owner_time').on(t.owner, t.created)],
);

// Only the most recent private import for a host. No photos or invite links.
export const scanInbox = sqliteTable('scan_inbox', {
  owner: text('owner').primaryKey(),
  code: text('code').notNull(),
  receipt: text('receipt').notNull(),
  created: integer('created').notNull(),
});
export const scanUsage = sqliteTable('scan_usage', {
  owner: text('owner').primaryKey(),
  day: integer('day').notNull(),
  count: integer('count').notNull(),
  last: integer('last').notNull(),
});
