-- Initialize database schema for each node

CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  current_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id),
  version_number INTEGER NOT NULL,
  lamport_time BIGINT NOT NULL,
  wall_clock_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  storage_type TEXT NOT NULL CHECK (storage_type IN ('FULL', 'DELTA')),
  full_snapshot JSONB,
  delta_patch JSONB,
  base_version INTEGER,
  origin_node TEXT NOT NULL,
  operation_id TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(document_id, version_number)
);

CREATE TABLE IF NOT EXISTS replication_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_node TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_attempted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS conflict_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id),
  conflict_path TEXT NOT NULL,
  local_operation_id TEXT NOT NULL,
  remote_operation_id TEXT NOT NULL,
  local_value JSONB,
  remote_value JSONB,
  local_lamport BIGINT NOT NULL,
  remote_lamport BIGINT NOT NULL,
  winning_operation_id TEXT NOT NULL,
  resolved_value JSONB,
  strategy TEXT NOT NULL DEFAULT 'LAST_WRITE_WINS',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lamport_clock (
  id INTEGER PRIMARY KEY DEFAULT 1,
  clock_value BIGINT NOT NULL DEFAULT 0,
  node_id TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_doc_versions_doc_time ON document_versions(document_id, wall_clock_time);
CREATE INDEX IF NOT EXISTS idx_doc_versions_lamport ON document_versions(document_id, lamport_time);
CREATE INDEX IF NOT EXISTS idx_replication_queue_status ON replication_queue(status);
CREATE INDEX IF NOT EXISTS idx_replication_queue_op ON replication_queue(operation_id);
