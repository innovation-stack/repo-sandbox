-- Custom SQL migration file, put your code below! --
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
INSERT INTO "organization_configurations" ("organization_id") SELECT "id" FROM "organizations" ON CONFLICT DO NOTHING;
