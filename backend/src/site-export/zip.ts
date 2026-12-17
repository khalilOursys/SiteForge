import type { Writable } from 'node:stream';
import { ZipArchive } from 'archiver';
import type { ExportFile } from './export-sources';

/**
 * Streams `files` into `out` as a zip (decision `export-zip-lib`), each under `folder/`, so
 * unpacking gives one project folder. Resolves once the archive is written; rejects (and destroys
 * `out`) on an archive error, after the headers may already have gone.
 */
export async function writeZip(
  out: Writable,
  folder: string,
  files: readonly ExportFile[],
): Promise<void> {
  const archive = new ZipArchive({ zlib: { level: 6 } });
  const failed = new Promise<never>((_resolve, reject) => {
    archive.on('error', (error) => {
      out.destroy(error);
      reject(error);
    });
  });
  const done = new Promise<void>((resolve) => out.on('finish', () => resolve()));
  archive.pipe(out);
  for (const file of files) {
    archive.append(file.content, { name: `${folder}/${file.path}` });
  }
  await Promise.race([archive.finalize(), failed]);
  await Promise.race([done, failed]);
}
