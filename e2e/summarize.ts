// Prints a Markdown summary of the last run's screen audits (e2e/.output/screens/<project>/*.json),
// used for docs/qa/mobile-375.md and docs/qa/accessibilite.md (axe).
// Usage: npx tsx e2e/summarize.ts [project] (default mobile-375).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ScreenAudit } from './flows';

const project = process.argv[2] ?? 'mobile-375';
const dir = path.join(import.meta.dirname, '.output', 'screens', project);
if (!existsSync(dir)) {
  console.error(`No screens for ${project}: run npm run e2e first.`);
  process.exit(1);
}
const audits = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as ScreenAudit);

console.log(
  `| Écran | Largeur page / écran | Hors écran | Cibles < 44 px | dont < 24 px | Texte < 12 px |`,
);
console.log(`|---|---|---|---|---|---|`);
for (const a of audits) {
  const tiny = a.smallTargets.filter((t) => t.tiny).length;
  console.log(
    `| ${a.screen} | ${a.scrollWidth} / ${a.viewportWidth} | ${a.overflowing.length} | ${a.smallTargets.length} | ${tiny} | ${a.tinyText.length} |`,
  );
}

// Each distinct small target once, with the first screen it appears on.
const seen = new Map<string, { screen: string; t: ScreenAudit['smallTargets'][number] }>();
for (const a of audits) {
  for (const t of a.smallTargets) {
    const key = `${t.text}|${t.width}x${t.height}`;
    if (!seen.has(key)) seen.set(key, { screen: a.screen, t });
  }
}
console.log(`\nCibles < 44 px (distinctes) :\n`);
for (const { screen, t } of seen.values()) {
  console.log(
    `- ${t.tiny ? '**< 24 px** ' : ''}${t.width}×${t.height} « ${t.text || t.selector} » (${screen})`,
  );
}

// axe (T025): violations per screen, by impact; the sample sites must have no serious or critical.
const impacts = ['critical', 'serious', 'moderate', 'minor'] as const;
console.log(`
axe (WCAG 2.0/2.1 A et AA + bonnes pratiques) :
`);
console.log(`| Écran | Critiques | Graves | Modérées | Mineures |`);
console.log(`|---|---|---|---|---|`);
for (const a of audits) {
  const count = (impact: string) =>
    (a.axe ?? []).filter((v) => v.impact === impact).reduce((n, v) => n + v.nodes.length, 0);
  console.log(`| ${a.screen} | ${impacts.map(count).join(' | ')} |`);
}
for (const a of audits) {
  for (const v of a.axe ?? []) {
    console.log(
      `- ${a.screen} : ${v.id} (${v.impact}) — ${v.nodes.map((n) => n.target).join(', ')}`,
    );
  }
}
