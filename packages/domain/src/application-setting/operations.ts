import { Effect, Schema } from "effect";
import { ApplicationSettingInvalid } from "./errors";
import { ModelSetting, type ApplicationSettingName } from "./model";

/** The names of the Model setting's values in the environment, in the order the setting is read. */
export const modelSettingNames = [
    "MODEL_PROVIDER",
    "MODEL_ID",
    "MODEL_ENDPOINT",
    "MODEL_PATH",
    "MODEL_KEY_HEADER",
    "MODEL_KEY_PREFIX",
] as const satisfies readonly (typeof ApplicationSettingName.Type)[];

/**
 * The Model setting from the values the environment holds for each of its names. A value that is missing or malformed
 * stops the start with the first such setting's name and what to do, never the value, which is not echoed. An empty
 * prefix is none.
 * @param values what the environment holds, by name
 * @returns the setting, or `ApplicationSettingInvalid` naming the first setting that is missing or malformed
 */
export const modelSettingOf = (
    values: Readonly<Record<string, string | undefined>>,
): Effect.Effect<ModelSetting, ApplicationSettingInvalid> => {
    const refuse = (setting: (typeof modelSettingNames)[number], fix: string) =>
        Effect.fail(new ApplicationSettingInvalid({ setting, fix }));
    const { MODEL_PROVIDER, MODEL_ID, MODEL_ENDPOINT, MODEL_PATH, MODEL_KEY_HEADER, MODEL_KEY_PREFIX } = values;
    if (!Schema.is(ModelSetting.fields.provider)(MODEL_PROVIDER)) {
        return refuse("MODEL_PROVIDER", "name the provider the library knows the model by, such as azure");
    }
    if (!Schema.is(ModelSetting.fields.model)(MODEL_ID)) {
        return refuse("MODEL_ID", "name the model as the provider knows it, such as an Azure deployment's name");
    }
    if (!Schema.is(ModelSetting.fields.endpoint)(MODEL_ENDPOINT)) {
        return refuse("MODEL_ENDPOINT", "give the model's address, https, with no sign-in, query or fragment");
    }
    if (!Schema.is(ModelSetting.fields.path)(MODEL_PATH)) {
        return refuse("MODEL_PATH", "give the path calls go to after the address's own path, such as /responses");
    }
    if (!Schema.is(ModelSetting.fields.header)(MODEL_KEY_HEADER)) {
        return refuse("MODEL_KEY_HEADER", "name the header the key goes in, such as api-key");
    }
    if (MODEL_KEY_PREFIX !== undefined && !Schema.is(ModelSetting.fields.prefix)(MODEL_KEY_PREFIX)) {
        return refuse(
            "MODEL_KEY_PREFIX",
            "give what comes before the key in the header, such as Bearer, or leave it out",
        );
    }
    return Effect.succeed(
        ModelSetting.make({
            provider: MODEL_PROVIDER,
            model: MODEL_ID,
            endpoint: MODEL_ENDPOINT,
            path: MODEL_PATH,
            header: MODEL_KEY_HEADER,
            ...(MODEL_KEY_PREFIX === undefined || MODEL_KEY_PREFIX === "" ? {} : { prefix: MODEL_KEY_PREFIX }),
        }),
    );
};

/**
 * The environment the agents program is started with to ask the model the setting names: the same names the setting is
 * read from, so the program reads it as the broker does and the two follow one change.
 * @param setting the Model setting
 * @returns each name with its value; the prefix only when there is one
 */
export const modelEnvironmentOf = (setting: ModelSetting): Readonly<Record<string, string>> => ({
    MODEL_PROVIDER: setting.provider,
    MODEL_ID: setting.model,
    MODEL_ENDPOINT: setting.endpoint,
    MODEL_PATH: setting.path,
    MODEL_KEY_HEADER: setting.header,
    ...(setting.prefix === undefined ? {} : { MODEL_KEY_PREFIX: setting.prefix }),
});
