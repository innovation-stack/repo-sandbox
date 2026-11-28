ALTER TABLE "run_commands" DROP CONSTRAINT "run_commands_workspace_id_run_id_runs_workspace_id_id_fkey";--> statement-breakpoint
ALTER TABLE "run_events" DROP CONSTRAINT "run_events_workspace_id_run_id_runs_workspace_id_id_fkey";--> statement-breakpoint
ALTER TABLE "run_leases" DROP CONSTRAINT "run_leases_workspace_id_run_id_runs_workspace_id_id_fkey";--> statement-breakpoint
ALTER TABLE "runs" DROP CONSTRAINT "runs_workspace_id_workspaces_id_fkey";--> statement-breakpoint
DROP TABLE "durable_conversations";--> statement-breakpoint
DROP TABLE "durable_document_revisions";--> statement-breakpoint
DROP TABLE "durable_documents";--> statement-breakpoint
DROP TABLE "durable_entries";--> statement-breakpoint
DROP TABLE "durable_metadata";--> statement-breakpoint
DROP TABLE "durable_record_ids";--> statement-breakpoint
DROP TABLE "durable_schema";--> statement-breakpoint
DROP TABLE "durable_submissions";--> statement-breakpoint
DROP TABLE "durable_tasks";--> statement-breakpoint
DROP TABLE "run_commands";--> statement-breakpoint
DROP TABLE "run_events";--> statement-breakpoint
DROP TABLE "run_leases";--> statement-breakpoint
DROP TABLE "runs";--> statement-breakpoint
DROP TABLE "workspaces";--> statement-breakpoint
DROP FUNCTION "run_events_notify"();
