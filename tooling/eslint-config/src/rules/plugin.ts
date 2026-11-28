import type { TSESLint } from "@typescript-eslint/utils";
import { checksAccessibility } from "./checks-accessibility";
import { hasDefinition } from "./has-definition";
import { hasUserJourney } from "./has-user-journey";
import { journeyLinks } from "./journey-links";
import { noPlanningIdentifiers } from "./no-planning-identifiers";
import { themeSizes } from "./theme-sizes";

/**
 * RepoSandbox's own lint rules, as one plugin: rules a layer's AGENTS.md would otherwise ask review to check. Typed with
 * typescript-eslint's plugin shape, which its rule helper produces and ESLint 10's own type rejects.
 */
export const repoSandbox: TSESLint.FlatConfig.Plugin = {
    rules: {
        "theme-sizes": themeSizes,
        "checks-accessibility": checksAccessibility,
        "has-definition": hasDefinition,
        "has-user-journey": hasUserJourney,
        "journey-links": journeyLinks,
        "no-planning-identifiers": noPlanningIdentifiers,
    },
};
