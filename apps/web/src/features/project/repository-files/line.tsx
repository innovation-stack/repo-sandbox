import { Button } from "@repo-sandbox/ui/components/button";
import { ChevronRight, Circle, CircleX, File, Folder, LoaderCircle } from "lucide-react";
import { memo, type CSSProperties } from "react";
import { m } from "@/lib/paraglide/messages.js";
import type { FolderEntryAnswer } from "../answers-by-name";
import { ExcludedMark, PartlyExcludedMark } from "./mark";
import type { Mark } from "./model";

/**
 * One line of the tree with its mark in front, in a column of its own: the mark is the control. An empty circle on an
 * included line turns into the red circle and cross when pointed at, one click excludes, and on an excluded line the
 * red mark includes it again; a folder with something excluded inside shows the red circle and minus. A line a folder covers shows the mark and the words that say so, and is not a control.
 * Names are shown as text, whatever they hold. A line is drawn again only when its own entry, mark, place or being the
 * active one changes, so a key press in a folder of 10,000 files draws two lines and not every line in view.
 * @param props the entry, its mark, its place in the drawn lines, whether the keyboard is on it, and what choosing it and
 * changing its exclusion do
 * @returns the line
 */
export const EntryLine = memo(function EntryLine({
    domId,
    path,
    name,
    kind,
    depth,
    position,
    siblings,
    open,
    loading,
    mark,
    coveredBy,
    active,
    onSelect,
    onToggle,
}: {
    readonly domId: string;
    readonly path: string;
    readonly name: string;
    readonly kind: FolderEntryAnswer["kind"];
    readonly depth: number;
    readonly position: number;
    readonly siblings: number;
    readonly open: boolean;
    /** Whether the folder is open and its level is still being read. */
    readonly loading: boolean;
    readonly mark: Mark;
    /** The name of the folder that covers the line, empty unless the line is covered. */
    readonly coveredBy: string;
    /** Whether the keyboard is on this line. */
    readonly active: boolean;
    /** Choosing the line: it becomes the active one and a folder opens or closes. */
    readonly onSelect: (path: string, kind: FolderEntryAnswer["kind"]) => void;
    /** Excluding or including a path as its mark says, which also makes it the active line. */
    readonly onToggle: (path: string, mark: Exclude<Mark, "covered">) => void;
}) {
    const indent = { "--indent": `${String((depth - 1) * 1.25)}rem` } as CSSProperties;
    return (
        // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events -- the tree handles the keys for every line
        <div
            id={domId}
            role="treeitem"
            aria-level={depth}
            aria-posinset={position}
            aria-setsize={siblings}
            aria-expanded={kind === "folder" ? open : undefined}
            aria-busy={loading || undefined}
            aria-selected={active}
            // The name and its words only, so the control inside is not read as part of the line's name.
            aria-labelledby={`${domId}-name ${domId}-words`}
            tabIndex={-1}
            data-active={active || undefined}
            onClick={() => {
                onSelect(path, kind);
            }}
            className="flex h-8 cursor-default items-center gap-spacing-xs rounded-control pe-spacing-md text-sm data-active:bg-muted"
        >
            {mark === "covered" ? (
                <span className="flex size-7 shrink-0 items-center justify-center">
                    <ExcludedMark />
                </span>
            ) : (
                <Button
                    size="icon-sm"
                    variant="ghost"
                    tabIndex={-1}
                    aria-pressed={mark === "excluded" ? true : mark === "partial" ? "mixed" : false}
                    aria-label={m.exclusions_exclude({ name })}
                    onClick={(event) => {
                        event.stopPropagation();
                        onToggle(path, mark);
                    }}
                >
                    {mark === "excluded" ? (
                        <ExcludedMark />
                    ) : mark === "partial" ? (
                        <PartlyExcludedMark />
                    ) : (
                        <>
                            <Circle aria-hidden="true" className="text-muted-foreground/50 group-hover/button:hidden" />
                            <CircleX
                                aria-hidden="true"
                                className="hidden text-destructive/60 group-hover/button:block"
                            />
                        </>
                    )}
                </Button>
            )}
            <div style={indent} className="flex min-w-0 flex-1 ps-(--indent) items-center gap-spacing-xs">
                {kind === "folder" ? (
                    loading ? (
                        <LoaderCircle
                            aria-hidden="true"
                            className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
                        />
                    ) : (
                        <ChevronRight
                            aria-hidden="true"
                            className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
                        />
                    )
                ) : (
                    <span aria-hidden="true" className="size-4 shrink-0" />
                )}
                {kind === "folder" ? (
                    <Folder aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                ) : (
                    <File aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                )}
                <span id={`${domId}-name`} className="truncate">
                    {name}
                </span>
                <span id={`${domId}-words`} className="sr-only">
                    , {kind === "folder" ? m.repository_files_kind_folder() : m.repository_files_kind_file()}
                    {mark === "excluded" ? `, ${m.exclusions_state_excluded()}` : null}
                    {mark === "partial" ? `, ${m.exclusions_state_partial()}` : null}
                    {mark === "covered" ? `, ${m.exclusions_state_covered({ folder: coveredBy })}` : null}
                </span>
                {mark === "covered" ? (
                    <span className="ms-auto shrink-0 ps-spacing-md text-xs text-muted-foreground">
                        {m.exclusions_covered_by({ folder: coveredBy })}
                    </span>
                ) : null}
            </div>
        </div>
    );
});
