import { Badge } from "@repo-sandbox/ui/components/badge";
import { Button } from "@repo-sandbox/ui/components/button";
import { DetailsSection } from "@repo-sandbox/ui/components/details";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@repo-sandbox/ui/components/item";
import { NoDataState } from "@repo-sandbox/ui/components/no-data-state";
import { Skeleton } from "@repo-sandbox/ui/components/skeleton";
import { useEffect, useRef, type Ref } from "react";
import { ChevronRight, CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import { m } from "@/lib/paraglide/messages.js";
import { Choose } from "./repository-choice/choose";
import { failureOf } from "./repository-choice/failure";
import { unreachedAmong } from "./repository-choice/state";
import type { Reading, Step } from "./repository-choice/use-repository-choice";

const loadingRows = ["first", "second", "third", "fourth", "fifth"] as const;

/**
 * The rows' shape while the repositories load.
 * @returns the placeholder, announced as a status
 */
function RepositoriesLoading() {
    return (
        <div role="status" className="flex flex-col gap-spacing-md">
            <span className="sr-only">{m.repositories_loading()}</span>
            {loadingRows.map((row) => (
                <div key={row} aria-hidden="true" className="flex items-center justify-between gap-spacing-md">
                    <Skeleton className="h-5 w-48" />
                    <Skeleton className="h-6 w-16" />
                </div>
            ))}
        </div>
    );
}

/**
 * The repositories the project chose, A to Z, each a row that opens its files, with how many are chosen and the way to
 * change the choice. One GitHub no longer reaches says so and opens nothing, and a repository the project has not chosen
 * is not here, so none of its files can be opened. The rows sit in a region of their own height that scrolls, and the
 * region takes the keyboard's focus so its rows can be scrolled with the arrow keys.
 * @param props what the step read, what changing the choice does and what choosing a repository does
 * @returns the count with the way to change the choice, and the list
 */
function Chosen({
    reading,
    onChange,
    onOpen,
    changeRef,
}: {
    readonly changeRef: Ref<HTMLButtonElement>;
    readonly reading: Extract<Reading, { status: "ready" }>;
    readonly onChange: () => void;
    readonly onOpen: (fullName: string) => void;
}) {
    const unreached = new Set(unreachedAmong(reading.saved, reading.repositories));
    const branches = new Map(reading.repositories.map(({ fullName, defaultBranch }) => [fullName, defaultBranch]));
    return (
        <div className="flex flex-col gap-spacing-md">
            <div className="flex items-center justify-between gap-spacing-md">
                <p role="status" className="text-sm text-muted-foreground">
                    {m.repositories_chosen_count({ count: reading.saved.length })}
                </p>
                <Button ref={changeRef} size="lg" variant="outline" onClick={onChange}>
                    {m.repositories_change()}
                </Button>
            </div>
            <div
                role="region"
                aria-label={m.repositories_chosen_list()}
                // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- a scrolling region takes focus so the keyboard can scroll it
                tabIndex={0}
                className="max-h-96 overflow-y-auto rounded-control outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
                <ItemGroup role="list" aria-label={m.repositories_chosen_list()}>
                    {reading.saved.map((name) =>
                        unreached.has(name) ? (
                            <div role="listitem" key={name}>
                                <Item size="xs" variant="outline">
                                    <ItemContent>
                                        <ItemTitle>{name}</ItemTitle>
                                    </ItemContent>
                                    <ItemActions>
                                        <CircleAlert aria-hidden="true" className="size-4 text-destructive" />
                                        <span className="text-xs text-muted-foreground">
                                            {m.repositories_chosen_not_reached()}
                                        </span>
                                    </ItemActions>
                                </Item>
                            </div>
                        ) : (
                            <div role="listitem" key={name}>
                                <Item
                                    size="xs"
                                    variant="outline"
                                    render={
                                        <button
                                            type="button"
                                            aria-haspopup="dialog"
                                            aria-label={m.repositories_open_files({ name })}
                                            onClick={() => {
                                                onOpen(name);
                                            }}
                                        />
                                    }
                                >
                                    <ItemContent>
                                        <ItemTitle>{name}</ItemTitle>
                                    </ItemContent>
                                    <ItemActions>
                                        <Badge variant="secondary">
                                            <span className="sr-only">{m.repositories_branch_label()}: </span>
                                            {branches.get(name)}
                                        </Badge>
                                        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                                    </ItemActions>
                                </Item>
                            </div>
                        ),
                    )}
                </ItemGroup>
            </div>
        </div>
    );
}

/**
 * The Repositories section of a connected project's tab: what the project chose, or, while the person is choosing, the
 * choice in place of that list; loading, nothing chosen with the way to choose, GitHub reaching nothing, and the error
 * from GitHub with Try again. Refresh is at the end of the heading and reads what GitHub reaches again. A failed refresh
 * leaves the list as it was, with the error above it.
 * @param props the step, and what choosing a repository does to open its files
 * @returns the section
 * @user-journey see-the-repositories-the-installation-reaches
 */
export function RepositoriesSection({
    step,
    onOpen,
}: {
    readonly step: Step;
    readonly onOpen: (fullName: string) => void;
}) {
    const { reading, choice } = step;
    // The form replaces the button that opened it, so closing it by Save or Cancel returns focus to that button.
    const openerRef = useRef<HTMLButtonElement>(null);
    const wasEditingRef = useRef(false);
    useEffect(() => {
        if (wasEditingRef.current && !choice.editing) {
            openerRef.current?.focus();
        }
        wasEditingRef.current = choice.editing;
    }, [choice.editing]);
    const refreshing = reading.status === "ready" && reading.refreshing;
    const retry = (
        <Button size="lg" variant="outline" onClick={step.retry}>
            <RotateCw data-icon="inline-start" aria-hidden="true" />
            {m.project_list_retry()}
        </Button>
    );
    const refresh = (
        <Button
            size="lg"
            variant="outline"
            disabled={reading.status === "loading" || refreshing || step.saving}
            onClick={step.refresh}
        >
            {refreshing ? (
                <LoaderCircle
                    data-icon="inline-start"
                    aria-hidden="true"
                    className="animate-spin motion-reduce:animate-none"
                />
            ) : (
                <RotateCw data-icon="inline-start" aria-hidden="true" />
            )}
            {refreshing ? m.repositories_refreshing() : m.repositories_refresh()}
        </Button>
    );
    const nothingToShow = reading.status === "ready" && reading.repositories.length === 0 && reading.saved.length === 0;
    // A read that failed is an error even when the list before it was empty: the no data state is for a list that was read.
    const failure =
        reading.status === "failed"
            ? failureOf(reading.error)
            : reading.status === "ready" && nothingToShow && reading.refreshFailure !== undefined
              ? failureOf(reading.refreshFailure)
              : undefined;
    return (
        <DetailsSection title={m.repositories_title()} action={refresh}>
            {reading.status === "loading" ? <RepositoriesLoading /> : null}
            {failure === undefined ? null : (
                <ErrorState title={failure.title} message={failure.message}>
                    {retry}
                </ErrorState>
            )}
            {reading.status === "ready" && nothingToShow && failure === undefined ? (
                <NoDataState title={m.repositories_empty_title()} message={m.repositories_empty_message()} />
            ) : null}
            {reading.status === "ready" && !nothingToShow && reading.refreshFailure !== undefined ? (
                <ErrorState
                    compact
                    title={failureOf(reading.refreshFailure).title}
                    message={`${failureOf(reading.refreshFailure).message} ${m.repositories_stale_note()}`}
                >
                    {retry}
                </ErrorState>
            ) : null}
            {reading.status === "ready" && !nothingToShow && choice.editing ? (
                <Choose step={step} reading={reading} />
            ) : null}
            {reading.status === "ready" && !nothingToShow && !choice.editing && reading.saved.length === 0 ? (
                <NoDataState title={m.repositories_none_chosen_title()} message={m.repositories_none_chosen_message()}>
                    <Button ref={openerRef} size="lg" onClick={step.open}>
                        {m.repositories_choose()}
                    </Button>
                </NoDataState>
            ) : null}
            {reading.status === "ready" && !choice.editing && reading.saved.length > 0 ? (
                <Chosen reading={reading} onChange={step.open} onOpen={onOpen} changeRef={openerRef} />
            ) : null}
        </DetailsSection>
    );
}
