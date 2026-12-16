/**
 * Step 31 (T062): writes a sample Pack 2 export into a folder, to run the exported shop by hand or
 * in a check. Opt-in: skipped by `npm test`. It boots the API in-process on the development
 * database (backend/.env), builds a shop through its routes like a client would (a fixture
 * business's stub plan, two categories, three products with a picture, optionally a stub custom
 * design, publication, a customer account and an order), exports it (`collectSiteData()`,
 * `pack2ExportFiles()`), then deletes the sample's client and files from the platform.
 *
 *   EXPORT_SAMPLE_DIR=<out-dir> [EXPORT_SAMPLE_BUSINESS=fleuriste] [EXPORT_SAMPLE_DESIGN=nuit]
 *   [EXPORT_SAMPLE_KEEP=1] npm test -w backend -- test/export-shop-sample
 *
 * A Jest file rather than a `tsx` script because Nest's injection needs the decorator metadata
 * that ts-jest emits and esbuild doesn't. The folder must not exist yet.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Test } from '@nestjs/testing';
import {
  cleanDesignCss,
  cleanDesignHtml,
  resolvePlanDesign,
  SHOP_PRIVACY_VERSION,
  TERMS_VERSION,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { CUSTOMER_COOKIE } from '../src/customers/customer-sessions.service';
import { STUB_DESIGNS, stubDesignFiles } from '../src/designs/stub/stub-designs';
import { FilesService } from '../src/files/files.service';
import { buildStubPlan } from '../src/generation/stub/stub.generator';
import type { GenerationInput } from '../src/generation/generation.types';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { DEFAULT_EXPORT_SOURCE_DIR } from '../src/site-export/export-sources';
import { pack2ExportFiles } from '../src/site-export/pack2-export';
import { collectSiteData } from '../src/site-export/site-data';

/** A 2×2 PNG, standing for the product photos. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==',
  'base64',
);

const OUT = process.env.EXPORT_SAMPLE_DIR?.trim();
const option = (name: 'business' | 'design'): string | undefined =>
  process.env[`EXPORT_SAMPLE_${name.toUpperCase()}`]?.trim() || undefined;

const cookieOf = (res: request.Response, name: string): string => {
  const header = res.headers['set-cookie'] as unknown as string[];
  return header.find((c) => c.startsWith(`${name}=`))!.split(';')[0];
};

async function writeSample(out: string): Promise<void> {
  const target = resolve(out);
  if (existsSync(target)) throw new Error(`${target} already exists`);
  // The sample's files go to a scratch DATA_DIR, never among the platform's.
  const dataDir = mkdtempSync(join(tmpdir(), 'siteforge-shop-sample-'));
  process.env.DATA_DIR = dataDir;
  process.env.DESIGN_CHECKS = 'off';

  const businesses = JSON.parse(
    readFileSync(join('scripts', 'fixtures', 'businesses.json'), 'utf8'),
  ) as { id: string; input: GenerationInput }[];
  const id = option('business') ?? 'fleuriste';
  const business = businesses.find((b) => b.id === id);
  if (!business) throw new Error(`Unknown business ${id}`);
  const run = randomUUID().slice(0, 6);
  const input: GenerationInput = {
    ...business.input,
    businessName: `${business.input.businessName} ${run}`,
    pack: 'ecommerce',
  };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: ['error', 'warn'] });
  configureApp(app);
  await app.init();
  const http = () => request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const email = `export-sample-${run}@siteforge.test`;
  try {
    const registered = await http()
      .post('/api/auth/register')
      .send({
        name: 'Exemple export',
        email,
        password: 'exemple-export',
        acceptTerms: true,
        termsVersion: TERMS_VERSION,
      })
      .expect(201);
    const cookie = cookieOf(registered, SESSION_COOKIE);
    const site = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: input.businessName, pack: 'ecommerce', style: input.style })
      .expect(201);
    const siteId = site.body.id as string;
    await http()
      .patch(`/api/sites/${siteId}`)
      .set('Cookie', cookie)
      .send({
        activity: input.activity,
        description: input.description,
        email: input.contact.email,
        phone: input.contact.phone,
        address: input.contact.address,
        city: input.contact.city,
        postalCode: input.contact.postalCode,
      })
      .expect(200);
    await app
      .get(PlanService)
      .savePlan(siteId, resolvePlanDesign(buildStubPlan(input, new Date()), {}));

    const category = async (name: string) =>
      (
        await http()
          .post(`/api/sites/${siteId}/categories`)
          .set('Cookie', cookie)
          .send({ name })
          .expect(201)
      ).body.id as string;
    const product = async (name: string, price: number, categoryId: string) => {
      const created = await http()
        .post(`/api/sites/${siteId}/products`)
        .set('Cookie', cookie)
        .send({
          name,
          price,
          stock: 12,
          status: 'active',
          categoryId,
          description: `${name}, fait main.`,
        })
        .expect(201);
      await http()
        .post(`/api/sites/${siteId}/products/${created.body.id}/images`)
        .set('Cookie', cookie)
        .field('alt', name)
        .attach('file', PNG, 'photo.png')
        .expect(201);
      return created.body.id as string;
    };
    const bouquets = await category('Bouquets');
    const plantes = await category('Plantes');
    const first = await product('Bouquet de saison', 35, bouquets);
    await product('Bouquet champêtre', 28.5, bouquets);
    await product('Olivier en pot', 49, plantes);

    const designName = option('design');
    if (designName) {
      const stub = STUB_DESIGNS.find((d) => d.id === designName);
      if (!stub) throw new Error(`Unknown design ${designName}`);
      const raw = stubDesignFiles(stub);
      const html = cleanDesignHtml(raw.html).text;
      const css = cleanDesignCss(raw.css).text;
      const designId = randomUUID();
      const paths = await app.get(FilesService).saveDesign(siteId, designId, html, css);
      const sha = (text: string) => createHash('sha256').update(text).digest('hex');
      await prisma.siteDesign.create({
        data: {
          id: designId,
          siteId,
          status: 'ready',
          number: 1,
          source: 'stub',
          model: 'stub',
          attempts: 1,
          ...paths,
          htmlHash: sha(html),
          cssHash: sha(css),
          readyAt: new Date(),
        },
      });
      await prisma.site.update({ where: { id: siteId }, data: { activeDesignId: designId } });
    }

    const published = await http()
      .post(`/api/sites/${siteId}/publish`)
      .set('Cookie', cookie)
      .expect(200);
    const customerEmail = `claire.${run}@exemple.fr`;
    const signup = await http()
      .post(`/api/public/sites/${siteId}/account/signup`)
      .send({
        firstName: 'Claire',
        lastName: 'Morvan',
        email: customerEmail,
        phone: '06 12 34 56 78',
        password: 'client-exemple',
        acceptPrivacy: true,
        privacyVersion: SHOP_PRIVACY_VERSION,
      })
      .expect(201);
    await http()
      .post(`/api/public/sites/${siteId}/orders`)
      .set('Cookie', cookieOf(signup, CUSTOMER_COOKIE))
      .send({
        customer: {
          name: 'Claire Morvan',
          email: customerEmail,
          phone: '06 12 34 56 78',
          address: '12 rue des Lilas',
          postalCode: '69003',
          city: 'Lyon',
        },
        items: [{ productId: first, quantity: 2 }],
      })
      .expect(201);

    const data = await collectSiteData(prisma, siteId);
    const files = app.get(FilesService);
    const exported = await pack2ExportFiles(
      resolve(DEFAULT_EXPORT_SOURCE_DIR),
      { subdomain: published.body.subdomain as string, data },
      (path) => files.readStored(path),
    );
    for (const file of exported) {
      const path = join(target, file.path);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, file.content);
    }
    console.log(
      `${exported.length} files written to ${target} (shop ${published.body.subdomain}, site ${siteId}; customer ${customerEmail} / client-exemple)`,
    );
  } finally {
    if (!process.env.EXPORT_SAMPLE_KEEP) {
      await prisma.client.deleteMany({ where: { email } });
      rmSync(dataDir, { recursive: true, force: true });
    }
    await app.close();
  }
}

// Skipped by `npm test`: it runs only when EXPORT_SAMPLE_DIR names the folder to write.
(OUT ? describe : describe.skip)('Pack 2 export sample (step 31, opt-in)', () => {
  it('writes a sample shop export', () => writeSample(OUT as string), 120_000);
});
