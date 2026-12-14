import { Schema } from "effect";

/** The version of Azure's sandbox service management API; every call to it names this one, so a change is one edit. Azure lists the versions it accepts (`az provider show -n Microsoft.App`). */
export const sandboxServiceVersion = "2026-07-01";

/**
 * The version of the sandbox service's data plane, where sandboxes, their commands, files and secrets live. It is the
 * one version with a published specification. It is never left out: the service then answers its older default, and a
 * version it does not serve is a 401 with no body, as a wrong token is.
 */
export const sandboxDataPlaneVersion = "2026-09-01-preview";

/**
 * The version the data plane serves its disk image routes at: `2026-09-01-preview` answers their creation as a version it
 * does not serve, so every disk image call names this one.
 */
export const sandboxDiskImageVersion = "2026-02-01-preview";

/** The audience of the token the data plane takes. */
export const sandboxDataPlaneAudience = "https://dynamicsessions.io";

/**
 * Whether an address is the data plane of a sandbox group, as the group reports it: the service's own regional host and
 * nothing else, so a token for it is sent nowhere else.
 * @param address the group's reported data plane address
 * @returns true for `https://management.<region>.azuredevcompute.io`
 */
export const isSandboxDataPlaneAddress = (address: string) =>
    /^https:\/\/management\.[a-z0-9]{1,40}\.azuredevcompute\.io$/.test(address);

/** The kind of Azure resource a sandbox group is, as the preview names it. */
export const sandboxGroupResourceType = "Microsoft.App/sandboxGroups";

/**
 * What one sandbox group may use: each sandbox's size. It sets no count of sandboxes and no lifetime, which the service
 * leaves to its own defaults when a group names none
 * (https://learn.microsoft.com/azure/container-apps/sandboxes-quickstart-bicep).
 */
export type SandboxGroupLimits = {
    readonly cpuCores: number;
    readonly memoryGib: number;
    readonly diskGib: number;
};

/**
 * The CPU cores a group is held to against the region's core quota: one sandbox at its size, since a group sets no
 * count of sandboxes. The region's core quota is shared by the caps of all customers' groups, and Azure enforces it.
 * @param limits the group's limits
 * @returns the cores
 */
export const coreCapOf = (limits: SandboxGroupLimits) => limits.cpuCores;

/**
 * The one identity a sandbox group may hold: its own system-assigned one, which only the group can use and which is
 * removed with it. It receives the one role on its organization's file store container and no other.
 */
export const sandboxGroupIdentity = { type: "SystemAssigned" } as const;

/** What the management service answers of a group that holds its own identity: the identity's principal. */
export const GroupIdentityAnswer = Schema.Struct({ identity: Schema.Struct({ principalId: Schema.String }) });

/**
 * What the group is made with: its limits, spelled as the preview names them. Its identity, `sandboxGroupIdentity`, is
 * sent beside them and holds no credential a person can read.
 * @param limits the group's limits
 * @returns the properties to send
 */
export const sandboxGroupProperties = (limits: SandboxGroupLimits) => ({
    limits: {
        cpu: limits.cpuCores,
        memoryGiB: limits.memoryGib,
        diskGiB: limits.diskGib,
    },
});

/** The Azure resource provider that holds the sandbox service's sandbox groups; it must be registered in a subscription before one is made. */
export const sandboxServiceProvider = "Microsoft.App";

/**
 * Where a sandbox group is on its data plane, which names the group without the resource provider.
 * @param groupId the group's resource id, as Azure names it
 * @returns `/subscriptions/<id>/resourceGroups/<name>/sandboxGroups/<name>`, or undefined when the text is not a group's id
 */
export const sandboxGroupDataPathOf = (groupId: string) => {
    const match =
        /^\/subscriptions\/([^/]+)\/resourceGroups\/([^/]+)\/providers\/Microsoft\.App\/sandboxGroups\/([^/]+)$/i.exec(
            groupId,
        );
    return match === null
        ? undefined
        : `/subscriptions/${match[1]}/resourceGroups/${match[2]}/sandboxGroups/${match[3]}`;
};

/**
 * The name a release's disk image has in a group, from the release's digest alone, so the image is found again by the
 * release it was made from and a second is never made.
 * @param digest the release's digest
 * @returns the name
 */
export const diskImageNameOf = (digest: string) => `run-${digest.replace("sha256:", "").slice(0, 24)}`;

/**
 * What the data plane answers for a disk image: its id, its name as the label it was made with, and where it stands,
 * `Ready` once a sandbox can boot from it and `Failed` when it cannot.
 */
export const DiskImageAnswer = Schema.Struct({
    id: Schema.String,
    labels: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    status: Schema.optional(Schema.Struct({ state: Schema.optional(Schema.String) })),
});

/** What the data plane answers when the group's disk images are listed: the images themselves, with no envelope. */
export const DiskImageList = Schema.Array(DiskImageAnswer);

/**
 * What a disk image is created from: the image in a registry, by its digest, and the token that pulls it. The service
 * copies the image into the group, so the token is needed only until the image is ready.
 * @param request the name, the registry's login server, the repository, the digest and the token's name and password
 * @returns the body to send; it holds the password, so no log or record may hold it
 */
export const diskImageBody = (request: {
    readonly name: string;
    readonly server: string;
    readonly repository: string;
    readonly digest: string;
    readonly username: string;
    readonly password: string;
}) => ({
    image: { base: `${request.server}/${request.repository}@${request.digest}` },
    labels: { name: request.name },
    registryCredentials: { username: request.username, token: request.password },
});
