-- Step 45 part C (T093): a subscription cancelled by deleting its site or account (step 22) is told
-- apart from one cancelled in the Stripe portal, so that restoring the site takes it back.
ALTER TABLE "abonnement" ADD COLUMN "canceled_by_deletion" BOOLEAN NOT NULL DEFAULT false;
