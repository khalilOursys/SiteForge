-- AlterTable
ALTER TABLE "section" ADD COLUMN     "variant" TEXT;

-- AlterTable
ALTER TABLE "site" ADD COLUMN     "sector" TEXT,
ADD COLUMN     "theme" TEXT;
