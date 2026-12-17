-- CreateTable
CREATE TABLE "evenement_paiement" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "account_id" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evenement_paiement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "commande_stripe_payment_intent_id_idx" ON "commande"("stripe_payment_intent_id");

