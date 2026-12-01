// Local development data only: one client and one draft site. Run with `npm run db:seed`.
// Idempotent: fixed ids, so running it twice updates the same rows instead of duplicating them.
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient } from '../src/generated/prisma/client';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is not set (backend/.env).');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const CLIENT_ID = '00000000-0000-4000-8000-000000000001';
const SITE_ID = '00000000-0000-4000-8000-000000000002';
/** Local dev only: the demo account's password, documented in backend/CLAUDE.md. */
const DEMO_PASSWORD = 'demo-siteforge';

async function main(): Promise<void> {
  const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id });
  const client = await prisma.client.upsert({
    where: { id: CLIENT_ID },
    // Also replaces the placeholder hash that seeds from before step 04 stored.
    update: { passwordHash },
    create: {
      id: CLIENT_ID,
      email: 'demo@siteforge.local',
      name: 'Client démo',
      passwordHash,
    },
  });

  const site = await prisma.site.upsert({
    where: { id: SITE_ID },
    update: {},
    create: {
      id: SITE_ID,
      clientId: client.id,
      name: 'Boulangerie démo',
      pack: 'showcase',
      style: 'chaleureux',
      palette: { primary: '#8a4b2a', secondary: '#f4e6d4', accent: '#d9822b' },
      activity: 'Boulangerie',
      description: 'Pains au levain et viennoiseries maison.',
      city: 'Lyon',
      postalCode: '69003',
    },
  });

  console.log(`Seeded client ${client.email} and draft site "${site.name}".`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
