import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FAQ_MESSAGES, faqSchema, sitePlanSchema } from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { GeneratorError } from '../src/generation/gemini/gemini.generator';
import {
  GENERATION_FAILED_MESSAGE,
  SITE_GENERATOR,
  type GenerationInput,
  type SiteGenerator,
} from '../src/generation/generation.types';
import { StubGenerator } from '../src/generation/stub/stub.generator';
import { PrismaService } from '../src/prisma/prisma.service';
import { RATE_LIMIT_MESSAGES } from '../src/rate-limit/rate-limit';
import { MESSAGES } from '../src/sites/dto';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { TERMS } from './auth-fixtures';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env). The clients created here
// are deleted afterwards, with their sites and plans (cascade).
// The generator is a scripted fake: each call takes the next step of `script` (an output to
// return, or an error to throw), and falls back to the real stub when the script is empty.

type Step = { output: unknown } | { error: Error };

class ScriptedGenerator implements SiteGenerator {
  readonly name = 'scripted';
  readonly stub = new StubGenerator();
  script: Step[] = [];
  calls = 0;

  async generate(input: GenerationInput): Promise<unknown> {
    this.calls++;
    const step = this.script.shift();
    if (!step) return this.stub.generate(input);
    if ('error' in step) throw step.error;
    return step.output;
  }

  async generateFaq(input: GenerationInput): Promise<unknown> {
    this.calls++;
    const step = this.script.shift();
    if (!step) return this.stub.generateFaq(input);
    if ('error' in step) throw step.error;
    return step.output;
  }
}

const BUSINESS = {
  name: 'Boulangerie Martin',
  activity: 'Boulangerie artisanale',
  description: 'Pains au levain naturel, viennoiseries pur beurre et tartes de saison à Bordeaux.',
  email: 'contact@boulangerie-martin.fr',
  phone: '05 56 00 12 34',
  city: 'Bordeaux',
  postalCode: '33000',
};
const INVALID_OUTPUT = { version: 2, businessName: '', pages: 'nope' };

describe('Generation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const generator = new ScriptedGenerator();
  const emails: string[] = [];

  async function newClient(): Promise<string> {
    const email = `generation-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client génération', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  /** A site with complete business info (unless `complete` is false). */
  async function newSite(cookie: string, complete = true): Promise<string> {
    const server = app.getHttpServer();
    const res = await request(server)
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ pack: 'showcase', name: BUSINESS.name })
      .expect(201);
    if (complete) {
      await request(server)
        .patch(`/api/sites/${res.body.id}`)
        .set('Cookie', cookie)
        .send(BUSINESS)
        .expect(200);
    }
    return res.body.id as string;
  }

  const generate = (cookie: string, body: object) =>
    request(app.getHttpServer()).post('/api/generate-site').set('Cookie', cookie).send(body);

  const stored = async (siteId: string) => {
    const site = await prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      include: { pages: { include: { sections: true } } },
    });
    return {
      pages: site.pages.length,
      sections: site.pages.flatMap((p) => p.sections).length,
      count: site.generationCount,
    };
  };

  let cookie: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SITE_GENERATOR)
      .useValue(generator)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  // A fresh client per test: the `generation` limit (10/hour) counts per client.
  beforeEach(async () => {
    cookie = await newClient();
    generator.script = [];
    generator.calls = 0;
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('needs a session', async () => {
    await request(app.getHttpServer())
      .post('/api/generate-site')
      .send({ siteId: randomUUID() })
      .expect(401);
  });

  it('generates, validates and saves a stub plan (T009)', async () => {
    const siteId = await newSite(cookie);
    const res = await generate(cookie, { siteId }).expect(200);

    expect(res.body.attempts).toBe(1);
    expect(res.body.generationCount).toBe(1);
    expect(sitePlanSchema.safeParse(res.body.plan).success).toBe(true);
    expect(res.body.plan.businessName).toBe(BUSINESS.name);
    expect(res.body.plan.meta.source).toBe('stub-generator');
    expect(await stored(siteId)).toEqual({ pages: 1, sections: 5, count: 1 });

    // A second generation replaces the plan and counts again.
    const again = await generate(cookie, { siteId }).expect(200);
    expect(again.body.generationCount).toBe(2);
    expect(await stored(siteId)).toEqual({ pages: 1, sections: 5, count: 2 });
  });

  it('retries once after invalid output, then succeeds (T010)', async () => {
    const siteId = await newSite(cookie);
    generator.script = [{ output: INVALID_OUTPUT }];
    const res = await generate(cookie, { siteId }).expect(200);
    expect(res.body.attempts).toBe(2);
    expect(generator.calls).toBe(2);
    expect(await stored(siteId)).toEqual({ pages: 1, sections: 5, count: 1 });
  });

  it('answers 502 after two invalid outputs and saves nothing (T010)', async () => {
    const siteId = await newSite(cookie);
    generator.script = [{ output: INVALID_OUTPUT }, { output: 'pas du JSON' }];
    const res = await generate(cookie, { siteId }).expect(502);
    expect(res.body.message).toBe(GENERATION_FAILED_MESSAGE);
    expect(generator.calls).toBe(2);
    expect(await stored(siteId)).toEqual({ pages: 0, sections: 0, count: 0 });
  });

  it('keeps the previous plan when a later generation fails', async () => {
    const siteId = await newSite(cookie);
    await generate(cookie, { siteId }).expect(200);
    generator.script = [
      { error: new GeneratorError('Gemini request failed (HTTP 503)') },
      { error: new Error('socket hang up') },
    ];
    await generate(cookie, { siteId }).expect(502);
    expect(await stored(siteId)).toEqual({ pages: 1, sections: 5, count: 1 });
  });

  it('does not retry an error that would fail the same way (quota)', async () => {
    const siteId = await newSite(cookie);
    generator.script = [
      { error: new GeneratorError('Gemini quota or rate limit exceeded (HTTP 429)', false) },
    ];
    const res = await generate(cookie, { siteId }).expect(502);
    expect(res.body.message).toBe(GENERATION_FAILED_MESSAGE);
    expect(generator.calls).toBe(1);
    expect(await stored(siteId)).toEqual({ pages: 0, sections: 0, count: 0 });
  });

  it('simulates invalid output in dev (decision generation-sim)', async () => {
    const siteId = await newSite(cookie);
    const once = await generate(cookie, { siteId, simulate: 'invalid-once' }).expect(200);
    expect(once.body.attempts).toBe(2);
    expect(generator.calls).toBe(1); // the simulated attempt doesn't call the generator

    const always = await generate(cookie, { siteId, simulate: 'invalid-always' }).expect(502);
    expect(always.body.message).toBe(GENERATION_FAILED_MESSAGE);
    expect(generator.calls).toBe(1);

    await generate(cookie, { siteId, simulate: 'autre' }).expect(400);
  });

  it('ignores the simulation in production', async () => {
    const siteId = await newSite(cookie);
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = await generate(cookie, { siteId, simulate: 'invalid-always' }).expect(200);
      expect(res.body.attempts).toBe(1);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('drafts a FAQ without saving it, retries once, then 502 (step 38, T081)', async () => {
    const siteId = await newSite(cookie);
    const draft = (id: string, as = cookie) =>
      request(app.getHttpServer()).post(`/api/sites/${id}/faq/draft`).set('Cookie', as);

    const res = await draft(siteId).expect(200);
    expect(faqSchema.safeParse(res.body.faq).success).toBe(true);
    expect(JSON.stringify(res.body.faq)).toContain(BUSINESS.phone);
    expect(await stored(siteId)).toEqual({ pages: 0, sections: 0, count: 0 });

    const ok = { topic: 'Prestations', question: 'Livrez-vous ?', answer: 'Appelez-nous.' };
    generator.script = [{ output: { faq: [] } }, { output: { faq: [ok] } }];
    expect((await draft(siteId).expect(200)).body).toEqual({ faq: [ok] });

    generator.script = [{ output: 'pas du JSON' }, { error: new Error('boom') }];
    const failed = await draft(siteId).expect(502);
    expect(failed.body.message).toBe(FAQ_MESSAGES.draftFailed);

    await draft(await newSite(cookie, false)).expect(400);
    await draft(await newSite(await newClient())).expect(404);
    await request(app.getHttpServer()).post(`/api/sites/${siteId}/faq/draft`).expect(401);
  });

  it('refuses a site with incomplete business info (400)', async () => {
    const siteId = await newSite(cookie, false);
    const res = await generate(cookie, { siteId }).expect(400);
    expect(res.body.message).toEqual([
      MESSAGES.activityRequired,
      MESSAGES.descriptionRequired,
      MESSAGES.contactRequired,
    ]);
    expect(generator.calls).toBe(0);
  });

  it("answers 404 for another client's site or a malformed id", async () => {
    const otherSite = await newSite(await newClient());
    const res = await generate(cookie, { siteId: otherSite }).expect(404);
    expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    await generate(cookie, { siteId: 'pas-un-id' }).expect(404);
    expect(await stored(otherSite)).toEqual({ pages: 0, sections: 0, count: 0 });
  });

  it('limits a client to 10 generations per hour (429)', async () => {
    const fresh = await newClient();
    for (let i = 0; i < 10; i++) await generate(fresh, { siteId: 'pas-un-id' }).expect(404);
    const res = await generate(fresh, { siteId: 'pas-un-id' }).expect(429);
    expect(res.body.message).toBe(RATE_LIMIT_MESSAGES.generation);
  });
});
