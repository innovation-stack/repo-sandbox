SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
ALTER TABLE "organization_configurations" DROP CONSTRAINT "organization_configurations_max_concurrent_sandboxes_valid";--> statement-breakpoint
ALTER TABLE "organization_configurations" DROP CONSTRAINT "organization_configurations_sandbox_lifetime_minutes_valid";--> statement-breakpoint
ALTER TABLE "organization_configurations" DROP CONSTRAINT "organization_configurations_run_duration_minutes_valid";--> statement-breakpoint
ALTER TABLE "organization_configurations" DROP COLUMN "max_concurrent_sandboxes";--> statement-breakpoint
ALTER TABLE "organization_configurations" DROP COLUMN "sandbox_lifetime_minutes";--> statement-breakpoint
ALTER TABLE "organization_configurations" DROP COLUMN "run_duration_minutes";