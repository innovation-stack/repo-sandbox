import { Effect, Schema } from "effect";
import type { Settings } from "./settings";
import { StepFailed, az, command } from "./step";

// The run image a live check boots its sandboxes from: built by the release command from the committed code under test,
// checked as a release is, and pushed under the run's own tag, which no release records, so the sandbox runs the code the
// tests test and the newest release stays the newest for everyone. Its digest is read from the one JSON line the release
// command answers on standard output.

/** The application registry's one repository, as the installer names it. */
const repository = "repo-sandbox-run";

/** What `bun run release --trial` answers on its last line. */
const Trial = Schema.Struct({
    tag: Schema.String,
    version: Schema.String,
    digest: Schema.String.check(Schema.isPattern(/^sha256:[0-9a-f]{64}$/)),
    builtAt: Schema.String,
});
export type Trial = typeof Trial.Type;

const decodeTrial = Schema.decodeUnknownEffect(Schema.fromJsonString(Trial));

/**
 * Builds and pushes the trial image of the committed code. A change that is not committed, a stopped Docker or a push the
 * registry refuses fails here, before anything is made in the cloud.
 * @param settings the settings
 * @param tag the run's own tag
 * @returns the trial image's version, digest and build time; or `StepFailed`
 */
export const pushTrialImage = (settings: Settings, tag: string) =>
    Effect.gen(function* () {
        const answer = yield* command(["bun", "run", "release", "--trial", tag, "--json"], {
            step: "Trial image",
            fix: "commit the change under test and start Docker, then rerun",
            env: { AZURE_SUBSCRIPTION_ID: settings.AZURE_SUBSCRIPTION_ID },
            retried: false,
        });
        return yield* decodeTrial(answer.split("\n").at(-1) ?? "").pipe(
            Effect.mapError(
                () =>
                    new StepFailed({
                        step: "Trial image",
                        problem: "the release command answered no trial on its last line",
                        fix: "run `bun run release --trial <tag> --json` to read why",
                    }),
            ),
        );
    });

/**
 * Removes the trial image's tag from the application registry; one that is not there is as good as removed.
 * @param registry the application registry's name
 * @param tag the run's tag
 * @returns whether the tag is gone
 */
export const removeTrialImage = (registry: string, tag: string) =>
    Effect.gen(function* () {
        const tagged = () =>
            az(
                [
                    "acr",
                    "repository",
                    "show-tags",
                    "-n",
                    registry,
                    "--repository",
                    repository,
                    "--query",
                    `contains(@, '${tag}')`,
                    "-o",
                    "tsv",
                ],
                "Trial image",
            ).pipe(Effect.map((out) => out === "true"));
        if (yield* tagged()) {
            yield* az(
                ["acr", "repository", "delete", "-n", registry, "--image", `${repository}:${tag}`, "--yes"],
                "Trial image",
            );
        }
        return !(yield* tagged());
    });
