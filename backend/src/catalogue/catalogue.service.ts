import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CATALOGUE_LIMITS,
  CATALOGUE_MESSAGES,
  categoryCreateSchema,
  categoryOrderSchema,
  categoryUpdateSchema,
  compareAtPriceError,
  eurosToCents,
  productCreateSchema,
  productImageOrderSchema,
  productImageUpdateSchema,
  productUpdateSchema,
  checkoutSettingsOf,
  visibleCatalogue,
  type PublicShopCatalogue,
  type ShopCatalogue,
  type ShopCategory,
  type ShopProduct,
} from '@siteforge/shared';
import type { Category, Prisma } from '../generated/prisma/client';
import { FilesService } from '../files/files.service';
import { checkUploadedImage, PRODUCT_IMAGE_RULES } from '../files/uploaded-image';
import { PrismaService } from '../prisma/prisma.service';
import { isPubliclyReachable, reachableSelect } from '../publishing/published-snapshot';
import { SITE_NOT_FOUND_MESSAGE } from '../sites/sites.service';
import { toShopCategory, toShopProduct, type ProductWithImages } from './catalogue.mappers';
import { parseBody } from './parse-body';
import { PAYMENT_SELECT, paymentConfigOf, type PublicShop } from './shop-payment-config';

export const CATEGORY_NOT_FOUND_MESSAGE = 'Catégorie introuvable.';
export const PRODUCT_NOT_FOUND_MESSAGE = 'Produit introuvable.';
export const IMAGE_NOT_FOUND_MESSAGE = 'Image introuvable.';
/** Public routes of a site that isn't a Pack 2 shop. */
export const SHOP_NOT_FOUND_MESSAGE = 'Boutique introuvable.';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WITH_IMAGES = { images: { orderBy: { position: 'asc' } } } as const;

/**
 * The Pack 2 catalogue of a site (step 12): categories on two levels, products with their images.
 * Owner methods take a site id already checked with `SitesService.findOwned()`. Every owner write
 * also bumps the site's `updatedAt`, as the prototype did, so the sites list stays in order.
 */
@Injectable()
export class CatalogueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  // -------------------------------------------------------------------------------------------
  // Reading

  /** Everything, hidden categories and drafts included (the owner's Step 7). */
  async getCatalogue(siteId: string): Promise<ShopCatalogue> {
    const [categories, products] = await Promise.all([
      this.prisma.category.findMany({
        where: { siteId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.product.findMany({
        where: { siteId },
        include: WITH_IMAGES,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
    ]);
    return {
      categories: categories.map(toShopCategory),
      products: products.map(toShopProduct),
    };
  }

  /**
   * What a storefront visitor may see (`visibleCatalogue()` from `shared`): visible categories
   * that hold an active product, and the active products of those categories. 404 for an unknown
   * site, and for a site that isn't a Pack 2 shop. Only a published shop answers, or a draft to its
   * owner (`viewerClientId`, the builder's preview; step 13).
   */
  async getPublicCatalogue(
    siteId: string,
    viewerClientId: string | null,
  ): Promise<PublicShopCatalogue> {
    const shop = await this.findShop(siteId, viewerClientId);
    return {
      ...visibleCatalogue(await this.getCatalogue(siteId)),
      checkout: checkoutSettingsOf(shop.payment),
    };
  }

  /**
   * A Pack 2 site for the public routes, or 404: unknown, not published or blocked for its unpaid
   * subscription (unless `viewerClientId` owns it; T022–T023, T093), or not a shop.
   */
  async findShop(siteId: string, viewerClientId: string | null): Promise<PublicShop> {
    if (!UUID_PATTERN.test(siteId)) throw new NotFoundException(SITE_NOT_FOUND_MESSAGE);
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, deletedAt: null },
      select: { id: true, pack: true, name: true, ...reachableSelect, ...PAYMENT_SELECT },
    });
    if (!site || !isPubliclyReachable(site, viewerClientId)) {
      throw new NotFoundException(SITE_NOT_FOUND_MESSAGE);
    }
    if (site.pack !== 'ecommerce') throw new NotFoundException(SHOP_NOT_FOUND_MESSAGE);
    return {
      id: site.id,
      name: site.name,
      subdomain: site.subdomain,
      stripeAccountId: site.stripeAccountId,
      payment: paymentConfigOf(site),
    };
  }

  // -------------------------------------------------------------------------------------------
  // Categories

  /**
   * 400 with French messages; the parent must be a level-1 category of the site. Without a
   * `position`, the category goes after its siblings.
   */
  async createCategory(siteId: string, body: unknown): Promise<ShopCategory> {
    const input = parseBody(categoryCreateSchema, body);
    if (input.parentId) await this.assertParent(siteId, input.parentId, null);
    const position = input.position ?? (await this.nextPosition(siteId, input.parentId));
    const [category] = await this.prisma.$transaction([
      this.prisma.category.create({ data: { siteId, ...input, position } }),
      this.touchSite(siteId),
    ]);
    return toShopCategory(category);
  }

  /**
   * Partial update. Two levels at most: the new parent must be a level-1 category of the site
   * (not itself), and a category that has subcategories can't become one. `{ visible }` hides or
   * shows it. Moved under another parent without a `position`, it goes after its new siblings.
   */
  async updateCategory(siteId: string, categoryId: string, body: unknown): Promise<ShopCategory> {
    const input = parseBody(categoryUpdateSchema, body);
    const current = await this.findCategory(siteId, categoryId);
    if (input.parentId) {
      await this.assertParent(siteId, input.parentId, current.id);
      const children = await this.prisma.category.count({ where: { parentId: current.id } });
      if (children > 0) throw new BadRequestException([CATALOGUE_MESSAGES.parentHasChildren]);
    }
    const data = { ...input };
    if (
      input.parentId !== undefined &&
      input.parentId !== current.parentId &&
      input.position === undefined
    ) {
      data.position = await this.nextPosition(siteId, input.parentId);
    }
    const [category] = await this.prisma.$transaction([
      this.prisma.category.update({ where: { id: current.id }, data }),
      this.touchSite(siteId),
    ]);
    return toShopCategory(category);
  }

  /**
   * `PUT …/categories/order` (step 23): the new order of one level, every level-1 category
   * (`parentId: null`) or every subcategory of one parent, each id once. Positions become 0, 1, 2…
   * in one transaction. 400 when the ids aren't exactly that level's categories. Returns every
   * category of the site, in order.
   */
  async reorderCategories(siteId: string, body: unknown): Promise<ShopCategory[]> {
    const { parentId, ids } = parseBody(categoryOrderSchema, body);
    if (parentId) await this.assertParent(siteId, parentId, null);
    const siblings = await this.prisma.category.findMany({
      where: { siteId, parentId },
      select: { id: true },
    });
    const siblingIds = new Set(siblings.map((c) => c.id));
    if (ids.length !== siblingIds.size || ids.some((id) => !siblingIds.has(id))) {
      throw new BadRequestException([CATALOGUE_MESSAGES.invalidCategoryOrder]);
    }
    await this.prisma.$transaction([
      ...ids.map((id, position) =>
        this.prisma.category.update({ where: { id }, data: { position } }),
      ),
      this.touchSite(siteId),
    ]);
    return (await this.getCatalogue(siteId)).categories;
  }

  /**
   * Deletes a category and its image (step 23: nothing cascades). 409 while it still has
   * subcategories or products: the owner moves or deletes those first.
   */
  async deleteCategory(siteId: string, categoryId: string): Promise<void> {
    const current = await this.findCategory(siteId, categoryId);
    const children = await this.prisma.category.count({ where: { parentId: current.id } });
    if (children > 0) throw new ConflictException([CATALOGUE_MESSAGES.categoryHasChildren]);
    const products = await this.prisma.product.count({ where: { categoryId: current.id } });
    if (products > 0) throw new ConflictException([CATALOGUE_MESSAGES.categoryHasProducts]);
    await this.prisma.$transaction([
      this.prisma.category.delete({ where: { id: current.id } }),
      this.touchSite(siteId),
    ]);
    if (current.imagePath) await this.files.remove(current.imagePath);
  }

  /**
   * Stores the category image (decision `product-images`: `products/<siteId>/…` under DATA_DIR,
   * same checks as the logo) and deletes the previous file.
   */
  async setCategoryImage(
    siteId: string,
    categoryId: string,
    file: Express.Multer.File | undefined,
    alt: string | undefined,
  ): Promise<ShopCategory> {
    const current = await this.findCategory(siteId, categoryId);
    const { kind, data } = checkUploadedImage(file);
    const imagePath = await this.files.saveImage('products', siteId, kind, data);
    let category: Category;
    try {
      [category] = await this.prisma.$transaction([
        this.prisma.category.update({
          where: { id: current.id },
          data: { imagePath, imageAlt: alt || current.imageAlt || current.name },
        }),
        this.touchSite(siteId),
      ]);
    } catch (error) {
      await this.files.remove(imagePath);
      throw error;
    }
    if (current.imagePath) await this.files.remove(current.imagePath);
    return toShopCategory(category);
  }

  async removeCategoryImage(siteId: string, categoryId: string): Promise<ShopCategory> {
    const current = await this.findCategory(siteId, categoryId);
    const [category] = await this.prisma.$transaction([
      this.prisma.category.update({ where: { id: current.id }, data: { imagePath: null } }),
      this.touchSite(siteId),
    ]);
    if (current.imagePath) await this.files.remove(current.imagePath);
    return toShopCategory(category);
  }

  // -------------------------------------------------------------------------------------------
  // Products

  /** Prices in euros in, integer cents stored (decision `price-storage`). */
  async createProduct(siteId: string, body: unknown): Promise<ShopProduct> {
    const input = parseBody(productCreateSchema, body);
    await this.assertProductCategory(siteId, input.categoryId);
    const priceCents = eurosToCents(input.price);
    const compareAtPriceCents =
      input.compareAtPrice === null ? null : eurosToCents(input.compareAtPrice);
    this.assertPrices(priceCents, compareAtPriceCents);
    const [product] = await this.prisma.$transaction([
      this.prisma.product.create({
        data: {
          siteId,
          categoryId: input.categoryId,
          name: input.name,
          description: input.description,
          priceCents,
          compareAtPriceCents,
          stock: input.stock,
          status: input.status,
          vatRateBp: input.vatRateBp,
        },
        include: WITH_IMAGES,
      }),
      this.touchSite(siteId),
    ]);
    return toShopProduct(product);
  }

  /** Partial update; the crossed-out price is checked against the merged prices. */
  async updateProduct(siteId: string, productId: string, body: unknown): Promise<ShopProduct> {
    const input = parseBody(productUpdateSchema, body);
    const current = await this.findProduct(siteId, productId);
    if (input.categoryId !== undefined) await this.assertProductCategory(siteId, input.categoryId);

    const data: Prisma.ProductUncheckedUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.categoryId !== undefined) data.categoryId = input.categoryId;
    if (input.description !== undefined) data.description = input.description;
    if (input.stock !== undefined) data.stock = input.stock;
    if (input.status !== undefined) data.status = input.status;
    if (input.vatRateBp !== undefined) data.vatRateBp = input.vatRateBp;
    const priceCents = input.price !== undefined ? eurosToCents(input.price) : current.priceCents;
    const compareAtPriceCents =
      input.compareAtPrice === undefined
        ? current.compareAtPriceCents
        : input.compareAtPrice === null
          ? null
          : eurosToCents(input.compareAtPrice);
    if (input.price !== undefined || input.compareAtPrice !== undefined) {
      this.assertPrices(priceCents, compareAtPriceCents);
      data.priceCents = priceCents;
      data.compareAtPriceCents = compareAtPriceCents;
    }

    const [product] = await this.prisma.$transaction([
      this.prisma.product.update({ where: { id: current.id }, data, include: WITH_IMAGES }),
      this.touchSite(siteId),
    ]);
    return toShopProduct(product);
  }

  /** Deletes the product and its image files. Past orders keep their snapshot lines. */
  async deleteProduct(siteId: string, productId: string): Promise<void> {
    const current = await this.findProduct(siteId, productId);
    await this.prisma.$transaction([
      this.prisma.product.delete({ where: { id: current.id } }),
      this.touchSite(siteId),
    ]);
    await this.files.removeAll(current.images.map((image) => image.path));
  }

  /**
   * Adds an image at the end of the product's images (decision `product-image-limits`): at most
   * `productImagesMax` (400), alt text required (400), PNG, JPEG or WebP of at most 2 MB (415, 413).
   */
  async addProductImage(
    siteId: string,
    productId: string,
    file: Express.Multer.File | undefined,
    alt: string | null | undefined,
  ): Promise<ShopProduct> {
    const current = await this.findProduct(siteId, productId);
    if (current.images.length >= CATALOGUE_LIMITS.productImagesMax) {
      throw new BadRequestException([CATALOGUE_MESSAGES.tooManyImages]);
    }
    const input = parseBody(productImageUpdateSchema, { alt: alt ?? undefined });
    const { kind, data } = checkUploadedImage(file, PRODUCT_IMAGE_RULES);
    const path = await this.files.saveImage('products', siteId, kind, data);
    const position = current.images.reduce((max, image) => Math.max(max, image.position + 1), 0);
    try {
      await this.prisma.$transaction([
        this.prisma.productImage.create({
          data: { productId: current.id, path, alt: input.alt, position },
        }),
        this.touchSite(siteId),
      ]);
    } catch (error) {
      await this.files.remove(path);
      throw error;
    }
    return toShopProduct(await this.findProduct(siteId, current.id));
  }

  /** `{ alt }` (required); 404 « Image introuvable. » when it isn't this product's. */
  async updateProductImage(
    siteId: string,
    productId: string,
    imageId: string,
    body: unknown,
  ): Promise<ShopProduct> {
    const input = parseBody(productImageUpdateSchema, body);
    const current = await this.findProduct(siteId, productId);
    const image = current.images.find((i) => i.id === imageId);
    if (!image) throw new NotFoundException(IMAGE_NOT_FOUND_MESSAGE);
    await this.prisma.$transaction([
      this.prisma.productImage.update({ where: { id: image.id }, data: { alt: input.alt } }),
      this.touchSite(siteId),
    ]);
    return toShopProduct(await this.findProduct(siteId, current.id));
  }

  /**
   * `{ ids }`: every image of the product, each once, in the new order (the first one is the
   * storefront's main image). 400 `invalidImageOrder` otherwise.
   */
  async reorderProductImages(
    siteId: string,
    productId: string,
    body: unknown,
  ): Promise<ShopProduct> {
    const { ids } = parseBody(productImageOrderSchema, body);
    const current = await this.findProduct(siteId, productId);
    const imageIds = new Set(current.images.map((i) => i.id));
    if (ids.length !== imageIds.size || ids.some((id) => !imageIds.has(id))) {
      throw new BadRequestException([CATALOGUE_MESSAGES.invalidImageOrder]);
    }
    await this.prisma.$transaction([
      ...ids.map((id, position) =>
        this.prisma.productImage.update({ where: { id }, data: { position } }),
      ),
      this.touchSite(siteId),
    ]);
    return toShopProduct(await this.findProduct(siteId, current.id));
  }

  /** Removes one image and its file; 404 « Image introuvable. » when it isn't this product's. */
  async deleteProductImage(
    siteId: string,
    productId: string,
    imageId: string,
  ): Promise<ShopProduct> {
    const current = await this.findProduct(siteId, productId);
    const image = current.images.find((i) => i.id === imageId);
    if (!image) throw new NotFoundException(IMAGE_NOT_FOUND_MESSAGE);
    await this.prisma.$transaction([
      this.prisma.productImage.delete({ where: { id: image.id } }),
      this.touchSite(siteId),
    ]);
    await this.files.remove(image.path);
    return toShopProduct(await this.findProduct(siteId, current.id));
  }

  // -------------------------------------------------------------------------------------------
  // Helpers

  /** The position after the last sibling: new and moved categories go last. */
  private async nextPosition(siteId: string, parentId: string | null): Promise<number> {
    const { _max } = await this.prisma.category.aggregate({
      where: { siteId, parentId },
      _max: { position: true },
    });
    return _max.position === null ? 0 : Math.min(_max.position + 1, CATALOGUE_LIMITS.positionMax);
  }

  private touchSite(siteId: string) {
    return this.prisma.site.update({ where: { id: siteId }, data: { updatedAt: new Date() } });
  }

  private async findCategory(siteId: string, categoryId: string): Promise<Category> {
    if (!UUID_PATTERN.test(categoryId)) throw new NotFoundException(CATEGORY_NOT_FOUND_MESSAGE);
    const category = await this.prisma.category.findFirst({ where: { id: categoryId, siteId } });
    if (!category) throw new NotFoundException(CATEGORY_NOT_FOUND_MESSAGE);
    return category;
  }

  private async findProduct(siteId: string, productId: string): Promise<ProductWithImages> {
    if (!UUID_PATTERN.test(productId)) throw new NotFoundException(PRODUCT_NOT_FOUND_MESSAGE);
    const product = await this.prisma.product.findFirst({
      where: { id: productId, siteId },
      include: WITH_IMAGES,
    });
    if (!product) throw new NotFoundException(PRODUCT_NOT_FOUND_MESSAGE);
    return product;
  }

  /** The two-level rule: a parent is a level-1 category of the same site, never the category itself. */
  private async assertParent(siteId: string, parentId: string, selfId: string | null) {
    const parent =
      parentId === selfId || !UUID_PATTERN.test(parentId)
        ? null
        : await this.prisma.category.findFirst({ where: { id: parentId, siteId } });
    if (!parent || parent.parentId !== null) {
      throw new BadRequestException([CATALOGUE_MESSAGES.invalidParent]);
    }
  }

  /** A product belongs to one category (level 1 or 2) of the same site. */
  private async assertProductCategory(siteId: string, categoryId: string) {
    const category = UUID_PATTERN.test(categoryId)
      ? await this.prisma.category.findFirst({
          where: { id: categoryId, siteId },
          select: { id: true },
        })
      : null;
    if (!category) throw new BadRequestException([CATALOGUE_MESSAGES.categoryRequired]);
  }

  /** Checked again in cents: two euro amounts that differ by float noise are the same price. */
  private assertPrices(priceCents: number, compareAtPriceCents: number | null) {
    const error = compareAtPriceError(priceCents, compareAtPriceCents);
    if (error) throw new BadRequestException([error]);
  }
}
