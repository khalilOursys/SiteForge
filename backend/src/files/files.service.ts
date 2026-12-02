import { randomUUID } from 'node:crypto';
import { createReadStream, type ReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LOGO_CONTENT_TYPES, type LogoKind } from './logo-file';

export const FILE_NOT_FOUND_MESSAGE = 'Fichier introuvable.';

/**
 * Folders of stored images: site logos (step 05), and category and product images (step 12,
 * decision `product-images`).
 */
export type ImageFolder = 'logos' | 'products';

/**
 * The only paths this service ever writes, and the only ones it serves:
 * `<logos|products>/<siteId>/<uuid>.<png|jpg|svg>`. Anything else (`..`, backslashes, other
 * folders) is refused before touching the disk.
 */
const STORED_PATH =
  /^(logos|products)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|svg)$/;

export interface StoredFile {
  stream: ReadStream;
  size: number;
  contentType: string;
}

/**
 * Uploaded files on the local disk under DATA_DIR (`./data` in dev, gitignored; `/data` in prod).
 * The database stores the path relative to DATA_DIR, so the root can move (and later become
 * object storage, step 29) without rewriting rows.
 */
@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  readonly root: string;

  constructor(config: ConfigService) {
    // Relative to the working directory: backend/ for every npm script and for Jest.
    this.root = resolve(config.get<string>('DATA_DIR') || './data');
  }

  /** Writes a new logo and returns its relative path. Each upload gets a fresh name. */
  saveLogo(siteId: string, kind: LogoKind, data: Buffer): Promise<string> {
    return this.saveImage('logos', siteId, kind, data);
  }

  /** Writes a new image of a site and returns its relative path, always a fresh name. */
  async saveImage(
    folder: ImageFolder,
    siteId: string,
    kind: LogoKind,
    data: Buffer,
  ): Promise<string> {
    const path = `${folder}/${siteId.toLowerCase()}/${randomUUID()}.${kind}`;
    const absolute = this.absolute(path);
    if (!absolute) throw new Error(`Refusing to write ${path}`);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, data, { flag: 'wx' });
    return path;
  }

  /** Deletes stored files (see `remove()`), one after the other. */
  async removeAll(paths: Iterable<string | null | undefined>): Promise<void> {
    for (const path of paths) if (path) await this.remove(path);
  }

  /** Deletes a stored file. A missing file or a path of another shape is ignored (and logged). */
  async remove(path: string): Promise<void> {
    const absolute = this.absolute(path);
    if (!absolute) {
      this.logger.warn(`Not deleting unexpected path ${JSON.stringify(path)}`);
      return;
    }
    try {
      await rm(absolute, { force: true });
    } catch (error) {
      this.logger.error(`Could not delete ${path}: ${String(error)}`);
    }
  }

  /** Opens a stored file for serving, or 404 in French. */
  async open(path: string): Promise<StoredFile> {
    const absolute = this.absolute(path);
    const info = absolute ? await stat(absolute).catch(() => null) : null;
    if (!absolute || !info?.isFile()) throw new NotFoundException(FILE_NOT_FOUND_MESSAGE);
    const kind = path.slice(path.lastIndexOf('.') + 1) as LogoKind;
    return {
      stream: createReadStream(absolute),
      size: info.size,
      contentType: LOGO_CONTENT_TYPES[kind],
    };
  }

  /** The absolute path of a well-formed stored path inside the root, or null. */
  absolute(path: string): string | null {
    if (!STORED_PATH.test(path)) return null;
    const absolute = resolve(this.root, path);
    return absolute.startsWith(this.root + sep) ? absolute : null;
  }
}
