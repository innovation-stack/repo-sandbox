import { Button } from "@repo-sandbox/ui/components/button";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { NoDataState } from "@repo-sandbox/ui/components/no-data-state";
import { Skeleton } from "@repo-sandbox/ui/components/skeleton";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";
import { memo, useCallback, useId, useMemo, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { AppRuntime } from "@/lib/api-client";
import { m } from "@/lib/paraglide/messages.js";
import type { FolderEntryAnswer } from "../answers-by-name";
import { exclusionsQuery, folderQuery } from "../queries";
import { FirstLevelLoading, LevelFailure } from "./failures";
import { EntryLine } from "./line";
import { coveringFolder, markOf, nameOf, type Mark } from "./model";
import { useExclusions } from "./use-exclusions";
import { useWindow } from "./window";

/** The height of a row, and of the error row, in pixels. */
const rowHeight = 32;
const failureHeight = 72;

/** The paths excluded while they are not read yet: none, as one value so Query's answer and this stay one identity. */
const noExclusions: ReadonlySet<string> = new Set();

/** What is known of one folder's level: still being read, read, or failed. */
type Level =
    | { readonly status: "loading" }
    | { readonly status: "ready"; readonly entries: readonly FolderEntryAnswer[] }
    | { readonly status: "failed"; readonly error: unknown };

/**
 * What is known of each level, from what the queries answered. A function of its own, never one made in each render, so
 * Query keeps the answer it gave while no level changed: the lines of the tree are then worked out when a level or an
 * open folder changes, and not again for each key press or scroll of a folder of 10,000 files.
 * @param results what each query answered, the first level first
 * @returns the level of each query
 */
const levelsOf = (
    results: readonly {
        readonly data: readonly FolderEntryAnswer[] | undefined;
        readonly isError: boolean;
        readonly error: unknown;
    }[],
): Level[] =>
    results.map((result): Level =>
        result.data !== undefined
            ? { status: "ready", entries: result.data }
            : result.isError
              ? { status: "failed", error: result.error }
              : { status: "loading" },
    );

/** One line of the flattened tree: an entry, or what stands for a level that is not read yet. */
type Row =
    | {
          readonly type: "entry";
          readonly id: string;
          readonly name: string;
          readonly kind: "file" | "folder";
          readonly depth: number;
          readonly position: number;
          readonly siblings: number;
          readonly open: boolean;
          readonly loading: boolean;
      }
    | { readonly type: "loading"; readonly id: string; readonly depth: number }
    | {
          readonly type: "failed";
          readonly id: string;
          readonly depth: number;
          readonly error: unknown;
          readonly path: string;
      };

/**
 * The tree as the lines a person sees, top to bottom: each open folder's level right under it, in place.
 * @param entries the first level
 * @param levels what is known of each opened folder, by path
 * @param open the paths of the folders that are open
 * @returns the lines
 */
function flatten(
    entries: readonly FolderEntryAnswer[],
    levels: ReadonlyMap<string, Level>,
    open: ReadonlySet<string>,
): Row[] {
    const rows: Row[] = [];
    const add = (level: readonly FolderEntryAnswer[], parent: string, depth: number) => {
        level.forEach((entry, index) => {
            const path = parent === "" ? entry.name : `${parent}/${entry.name}`;
            const isOpen = entry.kind === "folder" && open.has(path);
            const known = levels.get(path);
            rows.push({
                type: "entry",
                id: path,
                name: entry.name,
                kind: entry.kind,
                depth,
                position: index + 1,
                siblings: level.length,
                open: isOpen,
                loading: isOpen && (known === undefined || known.status === "loading"),
            });
            if (!isOpen || known === undefined) {
                return;
            }
            if (known.status === "loading") {
                rows.push({ type: "loading", id: `${path}#first`, depth: depth + 1 });
                rows.push({ type: "loading", id: `${path}#second`, depth: depth + 1 });
            } else if (known.status === "failed") {
                rows.push({ type: "failed", id: `${path}#failed`, depth: depth + 1, error: known.error, path });
            } else {
                add(known.entries, path, depth + 1);
            }
        });
    };
    add(entries, "", 1);
    return rows;
}

/**
 * The index of the next line a person can stop on, going down or up: the loading lines are only a shape.
 * @param rows the lines
 * @param from the line to start from
 * @param direction 1 for down, -1 for up
 * @returns the index, or `from` when there is none
 */
function stopFrom(rows: readonly Row[], from: number, direction: 1 | -1): number {
    for (let index = from + direction; index >= 0 && index < rows.length; index += direction) {
        if (rows[index]?.type !== "loading") {
            return index;
        }
    }
    return from;
}

/**
 * A line that stands for a level that is not read yet or one that failed. A line is drawn again only when its own row,
 * place or being the active one changes.
 * @param props the row, its place in the drawn lines, whether it is the one the keyboard is on, and what choosing it and
 * reading its level again do
 * @returns the line
 */
const StatusRow = memo(function StatusRow({
    row,
    domId,
    active,
    onSelect,
    onRetry,
}: {
    readonly row: Extract<Row, { readonly type: "loading" | "failed" }>;
    readonly domId: string;
    readonly active: boolean;
    readonly onSelect: (id: string) => void;
    readonly onRetry: (path: string) => void;
}) {
    const indent = { "--indent": `${String((row.depth - 1) * 1.25)}rem` } as CSSProperties;
    if (row.type === "loading") {
        return (
            <div
                id={domId}
                role="treeitem"
                aria-level={row.depth}
                aria-label={m.repository_files_loading_folder()}
                aria-busy="true"
                aria-selected="false"
                style={indent}
                className="flex h-8 ps-(--indent) items-center gap-spacing-md pe-spacing-md"
            >
                <div className="ms-spacing-xl flex items-center gap-spacing-md">
                    <Skeleton className="size-4" />
                    <Skeleton className="h-4 w-36" />
                </div>
            </div>
        );
    }
    return (
        // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events -- the tree handles the keys for every row
        <div
            id={domId}
            role="treeitem"
            aria-level={row.depth}
            aria-selected={active}
            tabIndex={-1}
            data-active={active || undefined}
            onClick={() => {
                onSelect(row.id);
            }}
            style={indent}
            className="flex h-18 ps-(--indent) items-center pe-spacing-md data-active:bg-muted"
        >
            <LevelFailure
                error={row.error}
                compact
                onRetry={() => {
                    onRetry(row.path);
                }}
            />
        </div>
    );
});

/**
 * The tree of one repository's default branch, like the one beside a GitHub pull request, filling the room its parent
 * gives it: folders open and close in place, one level is read when a folder opens, and only the lines in view are drawn,
 * so a folder of 10,000 files answers every click and key press at once. Each line's mark is worked out from the paths
 * excluded when it is drawn, so a folder excluded marks the thousands of lines inside it at once, opened or not. Arrow keys
 * move, Right opens a folder and Left closes it or goes to its parent, Enter opens or closes, a failed level is read again
 * with Enter or its button, and X does what a click on the line's mark does, except on a line a folder covers.
 * @param props the app's runtime, the project's names and the repository's full name
 * @returns the tree with, above it, the error and its retry when a change could not be saved; its first level loading, its no
 * data state, or the failure of the first level or of the exclusions in their place
 */
export function RepositoryTree({
    runtime,
    organization,
    project,
    repository,
}: {
    readonly runtime: AppRuntime;
    readonly organization: string;
    readonly project: string;
    readonly repository: string;
}) {
    const treeId = useId();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
    const [activeId, setActiveId] = useState("");
    const savedExclusions = useQuery(exclusionsQuery(runtime, organization, project, repository));
    const exclusions = useExclusions(runtime, organization, project, repository, savedExclusions.data ?? noExclusions);
    const { shown, holding, failed, change, choose } = exclusions;
    const paths = ["", ...open];
    const reads = useQueries({
        queries: paths.map((path) => folderQuery(runtime, organization, project, repository, path)),
        combine: levelsOf,
    });
    const retry = useCallback(
        (path: string) => {
            void queryClient.refetchQueries({
                queryKey: folderQuery(runtime, organization, project, repository, path).queryKey,
            });
        },
        [queryClient, runtime, organization, project, repository],
    );
    const toggle = useCallback((id: string) => {
        setOpen((before) => {
            const after = new Set(before);
            if (!after.delete(id)) {
                after.add(id);
            }
            return after;
        });
    }, []);
    const select = useCallback(
        (id: string, kind?: FolderEntryAnswer["kind"]) => {
            setActiveId(id);
            if (kind === "folder") {
                toggle(id);
            }
        },
        [toggle],
    );
    // The names inside a folder as its level was read: an open folder's level is in Query's cache, and no other is asked.
    const namesIn = useCallback(
        (folder: string) =>
            queryClient
                .getQueryData(folderQuery(runtime, organization, project, repository, folder).queryKey)
                ?.map((entry) => entry.name),
        [queryClient, runtime, organization, project, repository],
    );
    const toggleExclusion = useCallback(
        (path: string, mark: Exclude<Mark, "covered">) => {
            setActiveId(path);
            choose(path, mark, namesIn);
        },
        [choose, namesIn],
    );
    const firstLevel = reads[0];
    const rows = useMemo(() => {
        if (firstLevel?.status !== "ready") {
            return [];
        }
        const levels = new Map<string, Level>();
        ["", ...open].forEach((path, index) => {
            const read = reads[index];
            if (path !== "" && read !== undefined) {
                levels.set(path, read);
            }
        });
        return flatten(firstLevel.entries, levels, open);
    }, [firstLevel, reads, open]);
    const heights = useMemo(() => rows.map((row) => (row.type === "failed" ? failureHeight : rowHeight)), [rows]);
    const [region, view] = useWindow(heights);
    const indexOf = useMemo(() => new Map(rows.map((row, index) => [row.id, index])), [rows]);
    const found = indexOf.get(activeId);
    const current = found ?? stopFrom(rows, -1, 1);

    if (firstLevel === undefined || firstLevel.status === "loading" || savedExclusions.isPending) {
        return <FirstLevelLoading />;
    }
    if (firstLevel.status === "failed") {
        return (
            <LevelFailure
                error={firstLevel.error}
                compact={false}
                onRetry={() => {
                    retry("");
                }}
            />
        );
    }
    if (savedExclusions.isError && savedExclusions.data === undefined) {
        return (
            <LevelFailure
                error={savedExclusions.error}
                compact={false}
                onRetry={() => {
                    void savedExclusions.refetch();
                }}
            />
        );
    }
    if (rows.length === 0) {
        return <NoDataState title={m.repository_files_empty_title()} message={m.repository_files_empty_message()} />;
    }

    const move = (index: number) => {
        const target = rows[index];
        if (target !== undefined) {
            setActiveId(target.id);
            view.reveal(index);
        }
    };
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const row = rows[current];
        if (row === undefined) {
            return;
        }
        const handled = (action: () => void) => {
            event.preventDefault();
            action();
        };
        if (event.key.toLowerCase() === "x" && !event.ctrlKey && !event.metaKey && !event.altKey) {
            handled(() => {
                if (row.type !== "entry") {
                    return;
                }
                const mark = markOf(shown, holding, row.id);
                if (mark !== "covered") {
                    toggleExclusion(row.id, mark);
                }
            });
            return;
        }
        switch (event.key) {
            case "ArrowDown":
                handled(() => {
                    move(stopFrom(rows, current, 1));
                });
                break;
            case "ArrowUp":
                handled(() => {
                    move(stopFrom(rows, current, -1));
                });
                break;
            case "Home":
                handled(() => {
                    move(stopFrom(rows, -1, 1));
                });
                break;
            case "End":
                handled(() => {
                    move(stopFrom(rows, rows.length, -1));
                });
                break;
            case "ArrowRight":
                if (row.type === "entry" && row.kind === "folder") {
                    handled(() => {
                        if (!row.open) {
                            toggle(row.id);
                        } else {
                            move(stopFrom(rows, current, 1));
                        }
                    });
                }
                break;
            case "ArrowLeft":
                handled(() => {
                    if (row.type === "entry" && row.kind === "folder" && row.open) {
                        toggle(row.id);
                        return;
                    }
                    for (let index = current - 1; index >= 0; index -= 1) {
                        const above = rows[index];
                        if (above?.type === "entry" && above.depth < row.depth) {
                            move(index);
                            return;
                        }
                    }
                });
                break;
            case "Enter":
            case " ":
                handled(() => {
                    if (row.type === "entry" && row.kind === "folder") {
                        toggle(row.id);
                    } else if (row.type === "failed") {
                        retry(row.path);
                    }
                });
                break;
            default:
                break;
        }
    };
    const drawn = rows.slice(view.first, view.end);
    const activeIsDrawn = current >= view.first && current < view.end;
    return (
        <div className="flex h-full flex-col gap-spacing-lg">
            {failed === undefined ? null : (
                <ErrorState
                    compact
                    title={m.exclusions_save_failed_title()}
                    message={(failed.excluded ? m.exclusions_save_failed_exclude : m.exclusions_save_failed_include)({
                        name: nameOf(failed.path),
                    })}
                >
                    <Button
                        size="lg"
                        variant="outline"
                        onClick={() => {
                            change(failed);
                        }}
                    >
                        <RotateCw data-icon="inline-start" aria-hidden="true" />
                        {m.project_list_retry()}
                    </Button>
                </ErrorState>
            )}
            <div className="min-h-0 flex-1">
                <div
                    ref={region}
                    role="tree"
                    aria-label={m.repository_files_title({ repository })}
                    aria-activedescendant={activeIsDrawn ? `${treeId}-${String(current)}` : undefined}
                    tabIndex={0}
                    onKeyDown={onKeyDown}
                    onScroll={view.onScroll}
                    className="h-full overflow-y-auto rounded-control outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                    <div
                        style={
                            {
                                "--before": `${String(view.before)}px`,
                                "--after": `${String(view.after)}px`,
                            } as CSSProperties
                        }
                        className="pt-(--before) pb-(--after)"
                    >
                        {drawn.map((row, offset) => {
                            const index = view.first + offset;
                            const domId = `${treeId}-${String(index)}`;
                            if (row.type !== "entry") {
                                return (
                                    <StatusRow
                                        key={row.id}
                                        row={row}
                                        domId={domId}
                                        active={index === current}
                                        onRetry={retry}
                                        onSelect={select}
                                    />
                                );
                            }
                            const mark = markOf(shown, holding, row.id);
                            return (
                                <EntryLine
                                    key={row.id}
                                    domId={domId}
                                    path={row.id}
                                    name={row.name}
                                    kind={row.kind}
                                    depth={row.depth}
                                    position={row.position}
                                    siblings={row.siblings}
                                    open={row.open}
                                    loading={row.loading}
                                    mark={mark}
                                    coveredBy={mark === "covered" ? nameOf(coveringFolder(shown, row.id) ?? "") : ""}
                                    active={index === current}
                                    onSelect={select}
                                    onToggle={toggleExclusion}
                                />
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
