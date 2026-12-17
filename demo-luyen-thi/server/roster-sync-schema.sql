DO $$
BEGIN
 PERFORM pg_advisory_xact_lock(79601129);
 CREATE TABLE IF NOT EXISTS practice_roster_sync_runs (
  id uuid PRIMARY KEY,
  trigger_source text NOT NULL CHECK(trigger_source IN ('scheduled','manual','api')),
  dry_run boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK(status IN ('completed','blocked','failed')),
  actor text NOT NULL DEFAULT '',
  summary jsonb NOT NULL DEFAULT '{}',
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE INDEX IF NOT EXISTS practice_roster_sync_runs_created ON practice_roster_sync_runs(created_at DESC);
END $$;
