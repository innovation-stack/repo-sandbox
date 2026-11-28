import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { ProvisionerLockDb } from "@repo-sandbox/db/provisioner-lock";
import { DiskImagesDb, LatestReleaseDb, ReleaseRepositoryDb } from "@repo-sandbox/db/release/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import {
    OrganizationName,
    OrganizationSlug,
    Placement,
    type Organization,
} from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationDirectory,
    OrganizationProvisioner,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { Release } from "@repo-sandbox/domain/release/model";
import { DiskImages, ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import { Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeInMemoryProvider } from "../src/providers/in-memory-provider";
import { provision } from "../src/provisioning";

// The provisioner's pass over a real database with the in-memory provider: what an organization holds of the latest
// release once it is prepared, and what a later pass leaves alone.

const runtime = ManagedRuntime.make(
    Layer.mergeAll(
        OrganizationDirectoryDb,
        CloudResourceRepositoryDb,
        OrganizationConfigurationsDb,
        ProjectRepositoryDb,
        ProvisionerLockDb,
        ReleaseRepositoryDb,
        LatestReleaseDb,
        DiskImagesDb,
    ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

// Each test starts with no organization and no release, so none depends on another or on the order they run in.
beforeEach(() =>
    runtime.runPromise(
        Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            yield* sql`delete from disk_images`;
            yield* sql`delete from cloud_resources`;
            yield* sql`delete from organizations`;
            yield* sql`delete from releases`;
        }).pipe(Effect.orDie),
    ),
);

type Provider = OrganizationProvisioner["Service"];
type Id = Organization["id"];

const placement = new Placement({ cloud: "azure", region: "centralindia" });
const slugOf = (word: string) => Schema.decodeSync(OrganizationSlug)(word.replaceAll(" ", "-"));
const inScope = (id: Id) => Effect.provideService(OrganizationRepository, { id });

const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({ name: Schema.decodeSync(OrganizationName)(word), slug: slugOf(word), placement }),
    );

// A pass ends a preparation; the next one gives the ready organization its release, a pass holding a turn for one attempt.
const pass = (provisioner: Provider) =>
    provision().pipe(Effect.andThen(provision()), Effect.provideService(OrganizationProvisioner, provisioner));

const keptKinds = (id: Id) =>
    CloudResourceRepository.use((resources) => resources.list).pipe(
        inScope(id),
        Effect.map((resources) => resources.map(({ kind }) => kind)),
    );

const diskImageOf = (id: Id, release: Release) =>
    DiskImages.use((images) => images.of(release.version)).pipe(inScope(id), Effect.map(Option.map(({ id }) => id)));

/** A release built on a later day for each number, so the latest is the one with the biggest number. */
const releaseOf = (number: number) =>
    new Release({
        version: `2026.11.${String(number).padStart(2, "0")}-00000${number}${number}`,
        digest: `sha256:${number.toString(16).repeat(64)}`,
        builtAt: new Date(Date.UTC(2026, 10, number, 12)),
    });

const record = (release: Release) => ReleaseRepository.use((releases) => releases.record(release)).pipe(Effect.orDie);

/** A provider that counts what it is asked to copy and to make a disk image of. */
const counting = (inner: Provider) => {
    const asked = { copies: [] as string[], images: [] as string[] };
    const provisioner: Provider = {
        ...inner,
        copyRelease: (organization, release) => {
            asked.copies.push(release.digest);
            return inner.copyRelease(organization, release);
        },
        createDiskImage: (organization, release) => {
            asked.images.push(release.digest);
            return inner.createDiskImage(organization, release);
        },
    };
    return { provisioner, asked };
};

describe("giving an organization the latest release", () => {
    it("keeps the organization's registry with its other cloud resources when its preparation ends, before any release is recorded", async () => {
        const provider = makeInMemoryProvider();

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("registry first");
                yield* pass(provider.provisioner);
                const shown = yield* OrganizationDirectory.use((directory) =>
                    directory.getBySlug(slugOf("registry first")),
                );
                return { id: created.id, status: shown.status, kinds: yield* keptKinds(created.id) };
            }).pipe(Effect.orDie),
        );

        expect(outcome.status).toBe("ready");
        expect(outcome.kinds).toContain("organization registry");
        expect(provider.resourcesOf(outcome.id).get("organization registry")?.address).toContain(
            "in-memory://azure/centralindia/",
        );
    });

    it("copies the latest recorded release into the organization's registry by its digest", async () => {
        const provider = makeInMemoryProvider();
        const older = releaseOf(3);
        const latest = releaseOf(4);

        const id = await runtime.runPromise(
            Effect.gen(function* () {
                yield* record(latest);
                yield* record(older);
                const created = yield* createPreparing("copied");
                yield* pass(provider.provisioner);
                return created.id;
            }).pipe(Effect.orDie),
        );

        expect([...provider.releasesOf(id).keys()]).toEqual([latest.digest]);
    });

    it("records the disk image's id with the organization and the release once the disk image is created", async () => {
        const provider = makeInMemoryProvider();
        const latest = releaseOf(5);

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                yield* record(latest);
                const created = yield* createPreparing("imaged");
                const other = yield* createPreparing("neighbour");
                yield* pass(provider.provisioner);
                return {
                    id: created.id,
                    recorded: yield* diskImageOf(created.id, latest),
                    otherRecorded: yield* diskImageOf(other.id, latest),
                };
            }).pipe(Effect.orDie),
        );

        const made = provider.releasesOf(outcome.id).get(latest.digest)?.diskImage;
        expect(made).toBeDefined();
        expect(outcome.recorded).toEqual(Option.some(made));
        // The other organization has its own image, never this one's.
        expect(outcome.otherRecorded).not.toEqual(outcome.recorded);
        expect(Option.isSome(outcome.otherRecorded)).toBe(true);
    });

    it("changes nothing and makes no second disk image when an organization that holds the latest release's disk image is prepared again", async () => {
        const provider = makeInMemoryProvider();
        const watched = counting(provider.provisioner);
        const latest = releaseOf(6);

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                yield* record(latest);
                const created = yield* createPreparing("twice");
                yield* pass(watched.provisioner);
                const before = { image: yield* diskImageOf(created.id, latest), kinds: yield* keptKinds(created.id) };
                const askedBefore = structuredClone(watched.asked);
                yield* pass(watched.provisioner);
                yield* pass(watched.provisioner);
                return {
                    id: created.id,
                    before,
                    askedBefore,
                    after: { image: yield* diskImageOf(created.id, latest), kinds: yield* keptKinds(created.id) },
                };
            }).pipe(Effect.orDie),
        );

        expect(outcome.askedBefore.images).toEqual([latest.digest]);
        expect(watched.asked).toEqual(outcome.askedBefore);
        expect(outcome.after).toEqual(outcome.before);
        expect(provider.releasesOf(outcome.id).size).toBe(1);
    });

    it("changes nothing for an organization that holds a disk image when a newer release is recorded", async () => {
        const provider = makeInMemoryProvider();
        const watched = counting(provider.provisioner);
        const first = releaseOf(8);
        const newer = releaseOf(9);

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                yield* record(first);
                const created = yield* createPreparing("already imaged");
                yield* pass(watched.provisioner);
                const askedBefore = structuredClone(watched.asked);
                const before = { image: yield* diskImageOf(created.id, first), kinds: yield* keptKinds(created.id) };
                yield* record(newer);
                yield* pass(watched.provisioner);
                return {
                    id: created.id,
                    askedBefore,
                    before,
                    after: { image: yield* diskImageOf(created.id, first), kinds: yield* keptKinds(created.id) },
                    newerImage: yield* diskImageOf(created.id, newer),
                };
            }).pipe(Effect.orDie),
        );

        expect(watched.asked).toEqual(outcome.askedBefore);
        expect(outcome.after).toEqual(outcome.before);
        expect(Option.isNone(outcome.newerImage)).toBe(true);
        expect([...provider.releasesOf(outcome.id).keys()]).toEqual([first.digest]);
    });

    it("gives an organization prepared before the registry existed its registry and disk image the same way", async () => {
        const provider = makeInMemoryProvider();
        const latest = releaseOf(7);

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                yield* record(latest);
                const created = yield* createPreparing("long ago");
                // What a preparation before this story kept: every resource but the registry, and the organization ready.
                for (const kind of ["resource group", "audit workspace", "secret store", "sandbox group"] as const) {
                    const resource = yield* provider.provisioner.prepare(created, kind);
                    yield* CloudResourceRepository.use((resources) => resources.record(resource)).pipe(
                        inScope(created.id),
                    );
                }
                const sql = yield* SqlClient.SqlClient;
                yield* sql`update organizations set status = 'ready' where id = ${created.id}`;
                const kindsBefore = yield* keptKinds(created.id);
                yield* pass(provider.provisioner);
                return {
                    id: created.id,
                    kindsBefore,
                    kinds: yield* keptKinds(created.id),
                    image: yield* diskImageOf(created.id, latest),
                };
            }).pipe(Effect.orDie),
        );

        expect(outcome.kindsBefore).not.toContain("organization registry");
        expect(outcome.kinds).toContain("organization registry");
        expect(provider.releasesOf(outcome.id).get(latest.digest)?.diskImage).toBeDefined();
        expect(Option.isSome(outcome.image)).toBe(true);
    });
});
