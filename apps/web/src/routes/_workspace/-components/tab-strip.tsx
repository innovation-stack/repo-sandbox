import { Button } from "@repo-sandbox/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { useMatches, useNavigate, useSearch } from "@tanstack/react-router";
import { LayoutList, X } from "lucide-react";
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { followedOrganizationQuery } from "@/features/project/queries";
import type { AppRuntime } from "@/lib/api-client";
import { m } from "@/lib/paraglide/messages.js";
import { searchOf, withClosed, workspaceOf, type Workspace } from "./workspace-address";

/** The id every tab and panel of the workspace on the page is named from; a page holds one workspace. */
const workspaceBase = "workspace";

/** The route of the workspace, whose tabs the bar shows. */
const workspaceRoute = "/_workspace/$organization/";

/** One tab: the project it shows, or undefined for the Projects tab, and the name it carries. */
type TabEntry = { readonly project: string | undefined; readonly name: string };

/**
 * The id of a tab, which its panel names as its label.
 * @param project the project's address name, or undefined for the Projects tab
 * @returns the id
 */
export const tabIdOf = (project: string | undefined) =>
    `${workspaceBase}-tab-${project === undefined ? "list" : `p-${encodeURIComponent(project)}`}`;

/**
 * The id of a tab's panel, which the tab names as what it controls.
 * @param project the project's address name, or undefined for the Projects tab
 * @returns the id
 */
export const panelIdOf = (project: string | undefined) =>
    `${workspaceBase}-panel-${project === undefined ? "list" : `p-${encodeURIComponent(project)}`}`;

/**
 * The tabs of the workspace of the open organization, read from the address and the organization's projects. They show
 * only while the workspace itself is open and loaded, so a workspace that fails leaves the bar out and the header and
 * the navigation as they are. Selecting and closing a tab write the address.
 * @param props the app's runtime and the organization's address name
 * @returns the bar of tiles, or nothing
 * @user-journey work-on-several-projects
 */
export function WorkspaceTabs({
    runtime,
    organization,
}: {
    readonly runtime: AppRuntime;
    readonly organization: string;
}) {
    const workspace = workspaceOf(useSearch({ strict: false }));
    const navigate = useNavigate();
    const { data } = useQuery(followedOrganizationQuery(runtime, organization));
    const shown = useMatches().some((match) => match.routeId === workspaceRoute && match.status === "success");
    if (!shown) {
        return null;
    }
    const go = (next: Workspace) =>
        navigate({ to: "/$organization", params: { organization }, search: searchOf(next) });
    const nameOf = (project: string) => data?.projects.find((found) => found.addressName === project)?.name ?? project;
    return (
        <TabStrip
            tabs={[
                { project: undefined, name: m.projects_name() },
                ...workspace.open.map((project) => ({ project, name: nameOf(project) })),
            ]}
            active={workspace.active}
            onSelect={(project) => {
                void go({ ...workspace, active: project });
            }}
            onClose={(project) => {
                void go(withClosed(workspace, project));
            }}
        />
    );
}

/**
 * The tiles of the workspace: the Projects tile first, which has no close control, then a tile for each open project,
 * each with its own. The active tile is underlined in the accent and its name is heavier, not by colour alone. Only the active tile, and its close
 * control, is a stop of the Tab key; the arrows move between tiles and show the one they reach, Home and End go to the
 * first and the last, and Delete closes the tile that has focus. After a close, focus moves to the tile that comes
 * forward, so it is never lost. A tile appears with a short fade and its underline eases in; both are off for a person who asks for less motion, and closing is at once.
 * @param props the tiles, the active one, and what selecting and closing a tile do
 * @returns the tab list, with each close control beside it: the list holds only tabs, and each close is placed
 * against the end of its tile by order and a margin that takes no room, so a tile that wraps keeps its close
 */
function TabStrip({
    tabs,
    active,
    onSelect,
    onClose,
}: {
    readonly tabs: readonly TabEntry[];
    readonly active: string | undefined;
    readonly onSelect: (project: string | undefined) => void;
    readonly onClose: (project: string) => void;
}) {
    const listRef = useRef<HTMLDivElement>(null);
    const refocusRef = useRef(false);
    useEffect(() => {
        const shown = listRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
        if (refocusRef.current) {
            refocusRef.current = false;
            shown?.focus();
        }
        shown?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [active, tabs.length]);
    const close = (project: string) => {
        refocusRef.current = true;
        onClose(project);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        const all = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
        const here = all.indexOf(event.currentTarget);
        const target = {
            ArrowRight: all[(here + 1) % all.length],
            ArrowLeft: all[(here - 1 + all.length) % all.length],
            Home: all[0],
            End: all.at(-1),
        }[event.key];
        if (target !== undefined) {
            event.preventDefault();
            target.focus();
            onSelect(target.dataset.project);
        } else if (event.key === "Delete" && event.currentTarget.dataset.project !== undefined) {
            event.preventDefault();
            close(event.currentTarget.dataset.project);
        }
    };
    const onCloseKeyDown = (project: string) => (event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === "Delete") {
            event.preventDefault();
            close(project);
        }
    };
    return (
        <div className="-my-spacing-md flex min-w-0 flex-wrap items-stretch self-stretch">
            <div ref={listRef} role="tablist" aria-label={m.tabs_label()} className="contents">
                {tabs.map(({ project, name }, index) => {
                    const selected = project === active;
                    return (
                        <div
                            key={project === undefined ? "list" : `p-${project}`}
                            role="presentation"
                            style={{ "--tab-order": index * 2 } as CSSProperties}
                            className={`order-(--tab-order) flex min-h-12 max-w-48 items-center border-b-2 pl-spacing-md transition-colors duration-150 animate-in fade-in-0 motion-reduce:animate-none motion-reduce:transition-none ${
                                project === undefined
                                    ? "relative mr-spacing-md bg-muted/60 pr-spacing-md after:absolute after:top-1/4 after:-right-spacing-md after:h-1/2 after:w-px after:bg-border"
                                    : "pr-spacing-5xl"
                            } ${
                                selected
                                    ? "border-primary font-medium text-foreground"
                                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                            }`}
                        >
                            <button
                                type="button"
                                role="tab"
                                id={tabIdOf(project)}
                                aria-selected={selected}
                                aria-controls={panelIdOf(project)}
                                tabIndex={selected ? 0 : -1}
                                data-project={project}
                                onKeyDown={onKeyDown}
                                onClick={() => {
                                    onSelect(project);
                                }}
                                className="min-w-0 flex-1 truncate rounded-md py-spacing-xs text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                            >
                                {project === undefined ? (
                                    <LayoutList
                                        data-icon="inline-start"
                                        aria-hidden="true"
                                        className="mr-spacing-xs inline size-4 align-text-bottom"
                                    />
                                ) : null}
                                {name}
                            </button>
                        </div>
                    );
                })}
            </div>
            {tabs.map(({ project, name }, index) =>
                project === undefined ? null : (
                    <span
                        key={`close-${project}`}
                        style={{ "--tab-order": index * 2 + 1 } as CSSProperties}
                        className="relative z-10 order-(--tab-order) -ml-spacing-5xl mr-spacing-md flex items-center"
                    >
                        <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label={m.tab_close({ name })}
                            tabIndex={project === active ? 0 : -1}
                            onKeyDown={onCloseKeyDown(project)}
                            onClick={() => {
                                close(project);
                            }}
                        >
                            <X aria-hidden="true" />
                        </Button>
                    </span>
                ),
            )}
        </div>
    );
}
