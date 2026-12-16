-- Step 49 (T054, decision `order-statuses`): the order workflow and its history. Existing orders
-- stay `new` (« nouvelle »).
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_status" ADD VALUE 'confirmed';
ALTER TYPE "order_status" ADD VALUE 'shipped';
ALTER TYPE "order_status" ADD VALUE 'delivered';
ALTER TYPE "order_status" ADD VALUE 'cancelled';

-- CreateTable
CREATE TABLE "historique_statut_commande" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "from_status" "order_status" NOT NULL,
    "to_status" "order_status" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historique_statut_commande_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "historique_statut_commande_order_id_created_at_idx" ON "historique_statut_commande"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "commande_site_id_status_idx" ON "commande"("site_id", "status");

-- AddForeignKey
ALTER TABLE "historique_statut_commande" ADD CONSTRAINT "historique_statut_commande_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commande"("id") ON DELETE CASCADE ON UPDATE CASCADE;
