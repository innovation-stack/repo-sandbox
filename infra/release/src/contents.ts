// What the Dockerfile says the image holds, and what the image holds beyond its base. Both lists are paths from the
// image's root, a folder's ending in /.

/**
 * The paths a Dockerfile names on its `# Holds` lines.
 * @param dockerfile the Dockerfile's text
 * @returns each path, as written
 */
export const heldPathsOf = (dockerfile: string) =>
    dockerfile
        .split("\n")
        .map((line) => /^# Holds (\/\S*)$/.exec(line.trim())?.[1])
        .filter((path) => path !== undefined);

/**
 * The image a Dockerfile builds on, from its `ARG BASE=` line.
 * @param dockerfile the Dockerfile's text
 * @returns the image's reference, or undefined when the Dockerfile names none
 */
export const baseImageOf = (dockerfile: string) => /^ARG BASE=(\S+)$/m.exec(dockerfile)?.[1];

/** A path as `tar` lists an exported filesystem, `opt/x/` or `./opt/x/`, made absolute: `/opt/x/`. */
const absolute = (entry: string) => `/${entry.replace(/^\.?\/+/, "")}`;

/**
 * The paths the image holds that its base does not, by comparing the listings of the two exported filesystems.
 * @param image every entry of the image's filesystem, as `tar -t` lists it
 * @param base every entry of the base image's filesystem, as `tar -t` lists it
 * @returns the entries the image adds, absolute
 */
export const addedPathsOf = (image: readonly string[], base: readonly string[]) => {
    const known = new Set(base.filter((entry) => entry.trim() !== "").map(absolute));
    return image
        .filter((entry) => entry.trim() !== "")
        .map(absolute)
        .filter((path) => path !== "/" && !known.has(path));
};

/**
 * The added paths no held path covers and no added package owns. A held path covers itself, everything beneath it when
 * it ends in /, and the folders above it, which the image must add to hold it.
 * @param added the paths the image adds to its base
 * @param held the Dockerfile's held paths
 * @param owned the paths the packages the image adds own, as their package manager lists them
 * @returns the paths that are not held, empty when the image holds only what the Dockerfile names
 */
export const unheldPaths = (added: readonly string[], held: readonly string[], owned: readonly string[] = []) => {
    const ownedPaths = new Set(owned.map((path) => path.replace(/\/$/, "")));
    return added.filter(
        (path) =>
            !ownedPaths.has(path.replace(/\/$/, "")) &&
            !held.some(
                (entry) =>
                    path === entry ||
                    (entry.endsWith("/") && path.startsWith(entry)) ||
                    (path.endsWith("/") && entry.startsWith(path)),
            ),
    );
};

/**
 * The packages a Dockerfile names on its `# Installs` lines.
 * @param dockerfile the Dockerfile's text
 * @returns each package's name, as written
 */
export const installedPackagesOf = (dockerfile: string) =>
    dockerfile.split("\n").flatMap((line) => /^# Installs (\S.*)$/.exec(line.trim())?.[1]?.split(/\s+/) ?? []);

/** A package the image has and its base does not, with the packages it needs. */
export type AddedPackage = { readonly name: string; readonly needs: readonly string[] };

/**
 * The packages a package manager's dependency field names: every alternative, without its version or architecture.
 * @param field a `Depends` or `Pre-Depends` field, such as `libc6 (>= 2.38), perl:any | perl-base`
 * @returns each package's name
 */
export const neededPackagesOf = (field: string) =>
    field
        .split(/[,|]/)
        .map((entry) => entry.trim().split(/[\s(:]/)[0] ?? "")
        .filter((name) => name !== "");

/**
 * The added packages the Dockerfile neither names nor needs through one it names, directly or through other added ones.
 * @param added the packages the image adds to its base
 * @param named the packages the Dockerfile names on its `# Installs` lines
 * @returns the packages nothing named accounts for, empty when the image installs only what the Dockerfile names
 */
export const unlistedPackages = (added: readonly AddedPackage[], named: readonly string[]) => {
    const byName = new Map(added.map((each) => [each.name, each]));
    const reached = new Set<string>();
    const waiting = named.filter((name) => byName.has(name));
    for (let name = waiting.pop(); name !== undefined; name = waiting.pop()) {
        if (!reached.has(name)) {
            reached.add(name);
            waiting.push(...(byName.get(name)?.needs ?? []).filter((need) => byName.has(need)));
        }
    }
    return added.filter((each) => !reached.has(each.name));
};
