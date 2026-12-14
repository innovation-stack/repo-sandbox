import type { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { forOrganization } from "@repo-sandbox/domain/organization/operations";
import {
    CloudResourceRepository,
    OrganizationConfigurations,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import type { AuditLogKind } from "@repo-sandbox/domain/audit-log/model";
import type { ProjectId } from "@repo-sandbox/domain/project/model";
import { RepositoryNotCloned, WorkspaceNotLaidOut } from "@repo-sandbox/domain/sandbox/errors";
import type { AllowedHost, Workspace } from "@repo-sandbox/domain/sandbox/model";
import {
    accessOfRun,
    analysisRequestOf,
    analysisRequestPathOf,
    basicAuthorizationOf,
    gitHubCloneHosts,
    headerValueOf,
    layOutCommandOf,
    repositoryFoldersOf,
    sandboxFor,
    workspaceFaultOf,
    workspaceOf,
    type KeyedHost,
} from "@repo-sandbox/domain/sandbox/operations";
import type { RunSecret, SandboxHandle, SandboxProvider, SandboxRequest } from "@repo-sandbox/sandbox/sandbox";
import { SandboxesAt } from "@repo-sandbox/sandbox/sandboxes-at";
import { useSandbox } from "@repo-sandbox/sandbox/use-sandbox";
import { Effect, Schema } from "effect";
import { mintCloneCredential, readRunKey } from "./operations";

/** Whether a refusal of a service is one only a person can mend: the others, busy or unreachable, pass by themselves. */
export const needsAPerson = (reason: string) =>
    reason === "unauthorized" || reason === "forbidden" || reason === "misconfigured";

/** No sandbox group was prepared for the organization yet: the caller asks again later. It is a state, not a failure. */
export class SandboxGroupNotReady extends Schema.TaggedError<SandboxGroupNotReady>()("SandboxGroupNotReady", {}) {}

/** Where a Run's sandbox boots from and what it reaches: the group's disk image, network connection and volume mount. */
export type RunPlacement = Pick<SandboxRequest, "diskImage" | "network" | "mount">;

/**
 * Opens the sandbox group that was prepared for the organization in scope; asking for it is how a call learns the group
 * is not ready.
 */
const openSandboxGroup = Effect.gen(function* () {
    const resources = yield* CloudResourceRepository;
    // An organization keeps one cloud resource of each kind, and the sandbox group is the one a Run's sandbox is made in.
    const group = (yield* resources.list).find((resource) => resource.kind === "sandbox group");
    if (group === undefined) {
        return yield* new SandboxGroupNotReady();
    }
    const sandboxes = yield* SandboxesAt;
    // The group's creation time bounds how long a refusal is retried as a role that has not yet taken hold.
    return yield* sandboxes.open(group.address, group.createdAt);
});

/**
 * Does a Run's work in a sandbox made for it in its own organization's sandbox group, and in no other. The sandbox is
 * made from the placement's disk image with its limits from the organization's configuration, its outbound traffic
 * open and a header rule for each of the Run's hosts, and its settings read back before the work starts; it stays when
 * the work succeeds, fails or is interrupted, until the run's own policy or the reaper deletes it. The sandbox is
 * labelled with the organization, the project and the Run, so every sandbox of the Run is found by its run label. The
 * audit log records that it was made, with the organization's id and no Run, command, path or output.
 * @param organization the organization the call names
 * @param project the project the Run belongs to
 * @param run the id of the Run, kept on the span, the logs, the labels of its sandbox and the names of its secrets, and
 * nowhere else
 * @param placement the disk image, network connection and volume mount of the organization's group
 * @param hosts the hosts the Run's keys fill, each with its own methods, exact path and header rule
 * @param work what to do in the sandbox
 * @param secrets the Run's secrets, kept in the group before the sandbox is made; the hosts' header rules name them, so
 * the sandbox never holds a value, and they stay with the sandbox
 * @returns the work's result, with the sandbox still there, `SandboxGroupNotReady` when none was prepared,
 * `GuardRailRefused` when the Run's id is not an id, before anything is made, or what reading the organization's
 * configuration failed with
 */
export const withRunSandbox = <A, E, R>(
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    run: string,
    placement: RunPlacement,
    hosts: readonly AllowedHost[],
    work: (sandbox: SandboxHandle, provider: SandboxProvider) => Effect.Effect<A, E, R>,
    secrets: readonly RunSecret[] = [],
) =>
    Effect.gen(function* () {
        const configuration = yield* (yield* OrganizationConfigurations).current;
        const provider = yield* openSandboxGroup;
        const sandbox = sandboxFor(configuration, hosts);
        const audits = yield* AuditLogRepository;
        const record = (kind: typeof AuditLogKind.Type) =>
            audits
                .record({ kind, projectId: null, attempt: 1, reason: null })
                .pipe(Effect.provideService(OrganizationRepository, { id: organization }));
        return yield* useSandbox(
            provider,
            { ...placement, sandbox },
            { project, run },
            (made) => work(made, provider),
            // A sandbox nobody recorded runs nothing: the work does not start.
            { created: record("run environment created").pipe(Effect.orDie) },
            secrets,
        );
    }).pipe(
        Effect.provideService(OrganizationRepository, { id: organization }),
        Effect.annotateSpans({ "run.id": run }),
        Effect.annotateLogs({ "run.id": run }),
        forOrganization(organization),
    );

/** The Run has no sandbox in its organization's group: it was deleted, or none was made. */
class RunSandboxNotFound extends Schema.TaggedError<RunSandboxNotFound>()("RunSandboxNotFound", {}) {}

/**
 * Does work in the sandbox a Run already has: the one of its organization's sandbox group that carries the Run's run
 * label, the first by id when an earlier fault left two. Nothing is made, put or deleted, so the work reads and runs
 * what the Run's own work left there.
 * @param organization the organization the call names
 * @param run the id of the Run, kept on the span and the logs, and nowhere else
 * @param work what to do in the sandbox
 * @returns the work's result, `SandboxGroupNotReady` when none was prepared, `RunSandboxNotFound` when the Run has no
 * sandbox, or what the work failed with
 */
export const withFoundRunSandbox = <A, E, R>(
    organization: typeof OrganizationId.Type,
    run: string,
    work: (sandbox: SandboxHandle, provider: SandboxProvider) => Effect.Effect<A, E, R>,
) =>
    Effect.gen(function* () {
        const provider = yield* openSandboxGroup;
        const [found] = (yield* provider.listLabelled("run", run)).sandboxes.toSorted();
        if (found === undefined) {
            return yield* new RunSandboxNotFound();
        }
        return yield* work({ id: found }, provider);
    }).pipe(
        Effect.provideService(OrganizationRepository, { id: organization }),
        Effect.annotateSpans({ "run.id": run }),
        Effect.annotateLogs({ "run.id": run }),
        forOrganization(organization),
    );

/**
 * Lays a Run's workspace out in its sandbox: the workspace folder, and in it the release's skill under
 * `.agents/skills/code-analysis`, copied from the disk image and compared with it. Laid out again, nothing changes and
 * nothing is copied beside what is there. A layout is a command in the sandbox, so what it printed is never read: a
 * failure is the fault of the step that ended it.
 * @param provider the door to the organization's sandbox group
 * @param sandbox the Run's sandbox, made from the organization's disk image
 * @param workspace the Run's workspace
 * @returns once the workspace holds the skill, or `WorkspaceNotLaidOut` with its fault, which ends the Run as
 * `workspace failed`
 */
const layOutWorkspace = (provider: SandboxProvider, sandbox: SandboxHandle, workspace: typeof Workspace.Type) =>
    provider.run(sandbox, layOutCommandOf(workspace)).pipe(
        Effect.flatMap((laid): Effect.Effect<void, WorkspaceNotLaidOut> => {
            if (laid.state !== "finished") {
                return Effect.fail(new WorkspaceNotLaidOut({ fault: "still running" }));
            }
            return laid.exitCode === 0
                ? Effect.void
                : Effect.fail(new WorkspaceNotLaidOut({ fault: workspaceFaultOf(laid.exitCode) }));
        }),
    );

/** A repository of a Run with the paths of it a person excluded, as the project keeps them. */
type ExcludedPaths = { readonly repository: string; readonly paths: readonly string[] };

/**
 * Writes the Run's analysis request into its workspace, over any that is there, so a workspace laid out again has the
 * request of the exclusions the project holds then and nothing else of it changes. What the request holds is never
 * logged, put on a span or kept in a failure.
 * @param provider the door to the organization's sandbox group
 * @param sandbox the Run's sandbox
 * @param workspace the Run's workspace
 * @param folders each repository of the Run with its folder
 * @param excluded each repository with its excluded paths
 * @returns once the service holds the request
 */
const writeAnalysisRequest = (
    provider: SandboxProvider,
    sandbox: SandboxHandle,
    workspace: typeof Workspace.Type,
    folders: readonly { readonly fullName: string; readonly folder: string }[],
    excluded: readonly ExcludedPaths[],
) =>
    provider
        .writeFile(
            sandbox,
            analysisRequestPathOf(workspace),
            new TextEncoder().encode(
                analysisRequestOf(
                    workspace,
                    folders.map(({ fullName, folder }) => ({
                        folder,
                        excluded: excluded.find(({ repository }) => repository === fullName)?.paths ?? [],
                    })),
                ),
            ),
        )
        // A request is a few lines per exclusion, far below the service's limit.
        .pipe(Effect.catchTag("FileTooLarge", () => Effect.die("an analysis request was too large to write")));

/** One attempt at the clone, ending as git ended. */
const cloneOnce = (provider: SandboxProvider, sandbox: SandboxHandle, cloneUrl: string, folder: string) =>
    provider
        .run(sandbox, ["env", "GIT_TERMINAL_PROMPT=0", "git", "clone", "--depth", "1", "--", cloneUrl, folder])
        .pipe(
            Effect.flatMap((cloned): Effect.Effect<void, RepositoryNotCloned> => {
                if (cloned.state !== "finished") {
                    return Effect.fail(new RepositoryNotCloned({ fault: "still running" }));
                }
                return cloned.exitCode === 0
                    ? Effect.void
                    : Effect.fail(new RepositoryNotCloned({ fault: "git failed", exitCode: cloned.exitCode }));
            }),
        );

/**
 * Clones one repository at its default branch's head, shallow, into a folder of the workspace. The address holds no
 * token: the sandbox service adds the header, so the repository's configuration holds none. A folder an earlier clone
 * left, cut short or whole, makes git end with a code: it is removed and cloned once more, so a clone started again
 * never fails for what the first left. A clone still running is left alone.
 * @param provider the door to the organization's sandbox group
 * @param sandbox the Run's sandbox
 * @param cloneUrl the repository's plain GitHub address
 * @param folder the folder to clone into, inside the workspace
 * @returns once cloned, or `RepositoryNotCloned` with the fault and git's exit code, which ends the Run as `clone failed`
 */
const cloneRepository = (provider: SandboxProvider, sandbox: SandboxHandle, cloneUrl: string, folder: string) =>
    cloneOnce(provider, sandbox, cloneUrl, folder).pipe(
        Effect.catchIf(
            (failure) => failure._tag === "RepositoryNotCloned" && failure.exitCode !== undefined,
            () =>
                provider
                    .run(sandbox, ["rm", "-rf", "--", folder])
                    .pipe(Effect.andThen(cloneOnce(provider, sandbox, cloneUrl, folder))),
        ),
    );

/** One repository of a Run to clone: where from, which of GitHub's paths it is, and into which folder. */
type Clone = { readonly cloneUrl: string; readonly path: string; readonly folder: string };

/**
 * Does a Run's work in a sandbox prepared for it: its workspace laid out, holding the release's skill, and, for an action
 * that reads one, the analysis request of the project's exclusions then, and each of its repositories cloned over HTTPS into a folder of its own beside `.agents`, with one token the sandbox never holds. The
 * token is one read-only credential for those repositories alone and valid for under an hour, since a request carries
 * one `Authorization` header; it is minted by the broker with the project's own key, kept as the whole header in a
 * secret of the Run's own in its customer's group, and added by the sandbox service only to git's two reads of each of
 * those repositories on GitHub. The clone addresses carry no token, so no repository's configuration holds one. Every
 * key the Run's hosts name is kept the same way, each in a secret of its own, so no sandbox reads a key, writes nothing to
 * disk and keeps nothing in a snapshot, and the secrets stay with the sandbox until it is deleted. Nothing that can write
 * to GitHub is minted, and the broker reads results only through `readFile`. A failure to lay the workspace out or to
 * clone is `WorkspaceNotLaidOut` or `RepositoryNotCloned`, each telling the run's own failure reason as `reason`; the
 * caller moves the run to failed with it.
 * @param organization the organization the call names
 * @param project the project the Run belongs to
 * @param run the id of the Run, letters, digits and dashes only
 * @param repositories the repositories' full names: the set the Run recorded when it was requested, at least one
 * @param placement the disk image, network connection and volume mount of the organization's group
 * @param keyed the hosts the Run's keys fill, beyond GitHub, each on its exact path: the model's, and each integration's
 * @param work what to do once the workspace holds the skill and the repositories, given the sandbox, its door and the
 * workspace
 * @param sandboxExists what to do once the sandbox is there, made or found again, before the workspace is laid out; its
 * failure ends the call
 * @param analysis for an action that reads an analysis request: the paths each repository has excluded when the
 * workspace is laid out, read then so a layout again follows the exclusions of the time; none writes no request
 * @returns the work's result, with the sandbox and the Run's secrets still there, or `WorkspaceNotLaidOut`, or
 * `RepositoryNotCloned`, or any failure `withRunSandbox` has
 */
export const withRunClone = <A, E, R, E2 = never, R2 = never, E3 = never, R3 = never>(
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    run: string,
    repositories: readonly [string, ...string[]],
    placement: RunPlacement,
    keyed: readonly KeyedHost[],
    work: (
        sandbox: SandboxHandle,
        provider: SandboxProvider,
        workspace: typeof Workspace.Type,
    ) => Effect.Effect<A, E, R>,
    sandboxExists: Effect.Effect<void, E2, R2> = Effect.void,
    analysis?: Effect.Effect<readonly ExcludedPaths[], E3, R3>,
) =>
    Effect.gen(function* () {
        const access = yield* accessOfRun(run, keyed);
        const workspace = yield* workspaceOf({ organization, project, run });
        const folders = yield* repositoryFoldersOf(workspace, repositories);
        const credential = yield* mintCloneCredential(organization, project, repositories).pipe(
            // A key the vault no longer holds, or one the vault or the code host refuses, or a repository the connection no
            // longer reaches, is mended by a person: the Run's clone failed. A busy or unreachable store or host passes by itself.
            Effect.catchTags({
                SecretNotFound: () => Effect.fail(new RepositoryNotCloned({ fault: "credential refused" })),
                CodeHostNotFound: () => Effect.fail(new RepositoryNotCloned({ fault: "credential refused" })),
                VaultUnavailable: (unavailable) =>
                    needsAPerson(unavailable.reason)
                        ? Effect.fail(new RepositoryNotCloned({ fault: "credential refused" }))
                        : Effect.fail(unavailable),
                CodeHostUnavailable: (unavailable) =>
                    needsAPerson(unavailable.reason)
                        ? Effect.fail(new RepositoryNotCloned({ fault: "credential refused" }))
                        : Effect.fail(unavailable),
            }),
        );
        // The clone is only ever from GitHub, the one host whose rule carries the token.
        const clones = yield* Effect.forEach(folders, ({ folder }, index): Effect.Effect<Clone> => {
            const cloneUrl = credential.cloneUrls[index];
            if (cloneUrl === undefined) {
                return Effect.die("the code host answered fewer clone addresses than repositories");
            }
            const address = new URL(cloneUrl);
            if (
                address.hostname !== "github.com" ||
                address.username !== "" ||
                address.password !== "" ||
                address.search !== "" ||
                address.hash !== ""
            ) {
                return Effect.die("the clone address is not a plain GitHub address");
            }
            return Effect.succeed({ cloneUrl, path: address.pathname, folder });
        });
        const keys = yield* Effect.forEach(access.keyed, ({ secret, keyedHost }) =>
            readRunKey(organization, project, keyedHost).pipe(
                Effect.map((key): RunSecret => ({ name: secret, value: headerValueOf(keyedHost, key) })),
            ),
        );
        const secrets: readonly RunSecret[] = [
            { name: access.cloneSecret, value: basicAuthorizationOf(credential.token) },
            ...keys,
        ];
        return yield* withRunSandbox(
            organization,
            project,
            run,
            placement,
            // GitHub is reached only for git's two reads of each of the Run's repositories, each with the one clone token's header.
            [
                ...gitHubCloneHosts(
                    access.cloneSecret,
                    clones.map(({ path }) => path),
                ),
                ...access.hosts,
            ],
            (sandbox, provider) =>
                sandboxExists.pipe(
                    Effect.andThen(layOutWorkspace(provider, sandbox, workspace)),
                    Effect.andThen(
                        analysis === undefined
                            ? Effect.void
                            : analysis.pipe(
                                  Effect.flatMap((excluded) =>
                                      writeAnalysisRequest(provider, sandbox, workspace, folders, excluded),
                                  ),
                              ),
                    ),
                    Effect.andThen(
                        Effect.forEach(
                            clones,
                            ({ cloneUrl, folder }) => cloneRepository(provider, sandbox, cloneUrl, folder),
                            { discard: true },
                        ),
                    ),
                    Effect.andThen(work(sandbox, provider, workspace)),
                ),
            secrets,
        );
    });
