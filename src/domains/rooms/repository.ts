import { getDb } from '@/db'
import { eq, and, lt, gt, desc, sql } from 'drizzle-orm'
import { rooms } from './schema'

export const storage = {
  async open(since: number) {
    return getDb()
      .select({ room: sql<string>`json_extract(${rooms.battle}, '$.lobby')` })
      .from(rooms)
      .where(and(eq(rooms.guest, 'public'), gt(rooms.updated, since)))
      .orderBy(desc(rooms.updated))
      .limit(50)
  },
  async create(code: string, host: string, updated: number, battle: string, guest?: string) {
    const db = getDb()
    await db.delete(rooms).where(lt(rooms.updated, updated - 86400000))
    return (
      (
        await db
          .insert(rooms)
          .values({ code, host, updated, battle, guest })
          .onConflictDoNothing()
          .returning({ code: rooms.code })
      ).length > 0
    )
  },
  async find(code: string) {
    return getDb().select().from(rooms).where(eq(rooms.code, code)).get()
  },
  async update(code: string, revision: number, guest: string, updated: number, battle: string) {
    const rows = await getDb()
      .update(rooms)
      .set({ guest, updated, battle, revision: revision + 1 })
      .where(and(eq(rooms.code, code), eq(rooms.revision, revision)))
      .returning({ code: rooms.code })
    return !!rows.length
  },
  async remove(code: string, revision: number) {
    return (
      (
        await getDb()
          .delete(rooms)
          .where(and(eq(rooms.code, code), eq(rooms.revision, revision)))
          .returning({ code: rooms.code })
      ).length > 0
    )
  },
}
