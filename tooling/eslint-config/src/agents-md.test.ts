import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { layers } from "./layers";

// A layer's AGENTS.md is short: the title, every heading and the Verify bullet count. The root keeps its Layers table
// and contract sections, so it is left out. An AGENTS.md or a doc says a
// fact once, and names only paths that exist: what a reader must maintain is what the code and the tools do not show.
// Why: the root AGENTS.md's Rules.

const limit = 10;
const root = join(import.meta.dirname, "..", "..", "..");

/**
 * The lines of a text that hold something.
 * @param text a file's text
 * @returns how many lines are not blank
 */
const nonBlankLines = (text: string) => text.split("\n").filter((line) => line.trim() !== "").length;

describe("the length of a layer's AGENTS.md", () => {
    it("counts every line that is not blank, headings included", () => {
        expect(nonBlankLines("# Title\n\n- one\n   \n## Verify\n- two\n")).toBe(4);
    });

    it("fails a file of eleven lines", () => {
        const eleven = Array.from({ length: limit + 1 }, (_, at) => `- line ${String(at)}`).join("\n");
        expect(nonBlankLines(eleven)).toBeGreaterThan(limit);
    });

    it.each(layers().filter((layer) => layer.path !== "."))(
        "$name has an AGENTS.md of at most 10 non-blank lines",
        (layer) => {
            const file = join(root, layer.path, "AGENTS.md");
            expect(existsSync(file), `${layer.name} has no AGENTS.md at ${layer.path}`).toBe(true);
            expect(nonBlankLines(readFileSync(file, "utf8"))).toBeLessThanOrEqual(limit);
        },
    );
});

/** Every file the repository holds, tracked or not yet committed, by its path from the root. */
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
})
    .split("\n")
    .filter((file) => file !== "" && existsSync(join(root, file)));

const directories = new Set(files.flatMap((file) => ancestors(file)));

/**
 * Every folder above a file.
 * @param file a path from the root
 * @returns its folders, nearest last
 */
function ancestors(file: string): string[] {
    const parent = dirname(file);
    return parent === "." ? [] : [...ancestors(parent), parent];
}

const docs = files.filter((file) => file.includes("docs/") && file.endsWith(".md") && !file.startsWith("plans/"));
const agents = files.filter((file) => file.endsWith("AGENTS.md") && !file.startsWith(".agents/"));
const textOf = (file: string) => readFileSync(join(root, file), "utf8");
const wordsOf = (text: string) =>
    text
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word !== "");

const run = 7;

/**
 * Every run of seven words in a text, as one string each.
 * @param text any text
 * @returns its runs
 */
const runsOf = (text: string) => {
    const words = wordsOf(text);
    return Array.from({ length: Math.max(0, words.length - run + 1) }, (_, at) => words.slice(at, at + run).join(" "));
};

describe("one home for each fact", () => {
    it("has no AGENTS.md bullet that a doc or another AGENTS.md already says", () => {
        const repeated = agents.flatMap((file) => {
            const elsewhere = [...docs, ...agents.filter((other) => other !== file)]
                .map((other) => wordsOf(textOf(other)).join(" "))
                .join(" | ");
            return textOf(file)
                .split("\n")
                .filter((line) => line.startsWith("- "))
                .filter((line) => runsOf(line).some((words) => elsewhere.includes(words)))
                .map((line) => `${file}: ${line.slice(0, 80)}`);
        });

        expect(repeated).toEqual([]);
    });

    it("names in a doc only paths that exist", () => {
        const dangling = docs.flatMap((doc) =>
            [...textOf(doc).matchAll(/`([^`\n]+)`/g)]
                .map((match) => match[1] ?? "")
                .filter(isPath)
                .filter((token) => !exists(token, doc))
                .map((token) => `${doc}: ${token}`),
        );

        expect(dangling).toEqual([]);
    });
});

/**
 * Whether a backticked text names a place in this repository, as opposed to a command, a URL, a package, a pattern or a
 * bare file name (a convention, or a file that is absent on purpose).
 * @param token the text between backticks
 * @returns true when it looks like a path from the repository
 */
function isPath(token: string) {
    const plain = !/[\s<>{}*$@:()]/.test(token) && !token.startsWith("/") && !token.startsWith("node_modules/");
    return plain && token.includes("/");
}

/**
 * Whether a path a doc names exists, from the root, the doc's folder or its layer's root.
 * @param token the path as written
 * @param doc the doc that names it
 * @returns true when a file or folder matches
 */
function exists(token: string, doc: string) {
    const path = token.endsWith("/") ? token.slice(0, -1) : token;
    const layer = doc.includes("/docs/") ? doc.slice(0, doc.indexOf("/docs/")) : ".";
    const known = (candidate: string) => files.includes(candidate) || directories.has(candidate);
    return (
        known(path) ||
        known(join(layer, path)) ||
        known(join(dirname(doc), path)) ||
        files.some((file) => file.endsWith(`/${path}`)) ||
        [...directories].some((directory) => directory.endsWith(`/${path}`))
    );
}
