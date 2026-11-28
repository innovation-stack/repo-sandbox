SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
ALTER TABLE "audit_log_entries" DROP CONSTRAINT "audit_log_entries_reason_known";--> statement-breakpoint
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_failure_reason_known";