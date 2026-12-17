import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  DESIGN_BRIEF_MAX_LENGTH,
  DESIGN_MESSAGES,
  designRecipeCode,
  designRecipeDistance,
  designRecipeSchema,
  DESIGNS_PER_DAY,
  NO_EXTRA_DESIGNS,
  findSection,
  pickDesignRecipe,
  pickSectionModels,
  type SiteDesignFiles,
  type SiteDesignsResponse,
} from '@siteforge/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { StripeGateway } from '../src/billing/stripe.gateway';
import {
  DESIGN_GENERATOR,
  type DesignGenerator,
  type DesignInput,
  type DesignRetry,
} from '../src/designs/design-generator.types';
import { DesignsService, STALE_GENERATION_MS } from '../src/designs/designs.service';
import {
  DesignCheckUnavailableError,
  DesignQualityService,
  type DesignCheckReport,
} from '../src/designs/quality/design-quality.service';
import { DesignCallError } from '../src/designs/gemini/gemini-design.generator';
import { StubDesignGenerator } from '../src/designs/stub/stub-design.generator';
import { GeneratorError } from '../src/generation/gemini/gemini.generator';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TERMS } from './auth-fixtures';
import { FakeStripeGateway } from './fake-stripe';
import { v2Sample } from './plan-fixtures';

// Step 37 (T071), part C: generating a custom design (decisions `design-storage` (4),
// `custom-design-access`). `POST /api/sites/:id/designs` answers 202 and the design is written in
// the background; `GET` lists them; `POST …/active` picks one. The generator is a scripted fake
// over the stub: each test queues what its next calls answer. Local PostgreSQL 16, DATA_DIR in a
// temporary folder.

type Script = (input: DesignInput, retry?: DesignRetry) => Promise<unknown>;

class ScriptedGenerator implements DesignGenerator {
  readonly name = 'stub' as const;
  readonly model = 'stub';
  readonly stub = new StubDesignGenerator();
  readonly queue: Script[] = [];
  readonly calls: { input: DesignInput; retry?: DesignRetry }[] = [];
  /** The section models' answer (step 51): a value, or an error thrown; null: none asked. */
  modelsAnswer: unknown = null;
  readonly modelCalls: { hero: readonly string[]; services: readonly string[] }[] = [];

  pickModels(
    _input: DesignInput,
    models: { hero: readonly string[]; services: readonly string[] },
  ): Promise<unknown> {
    this.modelCalls.push(models);
    if (this.modelsAnswer instanceof Error) return Promise.reject(this.modelsAnswer);
    return Promise.resolve(this.modelsAnswer);
  }

  generate(input: DesignInput, retry?: DesignRetry): Promise<unknown> {
    this.calls.push({ input, retry });
    const next = this.queue.shift();
    return next ? next(input, retry) : this.stub.generate(input);
  }
}

/** A browser report as `DesignQualityService.check()` gives it. */
function report(problems: string[] = []): DesignCheckReport {
  return {
    mode: 'browser',
    passed: problems.length === 0,
    runtime: true,
    checkedAt: new Date().toISOString(),
    durationMs: 1,
    pages: [],
    problems,
  };
}

/**
 * Stands for the browser checks (part D, `design-quality.spec.ts` runs the real ones): passes
 * unless a test queues another answer. The sites here have no plan, which the real checks need.
 */
class ScriptedQuality {
  readonly queue: (() => Promise<DesignCheckReport>)[] = [];
  readonly checked: SiteDesignFiles[] = [];

  check(_site: unknown, files: SiteDesignFiles): Promise<DesignCheckReport> {
    this.checked.push(files);
    const next = this.queue.shift();
    return next ? next() : Promise.resolve(report());
  }
}

describe('Custom design generation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let designs: DesignsService;
  let dataDir: string;
  const generator = new ScriptedGenerator();
  const quality = new ScriptedQuality();
  // Stripe without the network: the 4th design reads the extra design's price (step 47).
  let stripe: FakeStripeGateway;
  const previousDataDir = process.env.DATA_DIR;
  const emails: string[] = [];

  const http = () => request(app.getHttpServer());

  async function newSite(pack = 'showcase'): Promise<{ cookie: string; siteId: string }> {
    const email = `design-gen-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client design', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    const cookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    const site = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: `Boulangerie ${randomUUID().slice(0, 6)}`, pack })
      .expect(201);
    return { cookie, siteId: site.body.id as string };
  }

  /** Another site of the same client (the sign-up route has its own rate limit). */
  async function addSite(
    cookie: string,
    pack = 'showcase',
  ): Promise<{ cookie: string; siteId: string }> {
    const site = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: `Épicerie ${randomUUID().slice(0, 6)}`, pack })
      .expect(201);
    return { cookie, siteId: site.body.id as string };
  }

  async function generate(
    cookie: string,
    siteId: string,
    body: Record<string, unknown> = {},
  ): Promise<SiteDesignsResponse> {
    const res = await http()
      .post(`/api/sites/${siteId}/designs`)
      .set('Cookie', cookie)
      .send(body)
      .expect(202);
    await designs.settled();
    return res.body as SiteDesignsResponse;
  }

  async function list(cookie: string, siteId: string): Promise<SiteDesignsResponse> {
    const res = await http().get(`/api/sites/${siteId}/designs`).set('Cookie', cookie).expect(200);
    return res.body as SiteDesignsResponse;
  }

  const designFolders = (siteId: string) =>
    existsSync(join(dataDir, 'designs', siteId))
      ? readdirSync(join(dataDir, 'designs', siteId))
      : [];

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-design-gen-'));
    process.env.DATA_DIR = dataDir;
    stripe = new FakeStripeGateway(new ConfigService());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StripeGateway)
      .useValue(stripe)
      .overrideProvider(DESIGN_GENERATOR)
      .useValue(generator)
      .overrideProvider(DesignQualityService)
      .useValue(quality)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    designs = app.get(DesignsService);
  });

  afterEach(() => {
    generator.queue.length = 0;
    generator.calls.length = 0;
    generator.modelCalls.length = 0;
    generator.modelsAnswer = null;
    quality.queue.length = 0;
    quality.checked.length = 0;
  });

  afterAll(async () => {
    await designs.settled();
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
  });

  it('lists nothing at first: the standard template', async () => {
    const { cookie, siteId } = await newSite();
    const res = await http().get(`/api/sites/${siteId}/designs`).set('Cookie', cookie).expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body).toEqual({
      activeDesignId: null,
      publishedDesignId: null,
      designs: [],
      generating: false,
      lastAttempt: null,
      usedCount: 0,
      freeCount: 3,
      todayCount: 0,
      dailyLimit: DESIGNS_PER_DAY,
      needsConfirmation: false,
      extraPrice: null,
      extraRefusal: null,
      extraDesigns: NO_EXTRA_DESIGNS,
    });
  });

  it('generates in the background, saves the files and makes it the design in use', async () => {
    const { cookie, siteId } = await newSite();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    generator.queue.push(async (input) => {
      await gate;
      return generator.stub.generate(input);
    });

    const started = await http()
      .post(`/api/sites/${siteId}/designs`)
      .set('Cookie', cookie)
      .send({ brief: '  plus moderne, tons sombres  ' })
      .expect(202);
    expect(started.body).toMatchObject({ generating: true, todayCount: 1, designs: [] });
    expect(started.body.lastAttempt).toMatchObject({ status: 'generating' });
    expect((await list(cookie, siteId)).generating).toBe(true);
    release();
    await designs.settled();

    const after = await list(cookie, siteId);
    expect(after.generating).toBe(false);
    expect(after.usedCount).toBe(1);
    expect(after.designs).toEqual([
      expect.objectContaining({
        number: 1,
        source: 'stub',
        brief: 'plus moderne, tons sombres',
        billing: 'free',
      }),
    ]);
    const [design] = after.designs;
    expect(after.activeDesignId).toBe(design.id);
    expect(after.lastAttempt).toMatchObject({ id: design.id, status: 'ready' });
    expect(generator.calls[0].input).toMatchObject({
      brief: 'plus moderne, tons sombres',
      previousDesigns: 0,
      pack: 'showcase',
    });

    const row = await prisma.siteDesign.findUniqueOrThrow({ where: { id: design.id } });
    expect(row).toMatchObject({ status: 'ready', attempts: 1, model: 'stub' });
    expect(row.htmlHash).toMatch(/^[0-9a-f]{64}$/);
    // No hero nor services: the platform's section models draw them (step 51).
    expect(row.markers).toMatchObject({ defines: expect.arrayContaining(['about', 'contact']) });
    expect(designFolders(siteId)).toEqual([design.id]);

    const source = await http()
      .get(`/api/sites/${siteId}/designs/${design.id}/source`)
      .set('Cookie', cookie)
      .expect(200);
    expect(source.body.html).toContain('{{> sections}}');
  });

  it('gives each new design of a site another look and its section models (step 51)', async () => {
    const { cookie, siteId } = await newSite();
    const plans = app.get(PlanService);
    await plans.savePlan(siteId, v2Sample());
    await plans.savePlan(siteId, v2Sample());
    // The generator's answer, among the models offered.
    generator.modelsAnswer = { hero: 'split-image', services: 'cards-grid' };
    await generate(cookie, siteId);
    expect(generator.modelCalls[0].hero).toContain('split-image');
    let plan = (await plans.loadPlan(siteId))!;
    expect(findSection(plan, 'hero')?.model).toBe('split-image');
    expect(findSection(plan, 'services')?.model).toBe('cards-grid');

    // An unknown answer, or a failed call: the server's pick by style, sector and site id.
    generator.modelsAnswer = new GeneratorError('Gemini returned no text');
    await generate(cookie, siteId);
    const { style, sector, pack } = generator.calls.at(-1)!.input;
    const expected = pickSectionModels({ siteId, style, sector, pack });
    plan = (await plans.loadPlan(siteId))!;
    expect(findSection(plan, 'hero')?.model).toBe(expected.hero);
    expect(findSection(plan, 'services')?.model).toBe(expected.services);

    const after = await list(cookie, siteId);
    expect(after.designs.map((d) => d.number)).toEqual([1, 2]);
    expect(after.activeDesignId).toBe(after.designs[1].id);
    const [first, second] = await Promise.all(
      after.designs.map((d) =>
        http().get(`/api/sites/${siteId}/designs/${d.id}/source`).set('Cookie', cookie),
      ),
    );
    expect(first.body.css).not.toBe(second.body.css);
  });

  it('retries once with the problems, then succeeds', async () => {
    const { cookie, siteId } = await newSite();
    generator.queue.push(() => Promise.resolve({ html: '<p>rien</p>', css: '' }));
    await generate(cookie, siteId);
    expect(generator.calls).toHaveLength(2);
    expect(generator.calls[1].retry?.problems).toEqual(
      expect.arrayContaining([expect.stringContaining('{{> head}}')]),
    );
    // Refused before the browser: nothing to repair, a new design.
    expect(generator.calls[1].retry?.files).toBeUndefined();
    const after = await list(cookie, siteId);
    expect(after.usedCount).toBe(1);
    const row = await prisma.siteDesign.findFirstOrThrow({ where: { siteId } });
    expect(row.attempts).toBe(2);
  });

  it('fails after the retry: row failed, no files, nothing counted, design in use kept', async () => {
    const { cookie, siteId } = await newSite();
    await generate(cookie, siteId);
    const before = await list(cookie, siteId);
    generator.queue.push(
      () => Promise.resolve('pas du JSON'),
      () => Promise.resolve({ html: '<script>alert(1)</script>', css: 'body{}' }),
    );
    await generate(cookie, siteId);
    const after = await list(cookie, siteId);
    expect(after.usedCount).toBe(1);
    expect(after.activeDesignId).toBe(before.activeDesignId);
    expect(after.designs).toHaveLength(1);
    expect(after.lastAttempt).toMatchObject({ status: 'failed' });
    expect(after.todayCount).toBe(2);
    const failed = await prisma.siteDesign.findUniqueOrThrow({
      where: { id: after.lastAttempt!.id },
    });
    expect(failed).toMatchObject({ status: 'failed', attempts: 2, number: null, htmlPath: null });
    expect(failed.failureReason).toBe(
      'Empty index.html; Removed by the cleaning: <script> element',
    );
    expect(failed.failureReason).not.toContain('alert');
    expect(designFolders(siteId)).toEqual([before.activeDesignId]);
  });

  it('checks the cleaned design in the browser, retries with its problems and saves the report', async () => {
    const { cookie, siteId } = await newSite();
    const problems = [
      'At 375 px on the home page (/): the page is 412 px wide on a 375 px screen (horizontal scrolling)',
    ];
    quality.queue.push(() => Promise.resolve(report(problems)));
    await generate(cookie, siteId);
    expect(generator.calls).toHaveLength(2);
    expect(generator.calls[1].retry?.problems).toEqual(problems);
    // Only designs that passed `checkDesignTemplate()` reach the browser.
    expect(quality.checked).toHaveLength(2);
    expect(quality.checked[0].html).toContain('{{> head}}');
    // The retry gets the cleaned files the browser refused, to repair them (part I).
    expect(generator.calls[1].retry?.files).toEqual(quality.checked[0]);
    const row = await prisma.siteDesign.findFirstOrThrow({ where: { siteId } });
    expect(row).toMatchObject({ status: 'ready', attempts: 2 });
    expect(row.checks).toMatchObject({ mode: 'browser', passed: true, problems: [] });
  });

  it('keeps the last browser report of a design that fails its checks twice', async () => {
    const { cookie, siteId } = await newSite();
    quality.queue.push(
      () => Promise.resolve(report(['first problem'])),
      () => Promise.resolve(report(['second problem'])),
    );
    await generate(cookie, siteId);
    const row = await prisma.siteDesign.findFirstOrThrow({ where: { siteId } });
    expect(row).toMatchObject({ status: 'failed', attempts: 2, failureReason: 'second problem' });
    expect(row.checks).toMatchObject({ passed: false, problems: ['second problem'] });
    expect(designFolders(siteId)).toEqual([]);
    expect((await list(cookie, siteId)).usedCount).toBe(0);
  });

  it('fails at once, without a retry, when the browser checks cannot run', async () => {
    const { cookie, siteId } = await newSite();
    quality.queue.push(() =>
      Promise.reject(new DesignCheckUnavailableError('the browser could not start')),
    );
    await generate(cookie, siteId);
    expect(generator.calls).toHaveLength(1);
    const row = await prisma.siteDesign.findFirstOrThrow({ where: { siteId } });
    expect(row).toMatchObject({
      status: 'failed',
      attempts: 1,
      failureReason: 'Quality checks unavailable: the browser could not start',
      checks: null,
    });
    expect(designFolders(siteId)).toEqual([]);
  });

  it('stops at once on a generator error that is not retryable', async () => {
    const { cookie, siteId } = await newSite();
    generator.queue.push(() =>
      Promise.reject(new GeneratorError('Gemini quota (HTTP 429)', false)),
    );
    await generate(cookie, siteId);
    expect(generator.calls).toHaveLength(1);
    const row = await prisma.siteDesign.findFirstOrThrow({ where: { siteId } });
    expect(row).toMatchObject({ status: 'failed', attempts: 1 });
    expect(row.failureReason).toBe('Gemini quota (HTTP 429)');
  });

  it('goes on from the finished calls after Gemini overloads midway, with no problem to fix', async () => {
    const { cookie, siteId } = await newSite();
    const partial = { files: { html: '<!doctype html>', css: ':root{}' }, callsDone: 1 };
    generator.queue.push(() =>
      Promise.reject(
        new DesignCallError(
          new GeneratorError('Gemini request failed (HTTP 503 UNAVAILABLE)', true, 503),
          partial,
        ),
      ),
    );
    await generate(cookie, siteId);
    expect(generator.calls).toHaveLength(2);
    // An overload says nothing about the design: no problem sent, the finished calls kept.
    expect(generator.calls[1].retry).toEqual({ problems: [], files: undefined, partial });
    expect((await list(cookie, siteId)).lastAttempt).toMatchObject({ status: 'ready' });
  });

  it('says the AI is busy when only Gemini’s overload stopped the design', async () => {
    const { cookie, siteId } = await newSite();
    const overloaded = () =>
      Promise.reject(new GeneratorError('Gemini request failed (HTTP 503 UNAVAILABLE)', true, 503));
    generator.queue.push(overloaded, overloaded);
    await generate(cookie, siteId);
    const after = await list(cookie, siteId);
    expect(after.lastAttempt).toMatchObject({ status: 'failed', busy: true });
    expect(after.usedCount).toBe(0);
    const row = await prisma.siteDesign.findFirstOrThrow({ where: { siteId } });
    expect(row).toMatchObject({ attempts: 2 });
    expect(row.failureReason).toBe('Gemini request failed (HTTP 503 UNAVAILABLE)');

    // Any other failure keeps the plain message.
    generator.queue.push(
      () => Promise.resolve('pas du JSON'),
      () => Promise.resolve('pas du JSON'),
    );
    await generate(cookie, siteId);
    expect((await list(cookie, siteId)).lastAttempt).not.toHaveProperty('busy');
  });

  it('runs one generation at a time per site', async () => {
    const { cookie, siteId } = await newSite();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    generator.queue.push(async (input) => {
      await gate;
      return generator.stub.generate(input);
    });
    const answers = await Promise.all(
      [0, 1, 2].map(() =>
        http().post(`/api/sites/${siteId}/designs`).set('Cookie', cookie).send({}),
      ),
    );
    expect(answers.map((res) => res.status).sort()).toEqual([202, 409, 409]);
    expect(answers.find((res) => res.status === 409)!.body.message).toBe(
      DESIGN_MESSAGES.alreadyGenerating,
    );
    release();
    await designs.settled();
    expect(await prisma.siteDesign.count({ where: { siteId } })).toBe(1);
  });

  it('frees a site whose generation was lost (a restart)', async () => {
    const { cookie, siteId } = await newSite();
    const lost = await prisma.siteDesign.create({
      data: {
        siteId,
        source: 'stub',
        model: 'stub',
        createdAt: new Date(Date.now() - STALE_GENERATION_MS - 60_000),
      },
    });
    expect((await list(cookie, siteId)).generating).toBe(false);
    await generate(cookie, siteId);
    const row = await prisma.siteDesign.findUniqueOrThrow({ where: { id: lost.id } });
    expect(row).toMatchObject({
      status: 'failed',
      failureReason: 'The generation was interrupted',
    });
    expect((await list(cookie, siteId)).usedCount).toBe(1);
  });

  it('asks for a confirmation from the 4th design, and bills it once ready (step 47)', async () => {
    const { cookie, siteId } = await newSite();
    await prisma.site.update({ where: { id: siteId }, data: { customDesignCount: 3 } });
    const before = await list(cookie, siteId);
    expect(before.needsConfirmation).toBe(true);
    expect(before.extraPrice).toEqual({ amountCents: 100, currency: 'eur' });
    expect(before.extraRefusal).toBeNull();
    const refused = await http()
      .post(`/api/sites/${siteId}/designs`)
      .set('Cookie', cookie)
      .send({})
      .expect(409);
    expect(refused.body.message).toBe(DESIGN_MESSAGES.confirmRequired);
    expect(await prisma.siteDesign.count({ where: { siteId } })).toBe(0);

    await generate(cookie, siteId, { confirm: true });
    const after = await list(cookie, siteId);
    expect(after.usedCount).toBe(4);
    // Never published: « à facturer », for the first « Payer » (decision `paid-design-trial`).
    expect(after.designs[0]).toMatchObject({ number: 1, billing: 'pending' });
    expect(after.extraDesigns).toMatchObject({ toBill: 1, toBillCents: 100, unitAmountCents: 100 });
    expect(generator.calls[0].input.previousDesigns).toBe(3);
  });

  it('gives two shops of one sector recipes far apart, a failed request in between changing nothing', async () => {
    const first = await newSite('ecommerce');
    const failing = await addSite(first.cookie, 'ecommerce');
    const second = await addSite(first.cookie, 'ecommerce');
    const showcase = await addSite(first.cookie, 'showcase');
    const sector = `step44-${randomUUID()}`; // unique: the test database keeps earlier runs' rows
    for (const { siteId } of [first, failing, second, showcase]) {
      await prisma.site.update({ where: { id: siteId }, data: { sector } });
    }
    await generate(first.cookie, first.siteId);
    // A failed request (both attempts refused): its recipe is saved but never counts.
    generator.queue.push(
      () => Promise.resolve('pas du JSON'),
      () => Promise.resolve('toujours pas'),
    );
    await generate(failing.cookie, failing.siteId);
    await generate(second.cookie, second.siteId);
    await generate(showcase.cookie, showcase.siteId);

    const rows = await prisma.siteDesign.findMany({
      where: { siteId: { in: [first.siteId, failing.siteId, second.siteId, showcase.siteId] } },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map((row) => row.status)).toEqual(['ready', 'failed', 'ready', 'ready']);
    const [a, failed, b, own] = rows.map((row) => designRecipeSchema.parse(row.recipe));
    // The generator got the saved recipe.
    expect(generator.calls[0].input.recipe).toEqual(a);
    expect(generator.calls.at(-1)!.input.recipe).toEqual(own);
    // The failed request's recipe was picked against the first only, like the second's: the
    // second is the same pick, so the failure changed nothing.
    expect(designRecipeDistance(a, b)).toBeGreaterThanOrEqual(3);
    expect(b).toEqual(pickDesignRecipe([a], [], second.siteId));
    expect(failed).toEqual(pickDesignRecipe([a], [], failing.siteId));
    // The showcase pack is picked on its own: nothing used yet there.
    expect(own).toEqual(pickDesignRecipe([], [], showcase.siteId));
    // A new design of the first shop avoids both ready recipes.
    await generate(first.cookie, first.siteId);
    const again = await prisma.siteDesign.findFirstOrThrow({
      where: { siteId: first.siteId },
      orderBy: { createdAt: 'desc' },
    });
    expect(again.recipe).toEqual(pickDesignRecipe([a, b], [a], first.siteId));
    expect(again.recipe).not.toEqual(a);
  });

  it('gives designs requested at the same time in one sector different recipes', async () => {
    const owner = await newSite();
    const sites = [owner, await addSite(owner.cookie), await addSite(owner.cookie)];
    const sector = `step44-${randomUUID()}`;
    for (const { siteId } of sites) {
      await prisma.site.update({ where: { id: siteId }, data: { sector } });
    }
    await Promise.all(
      sites.map(({ cookie, siteId }) =>
        http().post(`/api/sites/${siteId}/designs`).set('Cookie', cookie).send({}).expect(202),
      ),
    );
    await designs.settled();
    const rows = await prisma.siteDesign.findMany({
      where: { siteId: { in: sites.map((site) => site.siteId) } },
    });
    const codes = rows.map((row) => designRecipeCode(designRecipeSchema.parse(row.recipe)));
    expect(new Set(codes).size).toBe(3);
  });

  it(`refuses the ${DESIGNS_PER_DAY + 1}th request of the day, whatever the outcomes`, async () => {
    const { cookie, siteId } = await newSite();
    await prisma.siteDesign.createMany({
      data: Array.from({ length: DESIGNS_PER_DAY }, () => ({
        siteId,
        source: 'stub' as const,
        model: 'stub',
        status: 'failed' as const,
      })),
    });
    const res = await http()
      .post(`/api/sites/${siteId}/designs`)
      .set('Cookie', cookie)
      .send({ confirm: true })
      .expect(429);
    expect(res.body.message).toBe(DESIGN_MESSAGES.dailyLimit);
    // Yesterday's requests don't count.
    await prisma.siteDesign.updateMany({
      where: { siteId },
      data: { createdAt: new Date(Date.now() - 36 * 3600_000) },
    });
    await generate(cookie, siteId);
    expect((await list(cookie, siteId)).todayCount).toBe(1);
  });

  it('switches between the designs and the standard template', async () => {
    const { cookie, siteId } = await newSite();
    await generate(cookie, siteId);
    await generate(cookie, siteId);
    const { designs: made } = await list(cookie, siteId);

    const toFirst = await http()
      .post(`/api/sites/${siteId}/designs/active`)
      .set('Cookie', cookie)
      .send({ designId: made[0].id })
      .expect(200);
    expect(toFirst.body.activeDesignId).toBe(made[0].id);
    const toStandard = await http()
      .post(`/api/sites/${siteId}/designs/active`)
      .set('Cookie', cookie)
      .send({ designId: null })
      .expect(200);
    expect(toStandard.body.activeDesignId).toBeNull();
    expect(toStandard.body.usedCount).toBe(2);

    await http()
      .post(`/api/sites/${siteId}/designs/active`)
      .set('Cookie', cookie)
      .send({ designId: 'nope' })
      .expect(400);
    await http()
      .post(`/api/sites/${siteId}/designs/active`)
      .set('Cookie', cookie)
      .send({ designId: randomUUID() })
      .expect(404);
    const failed = await prisma.siteDesign.create({
      data: { siteId, source: 'stub', model: 'stub', status: 'failed' },
    });
    await http()
      .post(`/api/sites/${siteId}/designs/active`)
      .set('Cookie', cookie)
      .send({ designId: failed.id })
      .expect(404);
  });

  it('keeps each client to their own sites and validates the brief', async () => {
    const owner = await newSite();
    const other = await newSite();
    await generate(owner.cookie, owner.siteId);
    const { designs: made } = await list(owner.cookie, owner.siteId);
    await http().get(`/api/sites/${owner.siteId}/designs`).set('Cookie', other.cookie).expect(404);
    await http()
      .post(`/api/sites/${owner.siteId}/designs`)
      .set('Cookie', other.cookie)
      .send({})
      .expect(404);
    // Another site's design can't be put on one's own site.
    await http()
      .post(`/api/sites/${other.siteId}/designs/active`)
      .set('Cookie', other.cookie)
      .send({ designId: made[0].id })
      .expect(404);
    await http().get(`/api/sites/${owner.siteId}/designs`).expect(401);
    const long = await http()
      .post(`/api/sites/${owner.siteId}/designs`)
      .set('Cookie', owner.cookie)
      .send({ brief: 'x'.repeat(DESIGN_BRIEF_MAX_LENGTH + 1) })
      .expect(400);
    expect(long.body.message).toEqual([
      `Votre description fait ${(2000).toLocaleString('fr-FR')} caractères au plus.`,
    ]);
  });
});
