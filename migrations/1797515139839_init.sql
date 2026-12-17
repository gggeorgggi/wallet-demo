-- Up Migration

-- Intentionally empty. It proves the migration mechanism works end to end;
-- the first tables arrive with the wallet and ledger schema.
SELECT 1;

-- Down Migration

-- Forward-only: this project does not write down migrations.
-- To undo a change, add a new migration; to start over, rebuild the database.
