CREATE TABLE "durable_conversations" (
	"run_id" uuid,
	"id" bigint,
	"owner_conversation_id" bigint,
	"owner_task_id" bigint,
	"record" text NOT NULL,
	CONSTRAINT "durable_conversations_pkey" PRIMARY KEY("run_id","id")
);
--> statement-breakpoint
CREATE TABLE "durable_document_revisions" (
	"run_id" uuid,
	"document_id" bigint,
	"seq" bigint,
	"kind" text NOT NULL,
	"version" bigint NOT NULL,
	"content" text NOT NULL,
	CONSTRAINT "durable_document_revisions_pkey" PRIMARY KEY("run_id","document_id","seq")
);
--> statement-breakpoint
CREATE TABLE "durable_documents" (
	"run_id" uuid,
	"id" bigint,
	"kind" text NOT NULL,
	"family" integer NOT NULL,
	"key_value" text NOT NULL,
	"scope_kind" text NOT NULL,
	"owner_id" bigint NOT NULL,
	"created_at" bigint NOT NULL,
	"retired_at" bigint,
	"record" text NOT NULL,
	CONSTRAINT "durable_documents_pkey" PRIMARY KEY("run_id","id")
);
--> statement-breakpoint
CREATE TABLE "durable_entries" (
	"run_id" uuid,
	"id" bigint,
	"conversation_id" bigint NOT NULL,
	"head" bigint,
	"commit_seq" bigint NOT NULL,
	"record" text NOT NULL,
	CONSTRAINT "durable_entries_pkey" PRIMARY KEY("run_id","id")
);
--> statement-breakpoint
CREATE TABLE "durable_metadata" (
	"run_id" uuid,
	"singleton" integer,
	"next_id" text NOT NULL,
	"next_seq" bigint NOT NULL,
	CONSTRAINT "durable_metadata_pkey" PRIMARY KEY("run_id","singleton")
);
--> statement-breakpoint
CREATE TABLE "durable_record_ids" (
	"run_id" uuid,
	"id" bigint,
	"record_type" text NOT NULL,
	CONSTRAINT "durable_record_ids_pkey" PRIMARY KEY("run_id","id")
);
--> statement-breakpoint
CREATE TABLE "durable_schema" (
	"run_id" uuid,
	"singleton" integer,
	"version" integer NOT NULL,
	CONSTRAINT "durable_schema_pkey" PRIMARY KEY("run_id","singleton")
);
--> statement-breakpoint
CREATE TABLE "durable_submissions" (
	"run_id" uuid,
	"id" bigint,
	"conversation_id" bigint NOT NULL,
	"request_id" text,
	"status" text NOT NULL,
	"record" text NOT NULL,
	CONSTRAINT "durable_submissions_pkey" PRIMARY KEY("run_id","id")
);
--> statement-breakpoint
CREATE TABLE "durable_tasks" (
	"run_id" uuid,
	"id" bigint,
	"conversation_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"abort_requested" integer NOT NULL,
	"background" integer NOT NULL,
	"record" text NOT NULL,
	CONSTRAINT "durable_tasks_pkey" PRIMARY KEY("run_id","id")
);
--> statement-breakpoint
CREATE INDEX "durable_conversations_run_id_owner_conversation_id_id_index" ON "durable_conversations" ("run_id","owner_conversation_id","id");--> statement-breakpoint
CREATE INDEX "durable_conversations_run_id_owner_task_id_id_index" ON "durable_conversations" ("run_id","owner_task_id","id");--> statement-breakpoint
CREATE INDEX "durable_documents_run_id_kind_scope_kind_owner_id_family_key_value_index" ON "durable_documents" ("run_id","kind","scope_kind","owner_id","family","key_value");--> statement-breakpoint
CREATE INDEX "durable_documents_run_id_scope_kind_owner_id_id_index" ON "durable_documents" ("run_id","scope_kind","owner_id","id");--> statement-breakpoint
CREATE INDEX "durable_entries_run_id_conversation_id_id_index" ON "durable_entries" ("run_id","conversation_id","id");--> statement-breakpoint
CREATE INDEX "durable_submissions_run_id_conversation_id_request_id_index" ON "durable_submissions" ("run_id","conversation_id","request_id");--> statement-breakpoint
CREATE INDEX "durable_submissions_run_id_status_id_index" ON "durable_submissions" ("run_id","status","id");--> statement-breakpoint
CREATE INDEX "durable_tasks_run_id_status_id_index" ON "durable_tasks" ("run_id","status","id");--> statement-breakpoint
CREATE INDEX "durable_tasks_run_id_conversation_id_id_index" ON "durable_tasks" ("run_id","conversation_id","id");--> statement-breakpoint
CREATE INDEX "durable_tasks_run_id_kind_id_index" ON "durable_tasks" ("run_id","kind","id");