import { Badge } from "@repo-sandbox/ui/components/badge";
import { Button } from "@repo-sandbox/ui/components/button";
import { Checkbox } from "@repo-sandbox/ui/components/checkbox";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { Field } from "@repo-sandbox/ui/components/field";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@repo-sandbox/ui/components/item";
import { NoDataState } from "@repo-sandbox/ui/components/no-data-state";
import { ChevronLeft, ChevronRight, CircleAlert, LoaderCircle } from "lucide-react";
import { useEffect, useRef } from "react";
import { m } from "@/lib/paraglide/messages.js";
import type { RepositoryAnswer } from "../answers-by-name";
import { saveFailureOf } from "./failure";
import { matching, pageOf, sortedNames, unreachedAmong } from "./state";
import type { Reading, Step } from "./use-repository-choice";

/**
 * One repository as a row with a tick: pressing anywhere on the row chooses or unchooses it, and the tick is what a
 * screen reader reads, with the name and the default branch. A row has no way to open files, since only a chosen
 * repository's files can be.
 * @param props the repository, whether it is chosen and what ticking does
 * @returns the row
 */
function ChoiceRow({
    repository,
    ticked,
    onToggle,
}: {
    readonly repository: RepositoryAnswer;
    readonly ticked: boolean;
    readonly onToggle: (name: string) => void;
}) {
    return (
        <div role="listitem">
            <Item
                size="xs"
                variant="outline"
                // eslint-disable-next-line jsx-a11y-x/label-has-associated-control -- the label wraps the tick, which it names with the row's text
                render={<label />}
            >
                <Checkbox
                    checked={ticked}
                    onCheckedChange={() => {
                        onToggle(repository.fullName);
                    }}
                />
                <ItemContent>
                    <ItemTitle>{repository.fullName}</ItemTitle>
                </ItemContent>
                <ItemActions>
                    <Badge variant="secondary">
                        <span className="sr-only">{m.repositories_branch_label()}: </span>
                        {repository.defaultBranch}
                    </Badge>
                </ItemActions>
            </Item>
        </div>
    );
}

/**
 * The repositories the project chose that GitHub no longer reaches, each still ticked so the person can untick it: a
 * save that holds one is refused. They sit above the pages, so they are found whatever page or search is shown.
 * @param props the names, and what ticking does
 * @returns the group, or nothing when none is left
 */
function Unreached({
    names,
    onToggle,
}: {
    readonly names: readonly string[];
    readonly onToggle: (name: string) => void;
}) {
    if (names.length === 0) {
        return null;
    }
    return (
        <div className="flex flex-col gap-spacing-md">
            <p className="flex items-center gap-spacing-xs text-sm font-medium">
                <CircleAlert aria-hidden="true" className="size-4 text-destructive" />
                {m.repositories_unreached_group()}
            </p>
            <ItemGroup role="list" aria-label={m.repositories_unreached_group()}>
                {names.map((name) => (
                    <div role="listitem" key={name}>
                        <Item
                            size="xs"
                            variant="outline"
                            // eslint-disable-next-line jsx-a11y-x/label-has-associated-control -- the label wraps the tick, which it names with the row's text
                            render={<label />}
                        >
                            <Checkbox
                                checked
                                onCheckedChange={() => {
                                    onToggle(name);
                                }}
                            />
                            <ItemContent>
                                <ItemTitle>{name}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <span className="text-xs text-muted-foreground">{m.repositories_unreached_note()}</span>
                            </ItemActions>
                        </Item>
                    </div>
                ))}
            </ItemGroup>
        </div>
    );
}

/**
 * Where the choice is made: a search by name, the count of what is chosen, the repositories 20 at a time each with a
 * tick, the pages, and Save then Cancel. The ticks belong to the step, not to a page, so they stay while the person
 * searches or moves between pages; the count is read aloud each time it changes. A save that failed says so above the
 * list, with the ticks as they were.
 * @param props the step, and what it read
 * @returns the form
 */
export function Choose({
    step,
    reading,
}: {
    readonly step: Step;
    readonly reading: Extract<Reading, { status: "ready" }>;
}) {
    const { choice } = step;
    const found = matching(reading.repositories, choice.search);
    const page = pageOf(found, choice.page);
    const unreached = unreachedAmong(choice.ticked, reading.repositories);
    const failure = step.failure === undefined ? undefined : saveFailureOf(step.failure);
    const searchRef = useRef<HTMLInputElement>(null);
    // The choice replaces the button that opened it, so focus goes to the search, where the choice begins.
    useEffect(() => {
        searchRef.current?.focus();
    }, []);
    return (
        <div className="flex flex-col gap-spacing-lg">
            <p className="max-w-prose text-sm text-muted-foreground">{m.repositories_choice_intro()}</p>
            <Field
                ref={searchRef}
                type="search"
                label={m.repositories_search_label()}
                value={choice.search}
                onChange={(event) => {
                    step.search(event.target.value);
                }}
            />
            <div className="flex flex-wrap items-center justify-between gap-spacing-md text-sm">
                <p role="status" className="font-medium">
                    {m.repositories_chosen_count({ count: choice.ticked.size })}
                </p>
                <p role="status" className="text-muted-foreground">
                    {m.repositories_range({ first: page.first, last: page.last, total: found.length })}
                </p>
            </div>
            {failure === undefined ? null : <ErrorState compact title={failure.title} message={failure.message} />}
            <Unreached names={unreached} onToggle={step.toggle} />
            {reading.repositories.length === 0 ? (
                <NoDataState compact title={m.repositories_empty_title()} message={m.repositories_empty_message()} />
            ) : page.rows.length === 0 ? (
                <NoDataState
                    compact
                    title={m.repositories_no_match_title()}
                    message={m.repositories_no_match_message({ search: choice.search.trim() })}
                >
                    <Button
                        variant="outline"
                        size="lg"
                        onClick={() => {
                            step.search("");
                        }}
                    >
                        {m.repositories_search_clear()}
                    </Button>
                </NoDataState>
            ) : (
                <ItemGroup role="list" aria-label={m.repositories_available_list()}>
                    {page.rows.map((repository) => (
                        <ChoiceRow
                            key={repository.fullName}
                            repository={repository}
                            ticked={choice.ticked.has(repository.fullName)}
                            onToggle={step.toggle}
                        />
                    ))}
                </ItemGroup>
            )}
            <nav aria-label={m.repositories_pager_label()} className="flex items-center justify-between gap-spacing-md">
                <Button
                    variant="outline"
                    size="lg"
                    disabled={page.current <= 1}
                    focusableWhenDisabled
                    onClick={() => {
                        step.goTo(page.current - 1);
                    }}
                >
                    <ChevronLeft data-icon="inline-start" aria-hidden="true" />
                    {m.repositories_previous()}
                </Button>
                <span className="text-sm text-muted-foreground">
                    {m.repositories_page({ current: page.current, pages: page.pages })}
                </span>
                <Button
                    variant="outline"
                    size="lg"
                    disabled={page.current >= page.pages}
                    focusableWhenDisabled
                    onClick={() => {
                        step.goTo(page.current + 1);
                    }}
                >
                    {m.repositories_next()}
                    <ChevronRight data-icon="inline-end" aria-hidden="true" />
                </Button>
            </nav>
            {step.losing.length > 0 ? (
                <p role="status" className="text-sm text-muted-foreground">
                    {step.losing.length === 1
                        ? m.repositories_removes_exclusions_one({ name: step.losing[0] ?? "" })
                        : m.repositories_removes_exclusions_many({ names: sortedNames(step.losing).join(", ") })}
                </p>
            ) : step.losingUnknown ? (
                <p role="status" className="text-sm text-muted-foreground">
                    {m.repositories_may_remove_exclusions()}
                </p>
            ) : null}
            <div className="flex items-center gap-spacing-md">
                <Button size="lg" disabled={step.saving} onClick={step.save}>
                    {step.saving ? (
                        <LoaderCircle
                            data-icon="inline-start"
                            aria-hidden="true"
                            className="animate-spin motion-reduce:animate-none"
                        />
                    ) : null}
                    {step.saving
                        ? m.repositories_saving()
                        : step.losing.length > 0
                          ? m.repositories_save_and_remove()
                          : m.repositories_save()}
                </Button>
                <Button size="lg" variant="outline" disabled={step.saving} onClick={step.cancel}>
                    {m.repositories_cancel_choice()}
                </Button>
            </div>
        </div>
    );
}
