-- Custom SQL migration file, put your code below! --
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
INSERT INTO "chosen_repositories" ("organization_id", "project_id", "repository", "created_at") SELECT "organization_id", "project_id", "repository", min("created_at") FROM "exclusions" GROUP BY "organization_id", "project_id", "repository" ON CONFLICT DO NOTHING;
