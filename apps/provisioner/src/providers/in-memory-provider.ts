import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import type { CloudResource, FailureReason, Organization } from "@repo-sandbox/domain/organization/model";
import type { NewCloudResource, OrganizationProvisioner, RemovalState } from "@repo-sandbox/domain/organization/ports";
import { createHash } from "node:crypto";
import { Effect, type Duration } from "effect";

// A provisioner that prepares and removes in memory while it runs, for tests and local runs: no cloud is touched. Its
// addresses start with `in-memory://`, so none can be taken for a real one.

type OrganizationId = Organization["id"];
type Kind = CloudResource["kind"];

/** A cloud resource as the provider keeps it, and whether its address was given back. */
export type KeptResource = { readonly address: string; readonly addressGiven: boolean };

/** An organization's secret store as the provider keeps it, and whether its address was given back. */
export type SecretStore = KeptResource;

/** What a test does to make the provider fail, wait or stop, so it can see how its caller answers each. */
export type ProvisionerSteering = {
    /** Makes every preparation and removal fail with the reason, changing nothing, until `heal`. */
    readonly fail: (reason: typeof FailureReason.Type) => void;
    /** Makes every preparation and removal wait the time before it starts, until `heal`. */
    readonly slow: (time: Duration.Input) => void;
    /**
     * Makes each organization's removal answer `still deleting` to the first `calls` times it is asked, and `gone` to the
     * next, as a cloud that takes a while to finish does, until `heal`.
     */
    readonly removalTakes: (calls: number) => void;
    /**
     * Makes the next preparation of a resource stop after it created the resource and before it gave the address back,
     * as a crash would; the preparation after it runs on as usual and finishes that same resource.
     */
    readonly stopMidway: () => void;
    /** Lets every call through as usual, with no failure, no wait and no stop waiting. */
    readonly heal: () => void;
};

/**
 * A provider that holds no resource at first, makes each kind for each organization it prepares, removes them all when
 * asked, and fails, waits or stops as the test steers it.
 * @returns the provider to give the provisioner, the steering, and ways to read what it holds
 */
export const makeInMemoryProvider = (): {
    readonly provisioner: OrganizationProvisioner["Service"];
    readonly steer: ProvisionerSteering;
    readonly resourcesOf: (organizationId: OrganizationId) => ReadonlyMap<Kind, KeptResource>;
    readonly secretStoreOf: (organizationId: OrganizationId) => SecretStore | undefined;
    /** The digests copied into the organization's registry, and the disk image id made of each. */
    readonly releasesOf: (
        organizationId: OrganizationId,
    ) => ReadonlyMap<string, { readonly diskImage: string | undefined }>;
} => {
    const held = new Map<OrganizationId, Map<Kind, KeptResource>>();
    const releases = new Map<OrganizationId, Map<string, { diskImage: string | undefined }>>();
    let failing: typeof FailureReason.Type | undefined;
    let waiting: Duration.Input | undefined;
    let stopping = false;
    let removalCalls = 0;
    const askedToRemove = new Map<OrganizationId, number>();
    const steer: ProvisionerSteering = {
        fail: (reason) => {
            failing = reason;
        },
        slow: (time) => {
            waiting = time;
        },
        removalTakes: (calls) => {
            removalCalls = calls;
        },
        stopMidway: () => {
            stopping = true;
        },
        heal: () => {
            failing = undefined;
            waiting = undefined;
            stopping = false;
            removalCalls = 0;
        },
    };
    const resourcesOf = (organizationId: OrganizationId): ReadonlyMap<Kind, KeptResource> =>
        held.get(organizationId) ?? new Map();
    const beforeAnyCall = Effect.gen(function* () {
        if (failing !== undefined) {
            return yield* new ProvisioningFailed({ reason: failing });
        }
        if (waiting !== undefined) {
            yield* Effect.sleep(waiting);
        }
    });
    const prepare = Effect.fn("OrganizationProvisioner.prepare")(function* (
        organization: Pick<Organization, "id" | "placement">,
        kind: Kind,
    ) {
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.organization.id": organization.id });
        yield* beforeAnyCall;
        const { cloud, region } = organization.placement;
        const mine = held.get(organization.id) ?? new Map<Kind, KeptResource>();
        held.set(organization.id, mine);
        const resource = mine.get(kind) ?? {
            address: `in-memory://${cloud}/${region}/${kind.replaceAll(" ", "-")}/${organization.id}`,
            addressGiven: false,
        };
        mine.set(kind, resource);
        if (stopping) {
            stopping = false;
            return yield* Effect.interrupt;
        }
        mine.set(kind, { ...resource, addressGiven: true });
        return { kind, address: resource.address } satisfies NewCloudResource;
    });
    const copyRelease = Effect.fn("OrganizationProvisioner.copyRelease")(function* (
        organization: Pick<Organization, "id" | "placement">,
        release: { readonly digest: string },
    ) {
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.organization.id": organization.id });
        yield* beforeAnyCall;
        if (held.get(organization.id)?.has("organization registry") !== true) {
            return yield* new ProvisioningFailed({ reason: "misconfigured" });
        }
        const mine = releases.get(organization.id) ?? new Map<string, { diskImage: string | undefined }>();
        releases.set(organization.id, mine);
        mine.set(release.digest, mine.get(release.digest) ?? { diskImage: undefined });
    });
    const createDiskImage = Effect.fn("OrganizationProvisioner.createDiskImage")(function* (
        organization: Pick<Organization, "id" | "placement">,
        release: { readonly digest: string },
    ) {
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.organization.id": organization.id });
        yield* beforeAnyCall;
        const copy = releases.get(organization.id)?.get(release.digest);
        if (copy === undefined) {
            return yield* new ProvisioningFailed({ reason: "misconfigured" });
        }
        // The same release gives the same image, so asking again never makes a second.
        const diskImage =
            copy.diskImage ??
            createHash("sha256").update(`${organization.id}${release.digest}`).digest("hex").slice(0, 32);
        copy.diskImage = diskImage;
        return diskImage;
    });
    const remove = Effect.fn("OrganizationProvisioner.remove")(function* (organization: Pick<Organization, "id">) {
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.organization.id": organization.id });
        yield* beforeAnyCall;
        const asked = (askedToRemove.get(organization.id) ?? 0) + 1;
        if (asked <= removalCalls) {
            askedToRemove.set(organization.id, asked);
            return "still deleting" satisfies RemovalState;
        }
        askedToRemove.delete(organization.id);
        held.delete(organization.id);
        releases.delete(organization.id);
        return "gone" satisfies RemovalState;
    });
    return {
        provisioner: { prepare, copyRelease, createDiskImage, remove },
        steer,
        releasesOf: (organizationId) => releases.get(organizationId) ?? new Map(),
        resourcesOf,
        secretStoreOf: (organizationId) => held.get(organizationId)?.get("secret store"),
    };
};
