import { resolve } from "node:path";
import { Console, Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { readCodebase } from "./core/codebase";
import { footprintOf } from "./core/footprint";
import { runScript } from "./core/run-script";
import { CodebaseContractBroken } from "./core/script-errors";
import { shellWord } from "./core/stage";
import { System } from "./core/system";

const command = Command.make(
    "journey-footprint",
    {
        journey: Argument.String("journey").pipe(
            Argument.withDescription(
                "The journey's id where the codebase declares a journey graph, otherwise its name, in the product owner's words, as its screens tag it.",
            ),
        ),
        codebase: Flag.String("codebase").pipe(
            Flag.withDescription("The codebase's root folder."),
            Flag.withDefault("."),
        ),
    },
    Effect.fn("JourneyFootprint.journeyFootprint")(function* ({ journey, codebase }) {
        const root = resolve(codebase);
        const declared = (yield* readCodebase(root)).journeyGraph;
        if (declared === undefined) {
            yield* Console.log(JSON.stringify(yield* footprintOf(root, journey), null, 2));
            return;
        }
        const outcome = yield* (yield* System).run("sh", ["-c", `${declared} ${shellWord(journey)} --json`], root, {});
        if (outcome.exitCode !== 0) {
            return yield* new CodebaseContractBroken({
                issue: `the journey graph \`${declared}\` could not print ${journey}: ${outcome.output.trim()}`,
            });
        }
        yield* Console.log(outcome.stdout.trim());
    }),
).pipe(
    Command.withDescription(
        "Prints, as JSON, what one journey is and what its code reaches. Where the root AGENTS.md declares a `## Journey graph` command, it prints that command's answer for the journey's id: its steps with the tests tagged to each, its terms with their definitions, the routes and own code that implement it, the shared packages they use, and any broken link. Otherwise it derives a footprint from the screens that carry the journey's `@user-journey`: every file they import through the codebase's own layers, the other layers' files of the same capabilities, the business terms defined there, the tests beside them and the journey's own suite, and where a trace stopped. Nothing is stored.",
    ),
);

runScript(command);
