import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ReleaseAlreadyRecorded } from "@repo-sandbox/domain/release/errors";
import { DiskImage, Release } from "@repo-sandbox/domain/release/model";
import { DiskImages, LatestRelease, ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import type { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { and, desc, eq } from "drizzle-orm";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { Db } from "../client/db";
import { isUniqueViolation, unavailableOrDie } from "../client/failures";
import { diskImages } from "./schema/disk-images";
import { releases, versionIndex } from "./schema/releases";

const decodeRelease = Schema.decodeUnknownEffect(Release);
const decodeDiskImage = Schema.decodeUnknownEffect(DiskImage);

// A row is three columns of the domain's Release and a disk image's id is its own column; `row` is undefined when a
// statement returns no row, which decoding then refuses.
const toDiskImage = (row: typeof diskImages.$inferSelect | undefined) =>
    decodeDiskImage(
        row === undefined
            ? undefined
            : {
                  organizationId: row.organizationId,
                  releaseVersion: row.releaseVersion,
                  id: row.diskImageId,
                  createdAt: row.createdAt,
              },
    );

export const ReleaseRepositoryDb = Layer.effect(
    ReleaseRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        const isRecorded = Effect.fn("ReleaseRepository.isRecorded")(function* (version: Release["version"]) {
            const [row] = yield* db
                .select({ id: releases.id })
                .from(releases)
                .where(eq(releases.version, version))
                .limit(1)
                .pipe(Effect.catch(unavailableOrDie));
            return row !== undefined;
        });
        // The unique index still decides: a release recorded between the read and this insert is refused here.
        const record = Effect.fn("ReleaseRepository.record")(function* (release: Release) {
            yield* db
                .insert(releases)
                .values({
                    id: Bun.randomUUIDv7(),
                    version: release.version,
                    digest: release.digest,
                    builtAt: release.builtAt,
                })
                .pipe(
                    Effect.catch((error): Effect.Effect<never, ReleaseAlreadyRecorded | StorageUnavailable> =>
                        isUniqueViolation(error, versionIndex)
                            ? Effect.fail(new ReleaseAlreadyRecorded())
                            : unavailableOrDie(error),
                    ),
                );
        });
        return ReleaseRepository.of({ isRecorded, record });
    }),
);

export const LatestReleaseDb = Layer.effect(
    LatestRelease,
    Effect.gen(function* () {
        const db = yield* Db;
        // The release built last: two releases of one day cannot be ordered by version, so the build time decides, and the id breaks a tie.
        const current = Effect.gen(function* () {
            const [row] = yield* db
                .select()
                .from(releases)
                .orderBy(desc(releases.builtAt), desc(releases.id))
                .limit(1)
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return Option.none<Release>();
            }
            const release = yield* decodeRelease({
                version: row.version,
                digest: row.digest,
                builtAt: row.builtAt,
            }).pipe(Effect.orDie);
            return Option.some(release);
        }).pipe(Effect.withSpan("LatestRelease.current"));
        return LatestRelease.of({ current });
    }),
);

export const DiskImagesDb = Layer.effect(
    DiskImages,
    Effect.gen(function* () {
        const db = yield* Db;
        const of = Effect.fn("DiskImages.of")(function* (version: Release["version"]) {
            const scope = yield* OrganizationRepository;
            const [row] = yield* db
                .select()
                .from(diskImages)
                // The organization first and always, so a read never holds another's disk image.
                .where(and(eq(diskImages.organizationId, scope.id), eq(diskImages.releaseVersion, version)))
                .limit(1)
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return Option.none<DiskImage>();
            }
            return Option.some(yield* toDiskImage(row).pipe(Effect.orDie));
        });
        // The image made last; the release's version breaks a tie of two made at the same time.
        const newest = Effect.gen(function* () {
            const scope = yield* OrganizationRepository;
            const [row] = yield* db
                .select()
                .from(diskImages)
                .where(eq(diskImages.organizationId, scope.id))
                .orderBy(desc(diskImages.createdAt), desc(diskImages.releaseVersion))
                .limit(1)
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return Option.none<DiskImage>();
            }
            return Option.some(yield* toDiskImage(row).pipe(Effect.orDie));
        }).pipe(Effect.withSpan("DiskImages.newest"));
        const holdsAny = Effect.gen(function* () {
            const scope = yield* OrganizationRepository;
            const [row] = yield* db
                .select({ id: diskImages.diskImageId })
                .from(diskImages)
                .where(eq(diskImages.organizationId, scope.id))
                .limit(1)
                .pipe(Effect.catch(unavailableOrDie));
            return row !== undefined;
        }).pipe(Effect.withSpan("DiskImages.holdsAny"));
        const record = Effect.fn("DiskImages.record")(function* (image: Pick<DiskImage, "releaseVersion" | "id">) {
            const scope = yield* OrganizationRepository;
            const createdAt = yield* DateTime.nowAsDate;
            const [row] = yield* db
                .insert(diskImages)
                .values({
                    organizationId: scope.id,
                    releaseVersion: image.releaseVersion,
                    diskImageId: image.id,
                    createdAt,
                })
                // A release already recorded keeps its first id: the update sets the key to itself so the row comes back.
                .onConflictDoUpdate({
                    target: [diskImages.organizationId, diskImages.releaseVersion],
                    set: { organizationId: scope.id },
                })
                .returning()
                .pipe(Effect.catch(unavailableOrDie));
            return yield* toDiskImage(row).pipe(Effect.orDie);
        });
        return DiskImages.of({ holdsAny, newest, of, record });
    }),
);
