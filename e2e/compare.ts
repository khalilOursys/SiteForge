// Side-by-side comparison of two screenshot sets kept in e2e/.baseline/ (step 36, decision
// `screens-baseline`): writes e2e/.output/compare/index.html with each screen of the old and the
// new set next to each other, per width, the screen audit counts (overflow, small targets, tiny
// text, axe) of both, and the screens found on one side only. The images are linked, not copied.
// Usage: npm run e2e:compare -- <old> <new> [--out <dir>]
//   e.g. npm run e2e:compare -- before-step-35/stub after-step-35/stub
// <old> and <new> are folders under e2e/.baseline/ (or any path) holding desktop-1280/ and mobile-375/.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ScreenAudit } from './flows';

const PROJECTS = ['desktop-1280', 'mobile-375'] as const;
const PROJECT_LABELS: Record<(typeof PROJECTS)[number], string> = {
  'desktop-1280': 'Ordinateur (1280 px)',
  'mobile-375': 'Mobile (375 px)',
};
const baselineDir = path.join(import.meta.dirname, '.baseline');

function usage(message: string): never {
  console.error(`${message}\nUsage: npm run e2e:compare -- <old> <new> [--out <dir>]`);
  process.exit(1);
}

const args = process.argv.slice(2);
const outFlag = args.indexOf('--out');
const outDir =
  outFlag >= 0
    ? path.resolve(args.splice(outFlag, 2)[1] ?? usage('--out needs a folder.'))
    : path.join(import.meta.dirname, '.output', 'compare');
if (args.length !== 2) usage('Give two screenshot sets.');

/** A set name under e2e/.baseline/, else a path as given. */
function resolveSet(name: string): string {
  const inBaseline = path.join(baselineDir, name);
  const dir = existsSync(inBaseline) ? inBaseline : path.resolve(name);
  if (!PROJECTS.some((p) => existsSync(path.join(dir, p)))) {
    usage(`No ${PROJECTS.join(' or ')} folder in ${dir}.`);
  }
  return dir;
}

const [oldName, newName] = args as [string, string];
const oldDir = resolveSet(oldName);
const newDir = resolveSet(newName);

interface Shot {
  png: string;
  audit?: ScreenAudit;
}

function readSet(dir: string, project: string): Map<string, Shot> {
  const shots = new Map<string, Shot>();
  const projectDir = path.join(dir, project);
  if (!existsSync(projectDir)) return shots;
  for (const file of readdirSync(projectDir)) {
    if (!file.endsWith('.png')) continue;
    const screen = file.slice(0, -4);
    const json = path.join(projectDir, `${screen}.json`);
    shots.set(screen, {
      png: path.join(projectDir, file),
      audit: existsSync(json) ? (JSON.parse(readFileSync(json, 'utf8')) as ScreenAudit) : undefined,
    });
  }
  return shots;
}

/** Screen groups, in page order, from the screen name prefixes used by e2e/flows.ts. */
const GROUPS: { label: string; test: (screen: string) => boolean }[] = [
  { label: 'Sites d’exemple publiés', test: (s) => /^[ve]1\d-/.test(s) },
  { label: 'Thèmes (étape 35)', test: (s) => s.startsWith('t-') },
  { label: 'Créateur', test: (s) => /^[ve]?0\d\w?-/.test(s) },
  { label: 'Pages légales', test: (s) => s.startsWith('l-') },
];
const groupOf = (screen: string): string =>
  GROUPS.find((g) => g.test(screen))?.label ?? 'Autres écrans';
const groupOrder = [...GROUPS.map((g) => g.label), 'Autres écrans'];

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** The image's URL relative to the page (the page stays next to e2e/.baseline/, links work offline). */
function imageHref(png: string): string {
  const relative = path.relative(outDir, png).split(path.sep).join('/');
  return path.isAbsolute(relative) ? pathToFileURL(png).href : encodeURI(relative);
}

function auditBadges(audit: ScreenAudit | undefined): string {
  if (!audit) return '<span class="badge muted">pas d’audit</span>';
  const serious = audit.axe.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const badges = [
    [`débordement ${audit.overflowing.length}`, audit.overflowing.length > 0],
    [`cibles &lt; 44 px ${audit.smallTargets.length}`, false],
    [`texte &lt; 12 px ${audit.tinyText.length}`, audit.tinyText.length > 0],
    [`axe ${audit.axe.length} (dont graves ${serious.length})`, serious.length > 0],
  ] as const;
  const title = audit.axe.map((v) => `${v.impact} · ${v.id}`).join('\n');
  return badges
    .map(
      ([text, bad], i) =>
        `<span class="badge${bad ? ' bad' : ''}"${i === 3 && title ? ` title="${escapeHtml(title)}"` : ''}>${text}</span>`,
    )
    .join(' ');
}

function cell(shot: Shot | undefined, side: string): string {
  if (!shot) return `<div class="cell missing">Absent de « ${escapeHtml(side)} »</div>`;
  const href = imageHref(shot.png);
  return `<div class="cell"><div class="badges">${auditBadges(shot.audit)}</div><a href="${href}" target="_blank" rel="noopener"><img src="${href}" loading="lazy" alt=""></a></div>`;
}

let summary = '';
let body = '';
for (const project of PROJECTS) {
  const oldShots = readSet(oldDir, project);
  const newShots = readSet(newDir, project);
  const screens = [...new Set([...oldShots.keys(), ...newShots.keys()])].sort();
  if (screens.length === 0) continue;
  const onlyOld = screens.filter((s) => !newShots.has(s));
  const onlyNew = screens.filter((s) => !oldShots.has(s));
  const both = screens.length - onlyOld.length - onlyNew.length;

  summary += `<li><a href="#${project}">${PROJECT_LABELS[project]}</a> : ${both} écrans des deux côtés, ${onlyOld.length} seulement avant, ${onlyNew.length} seulement après.</li>`;
  body += `<h2 id="${project}">${PROJECT_LABELS[project]}</h2>`;
  const list = (title: string, names: string[]): string =>
    names.length
      ? `<p><strong>${title} (${names.length}) :</strong> ${names.map((n) => `<a href="#${project}-${escapeHtml(n)}"><code>${escapeHtml(n)}</code></a>`).join(', ')}</p>`
      : `<p><strong>${title} :</strong> aucun.</p>`;
  body += `<div class="missing-lists">${list(`Seulement dans « ${escapeHtml(oldName)} »`, onlyOld)}${list(`Seulement dans « ${escapeHtml(newName)} »`, onlyNew)}</div>`;

  for (const group of groupOrder) {
    const inGroup = screens.filter((s) => groupOf(s) === group);
    if (inGroup.length === 0) continue;
    body += `<h3>${group} <small>(${inGroup.length})</small></h3>`;
    for (const screen of inGroup) {
      body += `<section class="row ${project}" id="${project}-${escapeHtml(screen)}"><h4><code>${escapeHtml(screen)}</code></h4><div class="pair">${cell(oldShots.get(screen), oldName)}${cell(newShots.get(screen), newName)}</div></section>`;
    }
  }
}

const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Comparaison des captures : ${escapeHtml(oldName)} → ${escapeHtml(newName)}</title>
<style>
  :root { color-scheme: light dark; --line: #d0d4da; --muted: #667085; --bad: #b42318; }
  body { font: 15px/1.5 system-ui, sans-serif; margin: 0 auto; padding: 1.5rem; max-width: 1500px; }
  header { position: sticky; top: 0; z-index: 1; background: Canvas; border-bottom: 1px solid var(--line); padding-bottom: .5rem; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; font-weight: 600; }
  h1 { font-size: 1.3rem; margin: 0 0 .25rem; }
  h2 { margin-top: 2.5rem; border-bottom: 2px solid currentColor; }
  h3 { margin-top: 2rem; }
  h4 { margin: 0 0 .4rem; font-size: 1rem; }
  .row { border-top: 1px solid var(--line); padding: 1rem 0; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; align-items: start; }
  .cell img { width: 100%; height: auto; border: 1px solid var(--line); display: block; }
  .mobile-375 .cell img { max-width: 390px; }
  .cell.missing { border: 2px dashed var(--line); color: var(--muted); padding: 2rem; text-align: center; }
  .badges { margin-bottom: .4rem; }
  .badge { display: inline-block; font-size: 12px; padding: 0 .4rem; border: 1px solid var(--line); border-radius: 4px; }
  .badge.bad { border-color: var(--bad); color: var(--bad); font-weight: 600; }
  .badge.muted { color: var(--muted); }
  code { font-size: .95em; }
</style>
</head>
<body>
<header>
  <h1>Comparaison des captures</h1>
  <div class="cols"><span>Avant : ${escapeHtml(oldName)}</span><span>Après : ${escapeHtml(newName)}</span></div>
</header>
<p>Images en pleine page ; cliquer sur une capture l’ouvre en taille réelle. Les pastilles reprennent
l’audit de chaque écran (<code>e2e/flows.ts</code>) ; en rouge : débordement horizontal, texte de
moins de 12 px ou violation axe grave ou critique (survoler la pastille axe pour la liste).</p>
<ul>${summary}</ul>
${body}
</body>
</html>
`;

mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'index.html');
writeFileSync(outFile, html);
console.log(`Written ${outFile}`);
