import { RuleTester } from "@typescript-eslint/rule-tester";
import { afterAll, describe, it } from "vitest";
import { hasDefinition } from "./has-definition";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester();

tester.run("has-definition", hasDefinition, {
    valid: [
        `/** @definition A Project is the named setup an organization uses to choose repositories; it is not a code repository. */
export class Project {}`,
        `/**
 * @definition A Project name is what a person calls a project; it is not an id.
 */
export const ProjectName = "name";`,
        `/**
 * The condition of a project.
 * @definition A project is setting up until it can analyse; it is not paused.
 */
export type ProjectState = "Setting up" | "Ready";`,
        "const helper = 1;",
    ],
    invalid: [
        { code: "export class Project {}", errors: [{ messageId: "missing" }] },
        { code: "/** A project. */\nexport const Project = 1;", errors: [{ messageId: "missing" }] },
        { code: "/** @definition */\nexport const Project = 1;", errors: [{ messageId: "missing" }] },
        { code: "const a = 1;\nexport { a };", errors: [{ messageId: "elsewhere" }] },
        { code: 'export * from "./other";', errors: [{ messageId: "elsewhere" }] },
        { code: "const a = 1;\nexport default a;", errors: [{ messageId: "elsewhere" }] },
    ],
});
