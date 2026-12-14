import { Console, Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { LiveOrganization } from "./organization";
import type { Settings } from "./settings";
import { repositoryRoot } from "./step";

// The live suites, each kept in the layer whose code it proves and run there by that layer's own test command, against
// the one organization the live check prepared. Each gets a throwaway database of its own, since the live check's holds
// only that organization. A suite never skips: one missing a setting stops with its name.

/** A live suite: the layer it is in and its file there. */
type Suite = { readonly layer: string; readonly file: string };

/** Every live suite, in the order they run. */
const suites: readonly Suite[] = [
    { layer: "apps/broker", file: "__tests__/hello-action.live.test.ts" },
    { layer: "packages/sandbox", file: "__tests__/subnet-full.live.test.ts" },
    { layer: "apps/provisioner", file: "__tests__/organization-network.live.test.ts" },
    { layer: "apps/provisioner", file: "__tests__/organization-file-store.live.test.ts" },
];

/**
 * What a live suite is given: the settings, and where the live check's organization is.
 * @param settings the settings
 * @param organization the live check's organization
 * @returns the environment, with the live check's own database cleared
 */
const environmentOf = (settings: Settings, organization: LiveOrganization): Record<string, string> => ({
    ...settings,
    APP_ENVIRONMENT: "development",
    REPO_SANDBOX_LIVE_CHECK: "1",
    // The organization's own secret store holds the model's key, so the shared application vault is never read.
    APPLICATION_VAULT_ADDRESS: organization.secretStore,
    REPO_SANDBOX_LIVE_ORGANIZATION: organization.id,
    REPO_SANDBOX_LIVE_SANDBOX_GROUP: organization.sandboxGroup,
    REPO_SANDBOX_LIVE_DISK_IMAGE: organization.diskImage,
    REPO_SANDBOX_LIVE_SECRET_STORE: organization.secretStore,
    REPO_SANDBOX_LIVE_FILE_STORE: organization.fileStore,
    REPO_SANDBOX_LIVE_REGION: settings.AZURE_LOCATION ?? "swedencentral",
    // Empty, so each suite migrates a throwaway database of its own instead of the live check's.
    DATABASE_URL: "",
});

/**
 * Runs one live suite with its output shown as it comes.
 * @param suite the suite
 * @param env its environment, added to this process's
 * @returns whether it passed
 */
const runSuite = (suite: Suite, env: Readonly<Record<string, string>>) =>
    Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const exitCode = yield* spawner.exitCode(
            ChildProcess.make("bun", ["run", "--cwd", suite.layer, "test", suite.file], {
                cwd: repositoryRoot,
                env: { ...env },
                extendEnv: true,
                stdin: "ignore",
                stdout: "inherit",
                stderr: "inherit",
            }),
        );
        return Number(exitCode) === 0;
    }).pipe(Effect.orElseSucceed(() => false));

/**
 * Runs every live suite, each to its end even when one before it failed, and prints one line for each.
 * @param settings the settings
 * @param organization the live check's organization
 * @returns the suites that failed, by file
 */
export const runSuites = (settings: Settings, organization: LiveOrganization) =>
    Effect.gen(function* () {
        const env = environmentOf(settings, organization);
        const failedSuites: string[] = [];
        for (const suite of suites) {
            const passed = yield* runSuite(suite, env);
            yield* Console.log(`▸ ${"Suite".padEnd(16)} ${passed ? "ok  " : "FAIL"} ${suite.layer}/${suite.file}`);
            if (!passed) {
                failedSuites.push(`${suite.layer}/${suite.file}`);
            }
        }
        return failedSuites;
    });
