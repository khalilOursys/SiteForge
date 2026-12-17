import { ConfigService } from '@nestjs/config';
import {
  type HeroContent,
  isValidSubdomain,
  subdomainFromHost,
  subdomainSlug,
  SUBDOMAIN_SLUG_MAX_LENGTH,
} from '@siteforge/shared';
import { v2Sample } from '../../test/plan-fixtures';
import { parseSitesBaseUrl, SitesUrlService } from '../sites/sites-url.service';
import {
  isPubliclyReachable,
  readSnapshot,
  sectionImagesOf,
  snapshotFiles,
  snapshotsDiffer,
  takeSnapshot,
} from './published-snapshot';
import { firstFreeSubdomain, subdomainBaseOf } from './publishing.service';

const urls = (value?: string, singleSite?: string) =>
  new SitesUrlService({
    get: (key: string) => (key === 'SINGLE_SITE_SUBDOMAIN' ? singleSite : value),
  } as unknown as ConfigService);

describe('subdomain rules (step 13)', () => {
  it('slugs business names and domain labels', () => {
    expect(subdomainSlug('Boulangerie Lefèvre & Fils')).toBe('boulangerie-lefevre-et-fils');
    expect(subdomainSlug('  L’Atelier de Zoé  ')).toBe('l-atelier-de-zoe');
    expect(subdomainSlug('Cœur de Bœuf')).toBe('coeur-de-boeuf');
    expect(subdomainSlug('---Déjà--vu!!!')).toBe('deja-vu');
    expect(subdomainSlug('★★★')).toBe('');
    const long = subdomainSlug('a'.repeat(30) + ' ' + 'b'.repeat(30));
    expect(long.length).toBeLessThanOrEqual(SUBDOMAIN_SLUG_MAX_LENGTH);
    expect(long.endsWith('-')).toBe(false);
  });

  it('validates subdomains: one clean label, not reserved', () => {
    expect(isValidSubdomain('fleurs-de-lison')).toBe(true);
    expect(isValidSubdomain('a1')).toBe(true);
    for (const bad of [
      '',
      '-a',
      'a-',
      'a--b',
      'xn--bcher-kva',
      'A',
      'a.b',
      'a_b',
      'a'.repeat(64),
    ]) {
      expect(isValidSubdomain(bad)).toBe(false);
    }
    for (const reserved of ['www', 'api', 'admin', 'app', 'mail']) {
      expect(isValidSubdomain(reserved)).toBe(false);
    }
  });

  it('reads the subdomain from a host under the base domain', () => {
    expect(subdomainFromHost('fleurs.localhost:3000', 'localhost')).toBe('fleurs');
    expect(subdomainFromHost('FLEURS.Localhost.', 'localhost')).toBe('fleurs');
    expect(subdomainFromHost('fleurs.sites.exemple.fr', 'sites.exemple.fr')).toBe('fleurs');
    expect(subdomainFromHost('localhost:3000', 'localhost')).toBeNull();
    expect(subdomainFromHost('a.fleurs.localhost', 'localhost')).toBeNull();
    expect(subdomainFromHost('www.localhost', 'localhost')).toBeNull();
    expect(subdomainFromHost('fleurs.evil-localhost', 'localhost')).toBeNull();
    expect(subdomainFromHost('fleurs.example.com', 'localhost')).toBeNull();
    expect(subdomainFromHost(undefined, 'localhost')).toBeNull();
  });

  it('picks the first free candidate, skipping reserved words', () => {
    expect(firstFreeSubdomain('fleurs', new Set())).toBe('fleurs');
    expect(firstFreeSubdomain('fleurs', new Set(['fleurs', 'fleurs-2']))).toBe('fleurs-3');
    expect(firstFreeSubdomain('app', new Set())).toBe('app-2');
    expect(firstFreeSubdomain('fleurs', new Set(['fleurs', 'fleurs-3']))).toBe('fleurs-2');
  });

  it('starts from the domain label, else the name, else « site »', () => {
    expect(subdomainBaseOf({ domainLabel: 'maison-lefevre', name: 'Autre nom' })).toBe(
      'maison-lefevre',
    );
    expect(subdomainBaseOf({ domainLabel: null, name: 'Garage du Pont' })).toBe('garage-du-pont');
    expect(subdomainBaseOf({ domainLabel: null, name: '★' })).toBe('site');
  });
});

describe('SITES_BASE_URL', () => {
  it('defaults to the dev URL and builds public URLs from it', () => {
    const dev = urls(undefined);
    expect(dev.baseDomain).toBe('localhost');
    expect(dev.publicUrl('fleurs')).toBe('http://fleurs.localhost:3000');
    expect(dev.publicUrl(null)).toBeNull();
    expect(dev.subdomainOf('fleurs.localhost:3000')).toBe('fleurs');

    const prod = urls('https://sites.exemple.fr');
    expect(prod.baseDomain).toBe('sites.exemple.fr');
    expect(prod.publicUrl('fleurs')).toBe('https://fleurs.sites.exemple.fr');
  });

  it('refuses anything but http(s)://host[:port]', () => {
    for (const bad of [
      'localhost',
      'ftp://localhost',
      'http://localhost/sites',
      'http://localhost?x=1',
      'http://user:pw@localhost',
    ]) {
      expect(() => parseSitesBaseUrl(bad)).toThrow(/SITES_BASE_URL/);
    }
  });

  it('single-site mode (step 31): every host is the exported shop, at SITES_BASE_URL', () => {
    const shop = urls('https://www.maboutique.fr', 'les-bles-dor');
    expect(shop.singleSiteSubdomain).toBe('les-bles-dor');
    expect(shop.subdomainOf('www.maboutique.fr')).toBe('les-bles-dor');
    expect(shop.subdomainOf('127.0.0.1:3000')).toBe('les-bles-dor');
    expect(shop.subdomainOf(undefined)).toBe('les-bles-dor');
    expect(shop.publicUrl('les-bles-dor')).toBe('https://www.maboutique.fr');
    expect(shop.publicUrl(null)).toBeNull();
    expect(urls(undefined, '  ').singleSiteSubdomain).toBeNull();
    for (const bad of ['Les Blés', 'www', 'a--b']) {
      expect(() => urls(undefined, bad)).toThrow(/SINGLE_SITE_SUBDOMAIN/);
    }
  });
});

describe('published snapshot', () => {
  const pathFromUrl = (url: string | null) =>
    url?.startsWith('/api/files/') ? url.slice('/api/files/'.length) : null;

  it('round-trips through JSON and lists the files it shows', () => {
    const plan = v2Sample();
    const hero = plan.pages[0].sections.find((s) => s.type === 'hero')!;
    (hero.content as { image: string }).image = '/api/files/images/s/1.png';
    const snapshot = takeSnapshot(
      { logoPath: 'logos/s/l.png', logoAlt: 'Logo', fullDomain: 'fleurs.fr' },
      plan,
    );
    const read = readSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(read).toEqual(snapshot);
    // The sample's about image is an external URL: not a stored file.
    expect([...snapshotFiles(read, pathFromUrl)].sort()).toEqual([
      'images/s/1.png',
      'logos/s/l.png',
    ]);
  });

  it('lists the hero slides’ pictures too (step 38, decision `lina-hero-slides`)', () => {
    const plan = v2Sample();
    const hero = plan.pages[0].sections.find((s) => s.type === 'hero')!;
    const content = hero.content as HeroContent;
    content.image = '';
    content.extraSlides = [
      {
        title: 'Deux',
        subtitle: '',
        ctaLabel: '',
        image: '/api/files/images/s/2.png',
        imageAlt: 'A',
      },
      { title: 'Trois', subtitle: '', ctaLabel: '', image: '', imageAlt: '' },
    ];
    const snapshot = takeSnapshot({ logoPath: null, logoAlt: null, fullDomain: null }, plan);
    expect([...snapshotFiles(snapshot, pathFromUrl)]).toEqual(['images/s/2.png']);
    expect(sectionImagesOf(content)).toEqual(['/api/files/images/s/2.png']);
    expect(
      sectionImagesOf({ image: 'x', extraSlides: [null, { image: 3 }, { image: 'y' }] }),
    ).toEqual(['x', 'y']);
    expect(sectionImagesOf(null)).toEqual([]);
    expect(
      sectionImagesOf({
        title: 'Galerie',
        images: [{ image: 'g1' }, null, { image: '' }, { image: 'g2' }],
      }),
    ).toEqual(['g1', 'g2']);
  });

  it('keeps the social links, and leaves them out when there are none (step 38, T082)', () => {
    const plan = v2Sample();
    const site = { logoPath: null, logoAlt: null, fullDomain: null };
    const without = takeSnapshot({ ...site, facebook: null, whatsapp: '' }, plan);
    expect('socials' in without).toBe(false);
    // A snapshot taken before the social links equals a draft that has none.
    expect(snapshotsDiffer(takeSnapshot(site, plan), without)).toBe(false);
    const withLinks = takeSnapshot(
      { ...site, instagram: 'https://instagram.com/x', whatsapp: '06 12 34 56 78' },
      plan,
    );
    expect(withLinks.socials).toEqual({
      instagram: 'https://instagram.com/x',
      whatsapp: '06 12 34 56 78',
    });
    expect(readSnapshot(JSON.parse(JSON.stringify(withLinks)))).toEqual(withLinks);
    expect(snapshotsDiffer(without, withLinks)).toBe(true);
    // A stored value that no longer passes the rule is dropped when read.
    const stored = { ...withLinks, socials: { facebook: 'https://evil.fr/x' } };
    expect('socials' in readSnapshot(stored)!).toBe(false);
  });

  it('keeps the active custom design, and leaves it out for the standard template (step 37)', () => {
    const plan = v2Sample();
    const site = { logoPath: null, logoAlt: null, fullDomain: null };
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const siteId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const design = {
      id,
      htmlPath: `designs/${siteId}/${id}/index.html`,
      cssPath: `designs/${siteId}/${id}/style.css`,
      htmlHash: 'a'.repeat(64),
      cssHash: 'b'.repeat(64),
    };
    const standard = takeSnapshot(site, plan, null);
    expect('design' in standard).toBe(false);
    expect(snapshotsDiffer(takeSnapshot(site, plan), standard)).toBe(false);
    const custom = takeSnapshot(site, plan, design);
    expect(readSnapshot(JSON.parse(JSON.stringify(custom)))).toEqual(custom);
    expect(snapshotsDiffer(standard, custom)).toBe(true);
    // A stored design of another shape (a path outside designs/, a bad hash) is dropped when read.
    for (const bad of [
      { ...design, htmlPath: '../../etc/passwd' },
      { ...design, cssPath: design.htmlPath },
      { ...design, htmlHash: 'x' },
      { ...design, id: 'nope' },
      'design',
    ]) {
      expect('design' in readSnapshot({ ...custom, design: bad })!).toBe(false);
    }
  });

  it('reads nothing from a missing or broken snapshot', () => {
    expect(readSnapshot(null)).toBeNull();
    expect(readSnapshot({ version: 2, plan: v2Sample() })).toBeNull();
    expect(readSnapshot({ version: 1, plan: { pages: [] } })).toBeNull();
    expect(snapshotFiles(null, pathFromUrl).size).toBe(0);
  });

  it('opens the public routes to published sites and to the owner only', () => {
    const draft = { status: 'draft' as const, clientId: 'owner', subscription: null };
    expect(isPubliclyReachable(draft, null)).toBe(false);
    expect(isPubliclyReachable(draft, 'someone-else')).toBe(false);
    expect(isPubliclyReachable(draft, 'owner')).toBe(true);
    expect(isPubliclyReachable({ ...draft, status: 'published' }, null)).toBe(true);
  });

  it('closes the public routes of a site whose trial ended unpaid, except to its owner', () => {
    const trial = (trialEndsAt: Date, status: string | null = null) => ({
      status: 'published' as const,
      clientId: 'owner',
      subscription: { trialEndsAt, status, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    });
    const past = new Date(Date.now() - 1000);
    expect(isPubliclyReachable(trial(new Date(Date.now() + 60_000)), null)).toBe(true);
    expect(isPubliclyReachable(trial(past), null)).toBe(false);
    expect(isPubliclyReachable(trial(past), 'someone-else')).toBe(false);
    expect(isPubliclyReachable(trial(past), 'owner')).toBe(true);
    expect(isPubliclyReachable(trial(past, 'active'), null)).toBe(true);
  });
});
