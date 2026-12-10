import { createHash, randomUUID } from 'node:crypto';
import type { FilesService } from '../src/files/files.service';
import type { PrismaService } from '../src/prisma/prisma.service';

// Step 37 (T071): a small custom design that passes `checkDesignTemplate()` (its own skeleton,
// hero, contact and footer; the other blocks come from the standard template), for the e2e tests.

export const DESIGN_HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{{> head}}
</head>
<body class="sf dz" data-theme="{{theme}}">
<header class="dz-header" data-sf="header">
  <a class="dz-logo" href="/">{{site.name}}</a>
  <nav aria-label="Navigation principale"><ul>{{#each nav}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}</ul></nav>
  {{#if site.shop}}{{> search}}{{> account-link}}{{> cart}}{{/if}}
</header>
{{#if site.shop}}{{> shop-dialogs}}{{/if}}
<main id="sf-main" tabindex="-1">
{{#if pageBand}}<div class="dz-band"><h1>{{pageBand.title}}</h1></div>{{/if}}
{{> sections}}
{{#if reassurance}}<ul class="dz-reassure">{{#each reassurance}}<li>{{this.title}}</li>{{/each}}</ul>{{/if}}
</main>
{{> footer}}
</body>
</html>
{{#define hero}}
<section class="dz-hero" id="{{section.anchor}}">{{#each section.slides}}<h1>{{this.title}}</h1>{{/each}}</section>
{{/define}}
{{#define contact}}
<section class="dz-contact" id="{{section.anchor}}"><h2>{{section.title}}</h2>{{> contact-form}}</section>
{{/define}}
{{#define footer}}
<footer class="dz-footer" id="{{section.anchor}}"><p>{{site.name}}</p><ul>{{#each legalLinks}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}</ul></footer>
{{/define}}
`;

export const DESIGN_CSS = `.dz-header{display:flex;gap:1rem;}
.dz-hero h1{font-family:'Fraunces Variable', Georgia, serif;}`;

export const sha256Hex = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * Writes a ready design for `siteId` (files and row, as part C's generation will) and returns its
 * id. `active`: also make it the draft's design.
 */
export async function createReadyDesign(
  prisma: PrismaService,
  files: FilesService,
  siteId: string,
  { html = DESIGN_HTML, css = DESIGN_CSS, number = 1, active = true } = {},
): Promise<string> {
  const id = randomUUID();
  const paths = await files.saveDesign(siteId, id, html, css);
  await prisma.siteDesign.create({
    data: {
      id,
      siteId,
      status: 'ready',
      number,
      source: 'stub',
      model: 'stub',
      attempts: 1,
      ...paths,
      htmlHash: sha256Hex(html),
      cssHash: sha256Hex(css),
      readyAt: new Date(),
    },
  });
  if (active) await prisma.site.update({ where: { id: siteId }, data: { activeDesignId: id } });
  return id;
}
