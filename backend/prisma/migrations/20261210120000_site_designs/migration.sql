-- CreateEnum
CREATE TYPE "design_status" AS ENUM ('generating', 'ready', 'failed');

-- CreateEnum
CREATE TYPE "design_source" AS ENUM ('gemini', 'stub');

-- CreateEnum
CREATE TYPE "design_billing" AS ENUM ('free', 'confirmed', 'paid');

-- AlterTable
ALTER TABLE "site" ADD COLUMN     "active_design_id" UUID,
ADD COLUMN     "custom_design_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "site_design" (
    "id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "status" "design_status" NOT NULL DEFAULT 'generating',
    "number" INTEGER,
    "source" "design_source" NOT NULL,
    "model" TEXT NOT NULL,
    "brief" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "html_path" TEXT,
    "css_path" TEXT,
    "html_hash" TEXT,
    "css_hash" TEXT,
    "markers" JSONB,
    "checks" JSONB,
    "failure_reason" TEXT,
    "billing" "design_billing" NOT NULL DEFAULT 'free',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at" TIMESTAMPTZ(3),

    CONSTRAINT "site_design_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "site_design_site_id_created_at_idx" ON "site_design"("site_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "site_design_site_id_number_key" ON "site_design"("site_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "site_active_design_id_key" ON "site"("active_design_id");

-- AddForeignKey
ALTER TABLE "site" ADD CONSTRAINT "site_active_design_id_fkey" FOREIGN KEY ("active_design_id") REFERENCES "site_design"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "site_design" ADD CONSTRAINT "site_design_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
