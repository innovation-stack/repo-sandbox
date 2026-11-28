SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
CREATE TABLE "cloud_resources" (
	"organization_id" uuid,
	"kind" text,
	"address" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cloud_resources_pkey" PRIMARY KEY("organization_id","kind"),
	CONSTRAINT "cloud_resources_kind_known" CHECK ("kind" in ('secret store')),
	CONSTRAINT "cloud_resources_address_valid" CHECK ("address" = btrim("address") and "address" <> '')
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "placement_cloud" text DEFAULT 'azure' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "placement_region" text DEFAULT 'swedencentral' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "placement_size" text DEFAULT 'small' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "status" text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "failure_reason" text;--> statement-breakpoint
ALTER TABLE "cloud_resources" ADD CONSTRAINT "cloud_resources_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_placement_cloud_known" CHECK ("placement_cloud" in ('azure'));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_placement_region_known" CHECK ("placement_region" in ('swedencentral', 'westeurope', 'northeurope', 'uksouth', 'eastus', 'eastus2', 'westus2', 'westus3', 'centralindia', 'southeastasia', 'australiaeast', 'japaneast'));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_placement_size_known" CHECK ("placement_size" in ('small', 'medium', 'large'));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_status_known" CHECK ("status" in ('preparing', 'ready', 'failed'));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_failure_reason_known" CHECK ("failure_reason" in ('unauthorized', 'forbidden', 'misconfigured', 'quota exceeded', 'unreachable', 'unknown'));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_failure_reason_iff_failed" CHECK (("status" = 'failed') = ("failure_reason" is not null));