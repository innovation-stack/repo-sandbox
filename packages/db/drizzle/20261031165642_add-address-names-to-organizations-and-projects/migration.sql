SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "slug" text;--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_lower_name_key" ON "organizations" (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations" ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_organization_id_slug_key" ON "projects" ("organization_id","slug");--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_name_valid" CHECK ("name" = btrim("name") and "name" = normalize("name", NFC) and char_length("name") between 1 and 20 and "name" !~ '[\x01-\x1f\x7f-\x9f]');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_slug_valid" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_slug_valid" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');