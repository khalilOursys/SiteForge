import { createHash, randomUUID } from 'node:crypto';
import { designContractSource } from '@siteforge/shared';
import type { FilesService } from '../src/files/files.service';
import type { PrismaService } from '../src/prisma/prisma.service';

// Step 37 (T071): a complete custom design that passes `checkDesignTemplate()` (decision
// `design-full`): the neutral contract with a few classes of its own, for the e2e tests.

export const DESIGN_HTML = designContractSource()
  .replace('<body data-theme="{{theme}}">', '<body class="dz" data-theme="{{theme}}">')
  .replace('<header data-sf="header">', '<header class="dz-header" data-sf="header">')
  .replace(
    '<section id="{{section.anchor}}" data-sf-variant="{{section.variant}}">',
    '<section class="dz-hero" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">',
  )
  .replace('{{#if pageBand}}\n<div>', '{{#if pageBand}}\n<div class="dz-band">')
  .replace('<footer id="{{section.anchor}}"', '<footer class="dz-footer" id="{{section.anchor}}"');

export const DESIGN_CSS = `:root{--sf-surface:#fbf7f0;}
.dz-header{display:flex;gap:1rem;}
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
