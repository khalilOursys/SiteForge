-- AlterTable
ALTER TABLE "site" ADD COLUMN     "domain_checked_at" TIMESTAMPTZ(3),
ADD COLUMN     "domain_status" "domain_status";
