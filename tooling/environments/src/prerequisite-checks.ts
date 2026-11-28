import { Duration, Effect, Schema } from "effect";
import { join } from "node:path";
import { StepFailed } from "./environment-errors";
import type { Environment } from "./environments";
import { repoRoot, runQuietly } from "./run-command";

const step = "Prerequisites";

/** How long `docker info` may take. A running Docker answers in about a second and a stopped one fails at once; a hung one never answers, so the check gives up and says so. */
const dockerAnswersWithin = Duration.seconds(15);

const Manifest = Schema.Struct({ engines: Schema.Struct({ bun: Schema.String }) });

/**
 * Compares two `major.minor.patch` versions.
 * @param version the version running
 * @param minimum the lowest version allowed
 * @returns true when `version` is at least `minimum`
 */
const atLeast = (version: string, minimum: string) => {
    const [have, want] = [version, minimum].map((each) => each.split(".").map(Number));
    const index = (want ?? []).findIndex((part, at) => (have?.[at] ?? 0) !== part);
    return index < 0 || (have?.[index] ?? 0) > (want?.[index] ?? 0);
};

/**
 * Checks that this Bun is at least the version the root package.json's `engines` names.
 * @returns the running version; fails with `StepFailed` naming the upgrade
 */
const checkBun = Effect.fn("Environments.checkBun")(function* () {
    const text = yield* Effect.promise(() => Bun.file(join(repoRoot, "package.json")).text());
    const manifest = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest))(text).pipe(Effect.orDie);
    const minimum = manifest.engines.bun.replace(">=", "");
    if (!atLeast(Bun.version, minimum)) {
        return yield* new StepFailed({
            step,
            problem: `Bun ${Bun.version} is older than ${minimum}, which package.json requires`,
            fix: `install it: curl -fsSL https://bun.sh/install | bash -s "bun-v${minimum}"`,
        });
    }
    return Bun.version;
});

/**
 * The host ports one container publishes, ranges expanded: `0.0.0.0:4317-4318->4317-4318/tcp` gives 4317 and 4318.
 * @param published Docker's Ports column for the container
 * @returns each host port it publishes
 */
const hostPorts = (published: string) =>
    published
        .split(", ")
        .filter((mapping) => mapping.includes("->"))
        .flatMap((mapping) => {
            const host = mapping.split("->")[0] ?? "";
            const [from = 0, to = from] = (host.split(":").at(-1) ?? "").split("-").map(Number);
            return Array.from({ length: Math.max(to - from + 1, 0) }, (_, at) => from + at);
        });

/**
 * Finds another project's containers publishing a port the environment needs, so compose doesn't fail on a busy port.
 * @param environment the environment
 * @returns once every port is free or held by this product's own containers; fails with `StepFailed` naming each
 *     container and the command that frees it
 */
const checkPorts = Effect.fn("Environments.checkPorts")(function* (environment: Environment) {
    const listing = yield* runQuietly(
        ["docker", "ps", "--format", "{{.Names}}\t{{.Ports}}"],
        {},
        {
            step,
            fix: "start Docker (Docker Desktop or Rancher Desktop), then rerun",
        },
    );
    const taken = listing
        .split("\n")
        .map((line) => line.split("\t"))
        .filter(([name = ""]) => name !== "" && !name.startsWith(`${environment.project ?? "repo-sandbox"}-`))
        .flatMap(([name = "", published = ""]) =>
            [...new Set(hostPorts(published))]
                .filter((port) => port in environment.ports)
                .map((port) => ({ name, port })),
        );
    if (taken.length > 0) {
        const held = taken.map(
            ({ name, port }) => `${String(port)} (${environment.ports[port] ?? ""}) by container ${name}`,
        );
        return yield* new StepFailed({
            step,
            problem: `ports in use by another project: ${held.join(", ")}`,
            fix: `docker stop ${[...new Set(taken.map(({ name }) => name))].join(" ")}, then rerun`,
        });
    }
});

/**
 * Checks every tool and port an environment needs before it starts anything.
 * @param environment the environment
 * @returns a one-line summary of what was found; fails with `StepFailed` at the first problem, naming its fix
 */
export const checkPrerequisites = Effect.fn("Environments.checkPrerequisites")(function* (environment: Environment) {
    const bun = yield* checkBun();
    yield* runQuietly(
        ["docker", "info"],
        {},
        { step, fix: "start Docker (Docker Desktop or Rancher Desktop), then rerun" },
    ).pipe(
        Effect.timeoutOrElse({
            duration: dockerAnswersWithin,
            orElse: () =>
                Effect.fail(
                    new StepFailed({
                        step,
                        problem: `Docker didn't answer \`docker info\` within ${Duration.format(dockerAnswersWithin)}`,
                        fix: "restart Docker (Docker Desktop or Rancher Desktop), then rerun",
                    }),
                ),
        }),
    );
    yield* checkPorts(environment);
    return `bun ${bun} · Docker running · ports free`;
});
