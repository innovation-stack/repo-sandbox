import { Schema } from "effect";
import { RunState } from "./model";

/** No run of the organization in scope has the id: there is none, or another organization has it. */
export class RunNotFound extends Schema.TaggedError<RunNotFound>()("RunNotFound", {}) {}

/** The run moves do not allow the state asked for from the run's state, so the run stays as it is and nothing is recorded. */
export class RunMoveRefused extends Schema.TaggedError<RunMoveRefused>()("RunMoveRefused", {
    from: RunState,
    to: RunState,
}) {}

/** The action asked for is not one of the closed set, so nothing is made for it. */
export class ActionUnknown extends Schema.TaggedError<ActionUnknown>()("ActionUnknown", {}) {}

/** The stage has produced no document of that name: it has not finished, or it made none of that name. */
export class DocumentNotFound extends Schema.TaggedError<DocumentNotFound>()("DocumentNotFound", {}) {}
