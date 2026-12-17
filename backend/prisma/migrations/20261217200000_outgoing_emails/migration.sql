-- CreateEnum
CREATE TYPE "email_status" AS ENUM ('pending', 'sent', 'failed');

-- AlterTable
ALTER TABLE "client_boutique" ADD COLUMN     "reset_expires_at" TIMESTAMPTZ(3),
ADD COLUMN     "reset_token_hash" TEXT;

-- CreateTable
CREATE TABLE "email_sortant" (
    "id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "to_email" TEXT NOT NULL,
    "to_name" TEXT,
    "from_name" TEXT NOT NULL,
    "reply_to" TEXT,
    "subject" TEXT NOT NULL,
    "text_body" TEXT NOT NULL,
    "html_body" TEXT NOT NULL,
    "status" "email_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "provider_id" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_sortant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_sortant_dedupe_key_key" ON "email_sortant"("dedupe_key");

-- CreateIndex
CREATE INDEX "email_sortant_status_next_attempt_at_idx" ON "email_sortant"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "email_sortant_site_id_idx" ON "email_sortant"("site_id");

-- CreateIndex
CREATE INDEX "email_sortant_created_at_idx" ON "email_sortant"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "client_boutique_reset_token_hash_key" ON "client_boutique"("reset_token_hash");

-- AddForeignKey
ALTER TABLE "email_sortant" ADD CONSTRAINT "email_sortant_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

