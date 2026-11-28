import type { ModelSetting } from "@repo-sandbox/domain/application-setting/model";
import { modelSettingNames, modelSettingOf } from "@repo-sandbox/domain/application-setting/operations";
import { retryPresets } from "@repo-sandbox/retry/retry-policy";
import { Config, Duration, Effect, Option } from "effect";

// Everything the program reads from its environment, through Effect Config, since Bun runs with --no-env-file.

/** Where the program keeps its conversations and answers: one SQLite file, owned by one program at a time. */
export const storageFile = Config.String("AGENTS_STORAGE_FILE").pipe(
    Config.withDefault("/tmp/repo-sandbox-agents/agents.sqlite"),
);

/** The port the program's API listens on, on the sandbox's own address only. */
export const apiPort = Config.Port("AGENTS_PORT").pipe(Config.withDefault(4690));

/** The model the agents ask: the application's Model setting, and the limits the program holds the model to. */
export type ModelSettings = {
    /** Which provider, which model and which endpoint; the model's key is added to calls to that endpoint. */
    readonly setting: ModelSetting;
    readonly contextWindow: number;
    readonly maxTokens: number;
};

/**
 * The model's settings. The key is not among them: the sandbox holds none, and the service adds it to every call to the
 * endpoint.
 * @returns the settings, or `ApplicationSettingInvalid` naming the first of the Model setting that is missing or
 * malformed, or a failed Config naming a missing limit
 */
export const modelSettings = Effect.gen(function* () {
    const values: Record<string, string | undefined> = {};
    for (const name of modelSettingNames) {
        values[name] = Option.getOrUndefined(yield* Config.String(name).pipe(Config.option));
    }
    return {
        setting: yield* modelSettingOf(values),
        contextWindow: yield* Config.Int("AGENTS_MODEL_CONTEXT_WINDOW").pipe(Config.withDefault(400_000)),
        maxTokens: yield* Config.Int("AGENTS_MODEL_MAX_TOKENS").pipe(Config.withDefault(16_384)),
    } satisfies ModelSettings;
});

/**
 * The waits before the program asks again after the model failed in a way another try can mend, such as a rate limit:
 * the repository's background waits unless `AGENTS_RETRY_WAITS` names others, in seconds and separated by commas.
 * @returns the waits
 */
export const retryWaits = Config.String("AGENTS_RETRY_WAITS").pipe(
    Config.option,
    Effect.map((named) =>
        named._tag === "None"
            ? retryPresets.background
            : named.value
                  .split(",")
                  .map((seconds) => Number(seconds.trim()))
                  .filter((seconds) => Number.isFinite(seconds) && seconds >= 0)
                  .map((seconds) => Duration.seconds(seconds)),
    ),
);
