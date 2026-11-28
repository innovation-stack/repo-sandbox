import { elevations, radii, roles, spacing, textSizes } from "../styles/theme-source";

// The foundations as theme.css holds them: each sample is painted by its own variable, so it follows the toolbar's
// theme and density, and each name is the one a class uses. Colour, shape and depth show both themes at once, each in
// a panel that sets its own theme, so a designer compares them without touching the toolbar.

/** Words to show a typeface with: the glossary's, as a screen would use them. */
const sample = "Run status: Waiting for a person";

/** The two themes, dark first because it is the default look. */
const themes = [
    { theme: "dark", title: "Dark" },
    { theme: "light", title: "Light" },
] as const;

/** The rule for each way a colour role is used, shown under the colour roles. */
const colourRules = [
    "Three surface levels: the page, a card on the page, and a raised layer above a card. A layer sits one level above what it opens from, never two.",
    "Muted, secondary and accent are steps beside a level, not levels: a quiet fill, a quiet button, and hover or selection.",
    "One accent hue marks the main action and the focus ring, and is never a status or a link; links and the open navigation entry take the foreground, and only destructive has a colour of its own besides.",
    "Hover is a step off the control's own level: the accent role, or the control's own colour a step lighter or darker.",
    "The navigation takes the page's level and is set off by its border.",
    "Text on a surface takes that surface's foreground; secondary text takes the muted foreground, which holds its contrast on every level.",
];

/** The rule for each way shape and depth are used, shown under them. */
const shapeRules = [
    "Three corner roles: a control is 6px, a surface 10px so a control inside it nests evenly, an overlay 14px; a fully round shape is for a control that is a circle.",
    "Depth is a lighter surface level first and a shadow second: in dark a shadow barely shows, so a level is never told apart by its shadow alone.",
    "Elevation one is a card at rest, two is a layer that opens from a control, three is a window over the whole page.",
];

/** The rule of each type size; a size with none listed is a display size. */
const sizeRules: Readonly<Record<string, string>> = {
    "text-xs": "Counts, hints and column headings in a dense row. Medium weight, and never smaller.",
    "text-sm": "Row text and body text of a dense screen: lists, tables and forms.",
    "text-base":
        "Reading text of a long page, and inputs on a narrow window, where anything smaller makes a phone zoom.",
    "text-lg": "A section's heading.",
    "text-xl": "The heading of a part inside a page.",
    "text-2xl": "A page's heading.",
};

/** What a numbers column follows, since the shipped Mulish files have no tabular-figures feature. */
const numberRule =
    "Every digit is one width in Mulish, so a column lines up without a tabular-figures setting, which the shipped files do not have. Right-align a column of numbers and give it one size and one weight.";

/** Rows to show a dense list with, each with a count. */
const rows = [
    { name: "Billing", status: "Waiting", count: "1,204" },
    { name: "Checkout", status: "Running", count: "88" },
    { name: "Catalogue", status: "Done", count: "9,017" },
    { name: "Returns", status: "Waiting", count: "311" },
    { name: "Gift cards", status: "Done", count: "7" },
];

/**
 * A token's name beside its sample.
 * @param props what to label
 * @param props.name its custom property, without `--`
 * @returns the name, in code type
 */
export function TokenName({ name }: { readonly name: string }) {
    return <code className="font-mono text-sm text-muted-foreground">--{name}</code>;
}

/**
 * A page's heading and what it shows.
 * @param props its heading and content
 * @param props.title which foundation, such as "Colours"
 * @param props.children the samples, each beside its token
 * @returns an article with the heading above the samples
 */
export function Page({ title, children }: { readonly title: string; readonly children: React.ReactNode }) {
    return (
        <article className="flex flex-col gap-spacing-xl bg-background p-spacing-md text-foreground">
            <h1 className="text-3xl font-bold">{title}</h1>
            {children}
        </article>
    );
}

/**
 * A part of a page, with its heading.
 * @param props its heading and content
 * @param props.title what the part shows
 * @param props.children the part's content
 * @returns a block with a second-level heading
 */
export function Part({ title, children }: { readonly title: string; readonly children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-spacing-md">
            <h2 className="text-xl font-semibold">{title}</h2>
            {children}
        </div>
    );
}

/**
 * A panel that sets its own theme, whatever the toolbar says, so both themes sit side by side.
 * @param props its theme and content
 * @param props.theme which theme the panel paints
 * @param props.title the theme's name
 * @param props.children what to show in that theme
 * @returns a panel at the page level of its theme
 */
function ThemePanel({
    theme,
    title,
    children,
}: {
    readonly theme: "dark" | "light";
    readonly title: string;
    readonly children: React.ReactNode;
}) {
    return (
        <div
            data-theme={theme}
            className="flex flex-col gap-spacing-md rounded-overlay border border-border bg-background p-spacing-md text-foreground"
        >
            <h3 className="text-lg font-semibold">{title}</h3>
            {children}
        </div>
    );
}

/**
 * A list of rules for using a foundation.
 * @param props the rules
 * @param props.rules one sentence each
 * @returns the rules as a list
 */
function Rules({ rules }: { readonly rules: readonly string[] }) {
    return (
        <ul className="flex max-w-3xl list-disc flex-col gap-spacing-2xs pl-spacing-xl text-sm">
            {rules.map((rule) => (
                <li key={rule}>{rule}</li>
            ))}
        </ul>
    );
}

/**
 * Every colour role and the three surface levels, in the dark and the light theme, with the rules for using them.
 * @returns the colours page
 */
export function Colours() {
    return (
        <Page title="Colours">
            <Part title="Surface levels">
                <div className="grid grid-cols-1 gap-spacing-md md:grid-cols-2">
                    {themes.map(({ theme, title }) => (
                        <ThemePanel key={theme} theme={theme} title={title}>
                            <div className="rounded-surface bg-card p-spacing-md text-card-foreground">
                                <p className="text-sm">Card, on the page</p>
                                <div
                                    className="mt-spacing-md rounded-surface bg-popover p-spacing-md text-popover-foreground"
                                    style={{ boxShadow: "var(--shadow-elevation-2)" }}
                                >
                                    <p className="text-sm">Raised layer, above the card</p>
                                </div>
                            </div>
                            <p className="text-sm text-muted-foreground">Page</p>
                        </ThemePanel>
                    ))}
                </div>
            </Part>
            <Part title="Colour roles">
                <div className="grid grid-cols-1 gap-spacing-md xl:grid-cols-2">
                    {themes.map(({ theme, title }) => (
                        <ThemePanel key={theme} theme={theme} title={title}>
                            <ul className="flex flex-col gap-spacing-xs">
                                {roles.map((role) => (
                                    <li key={role.name} className="flex items-center gap-spacing-xs">
                                        <span
                                            aria-hidden="true"
                                            className="size-8 shrink-0 rounded-surface border border-border"
                                            style={{ background: `var(--${role.name})` }}
                                        />
                                        <span className="flex flex-col">
                                            <TokenName name={role.name} />
                                            {role.reason === undefined ? null : (
                                                <span className="text-xs text-muted-foreground">{role.reason}</span>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </ThemePanel>
                    ))}
                </div>
            </Part>
            <Part title="Rules for use">
                <Rules rules={colourRules} />
            </Part>
        </Page>
    );
}

/** A table heading takes the weight of the list's size, not the browser's bold. */
const inheritWeight = { fontWeight: "inherit" } as const;

/**
 * A dense list with a column of counts, set at one size so a designer judges that size.
 * @param props which size
 * @param props.size the type token, such as `text-xs`
 * @returns a table whose type follows the size's own line height, tracking and weight
 */
function DenseList({ size }: { readonly size: string }) {
    return (
        <table
            className="w-full max-w-xl border-collapse text-left"
            style={{
                fontSize: `var(--${size})`,
                lineHeight: `var(--${size}--line-height)`,
                letterSpacing: `var(--${size}--letter-spacing, normal)`,
                fontWeight: `var(--${size}--font-weight, normal)`,
            }}
        >
            <caption className="pb-spacing-2xs text-left text-muted-foreground">
                A dense list at <code className="font-mono">{size}</code>
            </caption>
            <thead>
                <tr className="border-b border-border text-muted-foreground">
                    <th scope="col" className="py-spacing-3xs pr-spacing-md" style={inheritWeight}>
                        Part
                    </th>
                    <th scope="col" className="py-spacing-3xs pr-spacing-md" style={inheritWeight}>
                        Status
                    </th>
                    <th scope="col" className="py-spacing-3xs text-right" style={inheritWeight}>
                        Findings
                    </th>
                </tr>
            </thead>
            <tbody>
                {rows.map((row) => (
                    <tr key={row.name} className="border-b border-border">
                        <th scope="row" className="py-spacing-3xs pr-spacing-md" style={inheritWeight}>
                            {row.name}
                        </th>
                        <td className="py-spacing-3xs pr-spacing-md">{row.status}</td>
                        <td className="py-spacing-3xs text-right">{row.count}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/**
 * The type scale with the rule for each size, then a dense list and a column of numbers at the two smallest sizes.
 * @returns the typography page
 */
export function Typography() {
    return (
        <Page title="Typography">
            <Part title="Scale">
                <ul className="flex flex-col gap-spacing-md">
                    {textSizes.map((size) => (
                        <li key={size.name} className="flex flex-col gap-spacing-3xs">
                            <TokenName name={size.name} />
                            <span
                                style={{
                                    fontSize: `var(--${size.name})`,
                                    lineHeight: `var(--${size.name}--line-height)`,
                                    letterSpacing: `var(--${size.name}--letter-spacing, normal)`,
                                    fontWeight: `var(--${size.name}--font-weight, normal)`,
                                }}
                            >
                                {sample} ({size.value})
                            </span>
                            <span className="text-sm text-muted-foreground">
                                {sizeRules[size.name] ?? "Display: one to a page, where a page opens with a statement."}
                            </span>
                        </li>
                    ))}
                </ul>
            </Part>
            <Part title="Dense lists and numbers">
                <DenseList size="text-sm" />
                <DenseList size="text-xs" />
                <div className="flex flex-col gap-spacing-3xs">
                    <p className="text-sm">Digits of equal width stack exactly, at the smallest size:</p>
                    <p className="w-24 text-right text-xs">1111111</p>
                    <p className="w-24 text-right text-xs">8888888</p>
                    <p className="max-w-xl text-sm text-muted-foreground">{numberRule}</p>
                </div>
            </Part>
        </Page>
    );
}

/** A button as the foundations pages draw one, so the pages reach styles only. */
export const buttonClass =
    "w-fit rounded-surface border border-input bg-background px-spacing-md py-spacing-2xs text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground";

/**
 * Sample content spaced only by RepoSandbox's named steps, so the toolbar's density changes it and nothing else.
 * @returns a card with a heading, a list and a control
 */
function DensitySample() {
    return (
        <section className="flex max-w-xl flex-col gap-spacing-lg rounded-surface border border-border bg-card p-spacing-lg text-card-foreground">
            <h3 className="text-lg font-semibold">Parts of the shop system</h3>
            <ul className="flex flex-col">
                {rows.map((row) => (
                    <li
                        key={row.name}
                        className="flex items-center justify-between gap-spacing-md border-b border-border py-spacing-xs text-sm"
                    >
                        <span>{row.name}</span>
                        <span className="text-muted-foreground">{row.status}</span>
                    </li>
                ))}
            </ul>
            <div className="flex gap-spacing-xs">
                <button type="button" className={buttonClass}>
                    Approve
                </button>
                <button type="button" className={buttonClass}>
                    Ask a question
                </button>
            </div>
        </section>
    );
}

/**
 * RepoSandbox's named spacing steps and the same sample content, both following the toolbar's density.
 * @returns the spacing and density page
 */
export function Spacing() {
    return (
        <Page title="Spacing and density">
            <Part title="The same content in either density">
                <p className="max-w-3xl text-sm text-muted-foreground">
                    Compact is the default. Switch Density in the toolbar: the sample below and the steps under it
                    change together.
                </p>
                <DensitySample />
            </Part>
            <Part title="Steps">
                <ul className="flex flex-col gap-spacing-xs">
                    {spacing.map((step) => (
                        <li key={step.name} className="flex items-center gap-spacing-md">
                            <span className="w-56 shrink-0">
                                <TokenName name={step.name} />
                            </span>
                            <span
                                aria-hidden="true"
                                className="h-4 bg-primary"
                                style={{ width: `var(--${step.name})` }}
                            />
                        </li>
                    ))}
                </ul>
            </Part>
        </Page>
    );
}

/**
 * Every corner radius, and the three depths on their surface levels in the dark and the light theme, with the rules.
 * @returns the shape and depth page
 */
export function ShapeAndDepth() {
    const levels = [
        { elevation: elevations[0], surface: "bg-card text-card-foreground", label: "Card at rest" },
        { elevation: elevations[1], surface: "bg-popover text-popover-foreground", label: "Layer from a control" },
        { elevation: elevations[2], surface: "bg-popover text-popover-foreground", label: "Window over the page" },
    ];
    return (
        <Page title="Shape and depth">
            <Part title="Shape">
                <ul className="flex flex-wrap gap-spacing-xl">
                    {radii.map((radius) => (
                        <li key={radius.name} className="flex flex-col items-center gap-spacing-xs">
                            <span
                                aria-hidden="true"
                                className="size-20 border-2 border-primary bg-muted"
                                style={{ borderRadius: `var(--${radius.name})` }}
                            />
                            <TokenName name={radius.name} />
                        </li>
                    ))}
                </ul>
            </Part>
            <Part title="Depth">
                <div className="grid grid-cols-1 gap-spacing-md xl:grid-cols-2">
                    {themes.map(({ theme, title }) => (
                        <ThemePanel key={theme} theme={theme} title={title}>
                            <ul className="flex flex-wrap gap-spacing-xl p-spacing-md">
                                {levels.map(({ elevation, surface, label }) =>
                                    elevation === undefined ? null : (
                                        <li
                                            key={elevation.name}
                                            className={`flex size-36 flex-col items-center justify-center gap-spacing-3xs rounded-overlay text-center ${surface}`}
                                            style={{ boxShadow: `var(--${elevation.name})` }}
                                        >
                                            <code className="font-mono text-sm">
                                                {elevation.name.slice("shadow-".length)}
                                            </code>
                                            <span className="text-xs">{label}</span>
                                        </li>
                                    ),
                                )}
                            </ul>
                        </ThemePanel>
                    ))}
                </div>
            </Part>
            <Part title="Rules for use">
                <Rules rules={shapeRules} />
            </Part>
        </Page>
    );
}
