// eslint-disable-next-line boundaries/no-unknown-dependencies -- Vite's ?raw query is no path the resolver knows
import theme from "./theme.css?raw";

// theme.css read as text, so the Foundations pages and Storybook's viewports show what the file holds and can't
// drift from it.

/** A custom property theme.css declares, with the one-line comment before it, which gives its reason. */
type Token = { readonly name: string; readonly value: string; readonly reason?: string };

/**
 * Every custom property in theme.css, in order, each with the one-line comment just before it as its reason.
 * @returns the declarations
 */
const tokens = (): readonly Token[] => {
    const found: Token[] = [];
    let reason: string | undefined;
    for (const line of theme.split("\n").map((each) => each.trim())) {
        if (line.startsWith("/* ") && line.endsWith(" */")) {
            reason = line.slice("/* ".length, -" */".length).trim();
        } else if (line.startsWith("--") && line.includes(":")) {
            const name = line.slice(2, line.indexOf(":")).trim();
            const value = line.slice(line.indexOf(":") + 1, line.lastIndexOf(";")).trim();
            found.push({ name, value, ...(reason === undefined ? {} : { reason }) });
            reason = undefined;
        }
    }
    return found;
};

const all = tokens();

/**
 * The tokens whose name starts with a prefix, first declaration of each, in order.
 * @param prefix the name's start, such as `text-`
 * @returns the matching tokens
 */
const named = (prefix: string) =>
    all.filter(
        (token, at) => token.name.startsWith(prefix) && all.findIndex((each) => each.name === token.name) === at,
    );

/** The roles: every `light-dark()` property on :root, in the order theme.css declares them. */
export const roles = all.filter((token) => token.value.startsWith("light-dark("));

/** The type scale: each size, without its line height, tracking or weight. */
export const textSizes = named("text-").filter((token) => !token.name.includes("--"));

/** RepoSandbox's named spacing steps, compact, the default; cozy is the `data-density` block's. */
export const spacing = named("spacing-spacing-");

/** Every radius: shadcn's, which derive from `--radius`, and RepoSandbox's named ones. */
export const radii = named("radius-");

/** The three depths. */
export const elevations = named("shadow-elevation-");

/** RepoSandbox's breakpoints: each tier's name and the width it starts at, in pixels. */
export const breakpoints = named("breakpoint-").map((token) => ({
    tier: token.name.slice("breakpoint-".length),
    min: Number.parseInt(token.value, 10),
}));

/** The three durations of a movement, shortest first. */
export const durations = named("motion-duration-");

/** The two easings of a movement. */
export const easings = named("motion-ease-");
