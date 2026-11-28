CREATE TABLE "disk_images" (
	"organization_id" uuid,
	"release_version" text,
	"disk_image_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "disk_images_pkey" PRIMARY KEY("organization_id","release_version"),
	CONSTRAINT "disk_images_disk_image_id_valid" CHECK ("disk_image_id" ~ '^[A-Za-z0-9-]{1,63}$')
);
--> statement-breakpoint
ALTER TABLE "disk_images" ADD CONSTRAINT "disk_images_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "disk_images" ADD CONSTRAINT "disk_images_release_version_releases_version_fkey" FOREIGN KEY ("release_version") REFERENCES "releases"("version");--> statement-breakpoint
ALTER TABLE "cloud_resources" DROP CONSTRAINT "cloud_resources_kind_known", ADD CONSTRAINT "cloud_resources_kind_known" CHECK ("kind" in ('resource group', 'audit workspace', 'secret store', 'sandbox group', 'organization registry'));