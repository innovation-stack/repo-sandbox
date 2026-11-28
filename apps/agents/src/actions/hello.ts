import { RequestKey } from "@repo-sandbox/domain/run/model";
import { documentsFolderOf } from "@repo-sandbox/domain/run/operations";
import { Effect, FileSystem } from "effect";
import { AgentsService } from "../agents-service";
import { RunStatus } from "../run-status";

/** The one document the stage writes: what the model answered. */
const answerDocument = "answer.md";

/** What the model is asked: a greeting, with nothing from the person who asked for the run. */
const prompt = "Greet the person who asked for this run, in one short sentence.";

const greetKey = RequestKey.make("greet");

/**
 * The Hello action: one stage, `greet`, which asks the model to greet and writes the answer as the stage's one document
 * before the stage is reported finished. A model that refuses, or a document that cannot be written, fails the run's
 * stage. Nothing here is logged: the answer goes only to the document.
 * @param workspace the run's workspace, where the documents folder lives
 */
export const hello = (workspace: string) =>
    Effect.gen(function* () {
        const status = yield* RunStatus;
        const agents = yield* AgentsService;
        const files = yield* FileSystem.FileSystem;
        yield* status.begin("greet");
        let outcome = yield* agents.answer({ requestKey: greetKey, prompt, folder: workspace });
        while (outcome.status === "running") {
            yield* Effect.sleep("1 second");
            outcome = yield* agents.statusOf(greetKey);
        }
        if (outcome.status !== "done") {
            return yield* status.fail;
        }
        const folder = documentsFolderOf(workspace, "greet");
        yield* files.makeDirectory(folder, { recursive: true });
        yield* files.writeFileString(`${folder}/${answerDocument}`, outcome.answer);
        yield* status.done("greet");
        yield* status.finish;
    }).pipe(Effect.catch(() => RunStatus.use((status) => status.fail)));
