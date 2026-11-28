import { CodeHostConnection, CodeHostKind, type CodeHostProvider } from "@repo-sandbox/code-host/code-host";
import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import type { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { forOrganization } from "@repo-sandbox/domain/organization/operations";
import { CloudResourceRepository, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectDeleting } from "@repo-sandbox/domain/project/errors";
import { ApplicationSettingInvalid } from "@repo-sandbox/domain/application-setting/errors";
import { ChosenRepositoryRepository } from "@repo-sandbox/domain/project/ports";
import type { Project, ProjectId } from "@repo-sandbox/domain/project/model";
import type { KeyedHost } from "@repo-sandbox/domain/sandbox/operations";
import { forProject, getProject } from "@repo-sandbox/domain/project/operations";
import type { RequestKey } from "@repo-sandbox/domain/run/model";
import { actionNamed, requestRun as recordRunRequest } from "@repo-sandbox/domain/run/operations";
import {
    applicationModelKeyKind,
    integrationKeyKind,
    SecretRef,
    type SecretKind,
    type VaultProvider,
} from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Effect, Schema, type Redacted } from "effect";
import { applicationVaultAddress, modelHost } from "./settings";

/** No secret store was prepared for the organization yet: the caller asks again later. It is a state, not a failure. */
class SecretStoreNotReady extends Schema.TaggedError<SecretStoreNotReady>()("SecretStoreNotReady", {}) {}

/** The only kind of code host the broker speaks to for now. */
const hostKind = CodeHostKind.make("github");

/**
 * Opens the secret store that was prepared for the organization in scope; asking for it is how a call learns the
 * store is not ready.
 */
const openSecretStore = Effect.gen(function* () {
    const resources = yield* CloudResourceRepository;
    // An organization keeps one cloud resource of each kind, and the secret store is the one the broker opens.
    const store = (yield* resources.list).find((resource) => resource.kind === "secret store");
    if (store === undefined) {
        return yield* new SecretStoreNotReady();
    }
    const vaults = yield* VaultsAt;
    return yield* vaults.open(store.address);
});

/**
 * Does the work in the organization's scope, for a project of it: the stores read and write only the organization's
 * rows, and the spans and logs carry both ids.
 * @param organization the organization the call names
 * @param project the project the call names
 */
export const inScopeOf =
    (organization: typeof OrganizationId.Type, project: typeof ProjectId.Type) =>
    <A, E, R>(work: Effect.Effect<A, E, R>) =>
        work.pipe(
            Effect.provideService(OrganizationRepository, { id: organization }),
            forProject(project),
            forOrganization(organization),
        );

/**
 * Does the work for a project of the organization, and for no other: the project is confirmed to belong to the
 * organization before the secret store is found or any secret is touched.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param work what to do with the organization's vault
 * @param secret the kind of the project's secret the work is about, and an integration key's own name; the project's code
 * host key when left out
 */
const inProjectOf = <A, E, R>(
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    work: (vault: VaultProvider, ref: SecretRef, found: Project) => Effect.Effect<A, E, R>,
    secret: { readonly kind: SecretKind; readonly name?: string } = { kind: "code-host-key" },
) =>
    Effect.gen(function* () {
        const found = yield* getProject(project);
        const vault = yield* openSecretStore;
        const ref = SecretRef.make({
            project,
            kind: secret.kind,
            ...(secret.name === undefined ? {} : { name: secret.name }),
        });
        return yield* work(vault, ref, found);
    }).pipe(inScopeOf(organization, project));

/**
 * Does the work with the project's saved key, as the app the project's own connection names: its provider and the
 * connection made from the project's two ids and the key.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param work what to ask the code host
 */
const withCodeHost = <A, E>(
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    work: (provider: CodeHostProvider, connection: CodeHostConnection) => Effect.Effect<A, E>,
) =>
    inProjectOf(organization, project, (vault, ref, found) =>
        Effect.gen(function* () {
            const key = yield* vault.get(ref);
            const { appId, installationId } = found.codeHost;
            // A key is only ever saved after the two ids are kept, so a project with a key and no ids is the server's fault.
            if (appId === null || installationId === null) {
                return yield* Effect.die("the project has a key but its code host ids were not kept");
            }
            const provider = yield* CodeHosts.use((hosts) => hosts.provider(hostKind)).pipe(Effect.orDie);
            return yield* work(
                provider,
                new CodeHostConnection({
                    kind: hostKind,
                    installation: installationId,
                    appId,
                    privateKey: key,
                }),
            );
        }),
    );

/**
 * Keeps the project's code host key in the organization's secret store, replacing an earlier one.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param key the key, hidden from logs and spans
 */
export const saveKey = (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    key: Redacted.Redacted,
) => inProjectOf(organization, project, (vault, ref) => vault.put(ref, key));

/**
 * Keeps one of the project's integration keys in the organization's secret store, in a secret of its own kind named for
 * the key, replacing an earlier one of that name.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param name the key's own name: lowercase letters and digits in groups joined by single dashes, at most 63 characters
 * @param key the key, hidden from logs and spans
 */
export const saveIntegrationKey = (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    name: string,
    key: Redacted.Redacted,
) => inProjectOf(organization, project, (vault, ref) => vault.put(ref, key), { kind: integrationKeyKind, name });

/**
 * Reads the application's own model key from the application vault, which holds the secrets of RepoSandbox's and none of a
 * customer's: no project and no organization is in scope, since the key is the same for every run. The vault's own
 * failures name the secret and never its value.
 * @returns the key, hidden from logs and spans; `ApplicationSettingInvalid` naming `APPLICATION_VAULT_ADDRESS` when the
 * address is missing or is not a vault's; `SecretNotFound` when the vault has no such key
 */
const readApplicationModelKey = Effect.gen(function* () {
    const address = yield* applicationVaultAddress;
    const vault = yield* (yield* VaultsAt).open(address).pipe(
        Effect.catchIf(
            (unavailable) => unavailable.reason === "misconfigured",
            () =>
                Effect.fail(
                    new ApplicationSettingInvalid({
                        setting: "APPLICATION_VAULT_ADDRESS",
                        fix: "set it to the address the installer prints for the application vault: https on *.vault.azure.net",
                    }),
                ),
        ),
    );
    return yield* vault.get(SecretRef.make({ kind: applicationModelKeyKind }));
});

/**
 * Reads the key a Run's host is filled from: the application's model key from the application vault, the project's model
 * credentials, or the integration key the host names. Only the broker reads it, and it goes no further than the sandbox
 * group's secret for that Run.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param keyed the host the key fills
 * @returns the key, hidden from logs and spans
 */
export const readRunKey = Effect.fnUntraced(function* (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    keyed: KeyedHost,
) {
    if (keyed.key === applicationModelKeyKind) {
        return yield* readApplicationModelKey;
    }
    return yield* inProjectOf(organization, project, (vault, ref) => vault.get(ref), {
        kind: keyed.key,
        ...(keyed.name === undefined ? {} : { name: keyed.name }),
    });
});

/**
 * Checks, before the broker serves, that the application's model is set up: the Model setting reads whole, and the
 * application vault holds the model's key. The key is read and dropped, so nothing of it is kept.
 * @returns once both hold; or the setting's or the vault's failure, which names the setting or the secret and never a value
 */
export const checkModelIsReachable = Effect.gen(function* () {
    yield* modelHost;
    yield* readApplicationModelKey;
}).pipe(Effect.withSpan("Broker.checkModelIsReachable"));

/**
 * Mints the one credential that clones several repositories: read-only, for those repositories alone and valid for
 * under an hour. It is signed in as the project's own App with the key that only the broker reads.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param repositories the repositories' full names, at least one
 * @returns each repository's clone address, in the order given, and the one token, hidden from logs and spans
 */
export const mintCloneCredential = (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    repositories: readonly [string, ...string[]],
) =>
    withCodeHost(organization, project, (provider, connection) =>
        provider.mintCloneCredential(connection, repositories),
    );

/**
 * Removes the project's code host key from the organization's secret store; a key already gone is removed.
 * @param organization the organization the call names
 * @param project the project the call names
 */
export const removeKey = (organization: typeof OrganizationId.Type, project: typeof ProjectId.Type) =>
    inProjectOf(organization, project, (vault, ref) => vault.delete(ref));

/**
 * Checks the code host accepts the project's key, and names the account it reaches: the owner of the first repository of
 * the full list, or nothing when it sees none. The whole list is read, so a failing later page fails the check.
 * @param organization the organization the call names
 * @param project the project the call names
 * @returns the account's name, empty when the key reaches no repository
 */
export const checkConnection = (organization: typeof OrganizationId.Type, project: typeof ProjectId.Type) =>
    withCodeHost(organization, project, (provider, connection) =>
        provider.verify(connection).pipe(
            Effect.andThen(provider.listRepositories(connection)),
            Effect.map((repositories) => repositories[0]?.id.split("/")[0] ?? ""),
        ),
    );

/**
 * Every repository the project's key can see, each with its default branch.
 * @param organization the organization the call names
 * @param project the project the call names
 */
export const listRepositories = (organization: typeof OrganizationId.Type, project: typeof ProjectId.Type) =>
    withCodeHost(organization, project, (provider, connection) => provider.listRepositories(connection));

/**
 * One folder level of a repository the project's key can see: the tracked files and folders directly inside it, never
 * the levels below, so a repository of 100,000 files costs no more than a small one.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param repository the repository's full name
 * @param folder the folder's path from the root; empty for the root
 * @param branch the branch to list at; the repository's default branch when absent
 */
export const listFolder = (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    repository: string,
    folder: string,
    branch?: string,
) =>
    withCodeHost(organization, project, (provider, connection) =>
        provider.listFolder(connection, repository, folder, branch),
    );

/**
 * Starts a run on a project of the organization: records the request with the repositories the project has chosen, or
 * finds the run the request key already made on the project. The project is confirmed to belong to the organization,
 * and to have no deletion started, before anything is made; a request that would make a run on a project with no
 * repository chosen is refused with `NoRepositoryChosen`, and no run is made. The secret store is not opened, because
 * recording a run touches no secret.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param key the request key the caller made up, never logged
 * @param action the name of the action to perform, any text: one that is not in the closed set is refused first
 * @returns the run, `ActionUnknown` before anything is made or read, or `NoRepositoryChosen`
 */
export const requestRun = (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    key: typeof RequestKey.Type,
    action: string,
) =>
    Effect.gen(function* () {
        const performed = yield* actionNamed(action);
        const found = yield* getProject(project);
        // A deletion that starts after this read removes the run with the project when it finishes.
        if (found.deletion !== null) {
            return yield* new ProjectDeleting();
        }
        // The set is read once and handed over, so the run keeps exactly what was read.
        const chosen = yield* ChosenRepositoryRepository;
        const repositories = yield* chosen.list(found.id);
        return yield* recordRunRequest(found.id, key, repositories, performed.name);
    }).pipe(inScopeOf(organization, project));
