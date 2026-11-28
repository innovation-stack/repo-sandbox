import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { CodeHostBusy, SecretStoreRefused } from "@repo-sandbox/domain/project/errors";
import { ProjectId } from "@repo-sandbox/domain/project/model";
import { CodeHostBroker, ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Clock, Duration, Effect, Layer, Option, Schema } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "vitest";
import { carryOnInBackground, resumeDeletions } from "./deletion";

const organizationId = Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1c");
const otherOrganizationId = Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1d");
const projectId = Schema.decodeSync(ProjectId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const otherProjectId = Schema.decodeSync(ProjectId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1e");

type Removal = Effect.Effect<void, CodeHostBusy | SecretStoreRefused>;

/**
 * Stands in for the project store and the broker, noting when the secret store is asked and how the deletion ends.
 * @param answerRemoval what the secret store answers to its nth removal of a key, from 1
 * @param unfinished the deletions the store lists as under way
 */
const standIns = (
    answerRemoval: (call: number) => Removal,
    unfinished: readonly { organizationId: typeof organizationId; id: typeof projectId; attempt: number }[] = [],
) => {
    const asked: { project: string; at: number }[] = [];
    const ended: string[] = [];
    const repository = Layer.succeed(ProjectRepository, {
        list: Effect.succeed([]),
        get: () => Effect.die("not read"),
        getBySlug: () => Effect.die("not read"),
        create: () => Effect.die("not created"),
        startDeletion: () => Effect.die("not started"),
        finishDeletion: (id, attempt) =>
            Effect.gen(function* () {
                const organization = yield* OrganizationRepository;
                ended.push(`finished ${id} attempt ${String(attempt)} of ${organization.id}`);
            }),
        failDeletion: (id, attempt, reason) =>
            Effect.sync(() => {
                ended.push(`failed ${id} attempt ${String(attempt)} because ${reason}`);
            }),
        listDeleting: Effect.succeed(unfinished),
        keepCodeHostIds: () => Effect.void,
        connectCodeHost: () => Effect.void,
        disconnectCodeHost: () => Effect.void,
    });
    const broker = Layer.succeed(CodeHostBroker, {
        saveKey: () => Effect.void,
        checkConnection: () => Effect.void,
        listRepositories: () => Effect.succeed([]),
        listFolder: () => Effect.succeed([]),
        removeKey: (id) =>
            Effect.gen(function* () {
                asked.push({ project: id, at: yield* Clock.currentTimeMillis });
                return yield* answerRemoval(asked.length);
            }),
    });
    return { asked, ended, layer: Layer.merge(repository, broker) };
};

/** Gaps between the moments the secret store was asked. */
const gaps = (asked: readonly { at: number }[]) => asked.slice(1).map(({ at }, index) => at - (asked[index]?.at ?? 0));

/**
 * Carries a deletion on until the clock has run `minutes`, as the server does after Delete has answered.
 * @param minutes how long the test clock runs
 * @param stand what the project store and the broker answer
 */
const carriedOnFor = (minutes: number, stand: ReturnType<typeof standIns>) =>
    Effect.runPromise(
        Effect.gen(function* () {
            yield* carryOnInBackground(Option.some({ id: projectId, attempt: 1 })).pipe(
                Effect.provideService(OrganizationRepository, { id: organizationId }),
            );
            // The removal runs on a fiber of its own: let it start asking, run the clock, then let it end.
            yield* TestClock.withLive(Effect.sleep(Duration.millis(50)));
            yield* TestClock.adjust(Duration.minutes(minutes));
            yield* TestClock.withLive(Effect.sleep(Duration.millis(50)));
        }).pipe(Effect.provide([stand.layer, TestClock.layer()])),
    );

describe("carrying a deletion out after Delete has answered", () => {
    it("asks the secret store again after growing waits and finishes the project once it removes the key", async () => {
        const stand = standIns((call) => (call <= 4 ? Effect.fail(new CodeHostBusy()) : Effect.void));

        await carriedOnFor(15, stand);

        expect(stand.asked).toHaveLength(5);
        const waits = gaps(stand.asked);
        expect(waits.every((wait, index) => index === 0 || wait > (waits[index - 1] ?? 0))).toBe(true);
        expect(stand.ended).toEqual([`finished ${projectId} attempt 1 of ${organizationId}`]);
    });

    it("marks the deletion failed as unreachable once the waits, about ten minutes, are spent and removing the key still fails", async () => {
        const stand = standIns(() => Effect.fail(new CodeHostBusy()));

        await carriedOnFor(15, stand);

        const spent = (stand.asked.at(-1)?.at ?? 0) - (stand.asked[0]?.at ?? 0);
        expect(stand.asked.length).toBeGreaterThan(5);
        expect(spent).toBeGreaterThan(8 * 60_000);
        expect(spent).toBeLessThan(13 * 60_000);
        expect(stand.ended).toEqual([`failed ${projectId} attempt 1 because unreachable`]);
    });

    it("asks the secret store once and marks the deletion failed with the reason when it refuses in a way only a person can fix", async () => {
        const stand = standIns(() => Effect.fail(new SecretStoreRefused({ reason: "forbidden" })));

        await carriedOnFor(15, stand);

        expect(stand.asked).toHaveLength(1);
        expect(stand.ended).toEqual([`failed ${projectId} attempt 1 because forbidden`]);
    });

    it("asks the secret store for nothing when another call already has the removal", async () => {
        const stand = standIns(() => Effect.void);

        await Effect.runPromise(
            carryOnInBackground(Option.none()).pipe(
                Effect.provide([stand.layer, TestClock.layer()]),
                Effect.provideService(OrganizationRepository, { id: organizationId }),
            ),
        );

        expect(stand.asked).toHaveLength(0);
        expect(stand.ended).toEqual([]);
    });
});

describe("carrying on after the server restarts", () => {
    it("carries on every deletion left under way, each as its own organization, so none stays deleting for ever", async () => {
        const stand = standIns(
            () => Effect.void,
            [
                { organizationId, id: projectId, attempt: 2 },
                { organizationId: otherOrganizationId, id: otherProjectId, attempt: 1 },
            ],
        );

        await Effect.runPromise(resumeDeletions.pipe(Effect.provide([stand.layer, TestClock.layer()])));

        expect(stand.asked.map(({ project }) => project).sort()).toEqual([projectId, otherProjectId].sort());
        expect([...stand.ended].sort()).toEqual(
            [
                `finished ${projectId} attempt 2 of ${organizationId}`,
                `finished ${otherProjectId} attempt 1 of ${otherOrganizationId}`,
            ].sort(),
        );
    });
});
