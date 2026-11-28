/** What a person chose: one of RepoSandbox's two themes, or whatever their system asks for. */
export type Theme = "light" | "dark" | "system";

/** The themes in the order the switch offers them. */
const themes: readonly Theme[] = ["light", "dark", "system"];

/** Where the choice is kept in the browser. `index.html` reads the same key before the first paint. */
export const themeStorageKey = "repo_sandbox.theme";

/**
 * Tells whether a value is a theme this app wrote.
 * @param value anything read back from storage or a menu
 * @returns true for light, dark and system
 */
export const isTheme = (value: unknown): value is Theme => themes.some((theme) => theme === value);

/**
 * Reads the kept choice. A browser that blocks its storage, or holds a value this app did not write, keeps none, and
 * the default, dark, then applies.
 * @param storage where the choice is kept
 * @returns the kept theme, or dark
 */
export const readTheme = (storage: Pick<Storage, "getItem">): Theme => {
    try {
        const kept = storage.getItem(themeStorageKey);
        return isTheme(kept) ? kept : "dark";
    } catch {
        return "dark";
    }
};

/**
 * Keeps the choice for the next visit. A browser that blocks its storage keeps it for this visit only.
 * @param storage where to keep it
 * @param theme what the person chose
 */
export const keepTheme = (storage: Pick<Storage, "setItem">, theme: Theme) => {
    try {
        storage.setItem(themeStorageKey, theme);
    } catch {
        // The choice holds for this visit only.
    }
};

/**
 * Sets RepoSandbox's switch on the document: `data-theme` for light and dark, and no attribute for system, which the CSS
 * follows live, so a change in the person's system shows without a reload.
 * @param root the document's root element
 * @param theme what the person chose
 */
export const applyTheme = (root: Pick<Element, "setAttribute" | "removeAttribute">, theme: Theme) => {
    if (theme === "system") {
        root.removeAttribute("data-theme");
    } else {
        root.setAttribute("data-theme", theme);
    }
};
