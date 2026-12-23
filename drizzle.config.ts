import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  out: './drizzle',
  schema: './src/domains/rooms/schema.ts',
  dialect: 'sqlite',
})
