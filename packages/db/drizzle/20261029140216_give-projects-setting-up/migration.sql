DROP INDEX "projects_organization_id_lower_name_active_key";--> statement-breakpoint
CREATE UNIQUE INDEX "projects_organization_id_lower_name_active_key" ON "projects" ("organization_id",lower("name"));--> statement-breakpoint
ALTER TABLE "projects" DROP CONSTRAINT "projects_status_known", ADD CONSTRAINT "projects_status_known" CHECK ("status" in ('active', 'setting up'));