-- Stages agreed with Ethiopia on 17 December 2026: Washing covers fermentation,
-- Drying covers storage, and Prepared with exportable bag is gone. The contract
-- is deployed again with the new stages, so everything recorded against the
-- old one is cleared: farmers, batches and the messages around them. Users,
-- their roles, organizations and collection centers stay (run
-- `npm run chain:sync-roles` to write the roles to the new contract).

-- 1. Pilot data recorded against the old contract.
TRUNCATE TABLE
  "batch_events",
  "documents",
  "batches",
  "delivery_proposals",
  "webhook_notifications",
  "farmer_consents",
  "farmer_profile_versions",
  "plots",
  "bot_conversations",
  "integration_events",
  "farmers",
  "notifications";

-- 2. The stages.
ALTER TYPE "BatchStage" RENAME TO "BatchStage_old";
CREATE TYPE "BatchStage" AS ENUM ('DELIVERED', 'RECEIVED', 'WASHING', 'DRYING', 'IN_TRANSPORT_TO_UNION', 'SOLD');
ALTER TABLE "batches" ALTER COLUMN "stage" DROP DEFAULT;
ALTER TABLE "batches" ALTER COLUMN "stage" TYPE "BatchStage" USING ("stage"::text::"BatchStage");
ALTER TABLE "batches" ALTER COLUMN "stage" SET DEFAULT 'DELIVERED';
ALTER TABLE "batch_events" ALTER COLUMN "stage" TYPE "BatchStage" USING ("stage"::text::"BatchStage");
DROP TYPE "BatchStage_old";

-- 3. The pilot's union, as named in the same meeting.
UPDATE "organizations" SET "name" = 'Keta Muduga Union' WHERE "code" = 'UNION';
