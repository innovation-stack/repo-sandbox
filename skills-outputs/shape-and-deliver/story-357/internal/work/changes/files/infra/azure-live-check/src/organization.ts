import { OrganizationId, OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationDirectory,
    OrganizationProvisioner,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { Release } from "@repo-sandbox/domain/release/model";
import { DiskImages, ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import { provision } from "@repo-sandbox/provisioner/azure-provisioning";
import { SecretRef } from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Effect, Option, Redacted, Schema } from "effect";
import type { Settings } from "./settings";
import { StepFailed, until } from "./step";
import type { Trial } from "./trial-image";

// The live check's organization, made and removed by the provisioner's own passes, so it is made exactly as a customer's
// is: its resource group, audit workspace, secret store, own network with its delegated subnet, sandbox group joined to
// that subnet, registry and file store, then the trial image copied in as its release and a disk image made from it. The database is
// the live check's own throwaway one, holding this organization alone.

/** How long an organization may take to be prepared and given its release; it takes about ten minutes. */
const preparedWithin = 30 * 60_000;
/** How long its removal may take; Azure removes a resource group in a few minutes. */
const removedWithin = 20 * 60_000;
/** How long between two passes of the provisioner. */
const passEvery = 10_000;

/** Where the live suites find the organization in the cloud. */
export type LiveOrganization = {
    readonly id: string;
    readonly secretStore: string;
    readonly sandboxGroup: string;
    readonly diskImage: string;
    /** The file store's storage account, as the provisioner kept it. */
    readonly fileStore: string;
    /** The sandbox group's connection to the organization's subnet, which the cleanup reads back after the removal. */
    readonly networkConnection: string;
};

/**
 * The sandbox group's connection to the subnet, named by the provisioner with the same digest as the group: `sg-<digest>`
 * and `nc-<digest>`. The live check reads the name from the group's, as it holds no copy of how an organization is named.
 * @param groupId the sandbox group's resource id
 * @returns the connection's resource id
 */
const connectionOf = (groupId: string) =>
    `${groupId}/vnetConnections/nc-${groupId.split("/").at(-1)?.replace(/^sg-/, "") ?? ""}`;

/**
 * The organization's name and address name, from the run's id, so no two runs meet, within the product's name rules.
 * @param run the run's id
 * @returns its name and address name; or `StepFailed` when they break the rules
 */
const namesOf = (run: string) =>
    Effect.all({
        name: Schema.decodeEffect(OrganizationName)(`Live ${run}`),
        slug: Schema.decodeEffect(OrganizationSlug)(`live-${run}`),
    }).pipe(
        Effect.mapError(
            () =>
                new StepFailed({
                    step: "Organization",
                    problem: "the run's id makes no organization name the product accepts",
                    fix: "rerun, which picks another id",
                }),
        ),
    );

/**
 * Creates the organization and records the trial image as the newest release, so the provisioner's passes prepare it and
 * give it that release. The id is handed to `created` as soon as the organization exists, before anything is made in the
 * cloud, so a run killed from then on is removed by the next one.
 * @param settings the settings
 * @param run the run's id
 * @param trial the trial image
 * @param created records the organization's id
 * @returns the organization's id
 */
export const createOrganization = (
    settings: Settings,
    run: string,
    trial: Trial,
    created: (id: string) => Effect.Effect<void>,
) =>
    Effect.gen(function* () {
        const { name, slug } = yield* namesOf(run);
        const directory = yield* OrganizationDirectory;
        // The provisioner's passes prepare every organization the database holds, so they run only on a database that holds
        // none but this run's: a development database reached by mistake is refused before anything is made.
        if ((yield* directory.list).length > 0) {
            return yield* new StepFailed({
                step: "Organization",
                problem: "the live check's database already holds organizations, so it is not its own throwaway one",
                fix: "run it with `bun run azure:live-check`, whose with-postgres makes that database, and with no DATABASE_URL set",
            });
        }
        const organization = yield* directory.create({
            name,
            slug,
            placement: new Placement({ cloud: "azure", region: settings.AZURE_LOCATION ?? "swedencentral" }),
        });
        yield* created(organization.id);
        const release = yield* Schema.decodeUnknownEffect(Release)({
            version: trial.version,
            digest: trial.digest,
            builtAt: new Date(trial.builtAt),
        }).pipe(
            Effect.mapError(
                () =>
                    new StepFailed({
                        step: "Organization",
                        problem: "the trial image's version, digest or build time is not a release's",
                        fix: "run `bun run release --trial <tag> --json` and compare its answer with the Release schema",
                    }),
            ),
        );
        yield* (yield* ReleaseRepository).record(release);
        return organization.id;
    });

/**
 * Runs the provisioner's passes until the organization is ready and holds a disk image of the trial, then puts the
 * model's key in its secret store under the name the broker reads it by. An organization that failed ends the wait at
 * once, naming its reason.
 * @param settings the settings
 * @param run the run's id
 * @returns where the live suites find it; or `StepFailed`
 */
export const prepareOrganization = (settings: Settings, run: string) =>
    Effect.gen(function* () {
        const { slug } = yield* namesOf(run);
        const directory = yield* OrganizationDirectory;
        if ((yield* directory.list).length !== 1) {
            return yield* new StepFailed({
                step: "Organization",
                problem: "the live check's database holds another organization than its own",
                fix: "run it with `bun run azure:live-check` and no DATABASE_URL set",
            });
        }
        const organization = yield* until("Organization", "its preparation", preparedWithin, passEvery, () =>
            Effect.gen(function* () {
                yield* provision();
                const now = yield* directory.getBySlug(slug);
                if (now.status === "failed") {
                    return yield* new StepFailed({
                        step: "Organization",
                        problem: `its preparation failed: ${now.failureReason ?? "no reason"}`,
                        fix: "read the reason, mend what it names, then rerun: the next run removes this one",
                    });
                }
                if (now.status !== "ready") {
                    return undefined;
                }
                const image = yield* (yield* DiskImages).newest.pipe(
                    Effect.provideService(OrganizationRepository, { id: now.id }),
                );
                return Option.isSome(image) ? { organization: now, diskImage: image.value.id } : undefined;
            }),
        );
        const resources = yield* (yield* CloudResourceRepository).list.pipe(
            Effect.provideService(OrganizationRepository, { id: organization.organization.id }),
        );
        const addressOf = (kind: string) => resources.find((resource) => resource.kind === kind)?.address ?? "";
        const secretStore = addressOf("secret store");
        const vault = yield* (yield* VaultsAt).open(secretStore);
        yield* vault.put(SecretRef.make({ kind: "application-model-key" }), Redacted.make(settings.MODEL_KEY));
        return {
            id: organization.organization.id,
            secretStore,
            sandboxGroup: addressOf("sandbox group"),
            diskImage: organization.diskImage,
            fileStore: addressOf("file store"),
            networkConnection: connectionOf(addressOf("sandbox group")),
        } satisfies LiveOrganization;
    });

/**
 * Removes the organization's cloud resources with the provisioner's own removal, asking until Azure says they are gone.
 * It needs nothing but the id, so it removes the organization of a run that was killed, whose database is gone: the
 * removal drops the sandbox group's volume and its connection to the subnet before the resource group that holds the rest.
 * @param id the organization's id
 * @returns once gone; or `StepFailed` when it is not gone in time
 */
export const removeOrganization = (id: string) =>
    Effect.gen(function* () {
        const provisioner = yield* OrganizationProvisioner;
        const organizationId = yield* Schema.decodeEffect(OrganizationId)(id).pipe(
            Effect.mapError(
                () =>
                    new StepFailed({
                        step: "Cleanup",
                        problem: "the run's state names no organization id",
                        fix: "delete .azure-live-check/run.json after removing the group `az group list` shows",
                    }),
            ),
        );
        yield* until("Cleanup", "the organization's removal", removedWithin, passEvery, () =>
            provisioner.remove({ id: organizationId }).pipe(
                Effect.map((state) => (state === "gone" ? true : undefined)),
                // A refusal Azure may lift by itself is asked again at the next pass.
                Effect.catchTag("ProvisioningFailed", () => Effect.succeed(undefined)),
            ),
        );
    });
