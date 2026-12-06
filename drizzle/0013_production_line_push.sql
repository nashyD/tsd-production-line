CREATE TABLE IF NOT EXISTS production_line_push_subscriptions (
 owner_id TEXT NOT NULL,
 endpoint_hash TEXT NOT NULL,
 subscription TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(owner_id,endpoint_hash)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS production_line_push_events (
 owner_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 version_id TEXT NOT NULL,
 node_id TEXT NOT NULL,
 created_at TEXT NOT NULL,
 result TEXT NOT NULL,
 PRIMARY KEY(owner_id,project_id,version_id)
);
