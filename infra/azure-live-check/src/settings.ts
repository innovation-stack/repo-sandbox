import { Effect } from "effect";
import { join } from "node:path";
import { StepFailed, repositoryRoot } from "./step";

// The live check's settings, read from the repository's `.env.local` the way the apps read theirs, and nothing else: one
// file holds what `bun run dev` and the live check need, so a setting is written once. This machine's public address is
// looked up on every run, since it changes with the network, and listed there.

/** The settings file: the repository's own `.env.local`, which git ignores. */
const settingsFile = join(repositoryRoot, ".env.local");

/** Every setting a live check needs from a person, by the name the apps and the live tests read it by. */
const required = [
    "AZURE_SUBSCRIPTION_ID",
    "AZURE_TENANT_ID",
    "AZURE_BROKER_PRINCIPAL",
    "AZURE_ORCHESTRATOR_PRINCIPAL",
    "AZURE_SANDBOX_REGION_CORE_QUOTA",
    "MODEL_PROVIDER",
    "MODEL_ID",
    "MODEL_ENDPOINT",
    "MODEL_PATH",
    "MODEL_KEY_HEADER",
    "MODEL_KEY",
    "REPO_SANDBOX_LIVE_GITHUB_APP_ID",
    "REPO_SANDBOX_LIVE_GITHUB_INSTALLATION_ID",
    "REPO_SANDBOX_LIVE_GITHUB_APP_KEY",
    "REPO_SANDBOX_LIVE_REPOSITORY",
] as const;

/** The live check's settings, by name. */
export type Settings = Readonly<Record<string, string>> & Readonly<Record<(typeof required)[number], string>>;

/**
 * Reads an env file exactly as the apps do: Bun loads it into an empty environment and prints what it set, so quotes,
 * comments, multi-line values and `${OTHER}` mean what they mean to the apps.
 * @param path the env file
 * @returns every key the file sets, with its value
 */
const readEnvFile = (path: string) =>
    Effect.promise(async () => {
        const child = Bun.spawn(
            [
                process.execPath,
                "--no-env-file",
                `--env-file=${path}`,
                "-e",
                "process.stdout.write(JSON.stringify(process.env))",
            ],
            { env: {}, stdout: "pipe", stderr: "ignore" },
        );
        const printed = await new Response(child.stdout).text();
        await child.exited;
        return JSON.parse(printed) as Record<string, string>;
    });

/**
 * Reads the settings, stopping the run with every one that is missing named, and none of their values.
 * @returns the settings; or `StepFailed` naming the file and each missing setting
 */
export const readSettings = Effect.gen(function* () {
    if (!(yield* Effect.promise(() => Bun.file(settingsFile).exists()))) {
        return yield* new StepFailed({
            step: "Settings",
            problem: `${settingsFile} does not exist`,
            fix: "copy .env.example to .env.local and fill in what its live check section names",
        });
    }
    const values = yield* readEnvFile(settingsFile);
    const missing = required.filter((name) => (values[name] ?? "") === "");
    if (missing.length > 0) {
        return yield* new StepFailed({
            step: "Settings",
            problem: `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing in .env.local`,
            fix: "set each as .env.example's live check section says; no live test runs without it",
        });
    }
    return values as Settings;
});

/**
 * The env file's text with an address among `AZURE_BROKER_ADDRESSES`, the addresses the broker calls from and every
 * secret store's firewall lets through: the addresses listed are kept, and the setting is added when no line sets it.
 * @param text the env file's text
 * @param address this machine's public address
 * @returns the text, the same when the address is listed already
 */
export const withAddressListed = (text: string, address: string) => {
    const line = /^AZURE_BROKER_ADDRESSES=(.*)$/m.exec(text);
    if (line === null) {
        return `${text === "" || text.endsWith("\n") ? text : `${text}\n`}AZURE_BROKER_ADDRESSES=${address}\n`;
    }
    const listed = (line[1] ?? "")
        .split(",")
        .map((each) => each.trim())
        .filter((each) => each !== "");
    return listed.includes(address)
        ? text
        : text.replace(line[0], `AZURE_BROKER_ADDRESSES=${[...listed, address].join(",")}`);
};

/**
 * Looks up this machine's public address and lists it in `.env.local`, so the organization's secret store lets this
 * machine through and the next `bun run dev` does too; none listed is removed, since another network may come back.
 * @returns the address and whether the file changed; or `StepFailed` when the address cannot be read
 */
export const listThisAddress = Effect.gen(function* () {
    const address = (yield* Effect.tryPromise({
        try: () =>
            fetch("https://api.ipify.org", { signal: AbortSignal.timeout(15_000) }).then((answer) => answer.text()),
        catch: () =>
            new StepFailed({
                step: "Address",
                problem: "this machine's public address could not be read",
                fix: "check the network, then rerun",
            }),
    })).trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) {
        return yield* new StepFailed({
            step: "Address",
            problem: "the address lookup did not answer an IPv4 address",
            fix: "check the network, then rerun",
        });
    }
    const text = yield* Effect.promise(() => Bun.file(settingsFile).text());
    const listed = withAddressListed(text, address);
    if (listed !== text) {
        yield* Effect.promise(() => Bun.write(settingsFile, listed));
    }
    return { address, added: listed !== text };
});
