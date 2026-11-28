import type { Pull } from "effect";
import { Cause, Data, Duration, Effect, Schedule } from "effect";

/**
 * The waits between attempts when none are given: each twice the one before, 5 seconds to 5 minutes 20 seconds, 10
 * minutes 35 seconds in all.
 */
export const defaultWaits: readonly Duration.Duration[] = [5, 10, 20, 40, 80, 160, 320].map((seconds) =>
    Duration.seconds(seconds),
);

/**
 * The waits for work a person is watching and for work nobody waits on. Interactive gives up after 3 attempts and about
 * 30 seconds; background keeps {@link defaultWaits}. Each wait of a preset varies 20 percent either side, by the
 * library's own jitter.
 */
export const retryPresets = {
    interactive: [10, 20].map((seconds) => Duration.seconds(seconds)),
    background: defaultWaits,
} as const satisfies Record<string, readonly Duration.Duration[]>;

export type RetryPreset = keyof typeof retryPresets;

/**
 * What the policy can be set with; `waits` defaults to the waits of `preset`, else to {@link defaultWaits}, and one
 * attempt follows each wait. Only a `preset` adds jitter, so explicit waits and the default stay exact.
 */
export type RetrySettings<E> = {
    readonly waits?: readonly Duration.Input[];
    readonly preset?: RetryPreset;
    /**
     * The wait the service asked for, read from a failure, or `undefined` when it asked for none. The next attempt
     * waits at least that long; an ask longer than the longest wait gives up rather than retry early.
     */
    readonly askedWait?: (failure: E) => Duration.Input | undefined;
    /** The operation's own choice: `false` for a failure that needs a person, which the policy never retries. */
    readonly worthRetrying: (failure: E) => boolean;
};

/** Every wait was spent and the operation still failed; `last` is its last failure, for the caller to explain. */
export class RetryGaveUp extends Data.TaggedError("RetryGaveUp")<{
    readonly last: unknown;
    readonly attempts: number;
    readonly waited: Duration.Duration;
}> {}

/**
 * Runs `operation` again after each wait while it fails with a failure worth retrying. It ends with the first success,
 * with a failure not worth retrying as it is, or with {@link RetryGaveUp} once the waits are spent. It reads nothing
 * of the failure but the operation's own choices (worth retrying, the wait asked), so it can carry no customer data.
 */
export const retry = <A, E, R>(
    operation: Effect.Effect<A, E, R>,
    settings: RetrySettings<E>,
): Effect.Effect<A, E | RetryGaveUp, R> => {
    const waits = (settings.waits ?? (settings.preset ? retryPresets[settings.preset] : defaultWaits)).map((wait) =>
        Duration.fromInputUnsafe(wait),
    );
    const ceiling = Math.max(...waits.map(Duration.toMillis));
    return Effect.suspend(() => {
        let waited = Duration.zero;
        // One wait per attempt that failed; a failure not worth retrying ends the schedule as that failure.
        const listed = Schedule.fromStepWithMetadata(
            Effect.succeed(
                ({
                    input: failure,
                    attempt,
                }: Schedule.InputMetadata<E>): Pull.Pull<
                    [Duration.Duration, Duration.Duration],
                    E,
                    Duration.Duration
                > => {
                    const wait = waits[attempt - 1];
                    if (!settings.worthRetrying(failure)) {
                        return Effect.fail(failure);
                    }
                    return wait === undefined ? Cause.done(waited) : Effect.succeed([wait, wait]);
                },
            ),
        );
        const varied = settings.preset ? Schedule.jittered(listed) : listed;
        // The asked wait is a floor on the (varied) wait; an ask longer than the longest wait gives up instead.
        const schedule = Schedule.modifyDelay(varied, ({ input: failure, attempt, duration }) => {
            const asked = settings.askedWait?.(failure);
            const askedMillis = asked === undefined ? 0 : Duration.toMillis(Duration.fromInputUnsafe(asked));
            if (askedMillis > ceiling) {
                return Effect.fail(new RetryGaveUp({ last: failure, attempts: attempt, waited }));
            }
            const next = Duration.max(duration, Duration.millis(askedMillis));
            waited = Duration.sum(waited, next);
            return Effect.succeed(next);
        });
        return Effect.retryOrElse(operation, schedule, (last) =>
            Effect.fail(new RetryGaveUp({ last, attempts: waits.length + 1, waited })),
        );
    });
};

/**
 * A policy a layer owns: the shared one with that layer's own waits and failures worth retrying, applied to any
 * operation that can fail with such a failure. An operation run with {@link retry} and no `waits` keeps the shared
 * default.
 */
export const retryPolicy =
    <E>(settings: RetrySettings<E>) =>
    <A, R>(operation: Effect.Effect<A, E, R>): Effect.Effect<A, E | RetryGaveUp, R> =>
        retry(operation, settings);
