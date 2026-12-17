-- The Christmas race is called "Christmas Push" (Nino, 18 Dec 2026: no "competition" in the name reps see).
-- Only the name changes, only on that one row, and only if it still has its first name (so a name the owner
-- chose later is never overwritten). Nothing else is touched.
UPDATE "competitions"
SET "name" = 'Christmas Push', "updatedAt" = NOW()
WHERE "id" = 'xmas2026' AND "name" = 'Christmas Sales Competition 2026';
