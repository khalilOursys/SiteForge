-- Step 28 (T057): the shops' own payments and VAT (docs/spec/paiement-tva.md § 5).

-- CreateEnum
CREATE TYPE "vat_status" AS ENUM ('franchise', 'subject');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('online', 'in_person');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('unpaid', 'pending', 'paid', 'refunded', 'failed');

-- AlterTable
ALTER TABLE "commande" ADD COLUMN     "paid_at" TIMESTAMPTZ(3),
ADD COLUMN     "payment_expires_at" TIMESTAMPTZ(3),
ADD COLUMN     "payment_method" "payment_method" NOT NULL DEFAULT 'in_person',
ADD COLUMN     "payment_status" "payment_status" NOT NULL DEFAULT 'unpaid',
ADD COLUMN     "stripe_checkout_session_id" TEXT,
ADD COLUMN     "stripe_payment_intent_id" TEXT,
ADD COLUMN     "vat_status" "vat_status" NOT NULL DEFAULT 'franchise',
ADD COLUMN     "vat_total_cents" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ligne_commande" ADD COLUMN     "vat_cents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "vat_rate_bp" INTEGER NOT NULL DEFAULT 2000;

-- AlterTable
ALTER TABLE "produit" ADD COLUMN     "vat_rate_bp" INTEGER NOT NULL DEFAULT 2000;

-- AlterTable
ALTER TABLE "site" ADD COLUMN     "payment_in_person_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "payment_in_person_methods" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "payment_online_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stripe_account_id" TEXT,
ADD COLUMN     "stripe_charges_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stripe_details_submitted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stripe_payouts_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vat_status" "vat_status" NOT NULL DEFAULT 'franchise';

-- CreateIndex
CREATE UNIQUE INDEX "commande_stripe_checkout_session_id_key" ON "commande"("stripe_checkout_session_id");

-- CreateIndex
CREATE INDEX "commande_payment_status_payment_expires_at_idx" ON "commande"("payment_status", "payment_expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "site_stripe_account_id_key" ON "site"("stripe_account_id");


-- The French VAT rates (shared `VAT_RATES_BP`), and amounts that can't go negative.
ALTER TABLE "produit" ADD CONSTRAINT "produit_vat_rate_bp_check" CHECK ("vat_rate_bp" IN (2000, 1000, 550, 210));
ALTER TABLE "ligne_commande" ADD CONSTRAINT "ligne_commande_vat_check" CHECK ("vat_rate_bp" IN (2000, 1000, 550, 210) AND "vat_cents" >= 0);
ALTER TABLE "commande" ADD CONSTRAINT "commande_vat_total_cents_check" CHECK ("vat_total_cents" >= 0);
