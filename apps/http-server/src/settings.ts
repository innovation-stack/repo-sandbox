import { ApplicationSettingInvalid } from "@repo-sandbox/domain/application-setting/errors";
import { ApplicationEnvironment } from "@repo-sandbox/domain/application-setting/model";
import { Config, Effect } from "effect";

/**
 * The environment the http-server runs in, from `APP_ENVIRONMENT`. A missing or malformed value stops its start with the
 * setting's name and what to do, never the value, which is not echoed.
 */
export const applicationEnvironment = Effect.gen(function* () {
    return yield* Config.schema(ApplicationEnvironment, "APP_ENVIRONMENT");
}).pipe(
    Effect.mapError(
        () =>
            new ApplicationSettingInvalid({
                setting: "APP_ENVIRONMENT",
                fix: "set it to development or production; .env.example says what it is for",
            }),
    ),
);
