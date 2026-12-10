-- Step 37 part G (T071, decision `design-full`): a custom design is now a whole design of its own,
-- rendered without the standard template under it. The designs made before (overlays on the
-- standard template, development data only, never in production) can't render that way: they go,
-- with the published snapshots' pointers to them and the per-site count. Their files under
-- DATA_DIR/designs/ are removed by hand once (`backend/data/designs`, `e2e/.data/designs`); a
-- snapshot pointing to missing files would show the standard template anyway.
UPDATE "site" SET "published_snapshot" = "published_snapshot" - 'design'
WHERE "published_snapshot" IS NOT NULL
  AND jsonb_typeof("published_snapshot") = 'object'
  AND "published_snapshot" ? 'design';

UPDATE "site" SET "active_design_id" = NULL, "custom_design_count" = 0
WHERE "active_design_id" IS NOT NULL OR "custom_design_count" <> 0;

DELETE FROM "site_design";
