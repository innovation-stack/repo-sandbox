import { Schema } from "effect";

/** A step of an environment's command could not complete; the person reads its one line and runs its fix. */
export class StepFailed extends Schema.TaggedError<StepFailed>()("StepFailed", {
    step: Schema.String,
    problem: Schema.String,
    fix: Schema.String,
}) {
    /**
     * One line: which step failed, what was wrong, and what to run.
     * @returns the line the command prints
     */
    override get message() {
        return `${this.step}: ${this.problem}. Fix: ${this.fix}`;
    }
}
