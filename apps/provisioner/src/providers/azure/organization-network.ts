import {
    networkConnectionIdOf,
    organizationNetworkIdOf,
    organizationNetworkProperties,
    organizationSubnetIdOf,
    subnetPrefixLengths,
} from "@repo-sandbox/azure/organization-network";
import { namesOf } from "@repo-sandbox/azure/resource-names";
import { sandboxServiceVersion } from "@repo-sandbox/azure/sandbox-service";
import { FailureReason } from "@repo-sandbox/domain/organization/model";
import { Effect, Schema } from "effect";
import type { AzureDoor } from "./door";
import { sandboxGroupIdOf } from "./sandbox-group";

// An organization's own network: one virtual network with one delegated subnet in its resource group, made in one
// request, so removing the group removes it. The network is made before the sandbox group, whose connection to the
// subnet is made with the group, and, for a group that already exists, here.

/**
 * The organization's network could not be made. It names the network and holds the reason the organization fails with,
 * one of the closed set, never Azure's own words or any address.
 */
export class OrganizationNetworkFailed extends Schema.TaggedError<OrganizationNetworkFailed>()(
    "OrganizationNetworkFailed",
    { reason: FailureReason },
) {}

/** What the provisioner knows when it asks for an organization's network. */
export type OrganizationNetworkAsk = {
    readonly organizationId: string;
    readonly subscriptionId: string;
    readonly region: string;
    /** The tags the network carries; they must name the organization. */
    readonly tags: Readonly<Record<string, string>>;
    /** The subnet's prefix length; the default when none is given. */
    readonly subnetPrefixLength?: number | undefined;
};

/**
 * Makes the organization's network and its one subnet, and binds a sandbox group that already exists to the subnet.
 * Asking again changes nothing: every name is made from the organization's id and a request with the same properties
 * keeps the network as it is. A request that failed leaves
 * nothing to undo, since the network and its subnet are one request; asking again finishes it.
 * @param door the door every call to Azure goes through
 * @param ask the organization and its place
 * @returns where the subnet is, or the door's refusal or failure or `OrganizationIdInvalid`
 */
export const prepareOrganizationNetwork = Effect.fn("AzureOrganizationNetwork.prepare")(function* (
    door: AzureDoor,
    ask: OrganizationNetworkAsk,
) {
    const names = yield* namesOf(ask.organizationId);
    const belongsTo = { kind: "organization", id: ask.organizationId } as const;
    const subnetId = organizationSubnetIdOf(ask.subscriptionId, names.resourceGroup, names);
    yield* door.createOrganizationNetwork({
        id: organizationNetworkIdOf(ask.subscriptionId, names.resourceGroup, names),
        location: ask.region,
        tags: ask.tags,
        belongsTo,
        properties: organizationNetworkProperties(names, ask.subnetPrefixLength ?? subnetPrefixLengths.default),
    });
    const groupId = sandboxGroupIdOf(ask.subscriptionId, names);
    if (yield* door.resourceExists({ id: groupId, apiVersion: sandboxServiceVersion, tags: ask.tags, belongsTo })) {
        yield* door.createNetworkConnection({
            id: networkConnectionIdOf(groupId, names),
            location: ask.region,
            subnetId,
            tags: ask.tags,
            belongsTo,
        });
    }
    return { subnetId };
});
