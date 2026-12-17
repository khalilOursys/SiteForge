import {
  centsToEuros,
  type ShopCategory,
  type ShopOrder,
  type ShopProduct,
} from '@siteforge/shared';
import type { Category, Order, OrderItem, Product, ProductImage } from '../generated/prisma/client';

/** Where a stored file is served (`FilesController`). */
export const fileUrl = (path: string) => `/api/files/${path}`;

export function toShopCategory(row: Category): ShopCategory {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    description: row.description,
    imageUrl: row.imagePath ? fileUrl(row.imagePath) : null,
    imageAlt: row.imageAlt,
    position: row.position,
    visible: row.visible,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type ProductWithImages = Product & { images: ProductImage[] };

export function toShopProduct(row: ProductWithImages): ShopProduct {
  return {
    id: row.id,
    categoryId: row.categoryId,
    name: row.name,
    description: row.description,
    price: centsToEuros(row.priceCents),
    compareAtPrice: row.compareAtPriceCents === null ? null : centsToEuros(row.compareAtPriceCents),
    stock: row.stock,
    status: row.status,
    vatRateBp: row.vatRateBp,
    images: [...row.images]
      .sort((a, b) => a.position - b.position)
      .map((image) => ({ id: image.id, url: fileUrl(image.path), alt: image.alt })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type OrderWithItems = Order & { items: OrderItem[] };

export function toShopOrder(row: OrderWithItems): ShopOrder {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    customer: {
      name: row.customerName,
      email: row.customerEmail,
      phone: row.customerPhone,
      address: row.customerAddress,
      postalCode: row.customerPostalCode,
      city: row.customerCity,
      notes: row.customerNotes,
    },
    items: [...row.items]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        productId: item.productId,
        name: item.productName,
        unitPrice: centsToEuros(item.unitPriceCents),
        quantity: item.quantity,
        lineTotal: centsToEuros(item.lineTotalCents),
        vatRateBp: item.vatRateBp,
        vat: centsToEuros(item.vatCents),
      })),
    total: centsToEuros(row.totalCents),
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    vatStatus: row.vatStatus,
    vatTotal: centsToEuros(row.vatTotalCents),
    paidAt: row.paidAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
