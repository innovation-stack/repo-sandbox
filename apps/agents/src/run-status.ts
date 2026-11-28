import { RunReport, type StageName } from "@repo-sandbox/domain/run/model";
import { Context, Duration, Effect, Layer, Ref, Schema } from "effect";
import { HttpClient, HttpClientResponse, HttpRouter, HttpServerResponse } from "effect/http";

/** The run's program did not answer in time, or answered with something that is not a report. */
class ReportUnreachable extends Schema.TaggedError<ReportUnreachable>()("ReportUnreachable", {}) {}

type Report = typeof RunReport.Type;
type Stage = typeof StageName.Type;

/**
 * Where the run this program performs stands, in the one shape every action reports: running, done or failed, the stage
 * it is in, the stages finished and the counts it keeps. It is kept in memory; a program that stopped reports nothing,
 * which the broker takes as an unanswered check.
 */
export class RunStatus extends Context.Service<
    RunStatus,
    {
        readonly report: Effect.Effect<Report>;
        /** The stage starts: it is now the current one. */
        readonly begin: (stage: Stage) => Effect.Effect<void>;
        /** The stage ended and its documents are written: it is finished. */
        readonly done: (stage: Stage) => Effect.Effect<void>;
        /** Every stage is finished. */
        readonly finish: Effect.Effect<void>;
        /** A stage could not finish. */
        readonly fail: Effect.Effect<void>;
    }
>()("repo-sandbox/agents/RunStatus") {
    static readonly layer = Layer.effect(
        RunStatus,
        Effect.gen(function* () {
            const state = yield* Ref.make<Report>({ state: "running", stage: null, done: [], counts: {} });
            return RunStatus.of({
                report: Ref.get(state),
                begin: (stage) => Ref.update(state, (known) => ({ ...known, stage })),
                done: (stage) =>
                    Ref.update(state, (known) => ({ ...known, done: [...known.done, stage], stage: null })),
                finish: Ref.update(state, (known) => ({ ...known, state: "done" as const })),
                fail: Ref.update(state, (known) => ({ ...known, state: "failed" as const })),
            });
        }),
    );
}

/** `GET /run`: where the run stands, served on the sandbox's own address beside the requests API. */
export const RunRoutes = HttpRouter.add(
    "GET",
    "/run",
    Effect.gen(function* () {
        return yield* HttpServerResponse.schemaJson(RunReport)(yield* (yield* RunStatus).report);
    }),
);

/**
 * Asks the running program where the run stands, giving up after five seconds so a program that is stopped but not gone
 * is an unanswered check and never a hanging one.
 * @param port the program's port
 * @returns the report, or `ReportUnreachable`
 */
export const fetchReport = Effect.fn("RunStatus.fetch")(
    function* (port: number) {
        const client = yield* HttpClient.HttpClient;
        const response = yield* client.get(`http://127.0.0.1:${String(port)}/run`);
        return yield* HttpClientResponse.schemaBodyJson(RunReport)(yield* HttpClientResponse.filterStatusOk(response));
    },
    Effect.timeout(Duration.seconds(5)),
    Effect.mapError(() => new ReportUnreachable()),
);
