import { Effect } from "effect";
import { StepFailed } from "./environment-errors";

/** What one environment is: its services, the file holding its configuration, the ports it needs and what it prints. */
export type Environment = {
    readonly name: string;
    /** Docker Compose's project name, when the environment must not share containers and volumes with another; left out, compose names it after the repository folder. */
    readonly project?: string;
    /** The compose file that starts its services, from the repository root. */
    readonly composeFile: string;
    /** The env file its apps read, from the repository root; created from `exampleFile` when it is missing. */
    readonly envFile: string;
    /** The env file that lists every key and what it is for, from the repository root. */
    readonly exampleFile: string;
    /** The host ports its services and apps listen on, and what each is for. */
    readonly ports: Readonly<Record<number, string>>;
    /** Whether `start` installs the Azure identities and roles of the product's services first, as the developer's own account, when the env file names a subscription. */
    readonly azureIdentitiesAndRoles: boolean;
    /** What compose starts, printed once it is healthy. */
    readonly services: string;
    /** Where each app listens, printed before the apps' logs. */
    readonly apps: string;
};

/** The environment `bun run dev` starts on a developer's machine. */
const dev: Environment = {
    name: "dev",
    composeFile: "compose.yaml",
    envFile: ".env.local",
    exampleFile: ".env.example",
    azureIdentitiesAndRoles: true,
    ports: {
        5432: "Postgres",
        4318: "the Aspire dashboard's OTLP",
        18888: "the Aspire dashboard",
        4000: "http-server",
        5173: "web",
    },
    services: "Postgres :5432 · Aspire dashboard http://localhost:18888",
    apps: "http-server http://localhost:4000 (docs /api/docs) · web http://localhost:5173 · provisioner, no port",
};

/** Every environment, by name. Another environment is one more entry here, with its compose file and env file. */
const environments: Readonly<Record<string, Environment>> = { dev };

/**
 * The environment with a name.
 * @param name the environment's name, such as `dev`
 * @returns the environment; fails with `StepFailed` naming the environments there are
 */
export const environmentNamed = Effect.fn("Environments.environmentNamed")(function* (name: string) {
    const found = environments[name];
    if (found === undefined) {
        return yield* new StepFailed({
            step: "Environment",
            problem: `there is no environment named ${name}`,
            fix: `use ${Object.keys(environments).join(" or ")}, or add it to tooling/environments/src/environments.ts`,
        });
    }
    return found;
});
