import type { TSESLint } from "@typescript-eslint/utils";
import { parser } from "typescript-eslint";
import { repositoryLayout } from "./journeys/graph";
import { repoSandbox } from "./rules/plugin";

/** Every export of a domain layer's model.ts carries a `@definition`. */
export const definitions: TSESLint.FlatConfig.ConfigArray = [
    {
        files: ["src/*/model.ts"],
        plugins: { "repo-sandbox": repoSandbox },
        rules: { "repo-sandbox/has-definition": "error" },
    },
];

/** Every route that declares a screen names its user journey. */
export const journeys: TSESLint.FlatConfig.ConfigArray = [
    {
        files: ["src/routes/**/*.tsx"],
        plugins: { "repo-sandbox": repoSandbox },
        rules: { "repo-sandbox/has-user-journey": "error" },
    },
];

/**
 * What every journey links to, read across files: its terms, its steps' tests, its spec and the code it marks. Run alone
 * and with no cache, by `journeys:check`, so no result is replayed from a file that did not change.
 * @returns the config
 */
export const journeyLinks = (): TSESLint.FlatConfig.ConfigArray => [
    { ignores: ["src/lib/**", "src/routeTree.gen.ts", "**/*.js"] },
    {
        files: ["src/**/*.ts", "src/**/*.tsx", "__tests__/journeys/*.spec.ts"],
        languageOptions: { parser },
        // The other rules' directives name rules this config does not load; `--quiet` leaves out the warning that they are ignored.
        linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
        plugins: { "repo-sandbox": repoSandbox },
        rules: { "repo-sandbox/journey-links": ["error", repositoryLayout()] },
    },
];
