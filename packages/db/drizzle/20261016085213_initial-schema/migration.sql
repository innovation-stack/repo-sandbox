CREATE TABLE "run_commands" (
	"id" uuid PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"claimed_by" text
);
--> statement-breakpoint
CREATE TABLE "run_events" (
	"id" bigserial PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "run_leases" (
	"run_id" uuid PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"owner" text NOT NULL,
	"epoch" bigint NOT NULL,
	"heartbeat_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"skill" text NOT NULL,
	"status" text NOT NULL,
	"root_task_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "runs_workspace_id_id_unique" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "run_commands_run_id_claimed_at_index" ON "run_commands" ("run_id","claimed_at");--> statement-breakpoint
CREATE INDEX "run_events_run_id_id_index" ON "run_events" ("run_id","id");--> statement-breakpoint
ALTER TABLE "run_commands" ADD CONSTRAINT "run_commands_workspace_id_run_id_runs_workspace_id_id_fkey" FOREIGN KEY ("workspace_id","run_id") REFERENCES "runs"("workspace_id","id");--> statement-breakpoint
ALTER TABLE "run_events" ADD CONSTRAINT "run_events_workspace_id_run_id_runs_workspace_id_id_fkey" FOREIGN KEY ("workspace_id","run_id") REFERENCES "runs"("workspace_id","id");--> statement-breakpoint
ALTER TABLE "run_leases" ADD CONSTRAINT "run_leases_workspace_id_run_id_runs_workspace_id_id_fkey" FOREIGN KEY ("workspace_id","run_id") REFERENCES "runs"("workspace_id","id");--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");