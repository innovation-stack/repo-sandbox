// What `tokens:check` proves about theme.css: every contrast pair it declares meets WCAG 2.2 in light and in dark,
// read from each role's `light-dark()` value, and each surface level is a visibly different shade from the one below. Plain TypeScript: theme.css is read as text, so the check needs no
// browser.

/** A pair theme.css declares, in a `contrast: <foreground> on <background>, <text|ui>` comment line. */
type Pair = { readonly foreground: string; readonly background: string; readonly kind: "text" | "ui" };

/** Which colour of a `light-dark()` pair. */
type Mode = "light" | "dark";

/** A pair's ratio in one theme; `NaN` when a role has no colour this check can read. */
type Checked = Pair & { readonly mode: Mode; readonly ratio: number };

/** WCAG 2.2's minimums: 1.4.3 for text, 1.4.11 for the parts of a control. */
const minimum = { text: 4.5, ui: 3 } as const;

/**
 * The least luminance ratio between one surface level and the next. WCAG sets none for surfaces, which carry no
 * meaning alone; this is the smallest step that still reads as a different shade on a calibrated screen.
 */
const minimumStep = 1.04;

/**
 * The stylesheet without its block comments, so prose never reads as a declaration.
 * @param css the stylesheet's source
 * @returns the source with every comment removed
 */
const withoutComments = (css: string) =>
    css
        .split("/*")
        .map((part, at) => (at === 0 ? part : (part.split("*/")[1] ?? "")))
        .join("");

/**
 * Every `--name: value` declaration, by name. A block's last declaration may have no semicolon, so a closing brace
 * ends one too; a later declaration replaces an earlier one, as the cascade would at :root.
 * @param css the stylesheet's source, comments removed
 * @returns each custom property's name, without `--`, to its value
 */
const declarations = (css: string): ReadonlyMap<string, string> =>
    new Map(
        css
            .replaceAll("}", ";")
            .split(";")
            .map((part) => part.split("{").at(-1)?.trim() ?? "")
            .filter((part) => part.startsWith("--") && part.includes(":"))
            .map((part): [string, string] => [
                part.slice(2, part.indexOf(":")).trim(),
                part.slice(part.indexOf(":") + 1).trim(),
            ]),
    );

/**
 * The contrast pairs theme.css declares in its comments.
 * @param css theme.css's source, comments kept
 * @returns each declared pair
 */
const pairs = (css: string): readonly Pair[] =>
    css
        .split("\n")
        .map((line) => line.split("contrast:")[1]?.trim() ?? "")
        .filter((line) => line.includes(" on "))
        .map((line) => {
            const [foreground = "", rest = ""] = line.split(" on ");
            const [background = "", kind = ""] = rest.split(",").map((part) => part.trim());
            return { foreground: foreground.trim(), background, kind: kind === "ui" ? "ui" : "text" };
        });

/**
 * Whether a value is a hex colour: `#` and 3, 4, 6 or 8 hex digits.
 * @param value the value to test
 * @returns true for a hex colour
 */
const isHex = (value: string) =>
    value.startsWith("#") &&
    [4, 5, 7, 9].includes(value.length) &&
    Array.from(value.slice(1).toLowerCase()).every((char) => "0123456789abcdef".includes(char));

/**
 * A role's colour in one theme: the matching half of `light-dark(<light>, <dark>)`, a plain hex for both, or what
 * the role another `var(--role)` names holds.
 * @param declared theme.css's custom properties
 * @param role the role, without `--`
 * @param mode which theme
 * @param hops how many `var()`s were followed to get here, so a loop ends
 * @returns the hex colour, or undefined when the role holds none this check can read
 */
const colourOf = (declared: ReadonlyMap<string, string>, role: string, mode: Mode, hops = 0): string | undefined => {
    const value = declared.get(role) ?? "";
    if (value.startsWith("light-dark(")) {
        const [light = "", dark = ""] = value
            .slice("light-dark(".length, -1)
            .split(",")
            .map((part) => part.trim());
        const chosen = mode === "light" ? light : dark;
        return isHex(chosen) ? chosen : undefined;
    }
    if (value.startsWith("var(--") && hops < 5) {
        return colourOf(declared, value.slice("var(--".length, -1), mode, hops + 1);
    }
    return isHex(value) ? value : undefined;
};

/**
 * A hex colour's channels from 0 to 1, with its alpha.
 * @param hex `#RGB`, `#RGBA`, `#RRGGBB` or `#RRGGBBAA`
 * @returns red, green, blue and alpha
 */
const channels = (hex: string) => {
    const digits = hex.slice(1);
    const pairsOf =
        digits.length <= 4
            ? Array.from(digits, (digit) => digit + digit)
            : [0, 2, 4, 6].map((at) => digits.slice(at, at + 2));
    const [r = 0, g = 0, b = 0, a = 255] = pairsOf
        .filter((pair) => pair !== "")
        .map((pair) => Number.parseInt(pair, 16));
    return { r: r / 255, g: g / 255, b: b / 255, a: a / 255 };
};

/**
 * A colour's relative luminance, as WCAG defines it.
 * @param colour red, green and blue from 0 to 1
 * @returns the luminance, from 0 (black) to 1 (white)
 */
const luminance = (colour: { readonly r: number; readonly g: number; readonly b: number }) => {
    const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear(colour.r) + 0.7152 * linear(colour.g) + 0.0722 * linear(colour.b);
};

/**
 * WCAG's contrast ratio between a colour and the opaque one beneath it; a translucent foreground is blended first.
 * @param foreground the hex colour on top
 * @param background the hex colour beneath, treated as opaque
 * @returns the ratio, from 1 to 21
 */
const contrast = (foreground: string, background: string) => {
    const back = channels(background);
    const front = channels(foreground);
    const blend = (top: number, under: number) => top * front.a + under * (1 - front.a);
    const top = luminance({ r: blend(front.r, back.r), g: blend(front.g, back.g), b: blend(front.b, back.b) });
    const under = luminance(back);
    return (Math.max(top, under) + 0.05) / (Math.min(top, under) + 0.05);
};

/** The colour functions, each a colour literal outside `light-dark()`. */
const colourFunctions = ["rgb(", "rgba(", "hsl(", "hsla(", "oklch(", "oklab(", "lab(", "lch(", "color(", "hwb("];

/**
 * Each top-level block of a stylesheet: its prelude (a selector or an at-rule) and its body.
 * @param css the stylesheet's source, comments removed
 * @returns the blocks, in order
 */
const topLevelBlocks = (css: string) => {
    const blocks: { prelude: string; body: string }[] = [];
    let depth = 0;
    let start = 0;
    let open = 0;
    Array.from(css).forEach((char, at) => {
        if (char === "{") {
            if (depth === 0) {
                open = at;
            }
            depth += 1;
        } else if (char === "}") {
            depth -= 1;
            if (depth === 0) {
                blocks.push({ prelude: css.slice(start, open).trim(), body: css.slice(open + 1, at) });
                start = at + 1;
            }
        } else if (char === ";" && depth === 0) {
            start = at + 1;
        }
    });
    return blocks;
};

/**
 * The text outside every `light-dark(…)`, where no colour literal may appear.
 * @param css the stylesheet's source, comments removed
 * @returns the source with each `light-dark(…)` cut out
 */
const outsideLightDark = (css: string) =>
    css
        .split("light-dark(")
        .map((part, at) => (at === 0 ? part : part.slice(part.indexOf(")") + 1)))
        .join("");

/**
 * Each colour literal in a text: a hex word, or a colour function.
 * @param text the text to read
 * @returns the literals, as written
 */
const colourLiterals = (text: string): readonly string[] => {
    const lower = text.toLowerCase();
    const hexes = lower
        .split("#")
        .slice(1)
        .map(
            (rest) =>
                `#${rest.slice(
                    0,
                    Math.max(
                        0,
                        Array.from(rest).findIndex((char) => !"0123456789abcdef".includes(char)),
                    ),
                )}`,
        )
        .filter((hex) => isHex(hex));
    const functions = colourFunctions
        .filter((start) => lower.includes(start))
        .filter((start, _, found) => !found.some((other) => other !== start && other.endsWith(start)));
    return [...hexes, ...functions];
};

/**
 * The names a `contrast exempt: <role>, <reason>` comment line exempts from needing a pair.
 * @param css theme.css's source, comments kept, since the exemptions are written as comments
 * @returns the exempt roles
 */
const exempt = (css: string) =>
    new Set(
        css
            .split("\n")
            .map((line) => line.split("contrast exempt:")[1]?.split(",")[0]?.trim() ?? "")
            .filter((role) => role !== ""),
    );

/**
 * Every problem in theme.css's shape, each with its fix: a colour literal outside `light-dark()`, a `.dark` block,
 * and a role with no pair, no exemption, or no `--color-` mapping.
 * @param theme the whole of theme.css, comments kept, since the pairs and exemptions are written as comments
 * @returns one message per broken rule, each naming its fix
 */
export const shapeProblems = (theme: string): readonly string[] => {
    const code = withoutComments(theme);
    const blocks = topLevelBlocks(code);
    const roles = blocks
        .filter((block) => !block.prelude.startsWith("@") && !block.prelude.includes("data-density"))
        .flatMap((block) => Array.from(declarations(block.body).keys()))
        .filter((role) => role !== "radius");
    const mapped = new Set(
        blocks
            .filter((block) => block.prelude === "@theme inline")
            .flatMap((block) => Array.from(declarations(block.body).entries()))
            .filter(([name]) => name.startsWith("color-"))
            .map(([, value]) => value.replace("var(--", "").replace(")", "")),
    );
    const paired = new Set([...pairs(theme).flatMap((pair) => [pair.foreground, pair.background]), ...exempt(theme)]);
    return [
        ...colourLiterals(outsideLightDark(code)).map(
            (literal) =>
                `theme.css holds ${literal} outside light-dark(). Fix: write each colour as light-dark(<light hex>, <dark hex>) on a role, with the RepoSandbox token it came from`,
        ),
        ...(code.includes(".dark")
            ? [
                  "theme.css has a .dark block, which shadcn's CLI writes. Fix: move each value into its role's light-dark() and delete the block; dark mode is color-scheme",
              ]
            : []),
        ...roles
            .filter((role) => !paired.has(role))
            .map(
                (role) =>
                    `--${role} is in no contrast pair. Fix: add a "contrast: <foreground> on <background>, <text|ui>" line for it, or a "contrast exempt: ${role}, <why>" line`,
            ),
        ...roles
            .filter((role) => !mapped.has(role))
            .map((role) => `--${role} has no utility. Fix: add --color-${role}: var(--${role}) to @theme inline`),
    ];
};

/**
 * Every declared pair's ratio in both themes, and each pair that fails or can't be read, with its fix.
 * @param theme theme.css's text
 * @returns the problems, and every pair checked in each theme
 */
export const contrastProblems = (theme: string) => {
    const declared = declarations(withoutComments(theme));
    const checked: readonly Checked[] = pairs(theme).flatMap((pair) =>
        (["light", "dark"] as const).map((mode) => {
            const front = colourOf(declared, pair.foreground, mode);
            const back = colourOf(declared, pair.background, mode);
            return {
                ...pair,
                mode,
                ratio: front === undefined || back === undefined ? Number.NaN : contrast(front, back),
            };
        }),
    );
    const problems = checked.flatMap((pair) => {
        if (Number.isNaN(pair.ratio)) {
            return [
                `${pair.foreground} on ${pair.background} has no colour to read in ${pair.mode}. Fix: give both roles a light-dark(<hex>, <hex>) value in theme.css`,
            ];
        }
        return pair.ratio < minimum[pair.kind]
            ? [
                  `${pair.foreground} on ${pair.background} is ${pair.ratio.toFixed(2)}:1 in ${pair.mode}, under ${String(minimum[pair.kind])}:1 for ${pair.kind}. Fix: change either role's value in theme.css, or record design's decision beside the pair`,
              ]
            : [];
    });
    return { problems, checked };
};

/**
 * The surface levels theme.css declares in a `surface levels: <page>, <card>, <raised>` comment line, from the page up.
 * @param css theme.css's source, comments kept
 * @returns the role names, or none when the line is missing
 */
const levels = (css: string): readonly string[] =>
    css
        .split("\n")
        .map((line) => line.split("surface levels:")[1])
        .find((rest) => rest !== undefined)
        ?.split(",")
        .map((role) => role.trim()) ?? [];

/**
 * Each surface level's step from the one below it in both themes, and each step too small to tell apart or unreadable.
 * @param theme theme.css's text
 * @returns the problems, and every step checked in each theme
 */
export const levelProblems = (theme: string) => {
    const declared = declarations(withoutComments(theme));
    const roles = levels(theme);
    const steps = (["light", "dark"] as const).flatMap((mode) =>
        roles.slice(1).map((role, at) => {
            const below = roles[at] ?? "";
            const lower = colourOf(declared, below, mode);
            const upper = colourOf(declared, role, mode);
            return {
                below,
                role,
                mode,
                ratio: lower === undefined || upper === undefined ? Number.NaN : contrast(upper, lower),
            };
        }),
    );
    const missing =
        roles.length < 3
            ? [
                  'theme.css declares fewer than three surface levels. Fix: add a "surface levels: <page>, <card>, <raised>" line',
              ]
            : [];
    const problems = steps.flatMap((step) => {
        if (Number.isNaN(step.ratio)) {
            return [
                `${step.role} over ${step.below} has no colour to read in ${step.mode}. Fix: give both roles a light-dark(<hex>, <hex>) value in theme.css`,
            ];
        }
        return step.ratio < minimumStep
            ? [
                  `${step.role} is ${step.ratio.toFixed(2)}:1 over ${step.below} in ${step.mode}, under ${String(minimumStep)}:1, so the two levels look alike. Fix: lighten ${step.role} or darken ${step.below} in theme.css`,
              ]
            : [];
    });
    return { problems: [...missing, ...problems], steps };
};
