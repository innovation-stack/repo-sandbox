CREATE TABLE "run_stages" (
	"organization_id" uuid NOT NULL,
	"run_id" uuid,
	"stage" text,
	"finished_at" timestamp with time zone NOT NULL,
	CONSTRAINT "run_stages_pkey" PRIMARY KEY("run_id","stage"),
	CONSTRAINT "run_stages_stage_known" CHECK ("stage" in ('greet'))
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "action" text DEFAULT 'hello' NOT NULL;--> statement-breakpoint
ALTER TABLE "run_stages" ADD CONSTRAINT "run_stages_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "run_stages" ADD CONSTRAINT "run_stages_organization_id_run_id_fkey" FOREIGN KEY ("organization_id","run_id") REFERENCES "runs"("organization_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_action_known" CHECK ("action" in ('hello'));