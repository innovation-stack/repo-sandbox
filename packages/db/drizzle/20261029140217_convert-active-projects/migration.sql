-- Custom SQL migration file, put your code below! --
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
UPDATE "projects" SET "status" = 'setting up' WHERE "status" = 'active';
