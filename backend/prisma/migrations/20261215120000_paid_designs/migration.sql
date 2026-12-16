-- Step 47 (T095, spec docs/spec/abonnement.md § 7): paid extra AI designs, added to the site's
-- subscription invoice. The beta's `confirmed` rows stay as they are (free).
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "design_billing" ADD VALUE 'pending';
ALTER TYPE "design_billing" ADD VALUE 'invoiced';

-- AlterTable
ALTER TABLE "site_design" ADD COLUMN     "currency" TEXT,
ADD COLUMN     "paid_at" TIMESTAMPTZ(3),
ADD COLUMN     "price_cents" INTEGER,
ADD COLUMN     "stripe_checkout_session_id" TEXT,
ADD COLUMN     "stripe_invoice_item_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "site_design_stripe_invoice_item_id_key" ON "site_design"("stripe_invoice_item_id");

-- CreateIndex
CREATE INDEX "site_design_site_id_billing_idx" ON "site_design"("site_id", "billing");

-- CreateIndex
CREATE INDEX "site_design_stripe_checkout_session_id_idx" ON "site_design"("stripe_checkout_session_id");

