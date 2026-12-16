// `npm start` of the exported shop (SiteForge step 31, T062): reads `.env`, builds the three
// parts (unless `--no-build`), updates the database's tables (`prisma migrate deploy`), loads the
// shop's data on the first start (`seed/site.json`), then runs the server: the shop, its API and
// the « Gérer » space, from one Node process. The messages are in French: the shop's owner reads them.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(root, 'backend');
const build = !process.argv.includes('--no-build');

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  fail(
    `Node.js 22.12 ou plus récent est nécessaire (version actuelle : ${process.versions.node}).`,
  );
}
const envFile = join(root, '.env');
if (!existsSync(envFile)) {
  fail('Fichier .env introuvable : copiez .env.example en .env et remplissez-le (voir README.md).');
}
process.loadEnvFile(envFile);
for (const name of ['DATABASE_URL', 'OWNER_EMAIL', 'OWNER_PASSWORD', 'SINGLE_SITE_SUBDOMAIN']) {
  if (!process.env[name]?.trim()) fail(`${name} est vide dans le fichier .env (voir README.md).`);
}

/** Runs a command in `cwd` with the shop's environment; resolves when it ends well. */
function run(command, args, cwd = root) {
  return new Promise((resolve, reject) => {
    // `shell` on Windows only, where npm is npm.cmd; the arguments are fixed, never user input.
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      env: process.env,
      shell: process.platform === 'win32',
    });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} (code ${code})`)),
    );
  });
}

try {
  if (build) {
    console.log('\n▶ Construction de la boutique (1 à 2 minutes)…');
    await run('npm', ['run', 'build']);
  } else if (!existsSync(join(backend, 'dist', 'main.js'))) {
    fail('La boutique n’est pas construite : lancez « npm start » (ou « npm run build ») d’abord.');
  }
  console.log('\n▶ Mise à jour des tables de la base de données…');
  await run('npx', ['prisma', 'migrate', 'deploy'], backend);
  console.log('\n▶ Données de la boutique…');
  await run('npm', ['run', 'site:import', '--silent'], backend);
} catch (error) {
  fail(`Étape interrompue : ${error.message}`);
}

const address = (
  process.env.SITES_BASE_URL || `http://localhost:${process.env.PORT || 3000}`
).replace(/\/$/, '');
console.log(
  `\n▶ Démarrage du serveur.\n  Boutique : ${address}\n  Gérer la boutique : ${address}/gerer\n`,
);
const server = spawn(process.execPath, ['dist/main.js'], {
  cwd: backend,
  stdio: 'inherit',
  env: process.env,
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
