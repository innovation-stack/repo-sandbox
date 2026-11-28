CREATE TABLE "releases" (
	"id" uuid PRIMARY KEY,
	"version" text NOT NULL,
	"digest" text NOT NULL,
	"built_at" timestamp with time zone NOT NULL,
	CONSTRAINT "releases_version_valid" CHECK ("version" ~ '^[0-9]{4}[.][0-9]{2}[.][0-9]{2}-[0-9a-f]{7}$'),
	CONSTRAINT "releases_digest_valid" CHECK ("digest" ~ '^sha256:[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "releases_version_key" ON "releases" ("version");