import { randomUUID } from 'node:crypto';
import { createReadStream, type ReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IMAGE_CONTENT_TYPES, type ImageKind } from './logo-file';

export const FILE_NOT_FOUND_MESSAGE = 'Fichier introuvable.';

/**
 * Folders of stored images, one sub-folder per site: logos (step 05), category and product
 * images (step 12, decision `product-images`), and the images of the plan's sections (step 12).
 */
export const IMAGE_FOLDERS = ['logos', 'products', 'images'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SITE_ID = new RegExp(`^${UUID}$`);

/**
 * The only paths this service ever writes, and the only ones it serves:
 * `<logos|products|images>/<siteId>/<uuid>.<png|jpg|svg|webp>`. Anything else (`..`, backslashes,
 * other folders) is refused before touching the disk.
 */
const STORED_PATH = new RegExp(
  `^(${IMAGE_FOLDERS.join('|')})/${UUID}/${UUID}\\.(png|jpg|svg|webp)$`,
);

/**
 * The custom designs' files (step 37, T071, decision `design-storage`):
 * `designs/<siteId>/<designId>/(index.html|style.css)`. Never served raw (`open()` and
 * `absolute()` refuse them): they reach a browser only filled by `renderSitePage()`.
 */
export const DESIGNS_FOLDER = 'designs';
const DESIGN_PATH = new RegExp(`^${DESIGNS_FOLDER}/${UUID}/${UUID}/(index\\.html|style\\.css)$`);

/** The two files of a design, relative to DATA_DIR. */
export interface DesignPaths {
  htmlPath: string;
  cssPath: string;
}

/** Prefix of the URLs files are served at (`FilesController`). */
export const FILES_URL_PREFIX = '/api/files/';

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
  saveLogo(siteId: string, kind: ImageKind, data: Buffer): Promise<string> {
    return this.saveImage('logos', siteId, kind, data);
  }

  /** Writes a new image of a site and returns its relative path, always a fresh name. */
  async saveImage(
    folder: ImageFolder,
    siteId: string,
    kind: ImageKind,
    data: Buffer,
  ): Promise<string> {
    const path = `${folder}/${siteId.toLowerCase()}/${randomUUID()}.${kind}`;
    const absolute = this.absolute(path);
    if (!absolute) throw new Error(`Refusing to write ${path}`);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, data, { flag: 'wx' });
    return path;
  }

  /**
   * Deletes every stored file of a site (all its folders, its custom designs included), referenced
   * or not. Used when the site itself is deleted.
   */
  async removeSiteFiles(siteId: string): Promise<void> {
    const id = siteId.toLowerCase();
    if (!SITE_ID.test(id)) {
      this.logger.warn(`Not deleting files of unexpected site id ${JSON.stringify(siteId)}`);
      return;
    }
    for (const folder of [...IMAGE_FOLDERS, DESIGNS_FOLDER]) {
      const absolute = resolve(this.root, folder, id);
      if (!absolute.startsWith(this.root + sep)) continue;
      try {
        await rm(absolute, { recursive: true, force: true });
      } catch (error) {
        this.logger.error(`Could not delete ${folder}/${id}: ${String(error)}`);
      }
    }
  }

  /**
   * The stored files of one folder of a site, with their last change time (ms), or [] when the
   * folder doesn't exist. Only names of the stored shape are listed.
   */
  async listSiteFolder(
    folder: ImageFolder,
    siteId: string,
  ): Promise<{ path: string; modifiedAt: number }[]> {
    const id = siteId.toLowerCase();
    if (!SITE_ID.test(id)) return [];
    let names: string[];
    try {
      names = await readdir(resolve(this.root, folder, id));
    } catch {
      return [];
    }
    const files: { path: string; modifiedAt: number }[] = [];
    for (const name of names) {
      const path = `${folder}/${id}/${name}`;
      const absolute = this.absolute(path);
      if (!absolute) continue;
      try {
        files.push({ path, modifiedAt: (await stat(absolute)).mtimeMs });
      } catch {
        // Deleted meanwhile.
      }
    }
    return files;
  }

  /** The stored path behind a served URL (`/api/files/<path>`), or null for any other URL. */
  pathFromUrl(url: string | null | undefined): string | null {
    if (!url?.startsWith(FILES_URL_PREFIX)) return null;
    const path = url.slice(FILES_URL_PREFIX.length);
    return STORED_PATH.test(path) ? path : null;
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
    const kind = path.slice(path.lastIndexOf('.') + 1) as ImageKind;
    return {
      stream: createReadStream(absolute),
      size: info.size,
      contentType: IMAGE_CONTENT_TYPES[kind],
    };
  }

  /** The paths a design's files get (lowercased ids), or null for ids of another shape. */
  designPaths(siteId: string, designId: string): DesignPaths | null {
    const site = siteId.toLowerCase();
    const design = designId.toLowerCase();
    if (!SITE_ID.test(site) || !SITE_ID.test(design)) return null;
    const folder = `${DESIGNS_FOLDER}/${site}/${design}`;
    return { htmlPath: `${folder}/index.html`, cssPath: `${folder}/style.css` };
  }

  /**
   * Writes a design's two files once, in a new folder: an existing folder makes it throw before
   * anything is written (EEXIST), and the files use the flag `wx`. If a write fails, the new
   * folder is removed and the error rethrown.
   */
  async saveDesign(
    siteId: string,
    designId: string,
    html: string,
    css: string,
  ): Promise<DesignPaths> {
    const paths = this.designPaths(siteId, designId);
    const htmlFile = paths && this.designAbsolute(paths.htmlPath);
    const cssFile = paths && this.designAbsolute(paths.cssPath);
    if (!paths || !htmlFile || !cssFile) {
      throw new Error(`Refusing to write the design ${siteId}/${designId}`);
    }
    const folder = dirname(htmlFile);
    await mkdir(dirname(folder), { recursive: true });
    // Not recursive: an existing folder (EEXIST) is someone else's design and stays untouched.
    await mkdir(folder);
    try {
      await writeFile(htmlFile, html, { encoding: 'utf8', flag: 'wx' });
      await writeFile(cssFile, css, { encoding: 'utf8', flag: 'wx' });
    } catch (error) {
      await this.removeDesign(siteId, designId);
      throw error;
    }
    return paths;
  }

  /** Reads a design's two files, or 404 in French when either is missing or a path is unexpected. */
  async readDesign(paths: DesignPaths): Promise<{ html: string; css: string }> {
    const htmlFile = this.designAbsolute(paths.htmlPath);
    const cssFile = this.designAbsolute(paths.cssPath);
    if (!htmlFile || !cssFile) throw new NotFoundException(FILE_NOT_FOUND_MESSAGE);
    try {
      const [html, css] = await Promise.all([
        readFile(htmlFile, 'utf8'),
        readFile(cssFile, 'utf8'),
      ]);
      return { html, css };
    } catch {
      throw new NotFoundException(FILE_NOT_FOUND_MESSAGE);
    }
  }

  /** Deletes a design's folder (both files). Ids of another shape are ignored (and logged). */
  async removeDesign(siteId: string, designId: string): Promise<void> {
    const paths = this.designPaths(siteId, designId);
    const file = paths && this.designAbsolute(paths.htmlPath);
    if (!file) {
      this.logger.warn(`Not deleting unexpected design ${JSON.stringify(`${siteId}/${designId}`)}`);
      return;
    }
    try {
      await rm(dirname(file), { recursive: true, force: true });
    } catch (error) {
      this.logger.error(`Could not delete the design ${siteId}/${designId}: ${String(error)}`);
    }
  }

  /** The absolute path of a well-formed design file path inside the root, or null. */
  private designAbsolute(path: string): string | null {
    if (!DESIGN_PATH.test(path)) return null;
    const absolute = resolve(this.root, path);
    return absolute.startsWith(this.root + sep) ? absolute : null;
  }

  /**
   * The bytes of a stored image or design file (`images/<siteId>/<uuid>.png`,
   * `designs/<siteId>/<designId>/style.css`), or null when the path is malformed or the file is
   * gone. For the site export (step 31).
   */
  async readStored(path: string): Promise<Buffer | null> {
    const absolute = this.absolute(path) ?? this.designAbsolute(path);
    if (!absolute) return null;
    try {
      return await readFile(absolute);
    } catch {
      return null;
    }
  }

  /** The absolute path of a well-formed stored path inside the root, or null. */
  absolute(path: string): string | null {
    if (!STORED_PATH.test(path)) return null;
    const absolute = resolve(this.root, path);
    return absolute.startsWith(this.root + sep) ? absolute : null;
  }
}
