CREATE TABLE "audit_log_entries" (
	"id" uuid PRIMARY KEY,
	"organization_id" uuid NOT NULL,
	"project_id" uuid,
	"kind" text NOT NULL,
	"attempt" integer NOT NULL,
	"reason" text,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "audit_log_entries_kind_known" CHECK ("kind" in ('organization created', 'project created', 'preparation started', 'preparation succeeded', 'preparation failed', 'code host connected', 'code host disconnected', 'repositories saved', 'exclusions changed', 'deletion started', 'deletion failed', 'deletion finished')),
	CONSTRAINT "audit_log_entries_reason_known" CHECK ("reason" in ('unauthorized', 'forbidden', 'misconfigured', 'quota exceeded', 'unreachable', 'unknown')),
	CONSTRAINT "audit_log_entries_attempt_counted" CHECK ("attempt" >= 1),
	CONSTRAINT "audit_log_entries_reason_iff_failed" CHECK (("kind" in ('preparation failed', 'deletion failed')) = ("reason" is not null))
);
--> statement-breakpoint
CREATE INDEX "audit_log_entries_organization_id_id_idx" ON "audit_log_entries" ("organization_id","id");--> statement-breakpoint
ALTER TABLE "audit_log_entries" ADD CONSTRAINT "audit_log_entries_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");