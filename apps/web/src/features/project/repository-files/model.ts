/**
 * How a line stands: not excluded, excluded itself, excluded because a folder above it is, or a folder that is not
 * excluded but holds something that is.
 */
export type Mark = "included" | "partial" | "excluded" | "covered";

/** One change a person makes: exclude a path, or include it again. */
export type Change = { readonly path: string; readonly excluded: boolean };

/**
 * The nearest folder above a path that is excluded.
 * @param excluded the paths excluded, each a file or a folder
 * @param path a path from the repository's root
 * @returns the folder's path, or undefined when no folder above the path is excluded
 */
export function coveringFolder(excluded: ReadonlySet<string>, path: string): string | undefined {
    let slash = path.lastIndexOf("/");
    while (slash > 0) {
        const parent = path.slice(0, slash);
        if (excluded.has(parent)) {
            return parent;
        }
        slash = path.lastIndexOf("/", slash - 1);
    }
    return undefined;
}

/**
 * Every folder that holds an excluded path, at any depth, worked out once per change of the excluded paths so that each
 * line answers with one lookup. The paths are kept minimal, so no excluded path sits inside another.
 * @param excluded the paths excluded
 * @returns the paths of the folders above an excluded path
 */
export function foldersHolding(excluded: ReadonlySet<string>): ReadonlySet<string> {
    const holding = new Set<string>();
    for (const path of excluded) {
        let slash = path.lastIndexOf("/");
        while (slash > 0) {
            const parent = path.slice(0, slash);
            if (holding.has(parent)) {
                break;
            }
            holding.add(parent);
            slash = path.lastIndexOf("/", slash - 1);
        }
    }
    return holding;
}

/**
 * How one path stands, without reading anything under it: a folder covers everything below it, opened or not.
 * @param excluded the paths excluded
 * @param holding the folders that hold an excluded path, from `foldersHolding` of the same paths
 * @param path a path from the repository's root
 * @returns excluded, covered by a folder above it, partly excluded, or included
 */
export function markOf(excluded: ReadonlySet<string>, holding: ReadonlySet<string>, path: string): Mark {
    if (excluded.has(path)) {
        return "excluded";
    }
    if (coveringFolder(excluded, path) !== undefined) {
        return "covered";
    }
    return holding.has(path) ? "partial" : "included";
}

/**
 * The folder to exclude when a person excludes a path: the path itself, or the folder it is in when that leaves nothing
 * in the folder included, and so on up. Only a folder whose level was read counts, so nothing is excluded for what the
 * person did not see, and the repository itself is never one.
 * @param excluded the paths excluded
 * @param path the path the person excludes
 * @param namesIn the names directly inside a folder, or undefined when its level is not read
 * @returns the outermost path to exclude
 */
function outermostWhole(
    excluded: ReadonlySet<string>,
    path: string,
    namesIn: (folder: string) => readonly string[] | undefined,
): string {
    let target = path;
    let after = applyChange(excluded, { path, excluded: true });
    for (let slash = target.lastIndexOf("/"); slash > 0; slash = target.lastIndexOf("/")) {
        const folder = target.slice(0, slash);
        const names = namesIn(folder);
        if (names === undefined || names.length === 0 || !names.every((name) => after.has(`${folder}/${name}`))) {
            return target;
        }
        after = applyChange(after, { path: folder, excluded: true });
        target = folder;
    }
    return target;
}

/**
 * What a click or the X key on a line changes: an excluded line is included; a partly excluded folder has everything
 * inside it included, which is excluding it and including it again, so what is inside is not lost by one click on a
 * mark that has just shown it; an included line is excluded, and its folder with it when nothing is left included in it.
 * @param excluded the paths excluded
 * @param mark how the line stands, never covered, since a covered line is not a control
 * @param path the line's path
 * @param namesIn the names directly inside a folder, or undefined when its level is not read
 * @returns the changes to make, in order
 */
export function changesFor(
    excluded: ReadonlySet<string>,
    mark: Exclude<Mark, "covered">,
    path: string,
    namesIn: (folder: string) => readonly string[] | undefined,
): Change[] {
    switch (mark) {
        case "excluded":
            return [{ path, excluded: false }];
        case "partial":
            return [
                { path, excluded: true },
                { path, excluded: false },
            ];
        case "included":
            return [{ path: outermostWhole(excluded, path, namesIn), excluded: true }];
    }
}

/**
 * The paths excluded once one change is made, as the api keeps them: excluding a path drops whatever was excluded below
 * it, since the path covers it, and keeps nothing for a path a folder above it covers; including removes the path.
 * @param excluded the paths excluded
 * @param change the path and whether it is excluded or included
 * @returns the new set
 */
export function applyChange(excluded: ReadonlySet<string>, { path, excluded: exclude }: Change): ReadonlySet<string> {
    if (!exclude) {
        if (!excluded.has(path)) {
            return excluded;
        }
        const next = new Set(excluded);
        next.delete(path);
        return next;
    }
    if (coveringFolder(excluded, path) !== undefined) {
        return excluded;
    }
    const inside = `${path}/`;
    const next = new Set(excluded);
    for (const other of excluded) {
        if (other.startsWith(inside)) {
            next.delete(other);
        }
    }
    next.add(path);
    return next;
}

/**
 * The last part of a path.
 * @param path a path from the repository's root
 * @returns the name of the file or folder
 */
export function nameOf(path: string): string {
    return path.slice(path.lastIndexOf("/") + 1);
}
