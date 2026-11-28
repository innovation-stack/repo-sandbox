import { describe, expect, it } from "vitest";
import { applyTheme, isTheme, keepTheme, readTheme, themeStorageKey } from "./theme";

const storeOf = (value: string | null) => ({ getItem: () => value });
const blocked = {
    getItem: () => {
        throw new Error("blocked");
    },
    setItem: () => {
        throw new Error("blocked");
    },
};

describe("the kept theme", () => {
    it.each(["light", "dark", "system"] as const)("reads %s as it was kept", (theme) => {
        expect(readTheme(storeOf(theme))).toBe(theme);
    });

    it("reads dark when nothing is kept, a value the app did not write, or storage is blocked", () => {
        expect(readTheme(storeOf(null))).toBe("dark");
        expect(readTheme(storeOf("sepia"))).toBe("dark");
        expect(readTheme(blocked)).toBe("dark");
    });

    it("keeps a choice under the key the first-paint script reads, and survives blocked storage", () => {
        const kept = new Map<string, string>();
        keepTheme({ setItem: (key, value) => kept.set(key, value) }, "dark");
        expect(kept.get(themeStorageKey)).toBe("dark");
        expect(() => {
            keepTheme(blocked, "dark");
        }).not.toThrow();
    });

    it("tells a theme from anything else", () => {
        expect(["light", "dark", "system"].every(isTheme)).toBe(true);
        expect(isTheme("sepia")).toBe(false);
        expect(isTheme(null)).toBe(false);
    });
});

describe("applying a theme", () => {
    const rootOf = () => {
        const attributes = new Map<string, string>();
        return {
            attributes,
            setAttribute: (name: string, value: string) => attributes.set(name, value),
            removeAttribute: (name: string) => attributes.delete(name),
        };
    };

    it("sets data-theme for light and dark", () => {
        const root = rootOf();
        applyTheme(root, "dark");
        expect(root.attributes.get("data-theme")).toBe("dark");
        applyTheme(root, "light");
        expect(root.attributes.get("data-theme")).toBe("light");
    });

    it("removes data-theme for system, so the CSS follows the system", () => {
        const root = rootOf();
        applyTheme(root, "dark");
        applyTheme(root, "system");
        expect(root.attributes.has("data-theme")).toBe(false);
    });
});
