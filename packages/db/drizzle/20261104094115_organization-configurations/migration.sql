SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
CREATE TABLE "organization_configurations" (
	"organization_id" uuid PRIMARY KEY,
	"max_concurrent_sandboxes" integer DEFAULT 5 NOT NULL,
	"sandbox_cpu_cores" integer DEFAULT 2 NOT NULL,
	"sandbox_memory_gib" integer DEFAULT 4 NOT NULL,
	"sandbox_disk_gib" integer DEFAULT 20 NOT NULL,
	"sandbox_lifetime_minutes" integer DEFAULT 480 NOT NULL,
	"run_duration_minutes" integer DEFAULT 120 NOT NULL,
	CONSTRAINT "organization_configurations_max_concurrent_sandboxes_valid" CHECK ("max_concurrent_sandboxes" between 1 and 20),
	CONSTRAINT "organization_configurations_sandbox_cpu_cores_valid" CHECK ("sandbox_cpu_cores" between 1 and 8),
	CONSTRAINT "organization_configurations_sandbox_memory_gib_valid" CHECK ("sandbox_memory_gib" between 1 and 32),
	CONSTRAINT "organization_configurations_sandbox_disk_gib_valid" CHECK ("sandbox_disk_gib" between 1 and 200),
	CONSTRAINT "organization_configurations_sandbox_lifetime_minutes_valid" CHECK ("sandbox_lifetime_minutes" between 1 and 1440),
	CONSTRAINT "organization_configurations_run_duration_minutes_valid" CHECK ("run_duration_minutes" between 1 and 720)
);
--> statement-breakpoint
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_placement_size_known";--> statement-breakpoint
ALTER TABLE "organizations" DROP COLUMN "placement_size";--> statement-breakpoint
ALTER TABLE "organization_configurations" ADD CONSTRAINT "organization_configurations_obICmR9TA1Es_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;