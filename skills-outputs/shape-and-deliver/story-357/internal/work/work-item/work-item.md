# Give each organization a file store the sandboxes can mount

## Type

technical, story (state: open; url: https://github.com/innovation-stack/repo-sandbox/issues/357)

## Problem

- A run's checkpoints and results must survive the sandbox and stay in the customer's own Azure account, and nothing creates that place or lets a sandbox mount it.
- Every wrong setting of the mount hangs instead of failing, so a half-prepared store looks healthy until the first run waits on it.

## Goal

- Each organization has a default-deny storage account and container with soft-delete and versioning, a rule for the organization's own subnet, a volume of its sandbox group for the container, and a container-scoped data role for the group's identity; its network, the subnet's storage endpoint and the group's connection to the subnet already exist.
- A test mount proves the organization is ready before it is marked ready, and preparing it again changes nothing.

## Acceptance criteria

- Given a new organization with its own network, when its file store is prepared, then its storage account is default-deny with shared-key access off, and its container, subnet rule, volume and data role exist.
- Given two prepared organizations, when each is read back from the cloud, then its storage account's network rule names its own subnet and no other, and its volume is of its own sandbox group.
- Given two prepared organizations, when a sandbox of one tries to reach the other's storage, then it is refused at the network and by the other's role.
- Given a prepared organization, when it is prepared again, then nothing changes.
- Given a wrong setting anywhere in the chain or a role not yet applied, when the test mount hangs, then it is cut off at 90 seconds and the organization is not marked ready, with the reason `timeout`.
- Given this story's live checks, when the live check is run from the command line, then it reads back the organization's file store, its rule and its connection and checks they are gone after the organization is removed.
- Given this story's tests, when they run, then each reaches the real cloud and none uses an in-memory implementation or a stand-in.

## Scope

- apps/provisioner
- packages/azure
- infra/azure
- packages/db
- packages/domain
- infra/azure-live-check (the steps its live check runs)

## Out of scope

- What a run writes into the store.
- A mount of a folder inside the container (the service has none).
- Deleting an organization's files when it is removed (the retention story).

## Terminologies

- File store: an organization's own container in its own Azure account where its runs keep checkpoints and results; not the database and not the secret store.

## Parent

- #347, epic and technical, Run customer sandboxes from our own image in Central India

## Blocked by

- #355, technical and story, Give each organization its own network for its sandboxes (closed)
- #354, technical and story, Make the sandbox layer call the service's real API (closed)
- #351, technical and story, Label every resource by one rule (closed)

## Blocking

- #373, technical and story, Remove a run's files when its project or organization is removed (open)
- #369, technical and story, Checkpoint a run's work with a marker (open)
- #405, technical and story, Keep a run's stage outputs on its file store (open)
