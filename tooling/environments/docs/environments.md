# Environments: running RepoSandbox on a machine

- A new prerequisite becomes a step, never a README line; each step is idempotent, prints one line, fails as one `StepFailed` line with its fix, and gives up after a stated time when it asks another program (Docker).
- The apps read the environment's env file through `ENV_FILE`: Bun's `--env-file` reads it into an empty environment, never a parser of ours, and Bun never loads it on its own.
- An environment gets a `project` when it must not share containers and volumes with `dev`; `dev` leaves it out so compose keeps naming it after the repository folder.
- `start` runs the Azure identities and roles installer as the developer's own account when the env file names `AZURE_SUBSCRIPTION_ID`.
