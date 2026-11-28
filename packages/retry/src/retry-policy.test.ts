import { assert, describe, it } from "@effect/vitest";
import { Clock, Duration, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { defaultWaits, retry, retryPolicy, RetryGaveUp, type RetryPreset } from "./retry-policy";

const worthRetrying = (failure: { readonly again: boolean }) => failure.again;

/** An operation that fails `failures` times (forever when infinite), noting when each attempt starts. */
const operationFailing = (failures: number) => {
    const starts: number[] = [];
    const operation = Effect.gen(function* () {
        starts.push(yield* Clock.currentTimeMillis);
        return starts.length <= failures ? yield* Effect.fail({ again: true }) : "done";
    });
    return { starts, operation };
};
const gaps = (starts: readonly number[]) => starts.slice(1).map((start, index) => start - (starts[index] ?? 0));

describe("the retry policy", () => {
    it.effect(
        "waits longer between attempts on a failure worth retrying and reports it gave up after about ten minutes",
        () =>
            Effect.gen(function* () {
                const { starts, operation } = operationFailing(Infinity);
                const fiber = yield* Effect.forkChild(Effect.flip(retry(operation, { worthRetrying })));
                yield* TestClock.adjust(Duration.minutes(12));
                const gaveUp = yield* Fiber.join(fiber);
                assert.instanceOf(gaveUp, RetryGaveUp);
                const waits = gaps(starts);
                assert.isTrue(waits.length > 1);
                assert.isTrue(waits.every((wait, index) => index === 0 || wait > (waits[index - 1] ?? 0)));
                const total = (starts.at(-1) ?? 0) - (starts[0] ?? 0);
                assert.isTrue(total > 9 * 60_000 && total < 11 * 60_000);
            }),
    );

    it.effect(
        "by default waits grow and add up to about ten minutes, and shorter waits as settings make it give up sooner",
        () =>
            Effect.gen(function* () {
                const millis = defaultWaits.map(Duration.toMillis);
                assert.isTrue(millis.every((wait, index) => index === 0 || wait > (millis[index - 1] ?? 0)));
                const sum = millis.reduce((total, wait) => total + wait, 0);
                assert.isTrue(sum > 9 * 60_000 && sum < 11 * 60_000);

                const { starts, operation } = operationFailing(Infinity);
                const fiber = yield* Effect.forkChild(
                    Effect.flip(retry(operation, { waits: [Duration.seconds(1), Duration.seconds(2)], worthRetrying })),
                );
                yield* TestClock.adjust(Duration.seconds(3));
                assert.instanceOf(yield* Fiber.join(fiber), RetryGaveUp);
                assert.deepStrictEqual(gaps(starts), [1000, 2000]);
            }),
    );

    it.effect("ends with the success of an operation that fails once and then succeeds, and waits no longer", () =>
        Effect.gen(function* () {
            const { starts, operation } = operationFailing(1);
            const fiber = yield* Effect.forkChild(retry(operation, { worthRetrying }));
            yield* TestClock.adjust(Duration.minutes(12));
            assert.strictEqual(yield* Fiber.join(fiber), "done");
            assert.strictEqual(starts.length, 2);
        }),
    );

    it.effect("reports a failure not worth retrying at once without retrying it", () =>
        Effect.gen(function* () {
            const failure = { again: false };
            let attempts = 0;
            const operation = Effect.suspend(() => {
                attempts += 1;
                return Effect.fail(failure);
            });
            const reported = yield* Effect.flip(retry(operation, { worthRetrying }));
            assert.strictEqual(reported, failure);
            assert.strictEqual(attempts, 1);
        }),
    );

    it.effect(
        "runs an operation under a domain policy with its own waits and failures worth retrying, while the shared default keeps its waits",
        () =>
            Effect.gen(function* () {
                const domainPolicy = retryPolicy({
                    waits: [Duration.seconds(1), Duration.seconds(2)],
                    worthRetrying: (failure: { readonly again: boolean; readonly kind?: string }) =>
                        failure.again && failure.kind === "busy",
                });

                const busy = operationFailing(Infinity);
                const fiber = yield* Effect.forkChild(
                    Effect.flip(
                        domainPolicy(
                            busy.operation.pipe(Effect.catch((failure) => Effect.fail({ ...failure, kind: "busy" }))),
                        ),
                    ),
                );
                yield* TestClock.adjust(Duration.seconds(3));
                assert.instanceOf(yield* Fiber.join(fiber), RetryGaveUp);
                assert.deepStrictEqual(gaps(busy.starts), [1000, 2000]);

                const other = operationFailing(Infinity);
                const reported = yield* Effect.flip(domainPolicy(other.operation));
                assert.deepStrictEqual(reported, { again: true });
                assert.strictEqual(other.starts.length, 1);

                const shared = operationFailing(Infinity);
                const sharedFiber = yield* Effect.forkChild(Effect.flip(retry(shared.operation, { worthRetrying })));
                yield* TestClock.adjust(Duration.minutes(12));
                assert.instanceOf(yield* Fiber.join(sharedFiber), RetryGaveUp);
                assert.deepStrictEqual(gaps(shared.starts), [5000, 10000, 20000, 40000, 80000, 160000, 320000]);
            }),
    );

    /** Runs a never-recovering operation to its end under `settings`, returning when each attempt started and what it ended with. */
    const runToTheEnd = (settings: Parameters<typeof retry<string, { again: boolean }, never>>[1]) =>
        Effect.gen(function* () {
            const { starts, operation } = operationFailing(Infinity);
            const fiber = yield* Effect.forkChild(Effect.flip(retry(operation, settings)));
            yield* TestClock.adjust(Duration.minutes(15));
            return { starts, ended: yield* Fiber.join(fiber) };
        });
    const spent = (starts: readonly number[]) => (starts.at(-1) ?? 0) - (starts[0] ?? 0);

    it.effect("gives up sooner with the interactive preset than with the background preset", () =>
        Effect.gen(function* () {
            const interactive = yield* runToTheEnd({ preset: "interactive", worthRetrying });
            const background = yield* runToTheEnd({ preset: "background", worthRetrying });
            assert.isTrue(spent(interactive.starts) < spent(background.starts));
            assert.isTrue(interactive.starts.length < background.starts.length);
            assert.isTrue(spent(interactive.starts) < 40_000);
        }),
    );

    it.effect("varies the waits between runs with jitter and keeps each within the preset's bounds", () =>
        Effect.gen(function* () {
            const presets: readonly RetryPreset[] = ["interactive", "background"];
            for (const preset of presets) {
                const firstGaps: number[] = [];
                for (let run = 0; run < 8; run += 1) {
                    const { starts } = yield* runToTheEnd({ preset, worthRetrying });
                    const base = preset === "interactive" ? [10_000, 20_000] : defaultWaits.map(Duration.toMillis);
                    gaps(starts).forEach((wait, index) => {
                        assert.isTrue(wait >= (base[index] ?? 0) * 0.8 && wait <= (base[index] ?? 0) * 1.2);
                    });
                    firstGaps.push(gaps(starts)[0] ?? 0);
                }
                assert.isTrue(new Set(firstGaps).size > 1);
            }
        }),
    );

    it.effect("waits at least the time a service asked for before the next attempt", () =>
        Effect.gen(function* () {
            const { starts } = yield* runToTheEnd({
                preset: "interactive",
                worthRetrying,
                askedWait: () => Duration.seconds(18),
            });
            assert.isTrue(gaps(starts).length > 0);
            assert.isTrue(gaps(starts).every((wait) => wait >= 18_000));
        }),
    );

    it.effect("gives up at once instead of waiting when a service asks for longer than the longest wait", () =>
        Effect.gen(function* () {
            const { starts, ended } = yield* runToTheEnd({
                preset: "interactive",
                worthRetrying,
                askedWait: () => Duration.minutes(5),
            });
            assert.instanceOf(ended, RetryGaveUp);
            assert.strictEqual(ended.attempts, 1);
            assert.strictEqual(starts.length, 1);
        }),
    );

    it.effect("honours an ask exactly as long as the longest wait instead of giving up", () =>
        Effect.gen(function* () {
            const { starts, ended } = yield* runToTheEnd({
                preset: "interactive",
                worthRetrying,
                askedWait: () => Duration.seconds(20),
            });
            assert.instanceOf(ended, RetryGaveUp);
            assert.strictEqual(ended.attempts, 3);
            assert.strictEqual(starts.length, 3);
            assert.isTrue(gaps(starts).every((wait) => wait >= 20_000));
        }),
    );

    it.effect("waits as the preset says when the failure tells no asked wait", () =>
        Effect.gen(function* () {
            const { starts } = yield* runToTheEnd({
                waits: [Duration.seconds(1), Duration.seconds(2)],
                worthRetrying,
                askedWait: () => undefined,
            });
            assert.deepStrictEqual(gaps(starts), [1000, 2000]);
            const preset = yield* runToTheEnd({ preset: "interactive", worthRetrying, askedWait: () => undefined });
            const [first = 0, second = 0] = gaps(preset.starts);
            assert.isTrue(first >= 8000 && first <= 12_000 && second >= 16_000 && second <= 24_000);
        }),
    );

    it.effect("fails with the gave-up error when an operation never recovers under a preset", () =>
        Effect.gen(function* () {
            const { ended } = yield* runToTheEnd({ preset: "interactive", worthRetrying });
            assert.instanceOf(ended, RetryGaveUp);
            assert.strictEqual(ended.attempts, 3);
        }),
    );
});
