CREATE TABLE "run_state_changes" (
	"id" uuid PRIMARY KEY,
	"organization_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"left_state" text,
	"entered_state" text NOT NULL,
	"failure_reason" text,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "run_state_changes_left_state_known" CHECK ("left_state" in ('requested', 'provisioning', 'ready', 'running', 'stage done', 'completed', 'failed', 'lost', 'stopped')),
	CONSTRAINT "run_state_changes_entered_state_known" CHECK ("entered_state" in ('requested', 'provisioning', 'ready', 'running', 'stage done', 'completed', 'failed', 'lost', 'stopped')),
	CONSTRAINT "run_state_changes_failure_reason_known" CHECK ("failure_reason" in ('store unreachable', 'organization preparation failed', 'image missing', 'registry authentication', 'workspace failed', 'clone failed', 'readback mismatch', 'stage failed', 'restart cap', 'sandbox create failed', 'sandbox lost', 'program died', 'stopped')),
	CONSTRAINT "run_state_changes_failure_reason_iff_failed" CHECK (("entered_state" = 'failed') = ("failure_reason" is not null)),
	CONSTRAINT "run_state_changes_first_enters_requested" CHECK (("left_state" is null) = ("entered_state" = 'requested'))
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"request_key" text NOT NULL,
	"state" text NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "runs_organization_id_project_id_request_key_key" UNIQUE("organization_id","project_id","request_key"),
	CONSTRAINT "runs_organization_id_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "runs_request_key_valid" CHECK ("request_key" ~ '^[!-~]{1,128}$'),
	CONSTRAINT "runs_state_known" CHECK ("state" in ('requested', 'provisioning', 'ready', 'running', 'stage done', 'completed', 'failed', 'lost', 'stopped')),
	CONSTRAINT "runs_failure_reason_known" CHECK ("failure_reason" in ('store unreachable', 'organization preparation failed', 'image missing', 'registry authentication', 'workspace failed', 'clone failed', 'readback mismatch', 'stage failed', 'restart cap', 'sandbox create failed', 'sandbox lost', 'program died', 'stopped')),
	CONSTRAINT "runs_failure_reason_iff_failed" CHECK (("state" = 'failed') = ("failure_reason" is not null))
);
--> statement-breakpoint
CREATE INDEX "run_state_changes_run_id_id_idx" ON "run_state_changes" ("run_id","id");--> statement-breakpoint
ALTER TABLE "run_state_changes" ADD CONSTRAINT "run_state_changes_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "run_state_changes" ADD CONSTRAINT "run_state_changes_organization_id_run_id_fkey" FOREIGN KEY ("organization_id","run_id") REFERENCES "runs"("organization_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_organization_id_project_id_fkey" FOREIGN KEY ("organization_id","project_id") REFERENCES "projects"("organization_id","id") ON DELETE CASCADE;