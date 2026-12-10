import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { legacyPlanToV2, resolvePlanDesign, type SitePlanV2 } from '@siteforge/shared';
import { PlanService } from '../src/plans/plan.service';
import { PlansModule } from '../src/plans/plans.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { legacySample } from './plan-fixtures';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env). Creates one client and
// site per run and deletes them (cascade) at the end.
describe('PlanService (e2e)', () => {
  let prisma: PrismaService;
  let plans: PlanService;
  let clientId: string;
  let siteId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
        PrismaModule,
        PlansModule,
      ],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    plans = moduleRef.get(PlanService);

    const client = await prisma.client.create({
      data: {
        email: `plan-${randomUUID()}@siteforge.test`,
        name: 'Client plan',
        passwordHash: 'test-placeholder',
        sites: {
          create: {
            name: 'Site plan',
            pack: 'showcase',
            style: 'moderne',
            palette: { primary: '#000000', secondary: '#ffffff', accent: '#ff0000' },
          },
        },
      },
      include: { sites: true },
    });
    clientId = client.id;
    siteId = client.sites[0].id;
  });

  afterAll(async () => {
    await prisma.client.delete({ where: { id: clientId } });
    await prisma.$disconnect();
  });

  /** The plan with its section ids replaced by the ones the database gave back. */
  function withIds(plan: SitePlanV2, saved: SitePlanV2): SitePlanV2 {
    return {
      ...plan,
      pages: plan.pages.map((page, p) => ({
        ...page,
        sections: page.sections.map((section, s) => ({
          ...section,
          id: saved.pages[p].sections[s].id,
        })),
      })),
    };
  }

  it('returns null for a site without pages', async () => {
    await expect(plans.loadPlan(siteId)).resolves.toBeNull();
  });

  it('saves a plan as pages and sections and rebuilds it', async () => {
    const plan = legacyPlanToV2(legacySample());
    const saved = await plans.savePlan(siteId, plan);

    // Generator ids (`hero`…) become UUIDs; everything else comes back identical.
    for (const section of saved.pages[0].sections) {
      expect(section.id).toMatch(/^[0-9a-f-]{36}$/);
    }
    // Design choices absent from the plan are filled in on load (step 35).
    expect(saved).toEqual(resolvePlanDesign(withIds(plan, saved)));
    await expect(plans.loadPlan(siteId)).resolves.toEqual(saved);

    const site = await prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      include: { pages: { include: { sections: { orderBy: { position: 'asc' } } } } },
    });
    expect(site.name).toBe(plan.businessName);
    expect(site.tagline).toBe(plan.tagline);
    expect(site.palette).toEqual(plan.palette);
    expect(site.pages).toHaveLength(1);
    expect(site.pages[0].sections.map((s) => [s.type, s.position])).toEqual([
      ['hero', 0],
      ['about', 1],
      ['services', 2],
      ['contact', 3],
      ['footer', 4],
    ]);
  });

  it('replaces the previous plan, keeping this site’s section ids', async () => {
    const before = (await plans.loadPlan(siteId))!;
    const [hero, , services, contact, footer] = before.pages[0].sections;
    const next: SitePlanV2 = {
      ...before,
      tagline: 'Nouveau slogan',
      meta: undefined,
      pages: [
        {
          ...before.pages[0],
          // Four sections, reordered, without `about`, plus a foreign UUID that must not be kept.
          sections: [services, hero, { ...contact, id: randomUUID() }, footer],
        },
      ],
    };
    delete next.meta;

    const saved = await plans.savePlan(siteId, next);
    const ids = saved.pages[0].sections.map((s) => s.id);
    expect(ids[0]).toBe(services.id);
    expect(ids[1]).toBe(hero.id);
    expect(ids[2]).not.toBe(next.pages[0].sections[2].id);
    expect(ids[3]).toBe(footer.id);
    expect(saved.tagline).toBe('Nouveau slogan');
    expect(saved.meta).toBeUndefined();
    expect(saved.pages[0].sections.map((s) => s.type)).toEqual([
      'services',
      'hero',
      'contact',
      'footer',
    ]);
    expect(await prisma.section.count({ where: { page: { siteId } } })).toBe(4);
  });

  it('saves the sector, theme and variants, and works them out when absent (step 35)', async () => {
    const before = (await plans.loadPlan(siteId))!;
    const designed: SitePlanV2 = {
      ...before,
      sector: 'auto',
      theme: 'sport',
      pages: before.pages.map((page) => ({
        ...page,
        sections: page.sections.map((section) =>
          section.type === 'services' ? { ...section, variant: 'list' } : section,
        ),
      })),
    };
    const saved = await plans.savePlan(siteId, designed);
    expect(saved.sector).toBe('auto');
    expect(saved.theme).toBe('sport');
    expect(saved.pages[0].sections.find((s) => s.type === 'services')?.variant).toBe('list');
    const row = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect([row.sector, row.theme]).toEqual(['auto', 'sport']);

    // A plan without them (saved before step 35): nulls in the database, defaults on load,
    // the sector from the site's activity first.
    const bare = structuredClone(designed);
    delete bare.sector;
    delete bare.theme;
    for (const section of bare.pages[0].sections) delete section.variant;
    await plans.savePlan(siteId, bare);
    const nulls = await prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      include: { pages: { include: { sections: true } } },
    });
    expect([nulls.sector, nulls.theme]).toEqual([null, null]);
    expect(nulls.pages[0].sections.every((s) => s.variant === null)).toBe(true);
    await prisma.site.update({
      where: { id: siteId },
      data: { activity: 'Cabinet d’ostéopathie' },
    });
    const loaded = (await plans.loadPlan(siteId))!;
    expect([loaded.sector, loaded.theme]).toEqual(['health', 'health']);
    expect(loaded.pages[0].sections.map((s) => s.variant)).toEqual([
      'cards',
      'centered',
      'split',
      'simple',
    ]);
    await prisma.site.update({ where: { id: siteId }, data: { activity: null } });
  });

  it('saves the reassurance strip, and clears it when the plan has none (step 38)', async () => {
    const before = (await plans.loadPlan(siteId))!;
    const reassurance = [
      { icon: 'leaf' as const, title: 'Produits frais', text: 'Choisis chaque matin' },
      { icon: 'heart' as const, title: 'Fait maison', text: '' },
      { icon: 'pin' as const, title: 'Proximité', text: 'Au centre du village' },
    ];
    const saved = await plans.savePlan(siteId, { ...before, reassurance });
    expect(saved.reassurance).toEqual(reassurance);
    expect((await plans.loadPlan(siteId))!.reassurance).toEqual(reassurance);

    const { reassurance: _strip, ...bare } = saved;
    await plans.savePlan(siteId, bare);
    const row = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect(row.reassurance).toBeNull();
    expect((await plans.loadPlan(siteId))!.reassurance).toBeUndefined();

    // 2 items, or an unknown icon: 400, nothing written.
    for (const strip of [
      reassurance.slice(0, 2),
      [...reassurance.slice(0, 2), { ...reassurance[2], icon: 'rocket' }],
    ]) {
      await expect(plans.savePlan(siteId, { ...before, reassurance: strip })).rejects.toThrow();
    }
    expect((await prisma.site.findUniqueOrThrow({ where: { id: siteId } })).reassurance).toBeNull();
  });

  it('refuses an invalid plan with 400 and leaves the stored plan untouched', async () => {
    const before = await plans.loadPlan(siteId);
    const invalid = { ...before, pages: [{ slug: 'accueil', title: 'Accueil', sections: [] }] };

    const error = await plans.savePlan(siteId, invalid).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    const body = (error as BadRequestException).getResponse() as { message: string[] };
    expect(body.message[0]).toBe('Le plan du site est invalide.');
    expect(body.message.some((m) => m.startsWith('pages.0.sections:'))).toBe(true);

    await expect(plans.loadPlan(siteId)).resolves.toEqual(before);
  });
});
