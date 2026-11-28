import { Effect } from "effect";
import type { Environment } from "./environments";
import { runQuietly } from "./run-command";

/**
 * Runs the Azure identities and roles installer as the developer's own account, so the roles the permissions are exercised with exist
 * before the apps start. The installer reads before it writes, so identities and roles that are present are left as they are. Without
 * `AZURE_SUBSCRIPTION_ID` in the env file there is no subscription to install in, and the step says so and moves on:
 * the apps run on the in-memory provider and never touch Azure.
 * @param environment the environment
 * @param env the configuration from its env file
 * @returns one line saying what was found; fails with `StepFailed` showing the installer's error
 */
export const installAzureIdentitiesAndRoles = Effect.fn("Environments.installAzureIdentitiesAndRoles")(function* (
    environment: Environment,
    env: Readonly<Record<string, string>>,
) {
    if (!environment.azureIdentitiesAndRoles) {
        return "skipped: this environment installs no Azure identities and roles";
    }
    if ((env.AZURE_SUBSCRIPTION_ID ?? "") === "") {
        return `skipped: AZURE_SUBSCRIPTION_ID is not set in ${environment.envFile}`;
    }
    const output = yield* runQuietly(
        ["bun", "run", "azure:install-identities-and-roles"],
        { ...env, APP_ENVIRONMENT: "development" },
        {
            step: "Azure identities and roles",
            fix: "sign in to the development subscription with `az login`, then rerun",
        },
    );
    return output.trim().split("\n").at(-1) ?? "installed";
});
