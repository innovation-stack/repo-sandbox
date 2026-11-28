import { describe, expect, it } from "vitest";
import { applyChange, changesFor, foldersHolding, markOf as markIn } from "./model";

const set = (...paths: string[]) => new Set(paths);
const markOf = (excluded: ReadonlySet<string>, path: string) => markIn(excluded, foldersHolding(excluded), path);

describe("what is excluded", () => {
    it("marks a line a folder above it covers, however deep, and leaves the others alone", () => {
        const excluded = set("dist", "src/lib/money.ts");
        expect(markOf(excluded, "dist")).toBe("excluded");
        expect(markOf(excluded, "dist/assets/app.js")).toBe("covered");
        expect(markOf(excluded, "src/lib/money.ts")).toBe("excluded");
        expect(markOf(excluded, "src/lib")).toBe("partial");
        expect(markOf(excluded, "distant/app.js")).toBe("included");
    });

    it("drops what was excluded inside a folder when the folder is excluded, so including it again shows nothing inside", () => {
        const excluded = applyChange(set("src/lib/money.ts", "vendor"), { path: "src", excluded: true });
        expect([...excluded].toSorted()).toEqual(["src", "vendor"]);
        expect(markOf(applyChange(excluded, { path: "src", excluded: false }), "src/lib/money.ts")).toBe("included");
    });

    it("keeps nothing for a path inside an excluded folder, as the api does", () => {
        const excluded = set("src");
        expect(applyChange(excluded, { path: "src/index.ts", excluded: true })).toBe(excluded);
    });

    it("marks every folder above an excluded path as partly excluded, however deep, and no other", () => {
        const excluded = set("src/lib/money.ts", "dist");
        expect(markOf(excluded, "src")).toBe("partial");
        expect(markOf(excluded, "src/lib")).toBe("partial");
        expect(markOf(excluded, "src/lib/money.ts")).toBe("excluded");
        expect(markOf(excluded, "src/index.ts")).toBe("included");
        expect(markOf(excluded, "src/library")).toBe("included");
        expect(markOf(excluded, "dist")).toBe("excluded");
    });
});

describe("what a click on a line changes", () => {
    const names: Record<string, string[]> = { src: ["a.ts", "b.ts", "lib"], "src/lib": ["c.ts"], empty: [] };
    const namesIn = (folder: string) => names[folder];

    it("includes an excluded line, and excludes then includes a partly excluded folder so what is inside is cleared", () => {
        expect(changesFor(set("a.ts"), "excluded", "a.ts", namesIn)).toEqual([{ path: "a.ts", excluded: false }]);
        expect(changesFor(set("src/a.ts"), "partial", "src", namesIn)).toEqual([
            { path: "src", excluded: true },
            { path: "src", excluded: false },
        ]);
    });

    it("excludes the folder instead when the last included thing of a read folder is excluded, and the folder above it in turn", () => {
        expect(changesFor(set("src/a.ts", "src/lib"), "included", "src/b.ts", namesIn)).toEqual([
            { path: "src", excluded: true },
        ]);
        expect(changesFor(set("src/a.ts", "src/b.ts"), "included", "src/lib/c.ts", namesIn)).toEqual([
            { path: "src", excluded: true },
        ]);
    });

    it("excludes only the line when something in its folder stays included, its level is not read or it is the top level", () => {
        expect(changesFor(set("src/a.ts"), "included", "src/b.ts", namesIn)).toEqual([
            { path: "src/b.ts", excluded: true },
        ]);
        expect(changesFor(set(), "included", "other/x.ts", namesIn)).toEqual([{ path: "other/x.ts", excluded: true }]);
        expect(changesFor(set("a.ts"), "included", "b.ts", () => ["a.ts", "b.ts"])).toEqual([
            { path: "b.ts", excluded: true },
        ]);
    });
});
