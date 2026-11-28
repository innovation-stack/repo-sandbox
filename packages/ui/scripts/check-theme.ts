import { join } from "node:path";
import { contrastProblems, levelProblems, shapeProblems } from "./theme-checks";

// `tokens:check`: prints every contrast pair theme.css declares, light and dark, and fails, naming the fix, when one
// is under WCAG 2.2's minimum or can't be read, when two surface levels look alike, or when the theme's shape is
// broken (a colour outside light-dark(), a .dark block, a role with no pair or no utility).

const themePath = join(import.meta.dirname, "..", "src", "styles", "theme.css");
const theme = await Bun.file(themePath).text();
const { problems: contrast, checked } = contrastProblems(theme);
const { problems: levels, steps } = levelProblems(theme);
const problems = [...shapeProblems(theme), ...contrast, ...levels];

console.log("Contrast, light / dark (WCAG 2.2: 4.5:1 for text, 3:1 for UI parts):");
for (const pair of checked.filter(({ mode }) => mode === "light")) {
    const dark = checked.find(
        (each) => each.mode === "dark" && each.foreground === pair.foreground && each.background === pair.background,
    );
    console.log(
        `  ${pair.foreground} on ${pair.background} (${pair.kind}): ${pair.ratio.toFixed(2)} / ${(dark?.ratio ?? 0).toFixed(2)}`,
    );
}
console.log("Surface levels, light / dark (each over the one below):");
for (const step of steps.filter(({ mode }) => mode === "light")) {
    const dark = steps.find((each) => each.mode === "dark" && each.role === step.role);
    console.log(`  ${step.role} over ${step.below}: ${step.ratio.toFixed(2)} / ${(dark?.ratio ?? 0).toFixed(2)}`);
}
for (const problem of problems) {
    console.error(problem);
}
process.exitCode = problems.length === 0 ? 0 : 1;
