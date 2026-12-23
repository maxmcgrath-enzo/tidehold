import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core'

export const rooms = sqliteTable('rooms', {
  code: text().primaryKey(),
  host: text().notNull(),
  guest: text(),
  revision: integer().notNull().default(0),
  updated: integer().notNull(),
  battle: text().notNull(),
})
