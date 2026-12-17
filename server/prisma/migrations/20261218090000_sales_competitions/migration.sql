-- Sales competitions (18 Dec 2026). Additive only: four new tables, nothing existing is changed.
-- The score of a competition is read from the approved settlement sales already in the database;
-- these tables hold only the rules, who takes part, the daily progress reports and the final results.

-- CreateEnum
CREATE TYPE "CompetitionStatus" AS ENUM ('SCHEDULED', 'FINALIZED', 'CANCELLED');

-- CreateTable
CREATE TABLE "competitions" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Dar_es_Salaam',
    "metric" TEXT NOT NULL DEFAULT 'BOXES',
    "brandIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "threshold" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "thresholdRule" TEXT NOT NULL DEFAULT 'GT',
    "periodRule" TEXT NOT NULL DEFAULT 'CUMULATIVE',
    "prizes" JSONB NOT NULL,
    "status" "CompetitionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "finalizedAt" TIMESTAMP(3),
    "finalizedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_participants" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "salesRepId" TEXT NOT NULL,
    "alias" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_daily_reports" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "asOf" TIMESTAMP(3) NOT NULL,
    "rows" JSONB NOT NULL,
    "leader" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_daily_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_results" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "salesRepId" TEXT,
    "repName" TEXT NOT NULL,
    "repCode" TEXT,
    "alias" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "total" DECIMAL(16,2) NOT NULL,
    "qualified" BOOLEAN NOT NULL,
    "prizeAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reachedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "paidById" TEXT,
    "paidAccountId" TEXT,
    "paidTxnId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competition_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "competitions_status_idx" ON "competitions"("status");

-- CreateIndex
CREATE INDEX "competitions_startsAt_idx" ON "competitions"("startsAt");

-- CreateIndex
CREATE INDEX "competition_participants_salesRepId_idx" ON "competition_participants"("salesRepId");

-- CreateIndex
CREATE UNIQUE INDEX "competition_participants_competitionId_salesRepId_key" ON "competition_participants"("competitionId", "salesRepId");

-- CreateIndex
CREATE UNIQUE INDEX "competition_participants_competitionId_alias_key" ON "competition_participants"("competitionId", "alias");

-- CreateIndex
CREATE UNIQUE INDEX "competition_daily_reports_competitionId_day_key" ON "competition_daily_reports"("competitionId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "competition_results_paidTxnId_key" ON "competition_results"("paidTxnId");

-- CreateIndex
CREATE INDEX "competition_results_competitionId_rank_idx" ON "competition_results"("competitionId", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "competition_results_competitionId_salesRepId_key" ON "competition_results"("competitionId", "salesRepId");

-- AddForeignKey
ALTER TABLE "competition_participants" ADD CONSTRAINT "competition_participants_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_participants" ADD CONSTRAINT "competition_participants_salesRepId_fkey" FOREIGN KEY ("salesRepId") REFERENCES "sales_representatives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_daily_reports" ADD CONSTRAINT "competition_daily_reports_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_results" ADD CONSTRAINT "competition_results_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_results" ADD CONSTRAINT "competition_results_salesRepId_fkey" FOREIGN KEY ("salesRepId") REFERENCES "sales_representatives"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- The first competition: Christmas 2026, 18 Dec 08:00 to 24 Dec 23:59 in Dar es Salaam (UTC+3, stored in UTC).
-- More than 10 boxes over the seven days qualifies; prizes 50,000 / 30,000 / 20,000 after it ends.
-- Guarded, so running it twice changes nothing.
INSERT INTO "competitions" ("id", "name", "description", "startsAt", "endsAt", "timezone", "metric", "brandIds",
  "threshold", "thresholdRule", "periodRule", "prizes", "status", "createdAt", "updatedAt")
SELECT 'xmas2026', 'Christmas Sales Competition 2026',
  'One seven-day race: every box you settle from 18 to 24 December adds to your total. Sell more than 10 boxes to qualify. The top three qualified reps win TSh 50,000, 30,000 and 20,000.',
  TIMESTAMP '2026-12-18 05:00:00', TIMESTAMP '2026-12-24 20:59:59.999', 'Africa/Dar_es_Salaam', 'BOXES', ARRAY[]::TEXT[],
  10, 'GT', 'CUMULATIVE',
  '[{"position":1,"amount":50000},{"position":2,"amount":30000},{"position":3,"amount":20000}]'::jsonb,
  'SCHEDULED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "competitions" WHERE "id" = 'xmas2026');

-- Every active rep takes part. Each gets a private number in random order (never by name or code), which is
-- what the other reps see instead of the name.
INSERT INTO "competition_participants" ("id", "competitionId", "salesRepId", "alias", "createdAt")
SELECT 'xmas2026-' || x."id", 'xmas2026', x."id", ROW_NUMBER() OVER (ORDER BY random()), CURRENT_TIMESTAMP
FROM (
  SELECT sr."id" FROM "sales_representatives" sr JOIN "users" u ON u."id" = sr."userId"
  WHERE sr."isActive" AND u."isActive"
) x
WHERE NOT EXISTS (SELECT 1 FROM "competition_participants" p WHERE p."competitionId" = 'xmas2026');
