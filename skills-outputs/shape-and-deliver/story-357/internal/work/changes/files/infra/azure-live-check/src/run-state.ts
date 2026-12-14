import { Effect, Schema } from "effect";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { StepFailed, repositoryRoot } from "./step";

// What survives a live check that was killed before it could clean up: a lock that holds the running check's process id,
// so two never run at once in one checkout and `--stop` interrupts that process and no other, and the state of the run in
// progress, written as soon as each thing it makes exists, so the next run removes exactly that before it starts.

const folder = join(repositoryRoot, ".azure-live-check");
const lockFile = join(folder, "lock");
const stateFile = join(folder, "run.json");

/** What a run made, recorded as each part comes to exist. */
export const RunState = Schema.Struct({
    /** The run's own id, the random part of every name it makes. */
    run: Schema.String,
    /** The trial image's tag in the application registry, once pushed. */
    trialTag: Schema.optional(Schema.String),
    /** The organization's id, once created, which names its resource group and everything in it. */
    organization: Schema.optional(Schema.String),
    /** Where its file store's account, and its sandbox group's connection to the subnet, were once prepared, so the cleanup reads each back by name. */
    fileStore: Schema.optional(Schema.String),
    connection: Schema.optional(Schema.String),
});
export type RunState = typeof RunState.Type;

const decodeState = Schema.decodeUnknownEffect(Schema.fromJsonString(RunState));

/**
 * Whether a process is running.
 * @param pid its id
 * @returns true when it runs
 */
const isRunning = (pid: number) => {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
};

/** The process id the lock holds, or none when there is no lock or it holds no number. */
const lockHolder = Effect.promise(async () => {
    const file = Bun.file(lockFile);
    if (!(await file.exists())) {
        return undefined;
    }
    const pid = Number.parseInt((await file.text()).trim(), 10);
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
});

/**
 * Takes the lock for this process, refusing while another live check of this checkout runs. A lock whose process is gone
 * was left by a check that was killed, and is taken over.
 * @returns once taken; or `StepFailed` naming the running check's process id
 */
export const takeLock = Effect.gen(function* () {
    const holder = yield* lockHolder;
    if (holder !== undefined && holder !== process.pid && isRunning(holder)) {
        return yield* new StepFailed({
            step: "Lock",
            problem: `another live check of this checkout is running, as process ${String(holder)}`,
            fix: "wait for it, or stop it with `bun run azure:live-check --stop`",
        });
    }
    mkdirSync(folder, { recursive: true });
    yield* Effect.promise(() => Bun.write(lockFile, String(process.pid)));
});

/** Lets the lock go, when this process holds it. */
export const releaseLock = Effect.gen(function* () {
    if ((yield* lockHolder) === process.pid) {
        rmSync(lockFile, { force: true });
    }
});

/**
 * Interrupts the running live check of this checkout, as Ctrl-C would, so it cleans up what it made; nothing else is
 * signalled.
 * @returns the process id signalled, or none when no check runs
 */
export const stopRunning = Effect.gen(function* () {
    const holder = yield* lockHolder;
    if (holder === undefined || !isRunning(holder)) {
        return undefined;
    }
    process.kill(holder, "SIGINT");
    return holder;
});

/** The state a run left, or none when the last run ended clean. */
export const leftState = Effect.gen(function* () {
    const file = Bun.file(stateFile);
    if (!(yield* Effect.promise(() => file.exists()))) {
        return undefined;
    }
    return yield* decodeState(yield* Effect.promise(() => file.text())).pipe(Effect.orElseSucceed(() => undefined));
});

/**
 * Records what the run has made so far, before it goes on.
 * @param state the run's state
 */
export const saveState = (state: RunState) =>
    Effect.promise(async () => {
        mkdirSync(folder, { recursive: true });
        await Bun.write(stateFile, JSON.stringify(state));
    });

/** Forgets the run's state, once nothing it made remains. */
export const clearState = Effect.sync(() => {
    rmSync(stateFile, { force: true });
});
