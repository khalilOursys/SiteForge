-- AlterTable
ALTER TABLE "client" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "site" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "client_deleted_at_idx" ON "client"("deleted_at");

-- CreateIndex
CREATE INDEX "site_deleted_at_idx" ON "site"("deleted_at");
