import { randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env) with the migrations applied.
// Uses a unique email per run and deletes everything it creates.
describe('Prisma schema v1 (e2e)', () => {
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }), PrismaModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a client, site, page and section, reads them back and cascades the delete', async () => {
    const email = `test-${randomUUID()}@siteforge.test`;

    const client = await prisma.client.create({
      data: {
        email,
        name: 'Client test',
        passwordHash: 'test-placeholder',
        sites: {
          create: {
            name: 'Site test',
            pack: 'ecommerce',
            style: 'moderne',
            palette: { primary: '#111111', secondary: '#eeeeee', accent: '#ff6600' },
            fullDomain: 'site-test.fr',
            pages: {
              create: {
                slug: 'accueil',
                title: 'Accueil',
                position: 0,
                sections: {
                  create: { type: 'hero', position: 0, content: { title: 'Bienvenue' } },
                },
              },
            },
          },
        },
      },
    });

    const stored = await prisma.client.findUniqueOrThrow({
      where: { email },
      include: { sites: { include: { pages: { include: { sections: true } } } } },
    });
    expect(stored.id).toBe(client.id);
    expect(stored.sites).toHaveLength(1);

    const [site] = stored.sites;
    expect(site).toMatchObject({
      name: 'Site test',
      pack: 'ecommerce',
      status: 'draft',
      generationCount: 0,
      afnicAcknowledged: false,
      publishedAt: null,
      palette: { primary: '#111111', secondary: '#eeeeee', accent: '#ff6600' },
    });
    expect(site.pages).toHaveLength(1);
    expect(site.pages[0]).toMatchObject({ slug: 'accueil', title: 'Accueil', position: 0 });
    expect(site.pages[0].sections).toHaveLength(1);
    expect(site.pages[0].sections[0]).toMatchObject({
      type: 'hero',
      content: { title: 'Bienvenue' },
    });

    const pageId = site.pages[0].id;
    const sectionId = site.pages[0].sections[0].id;

    // (siteId, slug) is unique.
    await expect(
      prisma.page.create({
        data: { siteId: site.id, slug: 'accueil', title: 'Doublon', position: 1 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await prisma.client.delete({ where: { id: client.id } });

    expect(await prisma.site.findUnique({ where: { id: site.id } })).toBeNull();
    expect(await prisma.page.findUnique({ where: { id: pageId } })).toBeNull();
    expect(await prisma.section.findUnique({ where: { id: sectionId } })).toBeNull();
  });
});
