// Step 31 part C: checks both site exports from end to end, without Docker for the apps.
//
//   npm run build -w shared && npm run build -w backend     (once, from the repository's root)
//   node scripts/check-site-export.mjs [--keep] [--only pack1|pack2]   (from backend/)
//
// 1. Two throwaway databases on the PostgreSQL of backend/.env's DATABASE_URL (the dev
//    container): one for a platform API, one for the exported shop. Both are dropped at the end.
// 2. The built API (dist/main.js) on :3401 on the first one, the stub generator, a scratch
//    DATA_DIR, and a first admin from ADMIN_EMAIL / ADMIN_PASSWORD (the table is empty there).
// 3. Through the routes, like a client: a showcase site and a shop (a category, a product with a
//    photo), generated with the stub and published. Then the admin exports both with
//    POST /api/admin/sites/:id/export.
// 4. Pack 1: unzip, npm install, npm run build, npm run dev (curl the page and src/site.json).
//    Pack 2: unzip, .env, npm install, npm start (build, migrations, import), /api/health, the
//    shop page, the catalogue API, an order (stock − 1), the owner's login, stop.
// 5. Everything is stopped and deleted (--keep leaves the work folder and prints where).
//
// Exit code 0 when every check passed. The ports 3401, 3402 and 5391 must be free.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { inflateRawSync } from 'node:zlib';
import pg from 'pg';
import { TERMS_VERSION } from '@siteforge/shared';

const API_PORT = 3401;
const SHOP_PORT = 3402;
const PACK1_PORT = 5391;
const keep = process.argv.includes('--keep');
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt === -1 ? null : process.argv[onlyAt + 1];

const backendDir = resolve('.');
if (!existsSync(join(backendDir, 'dist', 'main.js'))) {
  throw new Error(
    'Run from backend/ after « npm run build -w shared && npm run build -w backend ».',
  );
}
const devUrl = parseEnv(readFileSync(join(backendDir, '.env'), 'utf8')).DATABASE_URL;
if (!devUrl) throw new Error('DATABASE_URL is missing in backend/.env');

const run = randomUUID().slice(0, 8);
const work = mkdtempSync(join(tmpdir(), 'siteforge-export-check-'));
const platformDb = `sf_export_check_${run}`;
const shopDb = `sf_export_shop_${run}`;
const urlOf = (db) => {
  const url = new URL(devUrl);
  url.pathname = `/${db}`;
  return url.toString();
};

const results = [];
const children = new Set();
let failed = false;

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
  return ok;
}

/** The environment without this machine's app settings, so `.env` files decide. */
function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const name of [
    'DATABASE_URL',
    'PORT',
    'DATA_DIR',
    'NODE_ENV',
    'SITES_BASE_URL',
    'SINGLE_SITE_SUBDOMAIN',
    'ADMIN_EMAIL',
    'ADMIN_PASSWORD',
    'OWNER_EMAIL',
    'OWNER_PASSWORD',
  ]) {
    delete env[name];
  }
  return { ...env, ...extra };
}

/** Runs a command to its end; its output goes to `<work>/<log>.log`. */
function runSync(label, command, args, cwd, env = cleanEnv()) {
  const started = Date.now();
  const result = spawnSync(command, args, {
    cwd,
    env,
    shell: process.platform === 'win32' && command !== process.execPath,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  writeFileSync(join(work, `${label}.log`), `${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  const seconds = Math.round((Date.now() - started) / 1000);
  return { ok: result.status === 0, seconds, output: `${result.stdout}${result.stderr}` };
}

/** Starts a long-running command; its output goes to `<work>/<log>.log`. */
function start(label, command, args, cwd, env) {
  const log = [];
  const child = spawn(command, args, {
    cwd,
    env,
    // npm and npx are .cmd files on Windows; node.exe (a path with spaces) runs without a shell.
    shell: process.platform === 'win32' && command !== process.execPath,
  });
  child.stdout.on('data', (chunk) => log.push(chunk));
  child.stderr.on('data', (chunk) => log.push(chunk));
  child.on('exit', () => writeFileSync(join(work, `${label}.log`), Buffer.concat(log)));
  children.add(child);
  return child;
}

/** Stops a child and everything it started (npm → node on Windows needs the tree). */
function stop(child) {
  if (!children.delete(child) || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function waitFor(url, seconds) {
  for (let i = 0; i < seconds; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // not up yet
    }
    await sleep(1000);
  }
  return false;
}

/** A tiny fetch client that keeps cookies per name. */
function client(base, forwardedFor) {
  const jar = new Map();
  return async (method, path, body, { form } = {}) => {
    const headers = { 'X-Forwarded-For': forwardedFor };
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${base}${path}`, { method, headers, body: payload });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? JSON.parse(buffer.toString('utf8') || 'null') : buffer;
    if (!res.ok) {
      throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
    }
    return { status: res.status, headers: res.headers, data };
  };
}

/** Writes a zip's files (stored or deflated) under `dir`; returns how many. */
function unzipTo(zip, dir) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const startAt = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(startAt, startAt + size);
    const target = resolve(dir, name);
    if (!target.startsWith(resolve(dir))) throw new Error(`Unsafe zip entry ${name}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, method === 8 ? inflateRawSync(data) : data);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return count;
}

async function withAdminDb(sql) {
  const admin = new pg.Client({ connectionString: urlOf('postgres') });
  await admin.connect();
  try {
    for (const statement of sql) await admin.query(statement);
  } finally {
    await admin.end();
  }
}

// A 2×2 PNG for the product photo.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR42mP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==',
  'base64',
);
const BUSINESS = {
  activity: 'Fleuriste',
  description:
    'Fleuriste de quartier : bouquets de saison, compositions pour les mariages et plantes en pot.',
  email: 'contact@fleurs-exemple.fr',
  phone: '04 78 00 00 00',
  address: '3 rue des Fleurs',
  city: 'Lyon',
  postalCode: '69003',
};

async function buildSites(api) {
  await api('POST', '/api/auth/register', {
    name: 'Contrôle export',
    email: `export-check-${run}@siteforge.test`,
    password: 'controle-export',
    acceptTerms: true,
    termsVersion: TERMS_VERSION,
  });
  const site = async (name, pack) => {
    const { data } = await api('POST', '/api/sites', { name, pack });
    await api('PATCH', `/api/sites/${data.id}`, BUSINESS);
    await api('POST', '/api/generate-site', { siteId: data.id });
    return data.id;
  };
  const showcase = only === 'pack2' ? null : await site(`Fleurs vitrine ${run}`, 'showcase');
  let shop = null;
  let productId = null;
  if (only !== 'pack1') {
    shop = await site(`Fleurs boutique ${run}`, 'ecommerce');
    const category = await api('POST', `/api/sites/${shop}/categories`, { name: 'Bouquets' });
    const product = await api('POST', `/api/sites/${shop}/products`, {
      name: 'Bouquet de saison',
      price: 35,
      stock: 12,
      status: 'active',
      categoryId: category.data.id,
      description: 'Bouquet de saison, fait main.',
    });
    productId = product.data.id;
    const form = new FormData();
    form.set('alt', 'Bouquet de saison');
    form.set('file', new Blob([PNG], { type: 'image/png' }), 'photo.png');
    await api('POST', `/api/sites/${shop}/products/${productId}/images`, undefined, { form });
  }
  const published = {};
  for (const id of [showcase, shop].filter(Boolean)) {
    published[id] = (await api('POST', `/api/sites/${id}/publish`)).data.subdomain;
  }
  return { showcase, shop, productId, published };
}

async function checkPack1(zip) {
  const dir = join(work, 'pack1');
  check('Pack 1: zip unpacked', unzipTo(zip, dir) > 50);
  const [folder] = readdirSync(dir);
  const project = join(dir, folder);
  const install = runSync('pack1-install', 'npm', ['install', '--no-audit', '--no-fund'], project);
  check('Pack 1: npm install', install.ok, `${install.seconds} s`);
  const build = runSync('pack1-build', 'npm', ['run', 'build'], project);
  check('Pack 1: npm run build', build.ok, `${build.seconds} s`);
  const dev = start(
    'pack1-dev',
    'npm',
    ['run', 'dev', '--', '--port', String(PACK1_PORT), '--strictPort'],
    project,
    cleanEnv(),
  );
  const base = `http://localhost:${PACK1_PORT}`;
  if (check('Pack 1: npm run dev answers', await waitFor(`${base}/`, 60))) {
    for (const path of ['/', '/contact']) {
      const res = await fetch(`${base}${path}`);
      const html = await res.text();
      check(
        `Pack 1: GET ${path}`,
        res.status === 200 && html.includes('id="root"'),
        `${res.status}`,
      );
    }
    const site = await fetch(`${base}/src/site.json`);
    const text = await site.text();
    check('Pack 1: src/site.json served', site.ok && text.includes('Fleurs vitrine'));
  }
  stop(dev);
}

async function checkPack2(zip, productId) {
  const dir = join(work, 'pack2');
  check('Pack 2: zip unpacked', unzipTo(zip, dir) > 200);
  const [folder] = readdirSync(dir);
  const project = join(dir, folder);
  const example = readFileSync(join(project, '.env.example'), 'utf8');
  const ownerEmail = `proprietaire-${run}@exemple.fr`;
  const ownerPassword = 'proprio-boutique';
  const env = example
    .replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${urlOf(shopDb)}`)
    .replace(/^OWNER_EMAIL=.*$/m, `OWNER_EMAIL=${ownerEmail}`)
    .replace(/^OWNER_PASSWORD=.*$/m, `OWNER_PASSWORD=${ownerPassword}`)
    .replace(/^SITES_BASE_URL=.*$/m, `SITES_BASE_URL=http://localhost:${SHOP_PORT}`)
    .replace(/^PORT=.*$/m, `PORT=${SHOP_PORT}`);
  writeFileSync(join(project, '.env'), env);
  const install = runSync('pack2-install', 'npm', ['install', '--no-audit', '--no-fund'], project);
  check('Pack 2: npm install', install.ok, `${install.seconds} s`);
  const started = Date.now();
  const server = start('pack2-start', 'npm', ['start'], project, cleanEnv());
  const base = `http://localhost:${SHOP_PORT}`;
  const up = await waitFor(`${base}/api/health`, 300);
  check('Pack 2: npm start, /api/health', up, `${Math.round((Date.now() - started) / 1000)} s`);
  if (up) {
    const health = await (await fetch(`${base}/api/health`)).json();
    check('Pack 2: database up', health.db === 'up');
    const pages = [
      ['/', 'Fleurs boutique'],
      ['/boutique', 'Bouquet de saison'],
      [`/produit/${productId}`, 'Bouquet de saison'],
    ];
    for (const [path, text] of pages) {
      const res = await fetch(`${base}${path}`);
      const html = await res.text();
      check(`Pack 2: GET ${path}`, res.status === 200 && html.includes(text), `${res.status}`);
    }
    const site = await (await fetch(`${base}/api/public/site`)).json();
    const catalogue = await (await fetch(`${base}/api/public/sites/${site.id}/catalogue`)).json();
    const product = catalogue.products.find((p) => p.id === productId);
    check('Pack 2: catalogue API', product?.stock === 12, `stock ${product?.stock}`);
    const order = await fetch(`${base}/api/public/sites/${site.id}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: {
          name: 'Claire Morvan',
          email: 'claire@exemple.fr',
          phone: '06 12 34 56 78',
          address: '12 rue des Lilas',
          postalCode: '69003',
          city: 'Lyon',
        },
        items: [{ productId, quantity: 1 }],
      }),
    });
    const placed = await order.json();
    check('Pack 2: order placed', order.status === 201, placed.reference ?? order.status);
    const after = await (await fetch(`${base}/api/public/sites/${site.id}/catalogue`)).json();
    check(
      'Pack 2: stock decremented',
      after.products.find((p) => p.id === productId)?.stock === 11,
    );
    const owner = client(base, '192.0.2.200');
    try {
      await owner('POST', '/api/auth/login', { email: ownerEmail, password: ownerPassword });
      const overview = await owner('GET', `/api/sites/${site.id}/manage/overview`);
      check('Pack 2: owner login and « Gérer » overview', overview.status === 200);
    } catch (error) {
      check('Pack 2: owner login and « Gérer » overview', false, error.message);
    }
    const manage = await fetch(`${base}/gerer`, { redirect: 'manual' });
    check('Pack 2: /gerer redirects', manage.status === 302);
  }
  stop(server);
}

async function main() {
  console.log(`Work folder: ${work}`);
  await withAdminDb([`CREATE DATABASE ${platformDb}`, `CREATE DATABASE ${shopDb}`]);
  const migrate = runSync(
    'platform-migrate',
    'npx',
    ['prisma', 'migrate', 'deploy'],
    backendDir,
    cleanEnv({ DATABASE_URL: urlOf(platformDb) }),
  );
  if (!check('Platform database migrated', migrate.ok)) return;

  const adminEmail = `admin-export-${run}@siteforge.test`;
  const adminPassword = `controle-${randomUUID()}`;
  const api = start(
    'platform-api',
    process.execPath,
    ['dist/main.js'],
    backendDir,
    cleanEnv({
      DATABASE_URL: urlOf(platformDb),
      PORT: String(API_PORT),
      DATA_DIR: join(work, 'data'),
      SITE_GENERATOR: 'stub',
      DESIGN_CHECKS: 'off',
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD: adminPassword,
    }),
  );
  const base = `http://localhost:${API_PORT}`;
  if (!check('Platform API (built, CommonJS) up', await waitFor(`${base}/api/health`, 60))) return;

  const owner = client(base, '192.0.2.10');
  const sites = await buildSites(owner);
  check('Sites built and published', true, Object.values(sites.published).join(', '));

  const admin = client(base, '192.0.2.20');
  await admin('POST', '/api/admin/auth/login', { email: adminEmail, password: adminPassword });
  const zips = {};
  for (const [pack, id] of [
    ['pack1', sites.showcase],
    ['pack2', sites.shop],
  ]) {
    if (!id) continue;
    const res = await admin('POST', `/api/admin/sites/${id}/export`, { reason: 'Contrôle' });
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1];
    check(
      `${pack}: export route`,
      res.headers.get('content-type') === 'application/zip',
      `${name}, ${(res.data.length / 1024 / 1024).toFixed(1)} MB`,
    );
    zips[pack] = res.data;
  }
  const log = await admin('GET', '/api/admin/actions?action=site.export');
  check('Exports in the log', log.data.total === Object.keys(zips).length, `${log.data.total}`);
  stop(api);

  if (zips.pack1) await checkPack1(zips.pack1);
  if (zips.pack2) await checkPack2(zips.pack2, sites.productId);
}

try {
  await main();
} catch (error) {
  check('Unexpected error', false, error instanceof Error ? error.message : String(error));
} finally {
  for (const child of [...children]) stop(child);
  await sleep(1000);
  try {
    await withAdminDb([
      `DROP DATABASE IF EXISTS ${platformDb} WITH (FORCE)`,
      `DROP DATABASE IF EXISTS ${shopDb} WITH (FORCE)`,
    ]);
  } catch (error) {
    console.error(`Could not drop ${platformDb} / ${shopDb}: ${error.message}`);
  }
  if (keep) console.log(`Kept: ${work}`);
  else rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed.`);
  process.exitCode = failed ? 1 : 0;
}
