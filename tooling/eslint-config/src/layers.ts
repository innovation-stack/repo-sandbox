import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The root AGENTS.md's Layers table, read once for lint, so the table is the one source of
// every boundary between layers. Why: the root AGENTS.md's Rules.

/** The repository root, three folders above this file. */
const root = join(import.meta.dirname, "..", "..", "..");

/** A row of the root AGENTS.md's Layers table. */
export type Layer = {
    readonly name: string;
    readonly path: string;
    readonly kind: "code" | "test";
    /** The layers it may reach; a cell's note in brackets, such as "(types only)", is left out. */
    readonly dependsOn: readonly string[];
};

/**
 * The sections of a markdown file, keyed by `## ` heading, in order.
 * @param text the markdown
 * @returns each heading with its lines
 */
export const sections = (text: string): readonly { readonly heading: string; readonly lines: readonly string[] }[] => {
    const found: { heading: string; lines: string[] }[] = [];
    for (const line of text.split("\n")) {
        const current = found.at(-1);
        if (line.startsWith("## ")) {
            found.push({ heading: line.slice(3).trim(), lines: [] });
        } else if (current !== undefined) {
            current.lines.push(line);
        }
    }
    return found;
};

/**
 * The cells of one markdown table row.
 * @param row one `| … |` line of a markdown table
 * @returns its trimmed cells
 */
const cells = (row: string) =>
    row
        .trim()
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim());

/**
 * A cell without its bracketed notes, which may hold commas of their own: `db (main.ts only)`.
 * @param cell a Depends-on cell
 * @returns the layer names, comma-separated
 */
const withoutNotes = (cell: string) =>
    cell
        .split("(")
        .map((part, at) => (at === 0 ? part : (part.split(")")[1] ?? "")))
        .join("");

/**
 * The root AGENTS.md's Layers table.
 * @returns every layer
 */
export const layers = (): readonly Layer[] => {
    const text = readFileSync(join(root, "AGENTS.md"), "utf8");
    const table = sections(text).find((section) => section.heading === "Layers");
    const rows = (table?.lines ?? []).filter((line) => line.startsWith("|")).slice(2);
    return rows.map((row) => {
        const [name = "", path = "", kind = "", dependsOn = ""] = cells(row);
        return {
            name,
            path,
            kind: kind === "test" ? "test" : "code",
            dependsOn:
                dependsOn === "-"
                    ? []
                    : withoutNotes(dependsOn)
                          .split(",")
                          .map((each) => each.trim()),
        };
    });
};

/**
 * The names of the workspace packages a layer holds: the package at its path, or each one a folder beneath it.
 * @param layer a row of the Layers table
 * @returns its packages' names
 */
const packagesOf = (layer: Layer): readonly string[] => {
    const nameAt = (folder: string) =>
        existsSync(join(root, folder, "package.json"))
            ? [(JSON.parse(readFileSync(join(root, folder, "package.json"), "utf8")) as { name: string }).name]
            : [];
    if (layer.path === ".") {
        return [];
    }
    if (!existsSync(join(root, layer.path))) {
        throw new Error(
            `${layer.name}'s path ${layer.path} doesn't exist: fix its row in the root AGENTS.md's Layers table.`,
        );
    }
    const own = nameAt(layer.path);
    return own.length > 0
        ? own
        : readdirSync(join(root, layer.path), { withFileTypes: true })
              .filter((entry) => entry.isDirectory() && entry.name !== "node_modules")
              .flatMap((entry) => nameAt(join(layer.path, entry.name)));
};

/** Each layer's bans, built once per lint run: a layer's config calls `importBans` several times. */
const banned = new Map<string, readonly { readonly name: string; readonly message: string }[]>();

/**
 * Every workspace package a layer's row doesn't let it import: those of each layer not in its "Depends on", except
 * tooling, which is dev-time and open to all.
 * @param name the layer's name, as its row in the Layers table writes it
 * @returns each banned package with the message that names the row to change
 */
export const undeclaredPackages = (name: string): readonly { readonly name: string; readonly message: string }[] => {
    const cached = banned.get(name);
    if (cached !== undefined) {
        return cached;
    }
    const all = layers();
    const from = all.find((layer) => layer.name === name);
    if (from === undefined) {
        throw new Error(
            `"${name}" is not a row of the root AGENTS.md's Layers table; pass the layer's name as its row writes it.`,
        );
    }
    const found = all
        .filter((layer) => layer.name !== from.name && layer.name !== "tooling" && !from.dependsOn.includes(layer.name))
        .flatMap((layer) =>
            packagesOf(layer).map((pkg) => ({
                name: pkg,
                message: `${from.name} doesn't depend on ${layer.name}: add ${layer.name} to ${from.name}'s "Depends on" in the root AGENTS.md's Layers table, or don't import ${pkg}.`,
            })),
        );
    banned.set(name, found);
    return found;
};
