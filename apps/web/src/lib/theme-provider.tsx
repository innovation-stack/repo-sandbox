import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { applyTheme, keepTheme, readTheme, themeStorageKey, type Theme } from "./theme";

type ThemeContextValue = { readonly theme: Theme; readonly setTheme: (theme: Theme) => void };

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Holds the person's theme choice and applies it to the document. The first paint is right already: `index.html`
 * applies the kept choice before the app loads, so this starts from the same value.
 * @param props the app
 * @returns the app, with the choice available through `useTheme`
 */
export function ThemeProvider({ children }: { readonly children: ReactNode }) {
    const [theme, setTheme] = useState(() => readTheme(localStorage));
    const changeTheme = (next: Theme) => {
        setTheme(next);
        applyTheme(document.documentElement, next);
        keepTheme(localStorage, next);
    };
    // Another tab of the same browser changed the choice.
    useEffect(() => {
        const follow = (event: StorageEvent) => {
            if (event.key === themeStorageKey) {
                const next = readTheme(localStorage);
                setTheme(next);
                applyTheme(document.documentElement, next);
            }
        };
        window.addEventListener("storage", follow);
        return () => {
            window.removeEventListener("storage", follow);
        };
    }, []);
    return <ThemeContext value={{ theme, setTheme: changeTheme }}>{children}</ThemeContext>;
}

/**
 * The person's theme choice and how to change it.
 * @returns the choice and its setter
 */
export function useTheme() {
    const context = use(ThemeContext);
    if (context === null) {
        throw new Error("useTheme must be used within a ThemeProvider.");
    }
    return context;
}
