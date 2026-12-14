-- Step 44 part A (T088, decision `design-recipe`): each custom design saves the layout recipe it
-- was given (six choices, shared `designRecipeSchema`), so the next request of the same sector and
-- pack gets the combination furthest from the ready designs'. Older designs keep null and are
-- ignored by the pick.
ALTER TABLE "site_design" ADD COLUMN "recipe" JSONB;
