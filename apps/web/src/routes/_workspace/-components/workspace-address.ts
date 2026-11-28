/** What a workspace's address holds: the open projects, in the order of their tabs, and the one shown. */
export type WorkspaceSearch = { readonly open?: string; readonly tab?: string };

/** The tabs of a workspace: the projects open and the active one, where undefined is the Projects tab. */
export type Workspace = { readonly open: readonly string[]; readonly active: string | undefined };

/**
 * A value of the address as text; an address name made of digits reads as a number, and any other kind is no text.
 * @param value what the address held
 * @returns the text, or undefined
 */
const textOf = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : undefined);

/**
 * Reads the address of a workspace: `open` lists the address names of the open projects, `tab` the one shown, and
 * neither means only the Projects tab.
 * @param search what the address holds
 * @returns the two texts that are there
 */
export function validateWorkspaceSearch(search: Record<string, unknown>): WorkspaceSearch {
    const open = textOf(search.open);
    const tab = textOf(search.tab);
    return {
        ...(open === undefined || open === "" ? {} : { open }),
        ...(tab === undefined || tab === "" ? {} : { tab }),
    };
}

/**
 * The tabs an address holds; the tab it shows is open even when `open` leaves it out, so a link to one project is a
 * workspace with that project's tab.
 * @param search what the address holds
 * @returns the open projects, once each, and the active one
 */
export function workspaceOf(search: Record<string, unknown>): Workspace {
    const { open, tab } = validateWorkspaceSearch(search);
    const listed = (open ?? "").split(",").filter((name) => name !== "");
    return { open: [...new Set(tab === undefined ? listed : [...listed, tab])], active: tab };
}

/**
 * The address of a workspace, with nothing in it when only the Projects tab shows.
 * @param workspace the tabs
 * @returns the address to put in a link or a navigation
 */
export const searchOf = ({ open, active }: Workspace): WorkspaceSearch => ({
    ...(open.length === 0 ? {} : { open: open.join(",") }),
    ...(active === undefined ? {} : { tab: active }),
});

/**
 * Opens a project: its tab is added when it is not there, and shown when asked.
 * @param workspace the tabs now
 * @param project the project's address name
 * @param show whether its tab comes forward
 * @returns the tabs after
 */
export const withOpened = (workspace: Workspace, project: string, show: boolean): Workspace => ({
    open: workspace.open.includes(project) ? workspace.open : [...workspace.open, project],
    active: show ? project : workspace.active,
});

/**
 * Opens a created project: its tab comes first, after the Projects tab, so the tabs already open each move one place
 * on, and it is shown.
 * @param workspace the tabs now
 * @param project the project's address name
 * @returns the tabs after
 */
export const withCreated = (workspace: Workspace, project: string): Workspace => ({
    open: [project, ...workspace.open.filter((name) => name !== project)],
    active: project,
});

/**
 * Closes a project's tab. When it was the one shown, the next open tab comes forward, else the one before it, else the
 * Projects tab.
 * @param workspace the tabs now
 * @param project the project's address name
 * @returns the tabs after
 */
export const withClosed = (workspace: Workspace, project: string): Workspace => {
    const index = workspace.open.indexOf(project);
    const open = workspace.open.filter((name) => name !== project);
    return workspace.active === project
        ? { open, active: open[index] ?? open[index - 1] }
        : { open, active: workspace.active };
};

/**
 * Closes a project's tab and shows the Projects tab, as after the project is deleted.
 * @param workspace the tabs now
 * @param project the project's address name
 * @returns the tabs after
 */
export const withDeleted = (workspace: Workspace, project: string): Workspace => ({
    open: workspace.open.filter((name) => name !== project),
    active: undefined,
});
