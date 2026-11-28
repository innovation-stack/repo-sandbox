# Live check runbook

`bun run azure:live-check` proves a change against real Azure. It prepares an organization of its own with the provisioner's own passes, runs every live suite against it, and removes it. What it cannot do for you is below.

## Before the first run

1. Sign in to the development subscription: `az login --tenant <tenant id>`, then `az account set --subscription <subscription id>`.
2. Run `bun run dev` once, so the installer has made the roles, the identities and the application registry the live check uses. The live check never runs the installer.
3. Check the subscription's sandbox core quota in the region you name, and set it as `AZURE_SANDBOX_REGION_CORE_QUOTA`. The full-subnet suite fills a `/28` subnet, eleven sandboxes of two cores each.
4. Fill in `.env.local` as `.env.example`'s live check section says: the model and its key, and the testing GitHub App with a repository it is installed on. Never use a customer's app.

## Each run

- Commit the change under test first. The live check boots a trial image of the committed code, never a published release.
- Keep Docker running: the trial image is built with it.
- `bun run azure:live-check --stop` interrupts a running check of this checkout, which then removes what it made. A run that was killed outright is removed by the next run before it starts.
- Each run leaves its organization's secret store soft-deleted for 7 days, since Azure refuses to purge a purge-protected store. Nothing else remains.
