import { base } from "@repo-sandbox/eslint-config/base";
import { withStylesheets } from "@repo-sandbox/eslint-config/css";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { playwrightFor } from "@repo-sandbox/eslint-config/playwright";
import { react } from "@repo-sandbox/eslint-config/react";
import { shadcnLint } from "@repo-sandbox/eslint-config/shadcn";
import { webSlices } from "@repo-sandbox/eslint-config/slices";
import { journeys } from "@repo-sandbox/eslint-config/vocabulary";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { web } from "@repo-sandbox/eslint-config/web";
import { globalIgnores } from "eslint/config";

// web's row lists http-server so a story that changes only the server re-runs the journeys; it starts the server and
// never imports it. A file matched by two blocks gets the last one's patterns, so each block lists the seams it keeps.
const kept = [seams.server, seams.domainBehind];

export default withStylesheets(
    base(import.meta.dirname),
    // Paraglide writes `src/lib/paraglide`; `bun run paraglide:generate` is its only editor, as `routes:generate` is
    // routeTree.gen.ts's. Its config file sits outside the tsconfig, which the typed rules need.
    globalIgnores(["src/lib/paraglide/**", "project.inlang/**"]),
    importBans({ layer: "web", effect: true, patterns: kept }),
    importBans({ layer: "web", effect: true, files: ["src/**"], patterns: [...kept, seams.tests] }),
    importBans({ layer: "web", effect: true, files: ["**/*.test.ts", "**/*.test.tsx"], patterns: kept }),
    importBans({ layer: "web", effect: true, files: ["__tests__/**"], patterns: [...kept, seams.source] }),
    react,
    shadcnLint,
    web,
    webSlices(import.meta.dirname),
    vitest,
    journeys,
    playwrightFor({ dir: "__tests__/journeys", checksAccessibility: true }),
);
