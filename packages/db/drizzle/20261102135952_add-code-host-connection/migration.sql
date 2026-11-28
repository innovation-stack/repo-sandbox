SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "code_host_app_id" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "code_host_installation_id" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "code_host_connected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_code_host_app_id_valid" CHECK ("code_host_app_id" ~ '^[0-9]{1,20}$');--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_code_host_installation_id_valid" CHECK ("code_host_installation_id" ~ '^[0-9]{1,20}$');--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_code_host_connected_has_ids" CHECK ("code_host_connected_at" is null or ("code_host_app_id" is not null and "code_host_installation_id" is not null));--> statement-breakpoint
ALTER TABLE "audit_log_entries" DROP CONSTRAINT "audit_log_entries_kind_known", ADD CONSTRAINT "audit_log_entries_kind_known" CHECK ("kind" in ('organization created', 'project created', 'preparation started', 'preparation succeeded', 'preparation failed', 'code host connection started', 'code host connected', 'code host disconnected', 'repositories saved', 'exclusions changed', 'deletion started', 'deletion failed', 'deletion finished'));