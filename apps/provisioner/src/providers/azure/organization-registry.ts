import { applicationRegistry, applicationRegistryIdOf } from "@repo-sandbox/azure/application-registry";
import {
    organizationRegistry,
    organizationRegistryIdOf,
    organizationRegistryServerOf,
} from "@repo-sandbox/azure/organization-registry";
import { namesOf } from "@repo-sandbox/azure/resource-names";
import { diskImageNameOf } from "@repo-sandbox/azure/sandbox-service";
import { Duration, Effect } from "effect";
import type { AzureDoor } from "./door";
import { sandboxGroupIdOf } from "./sandbox-group";

// An organization's registry, the copy of a release into it and the disk image made from the copy. Every request goes
// through the door, so the guard rails refuse a registry outside the organization's own resource group and a token wider
// than one repository before anything reaches Azure.

/** How long the provisioner waits for a disk image to be ready. */
const diskImageWait = Duration.minutes(10);

/** What the provisioner knows when it asks for anything of an organization's registry. */
export type RegistryAsk = {
    readonly organizationId: string;
    readonly subscriptionId: string;
    /** The tags the registry carries; they must name the organization. */
    readonly tags: Readonly<Record<string, string>>;
};

const placesOf = Effect.fnUntraced(function* (ask: RegistryAsk) {
    const names = yield* namesOf(ask.organizationId);
    return {
        names,
        registryId: organizationRegistryIdOf(ask.subscriptionId, names),
        made: { tags: ask.tags, belongsTo: { kind: "organization", id: ask.organizationId } as const },
    };
});

/**
 * Makes the organization's registry in its resource group and region: Basic tier, with neither its admin account nor
 * anonymous pull. Doing it again changes nothing, as the name is fixed.
 * @param door the door to Azure's management service
 * @param ask the organization and its labels
 * @param region the organization's region
 * @returns where the registry is, or `OrganizationIdInvalid`, `GuardRailRefused` or `AzureCallFailed`
 */
export const prepareRegistry = Effect.fn("OrganizationRegistry.prepare")(function* (
    door: AzureDoor,
    ask: RegistryAsk,
    region: string,
) {
    const { registryId, made } = yield* placesOf(ask);
    yield* door.createResource({
        ...made,
        location: region,
        kind: "organization registry",
        id: registryId,
        apiVersion: organizationRegistry.apiVersion,
        sku: organizationRegistry.sku,
        properties: organizationRegistry.properties,
    });
    return { registryId };
});

/**
 * Copies the release, by its digest, from the application's registry into the organization's. Doing it again changes
 * nothing: the same digest is forced into the same repository.
 * @param door the door to Azure's management service
 * @param ask the organization and its labels
 * @param release the release's digest
 */
export const copyRelease = Effect.fn("OrganizationRegistry.copyRelease")(function* (
    door: AzureDoor,
    ask: RegistryAsk,
    release: { readonly digest: string },
) {
    const { registryId, made } = yield* placesOf(ask);
    yield* door.importImage({
        ...made,
        registryId,
        source: {
            registryId: applicationRegistryIdOf(ask.subscriptionId),
            image: `${applicationRegistry.repository}@${release.digest}`,
        },
        repository: organizationRegistry.repository,
    });
});

/**
 * Makes the disk image of the release in the organization's sandbox group and gives back its id once it is ready. An
 * image of the release the group already holds is found, and waited for if it is not yet ready, so a second is never
 * made; one found failed is removed first, so the same name can be made again. The pull token lives only for this call:
 * whatever the end (an image found ready, a failure while the token is made, a failure of the image, a time spent), the
 * token and its scope map are removed, so one a crash left is gone by the next attempt too. A failure to remove it is
 * logged without the token and repaired the same way.
 * @param door the door to Azure's management service
 * @param ask the organization and its labels
 * @param release the release's digest
 * @returns the disk image's id, or the door's refusal or failure
 */
export const createDiskImage = Effect.fn("OrganizationRegistry.createDiskImage")(function* (
    door: AzureDoor,
    ask: RegistryAsk,
    release: { readonly digest: string },
) {
    const { names, registryId, made } = yield* placesOf(ask);
    const groupId = sandboxGroupIdOf(ask.subscriptionId, names);
    const name = diskImageNameOf(release.digest);
    const create = Effect.gen(function* () {
        const found = yield* door.findDiskImage({ ...made, groupId, name });
        if (found?.state === "Ready") {
            return found.id;
        }
        if (found !== undefined && found.state !== "Failed") {
            return yield* door.waitForDiskImage({ ...made, groupId, id: found.id, wait: diskImageWait });
        }
        if (found !== undefined) {
            yield* door.removeDiskImage({ ...made, groupId, id: found.id });
        }
        const token = yield* door.createPullToken({ ...made, registryId });
        return yield* door.createDiskImage({
            ...made,
            groupId,
            name,
            server: organizationRegistryServerOf(names),
            repository: organizationRegistry.repository,
            digest: release.digest,
            token,
            wait: diskImageWait,
        });
    });
    return yield* create.pipe(
        Effect.ensuring(
            door
                .removePullToken({ ...made, registryId })
                .pipe(Effect.catch(() => Effect.logWarning("Pull token not removed: the next attempt removes it"))),
        ),
    );
});
