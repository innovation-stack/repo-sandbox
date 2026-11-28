import { ReleaseAlreadyRecorded } from "@repo-sandbox/domain/release/errors";
import { Release } from "@repo-sandbox/domain/release/model";
import { ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import { Effect, Schema } from "effect";
import {
    type AddedPackage,
    baseImageOf,
    heldPathsOf,
    installedPackagesOf,
    unheldPaths,
    unlistedPackages,
} from "./contents";
import { ReleaseRefused, ReleaseStepFailed } from "./errors";
import { blockingFindings } from "./scan";

/** The programs a release runs, one effect per step; `tools.ts` runs the real ones, and a test stubs them. */
export type ReleaseTools = {
    /** How many files the image is made from differ from the commit, untracked ones included. */
    readonly uncommitted: Effect.Effect<number, ReleaseStepFailed>;
    /** The commit the image is made from. */
    readonly commit: Effect.Effect<string, ReleaseStepFailed>;
    /** The Dockerfile's text, as committed. */
    readonly dockerfile: Effect.Effect<string, ReleaseStepFailed>;
    /** Builds the image for amd64 from the commit's files, and gives its local name. */
    readonly build: (version: string, commit: string) => Effect.Effect<string, ReleaseStepFailed>;
    /** Every path the image's filesystem holds that the base's does not. */
    readonly addedPaths: (image: string, base: string) => Effect.Effect<readonly string[], ReleaseStepFailed>;
    /** The packages the image has that the base does not, and every path they own. */
    readonly addedPackages: (
        image: string,
        base: string,
    ) => Effect.Effect<
        { readonly packages: readonly AddedPackage[]; readonly owned: readonly string[] },
        ReleaseStepFailed
    >;
    /** The scanner's JSON report on the image. */
    readonly scan: (image: string) => Effect.Effect<string, ReleaseStepFailed>;
    /** Pushes the image to the application registry as its version, and gives the digest it is pulled by. */
    readonly publish: (image: string, version: string) => Effect.Effect<string, ReleaseStepFailed>;
};

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * A release's version: the day it was built, in UTC, and its commit's short id, such as `2026.11.12-1f38dc6`.
 * @param builtAt when the build started
 * @param commit the commit's full id
 * @returns the version
 */
export const versionOf = (builtAt: Date, commit: string) =>
    `${String(builtAt.getUTCFullYear())}.${pad(builtAt.getUTCMonth() + 1)}.${pad(builtAt.getUTCDate())}-${commit.slice(0, 7)}`;

const decodeRelease = Schema.decodeUnknownEffect(Release);

/**
 * Builds the run image from the commit's files and checks it holds only what the Dockerfile names and that the scan finds
 * nothing blocking, so nothing that fails a check is ever pushed.
 * @param tools the programs each step runs
 * @param version the tag the image is built as
 * @param commit the commit it is made from
 * @returns the local image's name; or `ReleaseRefused` or `ReleaseStepFailed`
 */
const checkedImage = Effect.fn("Release.checkedImage")(function* (
    tools: ReleaseTools,
    version: string,
    commit: string,
) {
    const dockerfile = yield* tools.dockerfile;
    const base = baseImageOf(dockerfile);
    if (base === undefined) {
        return yield* new ReleaseStepFailed({ step: "read the Dockerfile's base", exitCode: undefined });
    }
    const image = yield* tools.build(version, commit);
    const { packages, owned } = yield* tools.addedPackages(image, base);
    const unlisted = unlistedPackages(packages, installedPackagesOf(dockerfile));
    if (unlisted.length > 0) {
        return yield* new ReleaseRefused({ reason: "unlisted packages", count: unlisted.length });
    }
    const unheld = unheldPaths(yield* tools.addedPaths(image, base), heldPathsOf(dockerfile), owned);
    if (unheld.length > 0) {
        return yield* new ReleaseRefused({ reason: "unlisted files", count: unheld.length });
    }
    const blocking = yield* blockingFindings(yield* tools.scan(image));
    if (blocking.weaknesses + blocking.secrets > 0) {
        return yield* new ReleaseRefused({
            reason: "blocking findings",
            count: blocking.weaknesses + blocking.secrets,
        });
    }
    return image;
});

/**
 * Builds the run image from the committed files, checks it holds only what the Dockerfile names, scans it, and only
 * when nothing blocks pushes it to the application registry and records the release by its version and digest. A
 * version already recorded stops it before the build, and each check that fails stops it before the push, so nothing is
 * published.
 * @param tools the programs each step runs
 * @param builtAt when the build started
 * @returns the recorded release; or `ReleaseRefused`, `ReleaseStepFailed`, `ReleaseAlreadyRecorded` or `StorageUnavailable`
 */
export const release = Effect.fn("Release.release")(function* (tools: ReleaseTools, builtAt: Date) {
    const uncommitted = yield* tools.uncommitted;
    if (uncommitted > 0) {
        return yield* new ReleaseRefused({ reason: "uncommitted changes", count: uncommitted });
    }
    const commit = yield* tools.commit;
    const version = versionOf(builtAt, commit);
    const releases = yield* ReleaseRepository;
    // Before the build, so a second release of the same commit the same day pushes nothing over the recorded version's tag.
    const recordedBefore = yield* releases
        .isRecorded(version)
        .pipe(
            Effect.mapError(() => new ReleaseStepFailed({ step: "read the recorded releases", exitCode: undefined })),
        );
    if (recordedBefore) {
        return yield* new ReleaseAlreadyRecorded();
    }
    const image = yield* checkedImage(tools, version, commit);
    const digest = yield* tools.publish(image, version);
    const published = yield* decodeRelease({ version, digest, builtAt }).pipe(
        Effect.mapError(() => new ReleaseStepFailed({ step: "read the published digest", exitCode: undefined })),
    );
    yield* releases.record(published);
    return published;
});

/** A trial image's tag: a live check run's own, never a release's version, so no recorded release is ever its name. */
const trialTagPattern = /^live-[a-z0-9]{1,40}$/;

/**
 * Builds the run image from the committed files and checks it as a release is, then pushes it under a live check run's
 * own tag and records nothing, so a live check boots the code it tests and the newest release stays the newest. The run
 * that asked for it removes the tag when it ends.
 * @param tools the programs each step runs
 * @param tag the run's own tag, `live-` and letters and digits
 * @param builtAt when the build started
 * @returns the tag, the version a release of this commit built then would have, which the provisioner records the trial
 *     under, the digest it is pulled by and when it was built; or `ReleaseRefused` or `ReleaseStepFailed`
 */
export const trial = Effect.fn("Release.trial")(function* (tools: ReleaseTools, tag: string, builtAt: Date) {
    if (!trialTagPattern.test(tag)) {
        return yield* new ReleaseStepFailed({ step: "read the trial tag", exitCode: undefined });
    }
    const uncommitted = yield* tools.uncommitted;
    if (uncommitted > 0) {
        return yield* new ReleaseRefused({ reason: "uncommitted changes", count: uncommitted });
    }
    const commit = yield* tools.commit;
    const image = yield* checkedImage(tools, tag, commit);
    const digest = yield* tools.publish(image, tag);
    return { tag, version: versionOf(builtAt, commit), digest, builtAt: builtAt.toISOString() };
});
