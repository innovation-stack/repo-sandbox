import { ApplicationSettingInvalid } from "@repo-sandbox/domain/application-setting/errors";
import { ActionName, RequestKey } from "@repo-sandbox/domain/run/model";
import { BunHttpServer, BunRuntime, BunServices } from "@effect/platform-bun";
import { Config, Console, Duration, Effect, FileSystem, Layer, Schema } from "effect";
import { FetchHttpClient, HttpRouter } from "effect/http";
import { hello } from "./actions/hello";
import { AgentsService } from "./agents-service";
import { askProgram, waitForRequest } from "./requests-client";
import { RequestsRoutes } from "./requests-routes";
import { fetchReport, RunRoutes, RunStatus } from "./run-status";
import { apiPort } from "./settings";

// The composition root, and the program's one entry in a sandbox, run as a command:
//   serve                              starts the program: it answers on its own address, resumes what a stopped program
//                                      left unfinished, and runs until it is stopped
//   ask <request key> <prompt file> [folder]
//                                      gives the prompt in the file to the running program and prints where the request
//                                      stands as one JSON line, waiting up to nine minutes for it to end
//   status <request key>               prints where a request stands as one JSON line
//   run <action> <workspace>           serves like `serve` and performs the action in the workspace, stage by stage, until
//                                      it is stopped
//   run-status                         prints where the run stands as one JSON line; ends with a code when the running
//                                      program does not answer
// Configuration comes from the environment through Effect Config (AGENTS_STORAGE_FILE, AGENTS_PORT,
// MODEL_PROVIDER, MODEL_ID, MODEL_ENDPOINT, MODEL_PATH, MODEL_KEY_HEADER, MODEL_KEY_PREFIX, AGENTS_MODEL_CONTEXT_WINDOW,
// AGENTS_MODEL_MAX_TOKENS, AGENTS_RETRY_WAITS); Bun runs with --no-env-file, so nothing loads by accident. The model's key is not among them: the
// sandbox service adds it to each call to the model's endpoint.

const waitsUpTo = Duration.minutes(9);

const serve = Layer.unwrap(
    Effect.gen(function* () {
        const port = yield* apiPort;
        return HttpRouter.serve(RequestsRoutes, { disableLogger: true }).pipe(
            Layer.provide(AgentsService.layer),
            Layer.provide(
                BunHttpServer.layerConfig({ hostname: Config.succeed("127.0.0.1"), port: Config.succeed(port) }),
            ),
        );
    }),
);

/** What performs each action: its stages, reporting to the run's status. The closed set of the domain must all be here. */
const implementations: Record<
    typeof ActionName.Type,
    (workspace: string) => Effect.Effect<void, never, AgentsService | RunStatus | FileSystem.FileSystem>
> = { hello };

const running = (action: typeof ActionName.Type, workspace: string) =>
    Layer.unwrap(
        Effect.gen(function* () {
            const port = yield* apiPort;
            return Layer.mergeAll(
                HttpRouter.serve(Layer.mergeAll(RequestsRoutes, RunRoutes), { disableLogger: true }),
                Layer.effectDiscard(implementations[action](workspace).pipe(Effect.forkScoped)),
            ).pipe(
                Layer.provide(Layer.mergeAll(AgentsService.layer, RunStatus.layer)),
                Layer.provide(
                    BunHttpServer.layerConfig({ hostname: Config.succeed("127.0.0.1"), port: Config.succeed(port) }),
                ),
            );
        }),
    );

const runStatus = Effect.fn("Main.runStatus")(function* () {
    yield* Console.log(JSON.stringify(yield* fetchReport(yield* apiPort)));
});

const usage =
    "Use: serve | ask <request key> <prompt file> [folder] | status <request key> | run <action> <workspace> | run-status";

const ask = Effect.fn("Main.ask")(function* (requestKey: string, promptFile: string, folder: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const prompt = yield* fileSystem.readFileString(promptFile);
    const key = yield* Schema.decodeUnknownEffect(RequestKey)(requestKey);
    const port = yield* apiPort;
    yield* askProgram(port, { requestKey: key, prompt, folder });
    const status = yield* waitForRequest(port, key, waitsUpTo);
    yield* Console.log(JSON.stringify(status));
});

const status = Effect.fn("Main.status")(function* (requestKey: string) {
    const key = yield* Schema.decodeUnknownEffect(RequestKey)(requestKey);
    const port = yield* apiPort;
    yield* Console.log(JSON.stringify(yield* waitForRequest(port, key, Duration.zero)));
});

const [command, first, second, third] = process.argv.slice(2);

const program: Effect.Effect<unknown, unknown, FileSystem.FileSystem> =
    command === "serve"
        ? Layer.launch(serve)
        : command === "ask" && first !== undefined && second !== undefined
          ? ask(first, second, third ?? process.cwd()).pipe(Effect.provide(FetchHttpClient.layer))
          : command === "status" && first !== undefined
            ? status(first).pipe(Effect.provide(FetchHttpClient.layer))
            : command === "run" && Schema.is(ActionName)(first) && second !== undefined
              ? Layer.launch(running(first, second))
              : command === "run-status"
                ? runStatus().pipe(Effect.provide(FetchHttpClient.layer))
                : Console.error(usage).pipe(Effect.andThen(Effect.sync(() => (process.exitCode = 2))));

program.pipe(
    Effect.catch((failure) =>
        // Nothing of a failure is printed but that there was one: its text may hold a prompt, a path or an answer. A
        // setting the program cannot start with is the one exception, and prints its name and what to do, never its value.
        (failure instanceof ApplicationSettingInvalid
            ? Console.error(`Cannot start: ${failure.setting} is missing or malformed: ${failure.fix}`)
            : Console.error("The command failed.")
        ).pipe(Effect.andThen(Effect.sync(() => (process.exitCode = 1)))),
    ),
    Effect.provide(BunServices.layer),
    BunRuntime.runMain,
);
