import { ApplicationSettingInvalid } from "@repo-sandbox/domain/application-setting/errors";
import {
    modelEnvironmentOf,
    modelSettingNames,
    modelSettingOf,
} from "@repo-sandbox/domain/application-setting/operations";
import { modelHostOf } from "@repo-sandbox/domain/sandbox/operations";
import { Config, Effect, Option } from "effect";

// Everything the broker reads from its environment about the application itself, through Effect Config, since Bun runs
// with --no-env-file. A missing or malformed setting stops the start with its name and what to do, never its value.

/** The address of the application vault, which the installer made, from `APPLICATION_VAULT_ADDRESS`. */
export const applicationVaultAddress = Config.String("APPLICATION_VAULT_ADDRESS").pipe(
    Effect.mapError(
        () =>
            new ApplicationSettingInvalid({
                setting: "APPLICATION_VAULT_ADDRESS",
                fix: "set it to the address the installer prints for the application vault; .env.example says what it is for",
            }),
    ),
);

/** The Model setting, read whole from the environment, or `ApplicationSettingInvalid` naming the first setting that is missing or malformed. */
const modelSetting = Effect.gen(function* () {
    const values: Record<string, string | undefined> = {};
    for (const name of modelSettingNames) {
        values[name] = Option.getOrUndefined(yield* Config.String(name).pipe(Config.option));
    }
    return yield* modelSettingOf(values);
});

/**
 * The host the application's model is reached at, with the path its calls go to and the header its key fills, derived
 * from the Model setting alone, so the broker's rule and the agents program's own setup follow one value.
 * @returns the keyed host a Run's sandbox has a rule for, or `ApplicationSettingInvalid` naming the first setting that
 * is missing or malformed
 */
export const modelHost = modelSetting.pipe(Effect.flatMap(modelHostOf));

/**
 * The settings a Run's program is started with so it asks the model the setting names: the same Model setting the host
 * rule comes from. They hold no key, since the sandbox service adds it to calls to the model's endpoint.
 * @returns the settings by name, or `ApplicationSettingInvalid` naming the first setting that is missing or malformed
 */
export const modelEnvironment = modelSetting.pipe(Effect.map(modelEnvironmentOf));
