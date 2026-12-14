import { BunRuntime, BunServices } from "@effect/platform-bun";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import { Db } from "@repo-sandbox/db/client";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { DiskImagesDb, LatestReleaseDb, ReleaseRepositoryDb } from "@repo-sandbox/db/release/repository";
import { AzureProvisioner } from "@repo-sandbox/provisioner/azure-provisioning";
import { azureVaultsFrom } from "@repo-sandbox/vault/azure-vaults";
import { Config, ConfigProvider, Console, Effect, Exit, Layer, Option } from "effect";
import { createOrganization, prepareOrganization, removeOrganization } from "./organization";
import { preflight, registryName } from "./preflight";
import { clearState, leftState, releaseLock, type RunState, saveState, stopRunning, takeLock } from "./run-state";
import { listThisAddress, readSettings, type Settings } from "./settings";
import { done, failed, StepFailed, az } from "./step";
import { runSuites } from "./suites";
import { pushTrialImage, removeTrialImage } from "./trial-image";

// The composition root of `bun run azure:live-check`, which proves the product against real Azure in one command and
// leaves nothing behind. Its steps, in order, and why each is where it is:
//
//  1. Lock: one live check per checkout, so two never share a run's state and `--stop` signals that one process only.
//  2. Settings: from .env.local alone, every missing one named; then this machine's address listed there, as it changes.
//  3. Leftovers: a run that was killed before it cleaned up is removed first, from the state it wrote as it went.
//  4. Preflight: the sign-in, Docker, the registry, the model and the testing GitHub App, checked by reading only, so a
//     wrong setting is named in seconds instead of failing a run ten minutes in.
//  5. Trial image: the committed code under test, pushed under the run's own tag and never recorded as a release, so the
//     sandbox runs the code the tests test and the newest release stays the newest for everyone.
//  6. Organization: made by the provisioner's own passes, network, subnet and file store included, given the trial as its release,
//     with the model's key in its own secret store; the shared application vault is never touched and no installer runs.
//  7. Suites: every live suite, each in its own layer and its own throwaway database, against that organization.
//  8. Cleanup: always, whether the suites passed, failed or were interrupted: the provisioner's own removal, then the trial
//     tag, then a check that both are gone; the state is forgotten only once nothing remains.
//
// Every failure is one line naming what failed and what to do. What the cloud holds is changed only where the run made it.

/**
 * The provisioner reads its Azure settings through Effect Config, and Bun loads no env file, so the live check hands it
 * .env.local's settings over the process's own, and the smallest subnet, which the full-subnet suite fills. The database is
 * never .env.local's: that is the development database, whose every organization the provisioner's passes would prepare,
 * so DATABASE_URL comes only from `with-postgres`, which made a throwaway one for this run.
 * @param settings the settings
 * @param address this machine's address, listed among the broker's
 * @returns the configuration the provisioner and the vault read
 */
const configurationOf = (settings: Settings, address: string) =>
    ConfigProvider.layer(
        ConfigProvider.orElse(
            ConfigProvider.fromUnknown({
                ...Object.fromEntries(Object.entries(settings).filter(([name]) => name !== "DATABASE_URL")),
                APP_ENVIRONMENT: "development",
                AZURE_BROKER_ADDRESSES: settings.AZURE_BROKER_ADDRESSES ?? address,
                AZURE_ORGANIZATION_SUBNET_PREFIX_LENGTH: "28",
            }),
            ConfigProvider.fromEnv(),
        ),
    );

/**
 * What the provisioner's passes need: its storage in the live check's throwaway database, which `with-postgres` names in
 * DATABASE_URL, the Azure vaults the model's key is put in, and its Azure provider behind the service roles check, which
 * names a missing role before anything is prepared.
 */
const Provisioning = Layer.unwrap(
    Effect.gen(function* () {
        const url = yield* Config.Redacted("DATABASE_URL");
        const storage = Layer.mergeAll(
            OrganizationDirectoryDb,
            CloudResourceRepositoryDb,
            OrganizationConfigurationsDb,
            LatestReleaseDb,
            DiskImagesDb,
            ReleaseRepositoryDb,
        ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provide(Db.layerFrom({ url })));
        return AzureProvisioner.pipe(Layer.provideMerge(storage), Layer.provideMerge(azureVaultsFrom(Option.none())));
    }),
);

/** The versions Azure's storage and sandbox services are read at; this layer holds no copy of the Azure rules, so they are the services' current ones. */
const storageApiVersion = "2023-05-01";
const sandboxApiVersion = "2026-07-01";

/**
 * Reads a resource back by its id: whether Azure still answers for it (or for the part `query` names). A not-found answer,
 * of the resource or of the group it lay in, is the answer no; any other failure is the step's.
 * @param id the resource's id
 * @param version the service's api version
 * @param query the part of the resource to read, whole when none
 * @returns whether it is there
 */
const isThere = (id: string, version: string, query: string | undefined) =>
    az(
        ["resource", "show", "--ids", id, "--api-version", version, ...(query === undefined ? [] : ["--query", query])],
        "Cleanup",
    ).pipe(
        Effect.map((answer) => answer !== "" && answer !== "null" && answer !== "[]"),
        Effect.catchIf(
            (failure) => /NotFound|not found|could not be found/i.test(failure.problem),
            () => Effect.succeed(false),
        ),
    );

/**
 * Removes everything a run made, from its state: its organization through the provisioner's own removal, then its trial
 * tag, then checks Azure no longer holds the organization's resource group, its file store account, that account's subnet rule
 * and its sandbox group's connection, each read back by id, and no resource tagged as the organization's. The state is forgotten only once all is gone,
 * so a cleanup that failed is done again by the next run.
 * @param state what the run made
 * @returns a line saying what was removed; or `StepFailed` naming what remains
 */
const cleanUp = (state: RunState) =>
    Effect.gen(function* () {
        if (state.organization !== undefined) {
            yield* removeOrganization(state.organization);
            const exists = yield* az(["group", "exists", "-n", `rg-repo-sandbox-${state.organization}`], "Cleanup");
            if (exists === "true") {
                return yield* new StepFailed({
                    step: "Cleanup",
                    problem: `the organization's resource group rg-repo-sandbox-${state.organization} remains`,
                    fix: "rerun the live check, which removes it first",
                });
            }
            // The file store's account lies in the file stores' resource group, so the provisioner's removal deletes it,
            // and the subnet rule that lives on it, beside the group; the sandbox group's connection goes with the sandbox
            // group. Each is read back by the id the run kept, as Azure answers for it, and must be gone.
            const stays = [
                ["file store account", state.fileStore, storageApiVersion, undefined],
                ["file store's subnet rule", state.fileStore, storageApiVersion, "properties.networkAcls.virtualNetworkRules"],
                ["sandbox group's connection", state.connection, sandboxApiVersion, undefined],
            ] as const;
            for (const [what, id, version, query] of stays) {
                if (id !== undefined && (yield* isThere(id, version, query))) {
                    return yield* new StepFailed({
                        step: "Cleanup",
                        problem: `the organization's ${what} remains`,
                        fix: "rerun the live check, which removes it first",
                    });
                }
            }
            const left = yield* az(
                [
                    "resource",
                    "list",
                    "--tag",
                    `repo-sandbox-organization=${state.organization}`,
                    "--query",
                    "length(@)",
                    "-o",
                    "tsv",
                ],
                "Cleanup",
            );
            if (left !== "0") {
                return yield* new StepFailed({
                    step: "Cleanup",
                    problem: `${left} resources tagged as the organization's remain`,
                    fix: "rerun the live check, which removes them first",
                });
            }
        }
        if (state.trialTag !== undefined && !(yield* removeTrialImage(yield* registryName, state.trialTag))) {
            return yield* new StepFailed({
                step: "Cleanup",
                problem: `the trial tag ${state.trialTag} remains`,
                fix: "rerun the live check, which removes it first",
            });
        }
        yield* clearState;
        return state.organization === undefined
            ? "nothing the run made remains"
            : "nothing the run made remains; its secret store stays soft-deleted for 7 days, as Azure keeps it";
    });

/**
 * One live check, from the lock to the cleanup.
 * @returns whether every suite passed
 */
const liveCheck = Effect.gen(function* () {
    yield* takeLock;
    const settings = yield* readSettings;
    yield* done("Settings", ".env.local");
    const { address, added } = yield* listThisAddress;
    yield* done("Address", added ? `${address}, added to AZURE_BROKER_ADDRESSES` : `${address}, listed already`);
    const provisioning = Provisioning.pipe(Layer.provide(configurationOf(settings, address)));

    const left = yield* leftState;
    if (left !== undefined) {
        yield* done("Leftovers", yield* cleanUp(left).pipe(Effect.provide(provisioning)));
    }

    yield* preflight(settings);
    yield* done("Preflight", "sign-in, Docker, registry, model and GitHub App answer");

    const run = Bun.randomUUIDv7().replaceAll("-", "").slice(-12);
    let state: RunState = { run };
    const record = (more: Partial<RunState>) =>
        Effect.suspend(() => {
            state = { ...state, ...more };
            return saveState(state);
        });
    yield* record({});

    // The provisioner's provider checks its roles when it is made, here, before anything is made in the cloud.
    return yield* Effect.acquireUseRelease(
        Effect.void,
        () =>
            Effect.gen(function* () {
                const tag = `live-${run}`;
                const trial = yield* pushTrialImage(settings, tag).pipe(Effect.tap(() => record({ trialTag: tag })));
                yield* done("Trial image", `${tag}, version ${trial.version}`);
                yield* createOrganization(settings, run, trial, (id) => record({ organization: id }));
                const organization = yield* prepareOrganization(settings, run);
                yield* record({ fileStore: organization.fileStore, connection: organization.networkConnection });
                yield* done("Organization", `${organization.id}, with its network, subnet, file store and disk image`);
                const failedSuites = yield* runSuites(settings, organization);
                return failedSuites.length === 0;
            }),
        (_, exit) =>
            cleanUp(state).pipe(
                Effect.flatMap((line) => done("Cleanup", line)),
                Effect.catchTag("StepFailed", failed),
                Effect.tap(() =>
                    Exit.isFailure(exit)
                        ? Console.error("✖ The live check stopped before its suites ended")
                        : Effect.void,
                ),
            ),
    ).pipe(Effect.provide(provisioning));
});

const stop = stopRunning.pipe(
    Effect.flatMap((pid) =>
        Console.log(
            pid === undefined
                ? "No live check of this checkout is running"
                : `Stopping the live check, process ${String(pid)}: it cleans up what it made`,
        ),
    ),
);

const main = process.argv.includes("--stop")
    ? stop
    : liveCheck.pipe(
          Effect.flatMap((passed) =>
              passed
                  ? Console.log("Every live suite passed")
                  : Console.error("✖ A live suite failed").pipe(
                        Effect.andThen(Effect.sync(() => void (process.exitCode = 1))),
                    ),
          ),
          // A failure of a step names its fix; any other is named by its kind alone, which holds no customer data.
          Effect.catch((failure) =>
              failed(
                  failure._tag === "StepFailed"
                      ? failure
                      : new StepFailed({
                            step: "Live check",
                            problem: `it failed with ${failure._tag}`,
                            fix: "read the line above it, mend what it names, then rerun: the next run removes what this one left",
                        }),
              ).pipe(Effect.andThen(Effect.sync(() => void (process.exitCode = 1)))),
          ),
          Effect.ensuring(releaseLock),
      );

main.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
