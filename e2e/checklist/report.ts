import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Prints the results of the checklist run (e2e/.output/checklist/<project>.json), one line per
// item: id, desktop, mobile, notes. Run: npx tsx e2e/checklist/report.ts
interface ItemResult {
  status: string;
  note: string;
}
const dir = path.join(import.meta.dirname, '..', '.output', 'checklist');
const load = (project: string): Record<string, ItemResult> => {
  const file = path.join(dir, `${project}.json`);
  return existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, ItemResult>)
    : {};
};
const desktop = load('desktop-1280');
const mobile = load('mobile-375');
const ids = [...new Set([...Object.keys(desktop), ...Object.keys(mobile)])].sort((a, b) => {
  const [a1, a2] = a.split('.').map((n) => parseFloat(n));
  const [b1, b2] = b.split('.').map((n) => parseFloat(n));
  return a1 - b1 || a2 - b2 || a.localeCompare(b);
});
for (const id of ids) {
  const d = desktop[id];
  const m = mobile[id];
  console.log(
    [
      id,
      d?.status ?? '—',
      m?.status ?? '—',
      d?.note ?? '',
      m && m.status !== 's.o.' && m.note !== d?.note ? `[375] ${m.note}` : '',
    ].join(' | '),
  );
}
