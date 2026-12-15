-- Step 45 (T091–T093, spec docs/spec/abonnement.md): SiteForge's own subscription billing. One
-- `abonnement` row per published site (free trial from the first publication, then the Stripe
-- subscription), the handled Stripe webhook events (`evenement_facturation`, for idempotency), and
-- the client's Stripe customer. The billing state is computed by the shared `siteBillingState()`.

-- AlterTable
ALTER TABLE "client" ADD COLUMN     "stripe_customer_id" TEXT;

-- CreateTable
CREATE TABLE "abonnement" (
    "id" UUID NOT NULL,
    "site_id" UUID,
    "client_id" UUID NOT NULL,
    "trial_key" TEXT NOT NULL,
    "trial_started_at" TIMESTAMPTZ(3) NOT NULL,
    "trial_ends_at" TIMESTAMPTZ(3) NOT NULL,
    "stripe_subscription_id" TEXT,
    "stripe_price_id" TEXT,
    "interval" TEXT,
    "status" TEXT,
    "current_period_end" TIMESTAMPTZ(3),
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "abonnement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evenement_facturation" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evenement_facturation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "abonnement_site_id_key" ON "abonnement"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "abonnement_stripe_subscription_id_key" ON "abonnement"("stripe_subscription_id");

-- CreateIndex
CREATE INDEX "abonnement_client_id_trial_key_idx" ON "abonnement"("client_id", "trial_key");

-- CreateIndex
CREATE UNIQUE INDEX "client_stripe_customer_id_key" ON "client"("stripe_customer_id");

-- AddForeignKey
ALTER TABLE "abonnement" ADD CONSTRAINT "abonnement_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abonnement" ADD CONSTRAINT "abonnement_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Decision `billing-existing-sites`: the sites already published (test data only) get the 2-day
-- trial (`TRIAL_DAYS`) from this migration. The trial key approximates the shared `trialKeyOf()`
-- (lowercase, French accents removed, spaces collapsed).
INSERT INTO "abonnement" ("id", "site_id", "client_id", "trial_key", "trial_started_at", "trial_ends_at", "updated_at")
SELECT
    gen_random_uuid(),
    "id",
    "client_id",
    btrim(regexp_replace(
        translate(lower("name"), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaaceeeeiiiinooooouuuuyyoa'),
        '\s+', ' ', 'g')),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP + INTERVAL '2 days',
    CURRENT_TIMESTAMP
FROM "site"
WHERE "status" = 'published';
