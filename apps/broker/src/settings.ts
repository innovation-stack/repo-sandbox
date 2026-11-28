import { ApplicationSettingInvalid } from "@repo-sandbox/domain/application-setting/errors";
import { SandboxProviderName, SecretStoreProviderName } from "@repo-sandbox/domain/application-setting/model";
import { Config, Effect, type Schema } from "effect";

/**
 * Reads the setting that names one provider. A missing setting or a value that names no provider stops the start with the
 * setting's name and the values it accepts, never the value given, which is not echoed.
 * @param setting the setting's name
 * @param provider the providers it accepts
 * @returns the provider named, or `ApplicationSettingInvalid`
 */
const providerNamedBy = <A extends string>(
    setting: "SANDBOX_PROVIDER" | "SECRET_STORE_PROVIDER",
    provider: Schema.Codec<A>,
    accepted: readonly A[],
) =>
    Effect.gen(function* () {
        return yield* Config.schema(provider, setting);
    }).pipe(
        Effect.mapError(
            () =>
                new ApplicationSettingInvalid({
                    setting,
                    fix: `set it to ${accepted.join(" or ")}; .env.example says what each is for`,
                }),
        ),
    );

/** The sandbox provider that makes and runs the runs' sandboxes, from `SANDBOX_PROVIDER`, whatever the environment. */
export const sandboxProvider = providerNamedBy("SANDBOX_PROVIDER", SandboxProviderName, SandboxProviderName.literals);

/** The secret-store provider that keeps and reads project secrets, from `SECRET_STORE_PROVIDER`, whatever the environment. */
export const secretStoreProvider = providerNamedBy(
    "SECRET_STORE_PROVIDER",
    SecretStoreProviderName,
    SecretStoreProviderName.literals,
);
