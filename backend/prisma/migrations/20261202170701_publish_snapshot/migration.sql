-- AlterTable
ALTER TABLE "site" ADD COLUMN     "last_published_at" TIMESTAMPTZ(3),
ADD COLUMN     "published_snapshot" JSONB;

-- Step 13: publishing was simulated until now (PATCH status, step 12). A site marked published
-- has no snapshot or subdomain, so it can't be served: it goes back to draft, to be published
-- again for real.
UPDATE "site" SET "status" = 'draft', "published_at" = NULL WHERE "status" = 'published';
