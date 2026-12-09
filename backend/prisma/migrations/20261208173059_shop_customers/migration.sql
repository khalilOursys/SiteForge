-- AlterTable
ALTER TABLE "commande" ADD COLUMN     "customer_id" UUID;

-- CreateTable
CREATE TABLE "client_boutique" (
    "id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "address" TEXT,
    "postal_code" TEXT,
    "city" TEXT,
    "privacy_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "privacy_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "client_boutique_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_client_boutique" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "session_client_boutique_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_boutique_site_id_email_key" ON "client_boutique"("site_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "session_client_boutique_token_hash_key" ON "session_client_boutique"("token_hash");

-- CreateIndex
CREATE INDEX "session_client_boutique_customer_id_idx" ON "session_client_boutique"("customer_id");

-- CreateIndex
CREATE INDEX "commande_customer_id_created_at_idx" ON "commande"("customer_id", "created_at");

-- AddForeignKey
ALTER TABLE "commande" ADD CONSTRAINT "commande_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "client_boutique"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_boutique" ADD CONSTRAINT "client_boutique_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_client_boutique" ADD CONSTRAINT "session_client_boutique_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "client_boutique"("id") ON DELETE CASCADE ON UPDATE CASCADE;
