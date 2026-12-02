-- CreateEnum
CREATE TYPE "product_status" AS ENUM ('active', 'draft');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('new');

-- CreateTable
CREATE TABLE "categorie" (
    "id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "parent_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image_path" TEXT,
    "image_alt" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categorie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "produit" (
    "id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price_cents" INTEGER NOT NULL,
    "compare_at_price_cents" INTEGER,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "status" "product_status" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "produit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "image_produit" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "alt" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "image_produit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commande" (
    "id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "status" "order_status" NOT NULL DEFAULT 'new',
    "customer_name" TEXT NOT NULL,
    "customer_email" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "customer_address" TEXT NOT NULL,
    "customer_postal_code" TEXT NOT NULL,
    "customer_city" TEXT NOT NULL,
    "customer_notes" TEXT NOT NULL DEFAULT '',
    "total_cents" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "commande_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ligne_commande" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID,
    "product_name" TEXT NOT NULL,
    "unit_price_cents" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total_cents" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ligne_commande_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "categorie_site_id_idx" ON "categorie"("site_id");

-- CreateIndex
CREATE INDEX "categorie_parent_id_idx" ON "categorie"("parent_id");

-- CreateIndex
CREATE INDEX "produit_site_id_created_at_idx" ON "produit"("site_id", "created_at");

-- CreateIndex
CREATE INDEX "produit_category_id_idx" ON "produit"("category_id");

-- CreateIndex
CREATE INDEX "image_produit_product_id_position_idx" ON "image_produit"("product_id", "position");

-- CreateIndex
CREATE INDEX "commande_site_id_created_at_idx" ON "commande"("site_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "commande_site_id_reference_key" ON "commande"("site_id", "reference");

-- CreateIndex
CREATE INDEX "ligne_commande_order_id_idx" ON "ligne_commande"("order_id");

-- CreateIndex
CREATE INDEX "ligne_commande_product_id_idx" ON "ligne_commande"("product_id");

-- AddForeignKey
ALTER TABLE "categorie" ADD CONSTRAINT "categorie_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorie" ADD CONSTRAINT "categorie_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categorie"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "produit" ADD CONSTRAINT "produit_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "produit" ADD CONSTRAINT "produit_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categorie"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "image_produit" ADD CONSTRAINT "image_produit_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "produit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commande" ADD CONSTRAINT "commande_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ligne_commande" ADD CONSTRAINT "ligne_commande_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commande"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ligne_commande" ADD CONSTRAINT "ligne_commande_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "produit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Integrity checks Prisma can't express (added by hand, step 12). The service validates first;
-- these stop a bug or a race from storing a negative price or stock.
ALTER TABLE "produit" ADD CONSTRAINT "produit_price_cents_check" CHECK ("price_cents" >= 0);
ALTER TABLE "produit" ADD CONSTRAINT "produit_compare_at_price_cents_check" CHECK ("compare_at_price_cents" IS NULL OR "compare_at_price_cents" > "price_cents");
ALTER TABLE "produit" ADD CONSTRAINT "produit_stock_check" CHECK ("stock" >= 0);
ALTER TABLE "commande" ADD CONSTRAINT "commande_total_cents_check" CHECK ("total_cents" >= 0);
ALTER TABLE "ligne_commande" ADD CONSTRAINT "ligne_commande_quantity_check" CHECK ("quantity" > 0);
ALTER TABLE "ligne_commande" ADD CONSTRAINT "ligne_commande_amounts_check" CHECK ("unit_price_cents" >= 0 AND "line_total_cents" = "unit_price_cents" * "quantity");
-- A subcategory can't be its own parent (the two-level rule itself is in CatalogueService).
ALTER TABLE "categorie" ADD CONSTRAINT "categorie_parent_check" CHECK ("parent_id" IS NULL OR "parent_id" <> "id");
