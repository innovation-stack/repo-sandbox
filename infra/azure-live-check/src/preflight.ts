import { Effect } from "effect";
import { createSign } from "node:crypto";
import type { Settings } from "./settings";
import { StepFailed, az, command } from "./step";

// Everything a live check needs that a person sets up, checked before anything is made, in seconds, by reading only: a
// setting, a key or a sign-in found wrong ten minutes into a run, as a sandbox that cannot be made, costs the run and
// names nothing. Each check fails with one line saying what is wrong and what to do.

/** The resource group of the application registry the releases are pushed to, as the installer names it. */
const releasesGroup = "rg-repo-sandbox-releases";

/**
 * The Azure CLI is signed in to the subscription the settings name.
 * @param settings the settings
 * @returns the signed-in account's object id, read from its token, since a tenant may refuse Graph
 */
const signedIn = (settings: Settings) =>
    Effect.gen(function* () {
        const subscription = yield* az(["account", "show", "--query", "id", "-o", "tsv"], "Azure sign-in");
        if (subscription !== settings.AZURE_SUBSCRIPTION_ID) {
            return yield* new StepFailed({
                step: "Azure sign-in",
                problem: "the Azure CLI is signed in to another subscription than .env.local names",
                fix: "run `az account set --subscription` with AZURE_SUBSCRIPTION_ID, then rerun",
            });
        }
    });

/** Docker answers, since the trial image is built with it. */
const dockerRuns = command(["docker", "info", "--format", "{{.ServerVersion}}"], {
    step: "Docker",
    fix: "start Docker, then rerun",
    retried: false,
});

/**
 * The application registry the installer made exists and answers.
 * @returns its name
 */
export const registryName = Effect.gen(function* () {
    const name = yield* az(["acr", "list", "-g", releasesGroup, "--query", "[0].name", "-o", "tsv"], "Registry");
    if (name === "") {
        return yield* new StepFailed({
            step: "Registry",
            problem: "the subscription has no application registry",
            fix: "run `bun run dev` once, which installs it, then rerun",
        });
    }
    return name;
});

/**
 * The model answers a short call with the key from the settings, as the sandbox service will make it with the same key:
 * a refused key, a wrong endpoint or a wrong deployment is named here, not by a run that fails its stage minutes later.
 * @param settings the settings
 */
const modelAnswers = (settings: Settings) =>
    Effect.gen(function* () {
        const url = `${settings.MODEL_ENDPOINT.replace(/\/$/, "")}${settings.MODEL_PATH}`;
        const status = yield* Effect.tryPromise({
            try: () =>
                fetch(url, {
                    method: "POST",
                    headers: {
                        "content-type": "application/json",
                        [settings.MODEL_KEY_HEADER]: `${settings.MODEL_KEY_PREFIX ?? ""}${settings.MODEL_KEY}`,
                    },
                    body: JSON.stringify({ model: settings.MODEL_ID, input: "Say ok.", max_output_tokens: 16 }),
                    signal: AbortSignal.timeout(60_000),
                }).then((answer) => answer.status),
            catch: () =>
                new StepFailed({
                    step: "Model",
                    problem: "the model's endpoint could not be reached",
                    fix: "check MODEL_ENDPOINT and MODEL_PATH in .env.local",
                }),
        });
        if (status === 401 || status === 403) {
            return yield* new StepFailed({
                step: "Model",
                problem: `the model refused the key (HTTP ${String(status)})`,
                fix: "set MODEL_KEY in .env.local to a key of that endpoint",
            });
        }
        if (status >= 400) {
            return yield* new StepFailed({
                step: "Model",
                problem: `the model refused the call (HTTP ${String(status)})`,
                fix: "check MODEL_ID, MODEL_PATH and MODEL_KEY_HEADER in .env.local",
            });
        }
    });

/**
 * The testing GitHub App signs in with its ids and key, and its installation reaches the test repository, so the clone a
 * run makes is through that app and of that repository only.
 * @param settings the settings
 */
const githubAppReaches = (settings: Settings) =>
    Effect.gen(function* () {
        const refused = (problem: string) =>
            new StepFailed({
                step: "GitHub App",
                problem,
                fix: "check the REPO_SANDBOX_LIVE_GITHUB_* settings and REPO_SANDBOX_LIVE_REPOSITORY in .env.local",
            });
        const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
        const now = Math.floor(Date.now() / 1000);
        const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iat: now - 60, exp: now + 540, iss: settings.REPO_SANDBOX_LIVE_GITHUB_APP_ID })}`;
        const signature = yield* Effect.try({
            try: () =>
                createSign("RSA-SHA256").update(unsigned).sign(settings.REPO_SANDBOX_LIVE_GITHUB_APP_KEY, "base64url"),
            catch: () => refused("the app's private key does not parse"),
        });
        const github = (path: string, authorization: string, method = "GET") =>
            Effect.tryPromise({
                try: () =>
                    fetch(`https://api.github.com${path}`, {
                        method,
                        headers: {
                            authorization,
                            accept: "application/vnd.github+json",
                            "user-agent": "repo-sandbox-azure-live-check",
                        },
                        signal: AbortSignal.timeout(30_000),
                    }),
                catch: () => refused("GitHub could not be reached"),
            });
        const minted = yield* github(
            `/app/installations/${settings.REPO_SANDBOX_LIVE_GITHUB_INSTALLATION_ID}/access_tokens`,
            `Bearer ${unsigned}.${signature}`,
            "POST",
        );
        if (!minted.ok) {
            return yield* refused(`the app could not sign in to its installation (HTTP ${String(minted.status)})`);
        }
        const { token } = (yield* Effect.promise(() => minted.json())) as { token: string };
        const repository = yield* github(`/repos/${settings.REPO_SANDBOX_LIVE_REPOSITORY}`, `token ${token}`);
        if (!repository.ok) {
            return yield* refused(
                `the installation does not reach the test repository (HTTP ${String(repository.status)})`,
            );
        }
    });

/**
 * Checks, by reading only, everything a person sets up: the Azure sign-in, Docker, the application registry, the model
 * and the testing GitHub App. The roles the provisioner needs are checked when its provider is made, before anything is
 * prepared.
 * @param settings the settings
 * @returns the application registry's name; or `StepFailed` naming the first thing wrong
 */
export const preflight = (settings: Settings) =>
    Effect.gen(function* () {
        yield* signedIn(settings);
        yield* dockerRuns;
        const registry = yield* registryName;
        yield* modelAnswers(settings);
        yield* githubAppReaches(settings);
        return registry;
    });
