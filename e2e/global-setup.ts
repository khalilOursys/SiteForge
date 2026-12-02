import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

/** Starts each run with an empty DATA_DIR and output folder (both gitignored). */
export default function globalSetup(): void {
  const here = import.meta.dirname;
  rmSync(path.join(here, '.data'), { recursive: true, force: true });
  mkdirSync(path.join(here, '.data'), { recursive: true });
  rmSync(path.join(here, '.output', 'screens'), { recursive: true, force: true });
}
