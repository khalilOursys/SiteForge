import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { ShopCatalogue, ShopCategory, ShopOrder, ShopProduct } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { ImageUploadFilter } from '../files/image-upload.filter';
import { IMAGE_UPLOAD_LIMITS } from '../files/uploaded-image';
import { SitesService } from '../sites/sites.service';
import { CatalogueService } from './catalogue.service';
import { ImageUploadDto } from './dto';
import { OrdersService } from './orders.service';

/**
 * The Pack 2 catalogue and orders of one of the logged-in client's sites (step 12). Another
 * client's site answers 404 « Site introuvable. », as in `SitesController`. Request bodies are
 * checked with the shared Zod schemas (400 with French messages); prices are euros.
 */
@Controller('sites/:id')
export class CatalogueController {
  constructor(
    private readonly sites: SitesService,
    private readonly catalogue: CatalogueService,
    private readonly orders: OrdersService,
  ) {}

  /** Every category and product, hidden ones and drafts included. */
  @Get('catalogue')
  async getCatalogue(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<ShopCatalogue> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.getCatalogue(site.id);
  }

  /** 201. `{ name, description?, imageAlt?, position?, visible?, parentId? }`. */
  @Post('categories')
  async createCategory(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShopCategory> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.createCategory(site.id, body);
  }

  /**
   * `{ parentId: null | uuid, ids: uuid[] }`: the new order of one level (every level-1 category,
   * or every subcategory of one parent). 200 with all the site's categories in order; 400 when
   * the ids aren't exactly that level's categories or the parent isn't a level-1 category.
   */
  @Put('categories/order')
  async reorderCategories(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShopCategory[]> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.reorderCategories(site.id, body);
  }

  /**
   * Partial update; `{ visible: false | true }` hides or shows it. 400 when the two-level rule
   * would break; 404 unknown category.
   */
  @Patch('categories/:categoryId')
  async updateCategory(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('categoryId') categoryId: string,
    @Body() body: unknown,
  ): Promise<ShopCategory> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.updateCategory(site.id, categoryId, body);
  }

  /** 204. 409 while it still has subcategories or products (move or delete them first). */
  @Delete('categories/:categoryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCategory(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('categoryId') categoryId: string,
  ): Promise<void> {
    const site = await this.sites.findOwned(client.id, id);
    await this.catalogue.deleteCategory(site.id, categoryId);
  }

  /** Multipart `file` (PNG, JPG or SVG, ≤ 2 MB) + optional `alt`. 200 with the category. */
  @Post('categories/:categoryId/image')
  @HttpCode(HttpStatus.OK)
  @UseFilters(ImageUploadFilter)
  @UseInterceptors(FileInterceptor('file', { limits: IMAGE_UPLOAD_LIMITS }))
  async uploadCategoryImage(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('categoryId') categoryId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: ImageUploadDto,
  ): Promise<ShopCategory> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.setCategoryImage(site.id, categoryId, file, dto.alt ?? undefined);
  }

  /** 200 with the category, its image file deleted. */
  @Delete('categories/:categoryId/image')
  async removeCategoryImage(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('categoryId') categoryId: string,
  ): Promise<ShopCategory> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.removeCategoryImage(site.id, categoryId);
  }

  /**
   * 201. `{ name, categoryId, price, compareAtPrice?, stock?, status?, description? }` (euros,
   * at most 2 decimals; status `active | draft`).
   */
  @Post('products')
  async createProduct(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShopProduct> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.createProduct(site.id, body);
  }

  /** Partial update; 400 invalid field or category; 404 unknown product. */
  @Patch('products/:productId')
  async updateProduct(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Body() body: unknown,
  ): Promise<ShopProduct> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.updateProduct(site.id, productId, body);
  }

  /** 204, image files included. Past orders keep the product's name and price. */
  @Delete('products/:productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteProduct(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('productId') productId: string,
  ): Promise<void> {
    const site = await this.sites.findOwned(client.id, id);
    await this.catalogue.deleteProduct(site.id, productId);
  }

  /**
   * Multipart `file` (PNG, JPG or WebP, ≤ 2 MB) + required `alt`, appended to the product's
   * images (at most 6, decision `product-image-limits`). 201 with the product.
   */
  @Post('products/:productId/images')
  @UseFilters(ImageUploadFilter)
  @UseInterceptors(FileInterceptor('file', { limits: IMAGE_UPLOAD_LIMITS }))
  async addProductImage(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('productId') productId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: ImageUploadDto,
  ): Promise<ShopProduct> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.addProductImage(site.id, productId, file, dto.alt);
  }

  /**
   * `{ ids }`: every image id of the product once, in the new order. 200 with the product; 400
   * `invalidImageOrder`. Declared before `images/:imageId`, though only `PATCH` uses that path.
   */
  @Put('products/:productId/images/order')
  async reorderProductImages(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Body() body: unknown,
  ): Promise<ShopProduct> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.reorderProductImages(site.id, productId, body);
  }

  /** `{ alt }` (required, ≤ 200 characters). 200 with the product; 404 « Image introuvable. ». */
  @Patch('products/:productId/images/:imageId')
  async updateProductImage(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Param('imageId') imageId: string,
    @Body() body: unknown,
  ): Promise<ShopProduct> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.updateProductImage(site.id, productId, imageId, body);
  }

  /** 200 with the product; 404 « Image introuvable. ». */
  @Delete('products/:productId/images/:imageId')
  async deleteProductImage(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Param('imageId') imageId: string,
  ): Promise<ShopProduct> {
    const site = await this.sites.findOwned(client.id, id);
    return this.catalogue.deleteProductImage(site.id, productId, imageId);
  }

  /** The shop's orders, newest first (at most `ORDERS_LIST_LIMIT`). */
  @Get('orders')
  async listOrders(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<ShopOrder[]> {
    const site = await this.sites.findOwned(client.id, id);
    return this.orders.list(site.id);
  }
}
