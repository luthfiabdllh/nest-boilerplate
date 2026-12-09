import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  // Optional so `prisma generate` (npm install, Docker build, CI) works
  // without a database; migrate/studio commands fail clearly when it's unset.
  ...(url ? { datasource: { url } } : {}),
});
