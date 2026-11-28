import type { RepositoryAnswer } from "../answers-by-name";

/** How many repositories a page shows. */
const pageSize = 20;

/**
 * Names A to Z ignoring case, as the api lists them.
 * @param names full names in any order
 * @returns a new list in order
 */
export const sortedNames = (names: Iterable<string>): string[] =>
    [...names].sort((first, second) => first.localeCompare(second, "en", { sensitivity: "base" }));

/**
 * The repositories whose name contains what was typed, ignoring case.
 * @param repositories the repositories to narrow
 * @param search what the person typed
 * @returns the matching repositories, in their order
 */
export const matching = (repositories: readonly RepositoryAnswer[], search: string): readonly RepositoryAnswer[] => {
    const wanted = search.trim().toLowerCase();
    return wanted === ""
        ? repositories
        : repositories.filter(({ fullName }) => fullName.toLowerCase().includes(wanted));
};

/** One page of a list: its rows, which page it is of how many, and the place of its first and last row. */
export type Page<Row> = {
    readonly rows: readonly Row[];
    readonly current: number;
    readonly pages: number;
    readonly first: number;
    readonly last: number;
};

/**
 * Cuts a list into pages of {@link pageSize} and takes one.
 * @param items the whole list
 * @param wanted the page asked for, counted from 1; one past either end is the nearest page
 * @returns the page
 */
export const pageOf = <Row>(items: readonly Row[], wanted: number): Page<Row> => {
    const pages = Math.max(1, Math.ceil(items.length / pageSize));
    const current = Math.min(Math.max(wanted, 1), pages);
    const start = (current - 1) * pageSize;
    return {
        rows: items.slice(start, start + pageSize),
        current,
        pages,
        first: items.length === 0 ? 0 : start + 1,
        last: Math.min(start + pageSize, items.length),
    };
};

/**
 * The chosen names the installation no longer reaches.
 * @param ticked the chosen names
 * @param reached the repositories the installation reaches
 * @returns those chosen names no reached repository carries, A to Z
 */
export const unreachedAmong = (ticked: Iterable<string>, reached: readonly RepositoryAnswer[]): readonly string[] => {
    const known = new Set(reached.map(({ fullName }) => fullName));
    return sortedNames([...ticked].filter((name) => !known.has(name)));
};

/** What the person is in the middle of: whether they are choosing, what is ticked, and where they are in the list. */
export type Choice = {
    readonly editing: boolean;
    readonly ticked: ReadonlySet<string>;
    readonly search: string;
    readonly page: number;
};

/** What a person does while choosing. */
export type ChoiceAction =
    | { readonly type: "open"; readonly saved: readonly string[] }
    | { readonly type: "close" }
    | { readonly type: "toggle"; readonly name: string }
    | { readonly type: "search"; readonly text: string }
    | { readonly type: "go-to"; readonly page: number };

/** Not choosing, with nothing ticked. */
export const notChoosing: Choice = { editing: false, ticked: new Set(), search: "", page: 1 };

/**
 * The next choice after one thing a person did.
 * @param choice the choice now
 * @param action what the person did
 * @returns the choice after it; opening ticks what the project keeps, and a new search starts at the first page
 */
export const nextChoice = (choice: Choice, action: ChoiceAction): Choice => {
    switch (action.type) {
        case "open":
            return { editing: true, ticked: new Set(action.saved), search: "", page: 1 };
        case "close":
            return notChoosing;
        case "toggle": {
            const ticked = new Set(choice.ticked);
            if (!ticked.delete(action.name)) {
                ticked.add(action.name);
            }
            return { ...choice, ticked };
        }
        case "search":
            return { ...choice, search: action.text, page: 1 };
        case "go-to":
            return { ...choice, page: action.page };
    }
};
