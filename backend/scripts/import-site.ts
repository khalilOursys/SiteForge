// The exported Pack 2 shop's first start (step 31, T062): loads `seed/site.json` into its own
// PostgreSQL database with the owner from `.env` (`importSiteData()`). Run by the export's
// `npm start` (`scripts/start.mjs`) after `prisma migrate deploy`, with backend/ as the cwd:
// `npm run site:import -w backend`. Later starts import nothing and only update the owner's
// password when `OWNER_PASSWORD` changed. Prints French lines: the shop's owner reads them.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { importSiteData, parseShopOwner, type SiteData } from '../src/site-export/site-data';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');

function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) fail('DATABASE_URL est vide : renseignez-le dans le fichier .env.');
  const parsed = parseShopOwner(process.env);
  if ('error' in parsed) fail(parsed.error);
  const seedPath = resolve(process.env.SEED_FILE || '../seed/site.json');
  if (!existsSync(seedPath)) fail(`Fichier de données introuvable : ${seedPath}`);
  const data = JSON.parse(readFileSync(seedPath, 'utf8')) as SiteData;

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const result = await importSiteData(prisma, data, parsed.owner);
    if (result.imported) {
      console.log(
        `✔ Données de la boutique « ${data.site.name} » importées : ${data.products.length} produit(s), ` +
          `${data.categories.length} catégorie(s), ${data.orders.length} commande(s), ` +
          `${data.customers.length} compte(s) client.`,
      );
      console.log(`✔ Compte propriétaire créé : ${parsed.owner.email}`);
    } else {
      console.log('✔ La base contient déjà la boutique : rien à importer.');
      if (result.passwordChanged)
        console.log('✔ Mot de passe du propriétaire mis à jour (OWNER_PASSWORD).');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  fail(`Import impossible : ${error instanceof Error ? error.message : String(error)}`);
});
