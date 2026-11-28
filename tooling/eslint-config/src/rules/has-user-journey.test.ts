import { RuleTester } from "@typescript-eslint/rule-tester";
import { afterAll, describe, it } from "vitest";
import { hasUserJourney } from "./has-user-journey";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester();

const described = `/**
 * The home.
 * @user-journey open-the-application Open the application
 * Anyone opens it.
 * Steps:
 * 1. They open it,
 *    and see it.
 * 2. They leave.
 * Terms: None
 * @user-journey create-a-project Create a project
 * Anyone adds a project.
 * Steps:
 * 1. They add it.
 * Terms: Project, Project name
 * @user-journey work-on-several-projects
 */`;

const screen = `export const Route = createFileRoute("/")({ component: Home });`;

tester.run("has-user-journey", hasUserJourney, {
    valid: [
        `${described}\n${screen}`,
        `/** @user-journey open-the-application */\n${screen}`,
        `export const Route = createFileRoute("/old")({ beforeLoad: () => { throw redirect({ to: "/" }); } });`,
        `export const Route = createRootRoute({ component: Root });`,
        `const options = { component: "not a screen" };`,
    ],
    invalid: [
        { code: `/** The home. */\n${screen}`, errors: [{ messageId: "unnamed" }] },
        { code: `/** @user-journey */\n${screen}`, errors: [{ messageId: "unnamed" }] },
        { code: `/** @user-journey other */\nconst other = 1;\n${screen}`, errors: [{ messageId: "unnamed" }] },
        {
            code: `/**
 * @user-journey Open the application
 * Anyone opens it.
 * Steps:
 * 1. They open it.
 * Terms: None
 */
${screen}`,
            errors: [{ messageId: "id" }],
        },
        {
            code: `/** @user-journey open-the-application Open the application */\n${screen}`,
            errors: [{ messageId: "undescribed" }],
        },
        {
            code: `/**
 * @user-journey open-the-application Open the application
 * Steps:
 * 1. They open it.
 * Terms: None
 */
${screen}`,
            errors: [{ messageId: "undescribed" }],
        },
        {
            code: `/**
 * @user-journey open-the-application Open the application
 * Anyone opens it.
 * Steps:
 * 1. They open it.
 * 3. They leave.
 * Terms: None
 */
${screen}`,
            errors: [{ messageId: "unnumbered" }],
        },
        {
            code: `/**
 * @user-journey open-the-application Open the application
 * Anyone opens it.
 * Steps:
 * - They open it.
 * Terms: None
 */
${screen}`,
            errors: [{ messageId: "unnumbered" }],
        },
        {
            code: `/**
 * @user-journey open-the-application Open the application
 * Anyone opens it.
 * Steps:
 * 1. They open it.
 * Terms:
 */
${screen}`,
            errors: [{ messageId: "noTerms" }],
        },
        {
            code: `/**
 * @user-journey open-the-application
 * Anyone opens it.
 */
${screen}`,
            errors: [{ messageId: "referenceWithText" }],
        },
    ],
});
