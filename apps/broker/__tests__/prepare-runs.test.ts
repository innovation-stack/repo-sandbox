import { startTestCodeHost, type TestCodeHost } from "@repo-sandbox/code-host/testing/steerable";
import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ExclusionRepositoryDb } from "@repo-sandbox/db/project/exclusion-repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { DiskImagesDb, ReleaseRepositoryDb } from "@repo-sandbox/db/release/repository";
import { RunRepositoryDb } from "@repo-sandbox/db/run/repository";
import { DbTest, newOrganization } from "@repo-sandbox/db/testing";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { CodeHostAppId, CodeHostInstallationId, Repository } from "@repo-sandbox/domain/code-host/model";
import { CloudResourceRepository, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { DiskImages, ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import { RequestKey } from "@repo-sandbox/domain/run/model";
import { RunRepository } from "@repo-sandbox/domain/run/ports";
import { labelNames } from "@repo-sandbox/domain/sandbox/operations";
import { SandboxUnavailable, type SandboxProvider } from "@repo-sandbox/sandbox/sandbox";
import { SandboxesAt } from "@repo-sandbox/sandbox/sandboxes-at";
import { makeInMemorySandboxes } from "@repo-sandbox/sandbox/testing/in-memory-sandboxes";
import { makeInMemoryVault } from "@repo-sandbox/vault/in-memory-vault";
import { SecretRef } from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { ConfigProvider, Effect, Layer, ManagedRuntime, Redacted, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { saveKey } from "../src/features/broker/operations";
import { prepareRuns } from "../src/features/broker/prepare-runs";

// The broker's loop that prepares requested runs, over the real database, the steerable test code host, and a sandbox
// provider and a secret-store provider that are no cloud's: an in-memory provider whose shell answers as each test says, and
// the in-memory vault that also stands for the application vault.

const projectName = Schema.decodeSync(ProjectName);
const requestKey = Schema.decodeSync(RequestKey);
const repositoryOf = Schema.decodeSync(Repository);
const secretStore = "in-memory://acme-store";
const sandboxGroup = "in-memory://sg-acme";
const modelKey = "application-model-key-value";
const modelKeyRef = SecretRef.make({ kind: "application-model-key" });
const settings = {
    APPLICATION_VAULT_ADDRESS: "in-memory://application-vault",
    MODEL_PROVIDER: "azure",
    MODEL_ID: "a-deployment",
    MODEL_ENDPOINT: "https://models.example.com/openai/v1",
    MODEL_PATH: "/responses",
    MODEL_KEY_HEADER: "api-key",
};
const olderImage = { version: "2026.11.01-aaaaaaa", id: "disk-image-older" };
const newerImage = { version: "2026.11.02-bbbbbbb", id: "disk-image-newer" };

const AuditLogIgnoring = Layer.succeed(AuditLogRepository, {
    record: () => Effect.void,
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeedNone,
});
const { vault } = makeInMemoryVault();
const VaultsInMemory = Layer.succeed(VaultsAt, VaultsAt.of({ open: () => Effect.succeed(vault) }));
const Storage = Layer.mergeAll(
    ProjectRepositoryDb,
    ExclusionRepositoryDb,
    RunRepositoryDb,
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
    DiskImagesDb,
    ReleaseRepositoryDb,
).pipe(Layer.provide(AuditLogIgnoring), Layer.provideMerge(DbTest));

type Shell = (command: readonly string[]) => { exitCode: number; stdout: string; stderr: string };
const succeeding: Shell = () => ({ exitCode: 0, stdout: "", stderr: "" });
let shell: Shell = succeeding;
const provider = makeInMemorySandboxes((command) => shell(command));

/** How the sandbox service answers a create: as it should, refusing the sign-in, busy, or making it and never answering. */
let creating: "works" | "refused" | "busy" | "answer lost" = "works";
const unavailable = (reason: "unauthorized" | "throttled" | "unreachable") =>
    new SandboxUnavailable({ provider: "in-memory", reason, fix: "none" });
const Sandboxes = Layer.effect(
    SandboxesAt,
    Effect.gen(function* () {
        const real = yield* SandboxesAt;
        return SandboxesAt.of({
            open: (address, createdAt) =>
                real.open(address, createdAt).pipe(
                    Effect.map((inner): SandboxProvider => ({
                        ...inner,
                        create: (asked, labels) => {
                            if (creating === "refused") {
                                return Effect.fail(unavailable("unauthorized"));
                            }
                            if (creating === "busy") {
                                return Effect.fail(unavailable("throttled"));
                            }
                            if (creating === "answer lost") {
                                return inner
                                    .create(asked, labels)
                                    .pipe(Effect.andThen(Effect.fail(unavailable("unreachable"))));
                            }
                            return inner.create(asked, labels);
                        },
                    })),
                ),
        });
    }),
).pipe(Layer.provide(provider.layer));

let host: TestCodeHost;
const Services = (codeHostUrl: string) =>
    Layer.mergeAll(Storage, AuditLogIgnoring, VaultsInMemory, CodeHosts.layerFor({ baseUrl: codeHostUrl }), Sandboxes);
type Services = Layer.Success<ReturnType<typeof Services>>;
let world: ManagedRuntime.ManagedRuntime<Services, unknown>;
const runIn = <A, E>(effect: Effect.Effect<A, E, Services>) => world.runPromise(effect);

beforeAll(async () => {
    host = startTestCodeHost();
    world = ManagedRuntime.make(Services(host.url));
    await world.context();
}, 60_000);
afterAll(async () => {
    await host.stop();
    await world.dispose();
});

beforeEach(async () => {
    shell = succeeding;
    creating = "works";
    host.behave("normal");
    provider.sandboxes.clear();
    provider.secrets.clear();
    provider.files.clear();
    provider.commands.length = 0;
    // Every test starts with no run waiting, so a pass prepares only the runs the test made.
    await runIn(
        Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            yield* sql`delete from runs`;
            yield* vault.put(modelKeyRef, Redacted.make(modelKey));
        }).pipe(Effect.orDie),
    );
});

type Placement = { readonly images?: readonly (typeof olderImage)[]; readonly group?: boolean; readonly key?: boolean };

/** An organization of its own with one project, as much of its cloud as the placement says, and the runs it asks for. */
const setUp = (placement: Placement = {}) =>
    runIn(
        Effect.gen(function* () {
            const { images = [olderImage], group = true, key = true } = placement;
            const organization = yield* newOrganization;
            const asOrganization = Effect.provideService(OrganizationRepository, organization);
            const resources = yield* CloudResourceRepository;
            yield* resources.record({ kind: "secret store", address: secretStore }).pipe(asOrganization);
            if (group) {
                yield* resources.record({ kind: "sandbox group", address: sandboxGroup }).pipe(asOrganization);
            }
            const projects = yield* ProjectRepository;
            const project = yield* projects.create(projectName("Shop")).pipe(asOrganization);
            yield* projects
                .keepCodeHostIds(project.id, {
                    appId: yield* Schema.decodeEffect(CodeHostAppId)(host.appId),
                    installationId: yield* Schema.decodeEffect(CodeHostInstallationId)(host.installation),
                })
                .pipe(asOrganization);
            if (key) {
                yield* saveKey(organization.id, project.id, Redacted.make(host.privateKey));
            }
            const world = {
                organization: organization.id,
                project: project.id,
                addImage: (image: typeof olderImage) =>
                    Effect.gen(function* () {
                        yield* (yield* ReleaseRepository)
                            .record({
                                version: image.version,
                                digest: `sha256:${"a".repeat(64)}`,
                                builtAt: new Date(),
                            })
                            .pipe(Effect.ignore);
                        yield* (yield* DiskImages)
                            .record({ releaseVersion: image.version, id: image.id })
                            .pipe(asOrganization);
                    }),
                addGroup: resources.record({ kind: "sandbox group", address: sandboxGroup }).pipe(asOrganization),
            };
            for (const image of images) {
                yield* world.addImage(image);
            }
            return world;
        }),
    );

type Prepared = Awaited<ReturnType<typeof setUp>>;

const requestRun = (prepared: Prepared, key: string, repository = "acme/shop") =>
    runIn(
        Effect.gen(function* () {
            const run = yield* (yield* RunRepository)
                .request(prepared.project, requestKey(key), [repositoryOf({ fullName: repository })], "hello")
                .pipe(Effect.provideService(OrganizationRepository, { id: prepared.organization }));
            return run.id;
        }),
    );

/** One pass of the loop, with the model setting the broker is started with. */
const pass = () =>
    runIn(prepareRuns.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: settings })))));

const inOrganization = (prepared: Prepared) =>
    Effect.provideService(OrganizationRepository, { id: prepared.organization });
const stateOf = (prepared: Prepared, run: string) =>
    runIn(
        Effect.gen(function* () {
            const found = yield* (yield* RunRepository).get(run as never).pipe(inOrganization(prepared));
            return { state: found.state, reason: found.failureReason };
        }),
    );
const statesEnteredBy = (prepared: Prepared, run: string) =>
    runIn(
        Effect.gen(function* () {
            const changes = yield* (yield* RunRepository).changes(run as never).pipe(inOrganization(prepared));
            return changes.map((change) => change.entered);
        }),
    );
const sandboxesOf = (run: string) =>
    [...provider.sandboxes.values()].filter((kept) => kept.labels[labelNames.run] === run);

const isClone = (command: readonly string[]) => command.includes("clone");
const isRemoval = (command: readonly string[]) => command[0] === "rm";

describe("preparing the requested runs", () => {
    it("moves a requested run of a ready organization through provisioning to ready, with a sandbox from the newest disk image that is still there once the workspace is laid out and the repositories are cloned", async () => {
        const prepared = await setUp({ images: [olderImage, newerImage] });
        const run = await requestRun(prepared, "nightly-1");

        await pass();

        expect(await stateOf(prepared, run)).toEqual({ state: "ready", reason: null });
        expect(await statesEnteredBy(prepared, run)).toEqual(["requested", "provisioning", "ready"]);
        const [sandbox, ...others] = sandboxesOf(run);
        expect(others).toEqual([]);
        expect(sandbox?.asked.diskImage).toBe(newerImage.id);
        const [layout] = provider.commands;
        expect(layout?.join(" ")).toContain(".agents/skills");
        const clones = provider.commands.filter(isClone);
        expect(clones).toHaveLength(1);
        expect(clones[0]?.at(-2)).toBe("https://github.com/acme/shop.git");
        expect(provider.sandboxes.size).toBe(1);
    });

    it("finds the sandbox of a run a killed broker left by its run label, makes no second one, and clones again a repository whose clone was cut short", async () => {
        const prepared = await setUp();
        const run = await requestRun(prepared, "nightly-2");
        // The broker is killed in the middle of the clone: git has made the folder, and nothing ends the call.
        const folders = new Set<string>();
        let killed = true;
        shell = (command) => {
            const folder = command.at(-1) ?? "";
            if (isClone(command)) {
                if (killed) {
                    folders.add(folder);
                    throw new Error("the broker was killed");
                }
                if (folders.has(folder)) {
                    return { exitCode: 128, stdout: "", stderr: "" };
                }
                folders.add(folder);
            }
            if (isRemoval(command)) {
                folders.delete(folder);
            }
            return { exitCode: 0, stdout: "", stderr: "" };
        };
        await pass();
        expect(await stateOf(prepared, run)).toEqual({ state: "provisioning", reason: null });
        expect(sandboxesOf(run)).toHaveLength(1);

        killed = false;
        await pass();

        expect(await stateOf(prepared, run)).toEqual({ state: "ready", reason: null });
        expect(sandboxesOf(run)).toHaveLength(1);
        expect(provider.commands.some(isRemoval)).toBe(true);
    });

    it("finds the sandbox the cloud made but never answered for, by its run label, and prepares the run without a second one", async () => {
        const prepared = await setUp();
        const run = await requestRun(prepared, "nightly-3");
        creating = "answer lost";
        await pass();
        expect(await stateOf(prepared, run)).not.toMatchObject({ state: "failed" });
        expect(sandboxesOf(run)).toHaveLength(1);

        creating = "works";
        await pass();

        expect(await stateOf(prepared, run)).toEqual({ state: "ready", reason: null });
        expect(sandboxesOf(run)).toHaveLength(1);
        expect(provider.sandboxes.size).toBe(1);
    });

    it("records the disk image a run boots from once with the run, and boots a run prepared again from that one though the organization holds a newer", async () => {
        const prepared = await setUp({ group: false });
        const run = await requestRun(prepared, "nightly-4");
        // No sandbox group yet: the run waits, with the disk image it will boot from already recorded.
        await pass();
        await runIn(prepared.addImage(newerImage));
        await runIn(prepared.addGroup);

        await pass();

        const [sandbox] = sandboxesOf(run);
        expect(sandbox?.asked.diskImage).toBe(olderImage.id);
        const recordedAgain = await runIn(
            RunRepository.use((repository) => repository.recordDiskImage(run as never, "disk-image-third")).pipe(
                inOrganization(prepared),
            ),
        );
        expect(recordedAgain).toBe(olderImage.id);
    });

    it("fails a run at once with the reason of the step a person must mend, and removes the secrets of a sandbox that could not be made", async () => {
        // A refused sign-in when the sandbox is made.
        const refused = await setUp();
        const refusedRun = await requestRun(refused, "refused");
        creating = "refused";
        await pass();
        expect(await stateOf(refused, refusedRun)).toEqual({ state: "failed", reason: "sandbox create failed" });
        expect(provider.sandboxes.size).toBe(0);
        expect(provider.secrets.size).toBe(0);
        creating = "works";

        // The model's key is not in the application vault.
        const unkeyed = await setUp();
        const unkeyedRun = await requestRun(unkeyed, "unkeyed");
        await runIn(vault.delete(modelKeyRef));
        await pass();
        expect(await stateOf(unkeyed, unkeyedRun)).toEqual({ state: "failed", reason: "sandbox create failed" });
        await runIn(vault.put(modelKeyRef, Redacted.make(modelKey)));

        // The workspace cannot be laid out.
        const unlaid = await setUp();
        const unlaidRun = await requestRun(unlaid, "unlaid");
        shell = (command) => ({ exitCode: isClone(command) ? 0 : 11, stdout: "", stderr: "" });
        await pass();
        expect(await stateOf(unlaid, unlaidRun)).toEqual({ state: "failed", reason: "workspace failed" });

        // A repository cannot be cloned, whatever is tried.
        const uncloned = await setUp();
        const unclonedRun = await requestRun(uncloned, "uncloned");
        shell = (command) => ({ exitCode: isClone(command) ? 128 : 0, stdout: "", stderr: "" });
        await pass();
        expect(await stateOf(uncloned, unclonedRun)).toEqual({ state: "failed", reason: "clone failed" });

        // The connection to the code host has no key any more.
        const unkeyedHost = await setUp({ key: false });
        const unkeyedHostRun = await requestRun(unkeyedHost, "unkeyed-host");
        shell = succeeding;
        await pass();
        expect(await stateOf(unkeyedHost, unkeyedHostRun)).toEqual({ state: "failed", reason: "clone failed" });

        // The connection does not reach the repository.
        const gone = await setUp();
        const goneRun = await requestRun(gone, "gone", "acme/gone");
        await pass();
        expect(await stateOf(gone, goneRun)).toEqual({ state: "failed", reason: "clone failed" });

        // The installation was uninstalled.
        const uninstalled = await setUp();
        const uninstalledRun = await requestRun(uninstalled, "uninstalled");
        host.behave("uninstalled");
        await pass();
        expect(await stateOf(uninstalled, uninstalledRun)).toEqual({ state: "failed", reason: "clone failed" });
        host.behave("suspended");
        const suspended = await setUp();
        const suspendedRun = await requestRun(suspended, "suspended");
        await pass();
        expect(await stateOf(suspended, suspendedRun)).toEqual({ state: "failed", reason: "clone failed" });
    });

    it("leaves a run as it is for the next pass, not failed, while its organization has no sandbox group or no disk image or the sandbox service is busy", async () => {
        const noGroup = await setUp({ group: false });
        const noGroupRun = await requestRun(noGroup, "no-group");
        const noImage = await setUp({ images: [] });
        const noImageRun = await requestRun(noImage, "no-image");
        const busy = await setUp();
        const busyRun = await requestRun(busy, "busy");
        creating = "busy";

        await pass();

        for (const [prepared, run] of [
            [noGroup, noGroupRun],
            [noImage, noImageRun],
            [busy, busyRun],
        ] as const) {
            expect(await stateOf(prepared, run)).toEqual({ state: "requested", reason: null });
            expect(await statesEnteredBy(prepared, run)).toEqual(["requested"]);
        }
        expect(provider.sandboxes.size).toBe(0);

        creating = "works";
        await runIn(noGroup.addGroup);
        await runIn(noImage.addImage(olderImage));
        await pass();

        expect(await stateOf(noGroup, noGroupRun)).toEqual({ state: "ready", reason: null });
        expect(await stateOf(noImage, noImageRun)).toEqual({ state: "ready", reason: null });
        expect(await stateOf(busy, busyRun)).toEqual({ state: "ready", reason: null });
    });

    it("prepares the other runs when one run's preparation fails in a way nothing expected", async () => {
        const prepared = await setUp();
        const broken = await requestRun(prepared, "broken");
        const sound = await requestRun(prepared, "sound");
        shell = (command) => {
            if (command.join(" ").includes(broken)) {
                throw new Error("nothing expected this");
            }
            return { exitCode: 0, stdout: "", stderr: "" };
        };

        await pass();

        expect(await stateOf(prepared, sound)).toEqual({ state: "ready", reason: null });
        expect((await stateOf(prepared, broken)).state).not.toBe("ready");
    });

    it("prepares a run over a sandbox provider and a secret-store provider that are not Azure's the same", async () => {
        const prepared = await setUp();
        const run = await requestRun(prepared, "nightly-7");

        await pass();

        expect(await stateOf(prepared, run)).toEqual({ state: "ready", reason: null });
        expect(sandboxesOf(run)).toHaveLength(1);
        expect([...provider.secrets.keys()].toSorted()).toEqual([`${run}-clone`, `${run}-key-0`]);
    });
});
